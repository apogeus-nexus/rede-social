import { Writable } from 'node:stream';
import { PLATFORM_TERMS_VERSION } from '@rede-social/contracts';
import { sqlClient } from '@rede-social/core/db';
import { redeemGoogleIdentity } from '@rede-social/core/server/tenancy/google-identity';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  adminSql,
  allowEmail,
  api,
  authAdmin,
  createSharedIdentity,
  HOSTS,
  removeIdentitiesByPrefix,
  SEED_PASSWORD,
  signInAs,
  withPaymentsGate,
} from './setup';

/**
 * WR-03 seam: wraps `getUserById` of the central admin client (the one a local tenant resolves to) so a test can
 * change the account right AFTER a read, which is the window between the verdict and the hard delete. Idle
 * (`afterRead` null) it only counts the reads. The module is mocked by its path, not imported, because Biome
 * confines the admin lane to the kernel.
 */
const readHook = vi.hoisted(() => ({
  reads: 0,
  afterRead: null as null | ((read: number) => Promise<void>),
}));

vi.mock('@rede-social/core/server/supabase-admin', async (importOriginal) => {
  const original = (await importOriginal()) as { supabaseAdmin: SupabaseClient };
  const admin = original.supabaseAdmin.auth.admin;
  const real = admin.getUserById.bind(admin);
  admin.getUserById = async (id) => {
    const answer = await real(id);
    readHook.reads += 1;
    await readHook.afterRead?.(readHook.reads);
    return answer;
  };
  return original;
});

/**
 * Phase 14, plan 04 (GOOG-05..08; D-1057, D-1058, D-1059, D-1067, D-1069, D-495): the decision table that turns a
 * verified Google identity into a one-time sign-in token for the host's tenant project, against the live local
 * stack. Every case runs on THROWAWAY e-mails `gi-<case>-<random>@rede-demo.local`; seed users are never touched.
 *
 * The local access hooks are ON: a token is refused for a person with no membership anywhere unless an active
 * `access_grants` row exists, so every case that exchanges a token calls `allowEmail` first (research
 * Pitfall 6). The kernel itself never grants anything.
 */

const PREFIX = 'gi';
const NAME = 'Fulana Google';
const SUB = '112233445566778899001';

let demoId = '';

/** A fresh throwaway e-mail, the shape `removeIdentitiesByPrefix('gi')` sweeps. */
const throwaway = (label: string) =>
  `${PREFIX}-${label}-${crypto.randomUUID().slice(0, 10)}@rede-demo.local`;

const redeem = (email: string, overrides: { name?: string; sub?: string } = {}) =>
  redeemGoogleIdentity({
    tenantId: demoId,
    email,
    name: overrides.name ?? NAME,
    sub: overrides.sub ?? SUB,
  });

type AuthRow = {
  id: string;
  email_confirmed_at: Date | null;
  google_sub: string | null;
  user_name: string | null;
};

const authUsersOf = (email: string) =>
  adminSql<AuthRow[]>`
    select id, email_confirmed_at,
           raw_app_meta_data->>'google_sub' as google_sub,
           raw_user_meta_data->>'name' as user_name
      from auth.users where lower(email) = lower(${email})`;

const countOf = async (
  table: 'memberships' | 'consent_records' | 'member_profiles',
  id: string,
) => {
  const [row] =
    table === 'member_profiles'
      ? await adminSql<{ n: number }[]>`
          select count(*)::int as n from public.member_profiles p
            join public.memberships m on m.id = p.membership_id
           where m.user_id = ${id}::uuid`
      : table === 'memberships'
        ? await adminSql<{ n: number }[]>`
            select count(*)::int as n from public.memberships where user_id = ${id}::uuid`
        : await adminSql<{ n: number }[]>`
            select count(*)::int as n from public.consent_records where user_id = ${id}::uuid`;
  return row?.n ?? 0;
};

/** The browser side of the redeem: a publishable-key client that trades the one-time token for a session. */
const publishableClient = () =>
  createClient(process.env.SUPABASE_URL ?? '', process.env.SUPABASE_PUBLISHABLE_KEY ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  });

