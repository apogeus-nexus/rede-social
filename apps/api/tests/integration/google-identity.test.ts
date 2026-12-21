import { sqlClient } from '@rede-social/core/db';
import { redeemGoogleIdentity } from '@rede-social/core/server/tenancy/google-identity';
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminSql, allowEmail, HOSTS, removeIdentitiesByPrefix, SEED_PASSWORD } from './setup';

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

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  const [demo] = await adminSql<{ tenant_id: string }[]>`
    select tenant_id from public.tenant_domains
     where host = ${HOSTS.demo} and verified_at is not null limit 1`;
  if (!demo) throw new Error(`no verified seed tenant behind ${HOSTS.demo}`);
  demoId = demo.tenant_id;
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
