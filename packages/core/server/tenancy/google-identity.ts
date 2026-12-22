import { isAllowlistRejection } from '@rede-social/contracts';
import { normalizeGoogleName } from '@rede-social/contracts/google';
import { eq, sql } from 'drizzle-orm';
import { withAdminTx } from '../../db/admin-tx';
import { memberships, users } from '../../db/schema';
import { ApiError } from '../http/api-error';
import { type Logger, moduleLogger } from '../logging';
import { supabaseAdminFor } from '../supabase-admin';
import { hasTenantAccess, isAccessGateOn } from './access';
import { resolveProject } from './project-registry';

/**
 * Phase 14, plan 04 (GOOG-05, GOOG-06, GOOG-07, GOOG-08; D-1057, D-1058, D-1059, D-1067, D-1069, D-495): the
 * decision table that turns a VERIFIED Google identity (an e-mail Google vouched for, a name, Google's `sub`)
 * into a one-time sign-in token for ONE tenant's project. It answers one of three things:
 *
 *   - `ok`          a token to trade for a session (`verifyOtp`), the user id, and whether the account is new;
 *   - `not_allowed` the tenant's access gate said no: nothing was created and nothing was deleted;
 *   - `refused`     one generic answer for every unsafe case; no screen and no log line says which one.
 *
 * The table, by what the project already holds for the e-mail (compared case-insensitively):
 *
 *   - no account                 -> ask the gate, create a CONFIRMED account with no password, mint;
 *   - CONFIRMED account          -> it is the same account (D-1059): mint for it and write nothing, so a member
 *                                   is judged by the unchanged `requireAuth` exactly as with a password. The one
 *                                   exception: an account that already carries a Google `sub` different from this
 *                                   identity's is refused (WR-01), because the e-mail changed hands at Google;
 *   - UNCONFIRMED squatter       -> the account made by a public sign-up nobody confirmed. It is DELETED and
 *                                   replaced (D-1069), because minting a session for it would confirm it and
 *                                   leave the squatter's password working on the real person's account (proved
 *                                   by the phase research). The foreign keys cascade to `memberships`,
 *                                   `consent_records`, `member_profiles` and `public.users`;
 *   - any other UNCONFIRMED one  -> refused, never deleted and never given a session: an invitee, an account
 *                                   that has signed in, a staff, invited, blocked or soft-deleted membership
 *                                   here, or a live membership in another tenant.
 *
 * What matters, in this order:
 *   1. The gate is asked BEFORE anything is deleted or created (D-495). A person the gate refuses leaves the
 *      project exactly as it was, a squatter included.
 *   2. The project is resolved ONCE and used for the lookup, the read, the delete, the create and the link, so
 *      no step can cross projects (D-539).
 *   3. The account lookup THROWS on a database error. It is a sibling of `existingIdentityForEmail`, which
 *      swallows errors and so may never decide anything.
 *   4. Nothing here writes a membership, a member profile or a consent record (D-1058): a person created by a
 *      Google sign-in has none of the three until they accept the community's rules and the platform terms on
 *      `/participar`. This module never gives access, it only says who the person is.
 *
 * Logging (GOOG-12): a line carries an event name, the tenant id and the user id. Never an e-mail, a `sub`, a
 * name, a token or the text of a provider's error.
 */

/** Fallback when no request logger is passed (scripts, tests); the route passes `c.get('logger')`. */
const baseLog = moduleLogger('google-identity');

export type GoogleIdentityInput = {
  tenantId: string;
  /** The e-mail Google verified. Lower-cased and trimmed again here: the caller is never trusted. */
  email: string;
  /** The person's name from Google. Cleaned again with `normalizeGoogleName`, which is idempotent. */
  name: string;
  /** Google's stable subject id. The durable record of "this account came from Google". */
  sub: string;
  logger?: Logger;
};

export type GoogleIdentityOutcome =
  | { outcome: 'ok'; tokenHash: string; userId: string; created: boolean }
  | { outcome: 'not_allowed' }
  | { outcome: 'refused' };

type KnownMembership = {
  tenantId: string;
  role: string;
  status: string;
  blockedAt: Date | null;
  deletedAt: Date | null;
};

type KnownAccount = { userId: string; memberships: KnownMembership[] };

/**
 * The mirror row of `email` and every membership of that user, in ONE admin transaction on the tenant's
 * project. Deliberately WITHOUT a try and catch: a database error propagates, because the answer decides
 * between creating, reusing and deleting an account.
 */
