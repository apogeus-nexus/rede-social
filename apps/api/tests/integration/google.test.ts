import { randomBytes } from 'node:crypto';
import { TENANT_HOST_HEADER } from '@rede-social/contracts';
import { sqlClient } from '@rede-social/core/db';
import { createClient } from '@supabase/supabase-js';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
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

const {
  adminSql,
  allowEmail,
  api,
  createSharedIdentity,
  HOSTS,
  removeIdentitiesByPrefix,
  SEED_PASSWORD,
  signInAs,
  withPaymentsGate,
} = await import('./setup');
const { invalidateTenantHost } = await import('@rede-social/core/server/tenancy/tenant-host');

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
  const raw = await answer.text();
  const body = JSON.parse(raw) as { redirectTo: string | null };
  return { bind, url, back, raw, status: answer.status, redirectTo: body.redirectTo };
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

/**
 * Throwaway communities with their own verified host, in the style of `join.test.ts`: one that is suspended from
 * the start, one that goes away between the start and the callback, one whose ticket is held out at redeem.
 */
const STAMP = Date.now().toString(36);
const slugOf = (label: string) => `gg-${label}-${STAMP}`.slice(0, 40);
const hostOf = (label: string) => `${slugOf(label)}.localhost`;
const THROWAWAY = ['susp', 'gone', 'tick'] as const;

async function makeTenant(label: (typeof THROWAWAY)[number], status: 'active' | 'suspended') {
  const [row] = await adminSql<{ id: string }[]>`
    insert into public.tenants (slug, display_name, rules_text, rules_version, status)
    values (${slugOf(label)}, ${`Comunidade GG ${label}`}, 'Regras de teste.', 1, ${status})
    returning id`;
  await adminSql`
    insert into public.tenant_domains (tenant_id, host, is_primary, verified_at)
    values (${row?.id ?? ''}::uuid, ${hostOf(label)}, true, now())`;
  invalidateTenantHost(hostOf(label));
}

/** Changes a throwaway community's status and drops the host cache, like the panel does. */
async function setStatus(label: (typeof THROWAWAY)[number], status: 'active' | 'suspended') {
  await adminSql`update public.tenants set status = ${status} where slug = ${slugOf(label)}`;
  invalidateTenantHost(hostOf(label));
}

const removeTenants = async () => {
  for (const label of THROWAWAY) {
    invalidateTenantHost(hostOf(label));
    await adminSql`delete from public.tenants where slug = ${slugOf(label)}`;
  }
};

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  stub = await stubModule.startGoogleOidcStub({ port: stubModule.STUB_PORT });
  await removeIdentitiesByPrefix(PREFIX);
  await removeTenants();
  await makeTenant('susp', 'suspended');
  await makeTenant('gone', 'active');
  await makeTenant('tick', 'active');
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  vi.useRealTimers();
  await stub?.close();
  await removeIdentitiesByPrefix(PREFIX);
  await removeTenants();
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
    const body = (await redeemed.json()) as {
      outcome: string;
      tokenHash?: string;
      origem?: string;
    };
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

/** The one failure line: the page the person started from, on that tenant's own host. */
function expectFailureLine(redirectTo: string | null, host: string, origem: 'entrar' | 'cadastro') {
  expect(redirectTo).toBeTypeOf('string');
  const target = new URL(redirectTo ?? '');
  expect(target.hostname).toBe(host);
  expect(target.pathname).toBe(`/${origem}`);
  expect(target.search).toBe('?erro=google');
  expect(redirectTo).not.toContain('ticket');
}