const sessionOf = async (tokenHash: string) =>
  publishableClient().auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash });

/** The password a squatter (or any throwaway password account) types; never a seed secret. */
const SQUATTER_PASSWORD = 'Segredo123';

/** The tenant id of the second seed tenant, for the "membership in another tenant" refusal. */
let labId = '';
let demoRulesVersion = 1;

const authUserIds = async (email: string) => (await authUsersOf(email)).map((row) => row.id);

/** Everything the cascade of a deleted account must leave at zero, by the OLD user id. */
const leftoversOf = async (id: string) => {
  const [row] = await adminSql<
    { users: number; memberships: number; consents: number; profiles: number; auth: number }[]
  >`
    select (select count(*)::int from public.users where id = ${id}::uuid) as users,
           (select count(*)::int from public.memberships where user_id = ${id}::uuid) as memberships,
           (select count(*)::int from public.consent_records where user_id = ${id}::uuid) as consents,
           (select count(*)::int from public.member_profiles p
              join public.memberships m on m.id = p.membership_id
             where m.user_id = ${id}::uuid) as profiles,
           (select count(*)::int from auth.users where id = ${id}::uuid) as auth`;
  return row;
};

/** A squatter the way the public sign-up route makes one: UNCONFIRMED, an active member, the typed name, two consents. */
const squatterBySignup = async (label: string) => {
  const email = throwaway(label);
  const res = await api.request('/v1/public/signup/rede-demo', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client-ip': '203.0.113.7' },
    body: JSON.stringify({
      name: 'Nome do Intruso',
      email,
      password: SQUATTER_PASSWORD,
      consents: {
        tenantRulesVersion: demoRulesVersion,
        platformTermsVersion: PLATFORM_TERMS_VERSION,
      },
    }),
  });
  expect(res.status).toBe(201);
  const [id] = await authUserIds(email);
  if (!id) throw new Error('the sign-up left no auth user');
  return { email, id };
};