async function lookupAccount(tenantId: string, email: string): Promise<KnownAccount | null> {
  return withAdminTx({ tenantId }, async (tx) => {
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = lower(${email})`)
      .limit(1);
    if (!user) return null;
    const held = await tx
      .select({
        tenantId: memberships.tenantId,
        role: memberships.role,
        status: memberships.status,
        blockedAt: memberships.blockedAt,
        deletedAt: memberships.deletedAt,
      })
      .from(memberships)
      .where(eq(memberships.userId, user.id));
    return { userId: user.id, memberships: held };
  });
}

/**
 * D-495: the host tenant's access gate, asked in the admin lane BEFORE anything is deleted or created. A tenant
 * with the gate off never pays for the e-mail lookup (D-491); with it on, only an `active` access opens the
 * door: `blocked`, `inactive` and `none` read the same. Errors propagate: a gate that cannot answer is never a
 * door that opens.
 */
async function gateAllows(tenantId: string, email: string): Promise<boolean> {
  return withAdminTx({ tenantId }, async (tx) => {
    if (!(await isAccessGateOn(tx, tenantId))) return true;
    return (await hasTenantAccess(tx, tenantId, email)) === 'active';
  });
}

type AuthAdmin = ReturnType<typeof supabaseAdminFor>['auth']['admin'];

/** What the account found for the e-mail is, as far as this module is concerned. */
type Verdict =
  | { kind: 'confirmed'; userId: string; email: string }
  | { kind: 'squatter'; userId: string }
  | { kind: 'refused'; userId: string };

/** A membership that a person could not have lost by accident: anything but a plain, live, unblocked `member`. */
const isPlainActiveMember = (m: KnownMembership): boolean =>
  m.role === 'member' && m.status === 'active' && m.blockedAt === null && m.deletedAt === null;

/**
 * Reads the Auth user behind the mirror row and decides what it is. A CONFIRMED account is the same account.
 * An UNCONFIRMED one is a deletable squatter only when it was never invited, never signed in, has no live
 * membership in another tenant, and its membership here is absent or a plain active `member` (D-1069);
 * anything else is `refused`, logged by reason class only (never a person's data).
 */
async function classifyAccount(
  authAdmin: AuthAdmin,
  args: { known: KnownAccount; tenantId: string; sub: string; log: Logger },
): Promise<Verdict> {
  const { known, tenantId, sub, log } = args;
  const { userId } = known;
  const found = await authAdmin.getUserById(userId);
  if (found.error) {
    if (found.error.status === 404 || found.error.code === 'user_not_found') {
      log.warn({ event: 'google.account_missing', tenantId, userId }, 'mirror row without a user');
      return { kind: 'refused', userId };
    }
    log.error(
      {
        event: 'google.get_user_failed',
        tenantId,
        userId,
        errorCode: found.error.code ?? null,
        errorStatus: found.error.status ?? null,
      },
      'getUserById failed',
    );
    throw new ApiError(500, 'INTERNAL');
  }
  const user = found.data.user;
  if (!user) {
    log.warn({ event: 'google.account_missing', tenantId, userId }, 'mirror row without a user');
    return { kind: 'refused', userId };
  }
  if (user.email_confirmed_at) {
    // WR-01: an account created by a Google sign-in carries Google's `sub` in `app_metadata` (written by
    // `createUser` below, never by a client). When it is there and this identity's `sub` differs, the e-mail
    // now belongs to someone else at Google (a recycled mailbox, a re-registered domain): refuse, with the
    // one generic answer. A password account carries no `sub`, so D-1059 (same e-mail, same account) holds.
    const linked = (user.app_metadata as { google_sub?: unknown } | undefined)?.google_sub;
    if (typeof linked === 'string' && linked !== sub) {
      log.warn(
        { event: 'google.refused', tenantId, userId, reason: 'sub_mismatch' },
        'account linked to another Google identity kept',
      );
      return { kind: 'refused', userId };
    }
    return { kind: 'confirmed', userId, email: user.email ?? '' };
  }

  const refuse = (
    reason: 'invited' | 'signed_in' | 'other_tenant' | 'staff_or_other_membership',
  ) => {
    log.warn({ event: 'google.refused', tenantId, userId, reason }, 'unconfirmed account kept');
    return { kind: 'refused', userId } as const;
  };
  if (user.invited_at) return refuse('invited');
  if (user.last_sign_in_at) return refuse('signed_in');
  if (known.memberships.some((m) => m.tenantId !== tenantId && m.deletedAt === null)) {
    return refuse('other_tenant');
  }
  const here = known.memberships.find((m) => m.tenantId === tenantId);
  if (here && !isPlainActiveMember(here)) return refuse('staff_or_other_membership');
  return { kind: 'squatter', userId };
}

/** Asks GoTrue's admin API for a one-time magic-link token of `email`; it sends no mail. */
async function mintToken(
  authAdmin: AuthAdmin,
  args: { email: string; tenantId: string; userId: string; created: boolean; log: Logger },
): Promise<GoogleIdentityOutcome> {
  const { email, tenantId, userId, created, log } = args;
  const link = await authAdmin.generateLink({ type: 'magiclink', email });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) {
    log.error(
      {
        event: 'google.link_failed',
        tenantId,
        userId,
        errorCode: link.error?.code ?? null,
        errorStatus: link.error?.status ?? null,
      },
      'generateLink failed',
    );
    throw new ApiError(500, 'INTERNAL');
  }
  return { outcome: 'ok', tokenHash, userId, created };
}

/**
 * Redeems a verified Google identity for ONE tenant's project. See the header for the table and the order.
 * Throws `ApiError(500, 'INTERNAL')` when the project or GoTrue fails in a way that is not a decision.
 */
export async function redeemGoogleIdentity(
  input: GoogleIdentityInput,
): Promise<GoogleIdentityOutcome> {
  const { tenantId, sub } = input;
  const email = input.email.trim().toLowerCase();
  const name = normalizeGoogleName(input.name);
  const log = input.logger ? input.logger.child({ name: 'google-identity' }) : baseLog;

  // D-539: ONE project, taken from the tenant here, serves every call below.
  const authAdmin = supabaseAdminFor(await resolveProject(tenantId)).auth.admin;

  /** D-1059: the same account. Nothing about it is written; the unchanged guards judge it afterwards. */
  const sameAccount = (verdict: Extract<Verdict, { kind: 'confirmed' }>) => {
    log.info({ event: 'google.matched', tenantId, userId: verdict.userId }, 'existing account');
    return mintToken(authAdmin, {
      email: verdict.email || email,
      tenantId,
      userId: verdict.userId,
      created: false,
      log,
    });
  };

  // Throws on a database error and on an unbound tenant: nothing is created when the lookup cannot run.
  const known = await lookupAccount(tenantId, email);
  const verdict = known ? await classifyAccount(authAdmin, { known, tenantId, sub, log }) : null;
  if (verdict?.kind === 'refused') return { outcome: 'refused' };
  if (verdict?.kind === 'confirmed') return sameAccount(verdict);

  // From here a person is created: either nobody holds the e-mail, or an unconfirmed squatter does. The gate
  // is asked FIRST, so a person it refuses leaves the project exactly as it was, a squatter included (D-495).
  if (!(await gateAllows(tenantId, email))) {
    log.warn({ event: 'google.not_allowed', tenantId }, 'e-mail has no usable access');
    return { outcome: 'not_allowed' };
  }

  if (verdict?.kind === 'squatter') {
    // WR-03: the verdict is older than the gate's transaction, and the delete is a hard one that cascades to
    // the memberships, consents and profile. Read the account again IMMEDIATELY before deleting and go on only
    // if it is still the same unconfirmed, never-invited, never-signed-in squatter: a person who confirmed the
    // sign-up mail, signed in, was invited or changed their membership in between keeps the account. The answer
    // is the one generic `refused`; a retry then meets a plain confirmed account. A window of one round trip
    // is left, because GoTrue's delete takes no condition.
    const fresh = await lookupAccount(tenantId, email);
    const again = fresh
      ? await classifyAccount(authAdmin, { known: fresh, tenantId, sub, log })
      : null;
    if (again?.kind !== 'squatter' || again.userId !== verdict.userId) {
      log.warn(
        {
          event: 'google.refused',
          tenantId,
          userId: verdict.userId,
          reason: 'changed_before_delete',
        },
        'account changed before the delete; kept',
      );
      return { outcome: 'refused' };
    }
    // D-1069: an unconfirmed, never-invited, never-signed-in account. Minting a session for it would confirm
    // it and keep the squatter's password alive, so it is deleted (its foreign keys cascade) and replaced.
    const deleted = await authAdmin.deleteUser(verdict.userId);
    if (deleted.error) {
      log.error(
        {
          event: 'google.delete_failed',
          tenantId,
          userId: verdict.userId,
          errorCode: deleted.error.code ?? null,
          errorStatus: deleted.error.status ?? null,
        },
        'deleteUser failed; account kept',
      );
      return { outcome: 'refused' };
    }
    log.info({ event: 'google.squatter_deleted', tenantId, userId: verdict.userId }, 'replaced');
  }

  const created = await authAdmin.createUser({
    email,
    email_confirm: true,
    user_metadata: { name, full_name: name },
    app_metadata: { google_sub: sub },
  });
  if (created.error) {
    if (isAllowlistRejection(created.error)) {
      log.warn({ event: 'google.not_allowed', tenantId }, 'e-mail has no usable access');
      return { outcome: 'not_allowed' };
    }
    // Concurrency: when two redeems for one new e-mail race, GoTrue's unique index fires for the loser, with a
    // duplicate-e-mail answer or an opaque database error. Whatever the text, read what the winner left: a
    // CONFIRMED account is the same account; an unconfirmed one is refused; no account at all is a real failure.
    const winner = await lookupAccount(tenantId, email);
    if (winner) {
      const raced = await classifyAccount(authAdmin, { known: winner, tenantId, sub, log });
      if (raced.kind === 'confirmed') return sameAccount(raced);
      return { outcome: 'refused' };
    }
    log.error(
      {
        event: 'google.create_user_failed',
        tenantId,
        errorCode: created.error.code ?? null,
        errorStatus: created.error.status ?? null,
      },
      'createUser failed',
    );
    throw new ApiError(500, 'INTERNAL');
  }
  const userId = created.data.user?.id;
  if (!userId) throw new ApiError(500, 'INTERNAL');
  log.info({ event: 'google.created', tenantId, userId }, 'account created from a Google identity');

  return mintToken(authAdmin, { email, tenantId, userId, created: true, log });
}
