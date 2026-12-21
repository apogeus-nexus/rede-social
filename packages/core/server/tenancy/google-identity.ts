import { isAllowlistRejection } from '@rede-social/contracts';
import { normalizeGoogleName } from '@rede-social/contracts/google';
import { eq, sql } from 'drizzle-orm';
import { withAdminTx } from '../../db/admin-tx';
import { memberships, users } from '../../db/schema';
import { ApiError } from '../http/api-error';
import { type Logger, moduleLogger } from '../logging';
import { supabaseAdminFor } from '../supabase-admin';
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
 *                                   is judged by the unchanged `requireAuth` exactly as with a password;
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

type AuthAdmin = ReturnType<typeof supabaseAdminFor>['auth']['admin'];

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

  // Throws on a database error and on an unbound tenant: nothing is created when the lookup cannot run.
  await lookupAccount(tenantId, email);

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