/** An UNCONFIRMED account with a password and, optionally, a plain active `member` row in rede-demo. */
const unconfirmed = async (
  label: string,
  options: { member?: boolean; tenantId?: string } = {},
) => {
  const email = throwaway(label);
  const { data, error } = await authAdmin().createUser({
    email,
    password: SQUATTER_PASSWORD,
    email_confirm: false,
  });
  if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`);
  const id = data.user.id;
  if (options.member !== false) {
    await adminSql`
      insert into public.memberships (tenant_id, user_id, role, status)
      values (${options.tenantId ?? demoId}::uuid, ${id}::uuid, 'member', 'active')`;
  }
  return { email, id };
};

const confirmedSessionDenied = async (email: string, password: string) => {
  const attempt = await publishableClient().auth.signInWithPassword({ email, password });
  return attempt.error !== null && attempt.data.session === null;
};

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  const [demo] = await adminSql<{ tenant_id: string }[]>`
    select tenant_id from public.tenant_domains
     where host = ${HOSTS.demo} and verified_at is not null limit 1`;
  if (!demo) throw new Error(`no verified seed tenant behind ${HOSTS.demo}`);
  demoId = demo.tenant_id;
  const [lab] = await adminSql<{ id: string; rules_version: number }[]>`
    select id, rules_version from public.tenants where slug = 'rede-lab'`;
  labId = lab?.id ?? '';
  const [demoRow] = await adminSql<{ rules_version: number }[]>`
    select rules_version from public.tenants where id = ${demoId}::uuid`;
  demoRulesVersion = demoRow?.rules_version ?? 1;
  await removeIdentitiesByPrefix(PREFIX);
});

afterAll(async () => {
  await removeIdentitiesByPrefix(PREFIX);
  await adminSql.end();
  await sqlClient.end();
});

describe('a new person (tracer, GOOG-05; D-1057, D-1058, D-1067)', () => {
  it('1. a new verified e-mail on the ungated tenant gets a confirmed account carrying the sub and the name', async () => {
    const email = throwaway('new');
    const result = await redeem(email);

    expect(result.outcome).toBe('ok');
    const rows = await authUsersOf(email);
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row?.email_confirmed_at).not.toBeNull();
    expect(row?.google_sub).toBe(SUB);
    expect(row?.user_name).toBe(NAME);
    if (result.outcome === 'ok') {
      expect(result.created).toBe(true);
      expect(result.userId).toBe(row?.id);
    }
    const [mirror] = await adminSql<{ name: string }[]>`
      select name from public.users where id = ${row?.id ?? ''}::uuid`;
    expect(mirror?.name).toBe(NAME);
  });

  it('2. the returned token exchanges into a session of that same user', async () => {
    const email = throwaway('swap');
    await allowEmail(email);
    const result = await redeem(email);
    expect(result.outcome).toBe('ok');
    if (result.outcome !== 'ok') return;

    const { data, error } = await sessionOf(result.tokenHash);
    expect(error).toBeNull();
    expect(data.session?.access_token).toBeTruthy();
    expect(data.user?.id).toBe(result.userId);
  });

  it('3. the new person has no membership, no profile and no consent, and no password signs in', async () => {
    const email = throwaway('bare');
    const result = await redeem(email);
    expect(result.outcome).toBe('ok');
    if (result.outcome !== 'ok') return;

    expect(await countOf('memberships', result.userId)).toBe(0);
    expect(await countOf('member_profiles', result.userId)).toBe(0);
    expect(await countOf('consent_records', result.userId)).toBe(0);

    const attempt = await publishableClient().auth.signInWithPassword({
      email,
      password: 'QualquerSenha123',
    });
    expect(attempt.error).not.toBeNull();
    expect(attempt.data.session).toBeNull();
  });

  it('4. a lookup that cannot run (unknown tenant) rejects and creates nothing', async () => {
    const email = throwaway('lost');
    await expect(
      redeemGoogleIdentity({
        tenantId: crypto.randomUUID(),
        email,
        name: NAME,
        sub: SUB,
      }),
    ).rejects.toBeDefined();
    expect(await authUsersOf(email)).toHaveLength(0);
  });
});

describe('an account already exists (GOOG-06, GOOG-07; D-1059, D-1069)', () => {
  it('1. a confirmed password account with a membership: the same account, nothing changed, the password still works', async () => {
    const who = await createSharedIdentity({ prefix: PREFIX, memberships: [{ host: 'demo' }] });
    const before = await authUsersOf(who.email);
    const membershipsBefore = await countOf('memberships', who.userId);

    const result = await redeem(who.email);

    expect(result).toMatchObject({ outcome: 'ok', userId: who.userId, created: false });
    expect(await authUsersOf(who.email)).toHaveLength(1);
    const [after] = await authUsersOf(who.email);
    expect(after?.google_sub).toBeNull();
    expect(after?.user_name).toBe(before[0]?.user_name ?? null);
    expect(await countOf('memberships', who.userId)).toBe(membershipsBefore);
    await expect(signInAs(who.email, who.password)).resolves.toBeTruthy();
  });

  it('2. a confirmed account with NO membership: the same account, still no membership', async () => {
    const email = throwaway('bare-existing');
    const { data, error } = await authAdmin().createUser({
      email,
      password: SEED_PASSWORD,
      email_confirm: true,
    });
    expect(error).toBeNull();
    const id = data.user?.id ?? '';

    const result = await redeem(email);

    expect(result).toMatchObject({ outcome: 'ok', userId: id, created: false });
    expect(await countOf('memberships', id)).toBe(0);
    expect(await authUsersOf(email)).toHaveLength(1);
  });

  it('3. a mixed-case, padded e-mail in the input matches the stored account', async () => {
    const who = await createSharedIdentity({ prefix: PREFIX, memberships: [{ host: 'demo' }] });

    const result = await redeem(`  ${who.email.toUpperCase()}  `);

    expect(result).toMatchObject({ outcome: 'ok', userId: who.userId, created: false });
    expect(await authUsersOf(who.email)).toHaveLength(1);
  });

  it('3b. WR-01: a confirmed account linked to ANOTHER Google sub is refused; the same sub gets in', async () => {
    const email = throwaway('sub-linked');
    const { data, error } = await authAdmin().createUser({
      email,
      password: SEED_PASSWORD,
      email_confirm: true,
      app_metadata: { google_sub: SUB },
    });
    expect(error).toBeNull();
    const id = data.user?.id ?? '';

    // Another person at Google holds the e-mail now: one generic answer, no token, nothing written.
    const stranger = await redeem(email, { sub: '999988887777666655554' });
    expect(stranger).toEqual({ outcome: 'refused' });
    expect(await authUserIds(email)).toEqual([id]);
    expect((await authUsersOf(email))[0]?.google_sub).toBe(SUB);

    // The same Google identity is still the same account.
    const same = await redeem(email);
    expect(same).toMatchObject({ outcome: 'ok', userId: id, created: false });
  });

  it('3c. WR-01: a password account (no stored sub) is still the same account for any sub', async () => {
    const who = await createSharedIdentity({ prefix: PREFIX, memberships: [{ host: 'demo' }] });
    const result = await redeem(who.email, { sub: '555544443333222211110' });
    expect(result).toMatchObject({ outcome: 'ok', userId: who.userId, created: false });
    expect((await authUsersOf(who.email))[0]?.google_sub).toBeNull();
  });

  it('4. a squatter made through the public sign-up is deleted with its cascade and replaced; its password is dead', async () => {
    const squatter = await squatterBySignup('squat');
    const before = await leftoversOf(squatter.id);
    expect(before).toMatchObject({ auth: 1, users: 1, memberships: 1, consents: 2, profiles: 1 });
    await allowEmail(squatter.email);

    const result = await redeem(squatter.email);

    expect(result.outcome).toBe('ok');
    if (result.outcome !== 'ok') return;
    expect(result.created).toBe(true);
    expect(result.userId).not.toBe(squatter.id);
    expect(await leftoversOf(squatter.id)).toEqual({
      auth: 0,
      users: 0,
      memberships: 0,
      consents: 0,
      profiles: 0,
    });
    const rows = await authUsersOf(squatter.email);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(result.userId);
    expect(rows[0]?.email_confirmed_at).not.toBeNull();
    expect(rows[0]?.google_sub).toBe(SUB);
    expect(await countOf('memberships', result.userId)).toBe(0);
    expect(await countOf('consent_records', result.userId)).toBe(0);

    const session = await sessionOf(result.tokenHash);
    expect(session.data.user?.id).toBe(result.userId);
    expect(await confirmedSessionDenied(squatter.email, SQUATTER_PASSWORD)).toBe(true);
  });

  it('4b. a squatter with no membership at all is also replaced', async () => {
    const squatter = await unconfirmed('squat-bare', { member: false });

    const result = await redeem(squatter.email);

    expect(result).toMatchObject({ outcome: 'ok', created: true });
    expect((await leftoversOf(squatter.id))?.auth).toBe(0);
    expect(await authUsersOf(squatter.email)).toHaveLength(1);
  });

  describe('an unconfirmed account that is never deleted and never given a session', () => {
    type Variant = { name: string; prepare: (id: string) => Promise<void> };
    const variants: Variant[] = [
      {
        name: 'it was invited (invited_at set)',
        prepare: async (id) => {
          await adminSql`update auth.users set invited_at = now() where id = ${id}::uuid`;
        },
      },
      {
        name: 'it has signed in (last_sign_in_at set)',
        prepare: async (id) => {
          await adminSql`update auth.users set last_sign_in_at = now() where id = ${id}::uuid`;
        },
      },
      {
        name: 'its membership here is admin_tenant',
        prepare: async (id) => {
          await adminSql`update public.memberships set "role" = 'admin_tenant' where user_id = ${id}::uuid`;
        },
      },
      {
        name: 'its membership here is support_tenant',
        prepare: async (id) => {
          await adminSql`update public.memberships set "role" = 'support_tenant' where user_id = ${id}::uuid`;
        },
      },
      {
        name: 'its membership here is invited',
        prepare: async (id) => {
          await adminSql`update public.memberships set status = 'invited' where user_id = ${id}::uuid`;
        },
      },
      {
        name: 'its membership here is blocked',
        prepare: async (id) => {
          await adminSql`
            update public.memberships set status = 'blocked', blocked_at = now()
             where user_id = ${id}::uuid`;
        },
      },
      {
        name: 'its membership here is soft-deleted',
        prepare: async (id) => {
          await adminSql`update public.memberships set deleted_at = now() where user_id = ${id}::uuid`;
        },
      },
      {
        name: 'it holds a live membership in another tenant',
        prepare: async (id) => {
          await adminSql`
            insert into public.memberships (tenant_id, user_id, role, status)
            values (${labId}::uuid, ${id}::uuid, 'member', 'active')`;
        },
      },
    ];

    it.each(variants)('5. refused and kept: $name', async ({ prepare }) => {
      const account = await unconfirmed('keep');
      await prepare(account.id);
      const membershipsBefore = await countOf('memberships', account.id);

      const result = await redeem(account.email);

      // One generic answer for every cause: no token, no reason.
      expect(result).toEqual({ outcome: 'refused' });
      expect(await authUserIds(account.email)).toEqual([account.id]);
      expect(await countOf('memberships', account.id)).toBe(membershipsBefore);
    });
  });

  describe('WR-03: the account is read again right before the hard delete', () => {
    type Change = { name: string; apply: (id: string) => Promise<void> };
    const changes: Change[] = [
      {
        name: 'the owner confirmed the sign-up e-mail',
        apply: async (id) => {
          await adminSql`update auth.users set email_confirmed_at = now() where id = ${id}::uuid`;
        },
      },
      {
        name: 'the owner signed in',
        apply: async (id) => {
          await adminSql`update auth.users set last_sign_in_at = now() where id = ${id}::uuid`;
        },
      },
      {
        name: 'the account was invited',
        apply: async (id) => {
          await adminSql`update auth.users set invited_at = now() where id = ${id}::uuid`;
        },
      },
      {
        name: 'the membership became admin_tenant',
        apply: async (id) => {
          await adminSql`update public.memberships set "role" = 'admin_tenant' where user_id = ${id}::uuid`;
        },
      },
    ];

    it.each(changes)(
      '6a. the account changes between the verdict and the delete ($name): refused, nothing deleted',
      async ({ apply }) => {
        const account = await unconfirmed('race-del');
        readHook.reads = 0;
        // The FIRST read is the classification (still a squatter). The change lands right after it, which is
        // the window the finding describes: after the verdict, before the delete.
        readHook.afterRead = async (read) => {
          if (read === 1) await apply(account.id);
        };
        try {
          const result = await redeem(account.email);

          expect(result).toEqual({ outcome: 'refused' });
          expect(readHook.reads).toBeGreaterThanOrEqual(2);
          expect(await authUserIds(account.email)).toEqual([account.id]);
          expect(await countOf('memberships', account.id)).toBe(1);
        } finally {
          readHook.afterRead = null;
        }
      },
    );
  });

  it('6. a delete that fails answers refused and the account remains', async () => {
    const account = await unconfirmed('stuck');
    // A group conversation the account created: `created_by_user_id` is `on delete no action`, so GoTrue
    // cannot remove the user while the row exists. `removeIdentitiesByPrefix` clears it afterwards.
    await adminSql`
      insert into public.chat_conversations (tenant_id, kind, created_by_user_id)
      values (${demoId}::uuid, 'group', ${account.id}::uuid)`;

    const result = await redeem(account.email);

    expect(result).toEqual({ outcome: 'refused' });
    expect(await authUserIds(account.email)).toEqual([account.id]);
    expect(await countOf('memberships', account.id)).toBe(1);
  });
});

/**
 * 09.1 (D-495), carried by plan 14-04 (GOOG-08): the tenant's access gate is asked BEFORE anything is created or
 * deleted. rede-lab is the gated tenant (`withPaymentsGate`); rede-demo stays ungated. A grant of an e-mail is
 * per tenant, so `allowEmail` (which grants rede-demo) never opens rede-lab.
 */
describe('the access gate comes first (GOOG-08; D-1058, D-495)', () => {
  const redeemOn = (tenantId: string, email: string) =>
    redeemGoogleIdentity({ tenantId, email, name: NAME, sub: SUB });

  const grantLab = async (
    email: string,
    source: 'manual' | 'gateway',
    status: 'active' | 'blocked' | 'inactive',
  ) => {
    if (source === 'manual') {
      await adminSql`
        insert into public.access_grants (tenant_id, email, source, status)
        values (${labId}::uuid, lower(btrim(${email})), 'manual', ${status})
        on conflict (tenant_id, email, status) where source = 'manual' do nothing`;
    } else {
      await adminSql`
        insert into public.access_grants (tenant_id, email, source, status, provider, external_ref)
        values (${labId}::uuid, lower(btrim(${email})), 'gateway', ${status}, 'google_identity',
                ${`ref-${crypto.randomUUID()}`})`;
    }
  };

  it('1. gate on and no access: not_allowed and no account is created', async () => {
    const email = throwaway('gate-none');
    const result = await withPaymentsGate(labId, () => redeemOn(labId, email));
    expect(result).toEqual({ outcome: 'not_allowed' });
    expect(await authUsersOf(email)).toHaveLength(0);
  });

  it('2. gate on and an active manual access: ok, an account with no membership', async () => {
    const email = throwaway('gate-manual');
    await grantLab(email, 'manual', 'active');
    const result = await withPaymentsGate(labId, () => redeemOn(labId, email));
    expect(result).toMatchObject({ outcome: 'ok', created: true });
    if (result.outcome !== 'ok') return;
    expect(await countOf('memberships', result.userId)).toBe(0);
    expect(await countOf('consent_records', result.userId)).toBe(0);
  });

  it('2b. gate on and an active gateway access: ok', async () => {
    const email = throwaway('gate-gateway');
    await grantLab(email, 'gateway', 'active');
    const result = await withPaymentsGate(labId, () => redeemOn(labId, email));
    expect(result).toMatchObject({ outcome: 'ok', created: true });
  });

  it('3a. gate on and a BLOCKED manual access: not_allowed, same as none', async () => {
    const email = throwaway('gate-blocked');
    await grantLab(email, 'manual', 'blocked');
    const result = await withPaymentsGate(labId, () => redeemOn(labId, email));
    expect(result).toEqual({ outcome: 'not_allowed' });
    expect(await authUsersOf(email)).toHaveLength(0);
  });

  it('3b. gate on and an INACTIVE gateway access: not_allowed, same as none', async () => {
    const email = throwaway('gate-inactive');
    await grantLab(email, 'gateway', 'inactive');
    const result = await withPaymentsGate(labId, () => redeemOn(labId, email));
    expect(result).toEqual({ outcome: 'not_allowed' });
    expect(await authUsersOf(email)).toHaveLength(0);
  });

  it('4. squatter under the gate: with no access the answer is not_allowed and the squatter is NOT deleted', async () => {
    const squatter = await unconfirmed('gate-squat', { tenantId: labId });
    const result = await withPaymentsGate(labId, () => redeemOn(labId, squatter.email));
    expect(result).toEqual({ outcome: 'not_allowed' });
    expect(await authUserIds(squatter.email)).toEqual([squatter.id]);
    expect(await countOf('memberships', squatter.id)).toBe(1);
  });

  it('4b. squatter under the gate WITH an active access: it is replaced as on an ungated tenant', async () => {
    const squatter = await unconfirmed('gate-squat-ok', { tenantId: labId });
    await grantLab(squatter.email, 'manual', 'active');
    const result = await withPaymentsGate(labId, () => redeemOn(labId, squatter.email));
    expect(result).toMatchObject({ outcome: 'ok', created: true });
    expect((await leftoversOf(squatter.id))?.auth).toBe(0);
  });

  it('5. gate off: no access row is needed', async () => {
    const email = throwaway('gate-off');
    const rows = await adminSql`select 1 from public.access_grants where email = ${email}`;
    expect(rows).toHaveLength(0);
    const result = await redeem(email);
    expect(result).toMatchObject({ outcome: 'ok', created: true });
  });

  it('6. an existing confirmed account on a gated tenant with no access still gets ok (judged later by requireAuth and joinState)', async () => {
    const who = await createSharedIdentity({ prefix: PREFIX, memberships: [{ host: 'demo' }] });
    const result = await withPaymentsGate(labId, () => redeemOn(labId, who.email));
    expect(result).toMatchObject({ outcome: 'ok', userId: who.userId, created: false });
  });
});

describe('the race and the logs (GOOG-05, GOOG-12)', () => {
  it('7. two parallel redeems of one new e-mail: one auth user, two ok, and the LATEST token becomes a session of that user', async () => {
    const email = throwaway('race');
    await allowEmail(email);

    const [a, b] = await Promise.all([redeem(email), redeem(email)]);

    expect(a.outcome).toBe('ok');
    expect(b.outcome).toBe('ok');
    const ids = await authUserIds(email);
    expect(ids).toHaveLength(1);
    if (a.outcome !== 'ok' || b.outcome !== 'ok') return;
    expect(a.userId).toBe(ids[0]);
    expect(b.userId).toBe(ids[0]);
    expect([a.created, b.created].filter(Boolean)).toHaveLength(1);

    // GoTrue keeps ONE one-time sign-in token per account: minting the second replaces the first (the same
    // slot a recovery mail uses). So of two tokens minted for one account, exactly one still exchanges, into a
    // session of that one user; the other answers `otp_expired`, which the web shows as the generic Google
    // failure, and a second try reuses the account. Proved here so the behaviour is a fact, not a surprise.
    const first = await sessionOf(a.tokenHash);
    const second = await sessionOf(b.tokenHash);
    const worked = [first, second].filter((attempt) => attempt.error === null);
    const expired = [first, second].filter((attempt) => attempt.error?.code === 'otp_expired');
    expect(worked).toHaveLength(1);
    expect(expired).toHaveLength(1);
    expect(worked[0]?.data.user?.id).toBe(ids[0]);
  });

  it('8. the logger calls of a full run carry no e-mail, no sub, no name and no token', async () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _encoding, done) {
        for (const line of String(chunk).split('\n')) if (line) lines.push(line);
        done();
      },
    });
    const logger = pino({ level: 'trace' }, sink);
    const sub = `99${Date.now()}`;
    const name = 'Zuleica Nome Rastreavel';
    const run = (email: string) =>
      redeemGoogleIdentity({ tenantId: demoId, email, name, sub, logger });

    const fresh = throwaway('log-new');
    const again = throwaway('log-same');
    const kept = await unconfirmed('log-kept');
    await adminSql`update auth.users set invited_at = now() where id = ${kept.id}::uuid`;
    const squat = await unconfirmed('log-squat');
    const created = await run(fresh);
    const same = await run(fresh);
    const refused = await run(kept.email);
    const replaced = await run(squat.email);
    await run(again);

    expect(created.outcome).toBe('ok');
    expect(same.outcome).toBe('ok');
    expect(refused.outcome).toBe('refused');
    expect(replaced.outcome).toBe('ok');
    expect(lines.length).toBeGreaterThan(0);

    const text = lines.join('\n').toLowerCase();
    const secrets = [fresh, again, kept.email, squat.email, sub, name];
    for (const result of [created, same, replaced]) {
      if (result.outcome === 'ok') secrets.push(result.tokenHash);
    }
    for (const secret of secrets) expect(text).not.toContain(secret.toLowerCase());
    for (const line of lines) {
      const parsed = JSON.parse(line) as Record<string, unknown>;
      expect(parsed.event).toEqual(expect.stringMatching(/^google\./));
    }
  });
});