describe('every failure is the same line (GOOG-09, D-1061)', () => {
  const failing = ['unverified-email', 'wrong-nonce', 'cancelled'] as const;
  for (const origem of ['entrar', 'cadastro'] as const) {
    for (const scenario of failing) {
      it(`1. ${scenario} started from ${origem} ends on /${origem}?erro=google with no ticket and no account`, async () => {
        const email = throwaway(`f-${scenario}`);
        const flow = await runFlow({ host: HOSTS.demo, origem, scenario: { scenario, email } });
        expect(flow.status).toBe(200);
        expectFailureLine(flow.redirectTo, HOSTS.demo, origem);
        // Nothing the provider said, and nothing the person typed, is in the answer.
        expect(flow.raw).not.toContain('access_denied');
        expect(flow.raw).not.toContain(email);
        expect(Object.keys(JSON.parse(flow.raw))).toEqual(['redirectTo']);
        expect(await authUserIds(email)).toHaveLength(0);
      });
    }
  }

  it('2. a tampered state, a ticket given as the state, an expired state and a state whose host no longer resolves each answer redirectTo null', async () => {
    // A real flow, to get a real state and a real ticket.
    const email = throwaway('state-refusals');
    const bind = newBind();
    const started = await startFlow(HOSTS.demo, 'entrar', bind);
    const { url } = (await started.json()) as { url: string };
    stub.next({ scenario: 'new', email });
    const back = await authorize(url);
    const good = await callback({ code: back.code, state: back.state });
    const ticket = ticketOf(((await good.json()) as { redirectTo: string }).redirectTo);

    const nullAnswer = async (body: unknown) => {
      const res = await callback(body);
      expect(res.status).toBe(200);
      expect(await res.text()).toBe('{"redirectTo":null}');
    };

    // Tampered: one character of the sealed state changed.
    const middle = Math.floor(back.state.length / 2);
    const flipped = back.state[middle] === 'A' ? 'B' : 'A';
    await nullAnswer({
      code: back.code,
      state: `${back.state.slice(0, middle)}${flipped}${back.state.slice(middle + 1)}`,
    });
    // Another purpose: a ticket offered where a state belongs.
    await nullAnswer({ code: back.code, state: ticket });

    // Expired: the clock moves past the 10 minutes of a state (only `Date` is faked).
    const issued = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(issued + 600_000);
    await nullAnswer({ code: back.code, state: back.state });
    vi.useRealTimers();

    // A state signed for a host that stops resolving to an active tenant.
    const goneStart = await startFlow(hostOf('gone'), 'entrar', newBind());
    expect(goneStart.status).toBe(200);
    const goneUrl = ((await goneStart.json()) as { url: string }).url;
    stub.next({ scenario: 'new', email: throwaway('gone') });
    const goneBack = await authorize(goneUrl);
    await setStatus('gone', 'suspended');
    await nullAnswer({ code: goneBack.code, state: goneBack.state });
    await setStatus('gone', 'active');

    expect(await authUserIds(email)).toHaveLength(0);
  });

  it('3a. a code used twice in a row gives exactly one ticket, and the second use is the failure line', async () => {
    const email = throwaway('code-twice');
    await allowEmail(email);
    const bind = newBind();
    const started = await startFlow(HOSTS.demo, 'cadastro', bind);
    const { url } = (await started.json()) as { url: string };
    stub.next({ scenario: 'new', email });
    const back = await authorize(url);
    const body = { code: back.code, state: back.state };

    const first = (await (await callback(body)).json()) as { redirectTo: string };
    expect(first.redirectTo).toContain('/auth/google/concluir?ticket=');
    const second = (await (await callback(body)).json()) as { redirectTo: string };
    expectFailureLine(second.redirectTo, HOSTS.demo, 'cadastro');

    const redeemed = (await (
      await redeem(ticketOf(first.redirectTo), bind, HOSTS.demo)
    ).json()) as {
      outcome: string;
    };
    expect(redeemed.outcome).toBe('ok');
    expect(await authUserIds(email)).toHaveLength(1);
  });

  it('3b. two callbacks started with Promise.all with the same code give exactly one ticket and one failure line, and one auth user afterwards', async () => {
    const email = throwaway('code-parallel');
    await allowEmail(email);
    const bind = newBind();
    const started = await startFlow(HOSTS.demo, 'entrar', bind);
    const { url } = (await started.json()) as { url: string };
    stub.next({ scenario: 'new', email });
    const back = await authorize(url);
    const body = { code: back.code, state: back.state };

    const answers = await Promise.all([callback(body), callback(body)]);
    const redirects = await Promise.all(
      answers.map(async (res) => ((await res.json()) as { redirectTo: string }).redirectTo),
    );
    expect(answers.map((res) => res.status)).toEqual([200, 200]);
    const withTicket = redirects.filter((r) => r.includes('/auth/google/concluir?ticket='));
    const failures = redirects.filter((r) => !r.includes('ticket'));
    expect(withTicket).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expectFailureLine(failures[0] ?? null, HOSTS.demo, 'entrar');

    const [winner] = withTicket;
    const redeemed = (await (await redeem(ticketOf(winner ?? ''), bind, HOSTS.demo)).json()) as {
      outcome: string;
    };
    expect(redeemed.outcome).toBe('ok');
    expect(await authUserIds(email)).toHaveLength(1);
  });

  it('3c. two simultaneous sign-ins of one NEW e-mail redeemed with Promise.all never answer 500: one account, and a losing one-time token is otp_expired, never a thrown error', async () => {
    const email = throwaway('two-tabs');
    await allowEmail(email);
    const flows = await Promise.all(
      [0, 1].map(async () => {
        const flow = await runFlow({
          host: HOSTS.demo,
          origem: 'entrar',
          scenario: { scenario: 'new', email },
        });
        return { bind: flow.bind, ticket: ticketOf(flow.redirectTo ?? '') };
      }),
    );
    const answers = await Promise.all(flows.map((f) => redeem(f.ticket, f.bind, HOSTS.demo)));
    expect(answers.map((res) => res.status)).toEqual([200, 200]);
    const bodies = (await Promise.all(answers.map((res) => res.json()))) as {
      outcome: string;
      tokenHash?: string;
    }[];
    expect(bodies.map((b) => b.outcome)).toEqual(['ok', 'ok']);
    expect(await authUserIds(email)).toHaveLength(1);

    // GoTrue keeps ONE one-time token per account: a second mint replaces the first. The web treats a
    // verifyOtp failure as the one generic Google failure; here the API side is proven not to break.
    const results = await Promise.all(bodies.map((b) => sessionOf(b.tokenHash ?? '')));
    const sessions = results.filter((r) => r.error === null);
    expect(sessions.length).toBeGreaterThanOrEqual(1);
    for (const r of results) if (r.error) expect(r.error.code).toBe('otp_expired');
  });

  it('4. empty and half bodies, markup, control characters and percent signs in every field are the failure answer, never a 500 and never echoed', async () => {
    const nasty = [
      'çãõ ünï \u00e9',
      '100%25%00%',
      '<script>alert(1)</script>',
      'a\u0000b\u0007c\u001b[31m',
      '../../etc/passwd',
      '"}\n{"redirectTo":"https://evil.example"}',
    ];
    const noState = '{"redirectTo":null}';

    for (const body of [{}, { code: '', state: '' }, { error: 'access_denied' }, { code: 'x' }]) {
      const res = await callback(body);
      expect(res.status).toBe(200);
      expect(await res.text()).toBe(noState);
    }
    for (const value of nasty) {
      for (const field of ['code', 'state', 'error'] as const) {
        const res = await callback({ [field]: value });
        expect(res.status).toBe(200);
        expect(await res.text()).toBe(noState);
      }
      const both = await callback({ code: value, state: value, error: value });
      expect(both.status).toBe(200);
      expect(await both.text()).toBe(noState);
    }

    // With a REAL state the same text in the code or in the error ends on the failure line, text not echoed.
    const started = await startFlow(HOSTS.demo, 'entrar', newBind());
    const { url } = (await started.json()) as { url: string };
    const real = new URL(url).searchParams.get('state') ?? '';
    for (const value of nasty) {
      for (const body of [
        { code: value, state: real },
        { error: value, state: real },
        { code: value, error: value, state: real },
      ]) {
        const res = await callback(body);
        expect(res.status).toBe(200);
        const raw = await res.text();
        expectFailureLine(JSON.parse(raw).redirectTo, HOSTS.demo, 'entrar');
        expect(Object.keys(JSON.parse(raw))).toEqual(['redirectTo']);
        expect(raw).not.toContain('script');
        expect(raw).not.toContain('passwd');
        expect(raw).not.toContain('evil.example');
      }
    }
  });

  it('4b. an oversized body is a 400 that names no field value, and a non-string field or an unknown key is a 400 too', async () => {
    const big = (n: number) => 'x'.repeat(n);
    for (const body of [
      { code: big(2049) },
      { state: big(4097) },
      { error: big(257) },
      { code: 123 },
      { state: ['a'] },
      { error: { a: 1 } },
      { code: null },
      { extra: 'value-that-must-not-echo' },
    ]) {
      const res = await callback(body);
      expect(res.status).toBe(400);
      const raw = await res.text();
      expect(JSON.parse(raw).error.code).toBe('VALIDATION_FAILED');
      expect(raw).not.toContain('xxxxxxxx');
      expect(raw).not.toContain('value-that-must-not-echo');
    }
    const notJson = await callback('this is not json');
    expect(notJson.status).toBeLessThan(500);
    expect(notJson.status).toBeGreaterThanOrEqual(400);
  });

  it('5. a state of another tenant host never redirects to the first tenant origin', async () => {
    for (const scenario of ['cancelled', 'unverified-email'] as const) {
      const flow = await runFlow({
        host: HOSTS.lab,
        origem: 'cadastro',
        scenario: { scenario, email: throwaway('lab-fail') },
      });
      expectFailureLine(flow.redirectTo, HOSTS.lab, 'cadastro');
      expect(flow.redirectTo).not.toContain(HOSTS.demo);
    }
  });
});
