import { randomBytes } from 'node:crypto';
import { TENANT_HOST_HEADER } from '@rede-social/contracts';
import { sqlClient } from '@rede-social/core/db';
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { GoogleOidcStub, StubNext } from '../fixtures/google-oidc-stub';

/**
 * The stand-in provider's environment must be in `process.env` BEFORE the app (and so the kernel environment,
 * which is read once at load) is imported. `vi.hoisted` runs ahead of the static imports below, and the
 * dynamic import of the fixture is awaited there. `vitest.config.ts` forces the four Google variables to
 * empty for every other file, so this is the only suite that turns the feature on.
 */
const stubModule = await vi.hoisted(async () => {
  const fixture = await import('../fixtures/google-oidc-stub');
  Object.assign(process.env, fixture.STUB_ENV);
  return fixture;
});

const { adminSql, api, createSharedIdentity, HOSTS, removeIdentitiesByPrefix, SEED_PASSWORD } =
  await import('./setup');

/**
 * Phase 14, plan 06 (GOOG-02, GOOG-03, GOOG-04, GOOG-05, GOOG-08, GOOG-09, GOOG-12, GOOG-14; D-1061, D-1064,
 * D-1067): the three public Google sign-in routes, driven end to end against the stand-in provider and the
 * live local stack. Every identity is a THROWAWAY e-mail `gg-<case>-<random>@rede-demo.local`.
 *
 * The local access hooks are ON: a token is refused for a person with no membership anywhere unless an active
 * `access_grants` row exists, so every case that exchanges a token calls `allowEmail` first (research
 * Pitfall 6). The browser's own part is played by this file: the bind secret, the redirect to the stand-in
 * and `verifyOtp` with a publishable key.
 */

const PREFIX = 'gg';

let stub: GoogleOidcStub;

const throwaway = (label: string) =>
  `${PREFIX}-${label}-${crypto.randomUUID().slice(0, 10)}@rede-demo.local`;

/** The browser's bind secret: 32 random bytes, base64url, kept only in a cookie on the real web. */
const newBind = () => randomBytes(32).toString('base64url');

