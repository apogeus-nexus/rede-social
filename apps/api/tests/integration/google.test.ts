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
  withPaymentsGate,
} = await import('./setup');
const { joinResponseSchema, joinStateSchema } = await import('@rede-social/contracts/join');
const { PLATFORM_TERMS_VERSION } = await import('@rede-social/contracts');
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

/** Every answer of the three routes, kept so the last case can search them all (T-14-09). */
const recorded: { path: string; status: number; raw: string }[] = [];
/** Every code and state the stand-in handed back, for the same search. */
const issued = new Set<string>();

const post = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
  const res = await api.request(`/v1/public/auth/google${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  recorded.push({ path, status: res.status, raw: await res.clone().text() });
  return res;
};

const startFlow = async (host: string, origem: 'entrar' | 'cadastro', bind: string) =>
  post('/start', { host, origem, bindHash: await bindHashOf(bind) });

/** The browser follows the authorization address once, without following the redirect back. */
async function authorize(url: string) {
  const res = await fetch(url, { redirect: 'manual' });
  const location = res.headers.get('location');
  if (res.status !== 302 || !location) throw new Error(`authorize answered ${res.status}`);
  const back = new URL(location);
  for (const key of ['code', 'state']) {
    const value = back.searchParams.get(key);
    if (value) issued.add(value);
  }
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

  it('6. WR-02: one state is exchanged at most 10 times; the next call, even with a valid code, is the failure line and the code stays unspent', async () => {
    const email = throwaway('wr02');
    await allowEmail(email);
    const started = await startFlow(HOSTS.demo, 'entrar', newBind());
    const { url } = (await started.json()) as { url: string };
    const state = new URL(url).searchParams.get('state') ?? '';

    // Ten exchanges with a code Google refuses: each one reaches the token endpoint and ends on the line.
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const res = await callback({ code: `wrong-code-${attempt}`, state });
      expectFailureLine(
        ((await res.json()) as { redirectTo: string }).redirectTo,
        HOSTS.demo,
        'entrar',
      );
    }

    // The eleventh carries a REAL code of the stand-in, which would make a ticket if it were exchanged.
    stub.next({ scenario: 'new', email });
    const back = await authorize(url);
    const over = await callback({ code: back.code, state });
    const overBody = (await over.json()) as { redirectTo: string };
    expectFailureLine(overBody.redirectTo, HOSTS.demo, 'entrar');
    expect(await authUserIds(email)).toHaveLength(0);

    // The ceiling is per state: a fresh start from the same person is untouched.
    const fresh = await runFlow({ host: HOSTS.demo, scenario: { scenario: 'new', email } });
    expect(fresh.redirectTo).toContain('/auth/google/concluir?ticket=');
  });
});

/** A confirmed password account with a membership in rede-demo, and the stand-in answering as that person. */
async function memberFlow(host: string, bind = newBind()) {
  const shared = await createSharedIdentity({ prefix: PREFIX, memberships: [{ host: 'demo' }] });
  const flow = await runFlow({
    host,
    bind,
    scenario: { scenario: 'existing', email: shared.email, name: 'Pessoa Existente' },
  });
  return { shared, bind, ticket: ticketOf(flow.redirectTo ?? '') };
}

const redeemBody = async (res: Response) =>
  (await res.json()) as { outcome: string; tokenHash?: string; origem?: string };

describe('the ticket, the bind and the host (GOOG-02, GOOG-03; T-14-01, T-14-08, T-14-16)', () => {
  it('1. a wrong bind, a bind of another length and an empty bind are refused with no token; the right bind redeems', async () => {
    const { bind, ticket } = await memberFlow(HOSTS.demo);

    for (const wrong of [newBind(), 'short', `${bind}x`, bind.slice(1)]) {
      const res = await redeem(ticket, wrong, HOSTS.demo);
      expect(res.status).toBe(200);
      const raw = await res.text();
      expect(raw).toBe('{"outcome":"refused"}');
    }
    const empty = await redeem(ticket, '', HOSTS.demo);
    expect(empty.status).toBe(400);
    const emptyRaw = await empty.text();
    expect(JSON.parse(emptyRaw).error.code).toBe('VALIDATION_FAILED');
    expect(emptyRaw).not.toContain('tokenHash');

    const good = await redeemBody(await redeem(ticket, bind, HOSTS.demo));
    expect(good.outcome).toBe('ok');
    expect(good.tokenHash).toBeTruthy();
  });

  it('2. a ticket of the demo host redeemed with the lab host, with no host header and with a made-up host is refused', async () => {
    const { bind, ticket } = await memberFlow(HOSTS.demo);
    for (const host of [HOSTS.lab, null, 'nao-existe.localhost', 'localhost']) {
      const res = await redeem(ticket, bind, host);
      expect(res.status).toBe(200);
      expect(await res.text()).toBe('{"outcome":"refused"}');
    }
    // The positive control: the same ticket and bind on its own host.
    expect((await redeemBody(await redeem(ticket, bind, HOSTS.demo))).outcome).toBe('ok');
  });

  it('3. two starts from one browser: the earlier ticket is refused with the later bind and the later one redeems (the two-starts replacement)', async () => {
    const bindA = newBind();
    const bindB = newBind();
    const shared = await createSharedIdentity({ prefix: PREFIX, memberships: [{ host: 'demo' }] });
    const person = { scenario: 'existing' as const, email: shared.email };
    const flowA = await runFlow({ host: HOSTS.demo, bind: bindA, scenario: person });
    const flowB = await runFlow({ host: HOSTS.demo, bind: bindB, scenario: person });
    const ticketA = ticketOf(flowA.redirectTo ?? '');
    const ticketB = ticketOf(flowB.redirectTo ?? '');
    expect(ticketA).not.toBe(ticketB);

    // The cookie now holds the later bind (B): the earlier flow dies, the later one lives.
    expect((await redeemBody(await redeem(ticketA, bindB, HOSTS.demo))).outcome).toBe('refused');
    expect((await redeemBody(await redeem(ticketB, bindB, HOSTS.demo))).outcome).toBe('ok');
    // Neither flow altered the other's sealed value: A still opens with its own bind.
    expect((await redeemBody(await redeem(ticketA, bindA, HOSTS.demo))).outcome).toBe('ok');
  });

  it('4. the 89 and 90 second boundary: a ticket redeems 1 second before its expiry and is refused at it and 1 second after; an expired state opens at 599 seconds and is refused at 600', async () => {
    const shared = await createSharedIdentity({ prefix: PREFIX, memberships: [{ host: 'demo' }] });
    const person = { scenario: 'existing' as const, email: shared.email };

    // The ticket: bracket the callback so the true expiry lies between the two clocks.
    const bind = newBind();
    const started = await startFlow(HOSTS.demo, 'entrar', bind);
    const { url } = (await started.json()) as { url: string };
    stub.next(person);
    const back = await authorize(url);
    const before = Date.now();
    const answer = await callback({ code: back.code, state: back.state });
    const after = Date.now();
    const ticket = ticketOf(((await answer.json()) as { redirectTo: string }).redirectTo);

    const outcomeAt = async (at: number) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(at);
      try {
        return (await redeemBody(await redeem(ticket, bind, HOSTS.demo))).outcome;
      } finally {
        vi.useRealTimers();
      }
    };
    expect(await outcomeAt(before + 89_000)).toBe('ok');
    expect(await outcomeAt(after + 90_000)).toBe('refused');
    expect(await outcomeAt(after + 91_000)).toBe('refused');

    // The state: it opens before its 10 minutes and is refused at them.
    const open = async (flowBind: string) => {
      const t0 = Date.now();
      const s = await startFlow(HOSTS.demo, 'entrar', flowBind);
      const t1 = Date.now();
      const { url: flowUrl } = (await s.json()) as { url: string };
      stub.next(person);
      return { t0, t1, back: await authorize(flowUrl) };
    };
    const at = async (when: number, flow: Awaited<ReturnType<typeof open>>) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(when);
      try {
        const res = await callback({ code: flow.back.code, state: flow.back.state });
        return ((await res.json()) as { redirectTo: string | null }).redirectTo;
      } finally {
        vi.useRealTimers();
      }
    };
    const inside = await open(newBind());
    expect(await at(inside.t0 + 599_000, inside)).toContain('/auth/google/concluir?ticket=');
    const outside = await open(newBind());
    expect(await at(outside.t1 + 600_000, outside)).toBeNull();
  });

  it('5. a suspended tenant: start answers 404 with no detail, and a ticket whose tenant became suspended is refused', async () => {
    for (const host of [
      hostOf('susp'),
      'nao-existe.localhost',
      'localhost',
      hostOf('tick').replace('.localhost', '-unv.localhost'),
    ]) {
      const res = await startFlow(host, 'entrar', newBind());
      expect(res.status).toBe(404);
      const body = (await res.json()) as { error: { code: string; details?: unknown } };
      expect(body.error.code).toBe('TENANT_NOT_FOUND');
      expect(body.error.details).toBeUndefined();
    }
    const platformHost = process.env.PLATFORM_HOST ?? '';
    expect(platformHost).not.toBe('');
    expect((await startFlow(platformHost, 'entrar', newBind())).status).toBe(404);

    // An attached but UNVERIFIED host of an active tenant is the same 404.
    const unverified = hostOf('tick').replace('.localhost', '-unv.localhost');
    await adminSql`
      insert into public.tenant_domains (tenant_id, host, is_primary, verified_at)
      select id, ${unverified}, false, null from public.tenants where slug = ${slugOf('tick')}`;
    invalidateTenantHost(unverified);
    expect((await startFlow(unverified, 'entrar', newBind())).status).toBe(404);

    // A ticket sealed while the tenant was active is refused once it is suspended.
    const email = throwaway('held-out');
    const bind = newBind();
    const flow = await runFlow({
      host: hostOf('tick'),
      bind,
      scenario: { scenario: 'new', email },
    });
    const ticket = ticketOf(flow.redirectTo ?? '');
    await setStatus('tick', 'suspended');
    const res = await redeem(ticket, bind, hostOf('tick'));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('{"outcome":"refused"}');
    expect(await authUserIds(email)).toHaveLength(0);
  });
});

describe('the gate and a new person through the route (GOOG-05, GOOG-08, GOOG-14; D-495, D-1058)', () => {
  let labId = '';

  beforeAll(async () => {
    const [lab] = await adminSql<
      { id: string }[]
    >`select id from public.tenants where slug = 'rede-lab'`;
    labId = lab?.id ?? '';
  });

  it('6. on a gated tenant a person with no active access gets not_allowed and no account; with an active access the chain ends in a session', async () => {
    const email = throwaway('gated');
    await withPaymentsGate(labId, async () => {
      const bind = newBind();
      const flow = await runFlow({
        host: HOSTS.lab,
        bind,
        scenario: { scenario: 'new', email },
      });
      const refused = await redeemBody(
        await redeem(ticketOf(flow.redirectTo ?? ''), bind, HOSTS.lab),
      );
      expect(refused).toEqual({ outcome: 'not_allowed', origem: 'entrar' });
      expect(await authUserIds(email)).toHaveLength(0);

      await adminSql`
        insert into public.access_grants (tenant_id, email, source, status)
        values (${labId}::uuid, lower(btrim(${email})), 'manual', 'active')
        on conflict (tenant_id, email, status) where source = 'manual' do nothing`;
      await allowEmail(email);
      const bind2 = newBind();
      const second = await runFlow({
        host: HOSTS.lab,
        bind: bind2,
        scenario: { scenario: 'new', email },
      });
      const ok = await redeemBody(
        await redeem(ticketOf(second.redirectTo ?? ''), bind2, HOSTS.lab),
      );
      expect(ok.outcome).toBe('ok');
      const session = await sessionOf(ok.tokenHash ?? '');
      expect(session.error).toBeNull();
      expect(await authUserIds(email)).toEqual([session.data.user?.id]);
    });
  });

  it('7. a new person ends with a session and no membership, is joinable, and joins through POST /v1/join with both consents (the Participar chain)', async () => {
    const email = throwaway('participar');
    await allowEmail(email);
    const bind = newBind();
    const flow = await runFlow({
      host: HOSTS.demo,
      bind,
      origem: 'cadastro',
      scenario: { scenario: 'new', email, name: 'Pessoa Nova Participar' },
    });
    const ok = await redeemBody(await redeem(ticketOf(flow.redirectTo ?? ''), bind, HOSTS.demo));
    expect(ok.outcome).toBe('ok');
    expect(ok.origem).toBe('cadastro');
    const session = await sessionOf(ok.tokenHash ?? '');
    expect(session.error).toBeNull();
    const userId = session.data.user?.id ?? '';
    const token = session.data.session?.access_token ?? '';
    expect(userId).not.toBe('');

    const countsOf = async () => {
      const [row] = await adminSql<{ memberships: number; consents: number }[]>`
        select (select count(*)::int from public.memberships where user_id = ${userId}::uuid) as memberships,
               (select count(*)::int from public.consent_records where user_id = ${userId}::uuid) as consents`;
      return row;
    };
    expect(await countsOf()).toEqual({ memberships: 0, consents: 0 });

    // The tenant lane refuses with no detail; the identity lane says the community is joinable.
    const refused = await bearerRequest('/v1/me/bootstrap', token, HOSTS.demo);
    expect(refused.status).toBe(403);
    const refusedBody = (await refused.json()) as { error: { code: string; details?: unknown } };
    expect(refusedBody.error.code).toBe('TENANT_HOST_MISMATCH');
    expect(refusedBody.error.details).toBeUndefined();
    const state = await bearerRequest('/v1/join/state', token, HOSTS.demo);
    expect(state.status).toBe(200);
    expect(joinStateSchema.parse(await state.json())).toEqual({ state: 'joinable' });

    const [rules] = await adminSql<{ rules_version: number }[]>`
      select t.rules_version from public.tenants t where t.slug = 'rede-demo'`;
    const joined = await api.request('/v1/join', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        [TENANT_HOST_HEADER]: HOSTS.demo,
      },
      body: JSON.stringify({
        name: 'Pessoa Nova Participar',
        consents: {
          tenantRulesVersion: rules?.rules_version ?? 1,
          platformTermsVersion: PLATFORM_TERMS_VERSION,
        },
      }),
    });
    expect(joined.status).toBe(200);
    expect(joinResponseSchema.parse(await joined.json())).toEqual({
      outcome: 'joined',
      tenantSlug: 'rede-demo',
    });
    expect((await countsOf())?.memberships).toBe(1);
    const bootstrap = await bearerRequest('/v1/me/bootstrap', token, HOSTS.demo);
    expect(bootstrap.status).toBe(200);
  });

  it('8. the one-time token hash appears only in redeem bodies, and no redirect or failure holds an e-mail, a code, a state or a token', async () => {
    const tokenHashes = new Set<string>();
    for (const entry of recorded) {
      if (entry.path !== '/redeem') continue;
      const hash = (JSON.parse(entry.raw) as { tokenHash?: string }).tokenHash;
      if (hash) tokenHashes.add(hash);
    }
    expect(tokenHashes.size).toBeGreaterThan(0);

    for (const entry of recorded) {
      expect(entry.raw).not.toMatch(/@rede-demo\.local/);
      if (entry.path === '/redeem') continue;
      for (const hash of tokenHashes) expect(entry.raw).not.toContain(hash);
      if (entry.path === '/callback') {
        const redirectTo = (JSON.parse(entry.raw) as { redirectTo?: string | null }).redirectTo;
        if (!redirectTo) continue;
        const query = new URL(redirectTo).searchParams;
        // The only parameter a redirect may carry is the ticket, or the fixed failure marker.
        expect([...query.keys()].sort()).toEqual(query.has('ticket') ? ['ticket'] : ['erro']);
        for (const value of issued) {
          if (value === query.get('ticket')) continue;
          expect(redirectTo).not.toContain(value);
        }
      }
    }
  });
});