const bindHashOf = async (bind: string) => {
  const { bindHashOf } = await import('@rede-social/core/server/auth/google-ticket');
  return bindHashOf(bind);
};

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  api.request(`/v1/public/auth/google${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const startFlow = async (host: string, origem: 'entrar' | 'cadastro', bind: string) =>
  post('/start', { host, origem, bindHash: await bindHashOf(bind) });

/** The browser follows the authorization address once, without following the redirect back. */
async function authorize(url: string) {
  const res = await fetch(url, { redirect: 'manual' });
  const location = res.headers.get('location');
  if (res.status !== 302 || !location) throw new Error(`authorize answered ${res.status}`);
  const back = new URL(location);
  return {
    code: back.searchParams.get('code') ?? undefined,
    error: back.searchParams.get('error') ?? undefined,
    state: back.searchParams.get('state') ?? '',
  };
}

const callback = (body: unknown) => post('/callback', body);

const redeem = (ticket: string, bind: string, host: string | null) =>
  post('/redeem', { ticket, bind }, host === null ? {} : { [TENANT_HOST_HEADER]: host });

const ticketOf = (redirectTo: string): string => {
  const ticket = new URL(redirectTo).searchParams.get('ticket');
  if (!ticket) throw new Error('no ticket in the redirect');
  return ticket;
};

/** Start, play the provider, and return the callback answer plus what the browser holds. */
async function runFlow(input: {
  host: string;
  origem?: 'entrar' | 'cadastro';
  bind?: string;
  scenario: StubNext;
}) {
  const bind = input.bind ?? newBind();
  const started = await startFlow(input.host, input.origem ?? 'entrar', bind);
  expect(started.status).toBe(200);
  const { url } = (await started.json()) as { url: string };
  stub.next(input.scenario);
  const back = await authorize(url);
  const answer = await callback({ code: back.code, state: back.state, error: back.error });
  const body = (await answer.json()) as { redirectTo: string | null };
  return { bind, url, back, status: answer.status, redirectTo: body.redirectTo };
}

/** The browser side of the redeem: a publishable-key client that trades the one-time token for a session. */
const publishableClient = () =>
  createClient(process.env.SUPABASE_URL ?? '', process.env.SUPABASE_PUBLISHABLE_KEY ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  });

const sessionOf = (tokenHash: string) =>
  publishableClient().auth.verifyOtp({ type: 'magiclink', token_hash: tokenHash });

const authUserIds = async (email: string) =>
  (
    await adminSql<{ id: string }[]>`
      select id from auth.users where lower(email) = lower(${email})`
  ).map((row) => row.id);

const bearerRequest = (path: string, token: string, host: string) =>
  api.request(path, { headers: { authorization: `Bearer ${token}`, [TENANT_HOST_HEADER]: host } });

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  stub = await stubModule.startGoogleOidcStub({ port: stubModule.STUB_PORT });
  await removeIdentitiesByPrefix(PREFIX);
});

afterAll(async () => {
  await stub?.close();
  await removeIdentitiesByPrefix(PREFIX);
  await adminSql.end();
  await sqlClient.end();
  for (const key of Object.keys(stubModule.STUB_ENV)) process.env[key] = '';
});

describe('an existing person signs in with Google (tracer)', () => {
  const state: { email: string; userId: string; tokenHash: string; origem: string } = {
    email: '',
    userId: '',
    tokenHash: '',
    origem: '',
  };

  it('1. start, stand-in, callback, redeem and verifyOtp end in a session of the SAME user that requireAuth accepts', async () => {
    const shared = await createSharedIdentity({
      prefix: PREFIX,
      memberships: [{ host: 'demo' }],
    });
    state.email = shared.email;
    state.userId = shared.userId;

    const bind = newBind();
    const started = await startFlow(HOSTS.demo, 'entrar', bind);
    expect(started.status).toBe(200);
    expect(started.headers.get('cache-control')).toBe('no-store');
    const { url } = (await started.json()) as { url: string };
    expect(url.startsWith(`${stubModule.STUB_ENV.GOOGLE_OIDC_STUB_URL}/authorize?`)).toBe(true);
    const asked = new URL(url).searchParams;
    expect(asked.get('state')).toBeTruthy();
    expect(asked.get('code_challenge_method')).toBe('S256');

    stub.next({ scenario: 'existing', email: shared.email, name: 'Pessoa Existente' });
    const back = await authorize(url);
    expect(back.code).toBeTruthy();
    expect(back.state).toBe(asked.get('state'));

    const answer = await callback({ code: back.code, state: back.state });
    expect(answer.status).toBe(200);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    const { redirectTo } = (await answer.json()) as { redirectTo: string };
    const target = new URL(redirectTo);
    expect(target.hostname).toBe(HOSTS.demo);
    expect(target.pathname).toBe('/auth/google/concluir');
    const ticket = ticketOf(redirectTo);

    const redeemed = await redeem(ticket, bind, HOSTS.demo);
    expect(redeemed.status).toBe(200);
    expect(redeemed.headers.get('cache-control')).toBe('no-store');
    const body = (await redeemed.json()) as { outcome: string; tokenHash?: string; origem?: string };
    expect(body.outcome).toBe('ok');
    expect(body.origem).toBe('entrar');
    expect(typeof body.tokenHash).toBe('string');
    state.tokenHash = body.tokenHash ?? '';

    const session = await sessionOf(state.tokenHash);
    expect(session.error).toBeNull();
    expect(session.data.user?.id).toBe(shared.userId);
    const accessToken = session.data.session?.access_token ?? '';
    const bootstrap = await bearerRequest('/v1/me/bootstrap', accessToken, HOSTS.demo);
    expect(bootstrap.status).toBe(200);
  });

  it('2. the by-host answer of the seeded tenant host carries googleEnabled true in this environment', async () => {
    const res = await api.request(
      `/v1/public/tenants/by-host?host=${encodeURIComponent(HOSTS.demo)}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { googleEnabled?: boolean };
    expect(body.googleEnabled).toBe(true);
  });

  it('3. no new account was created: exactly one auth user holds the e-mail', async () => {
    expect(await authUserIds(state.email)).toEqual([state.userId]);
  });
});
