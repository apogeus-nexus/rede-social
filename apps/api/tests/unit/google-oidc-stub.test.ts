import { resolveGoogleOidcConfig } from '@rede-social/core/server/auth/google-config';
import {
  buildAuthorizeUrl,
  exchangeCode,
  GoogleAuthError,
  newNonce,
  newPkce,
  verifyGoogleIdToken,
} from '@rede-social/core/server/auth/google-oidc';
import { createLocalJWKSet } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  type GoogleOidcStub,
  STUB_CLIENT_ID,
  STUB_CLIENT_SECRET,
  STUB_REDIRECT_URI,
  STUB_SCENARIOS,
  type StubScenario,
  startGoogleOidcStub,
} from '../fixtures/google-oidc-stub';

/**
 * Phase 14 (GOOG-15, D-1066): the real OIDC client driven over real HTTP against the stand-in provider.
 * Proves the stand-in behaves like the real one where it matters (it refuses a wrong redirect address, a
 * wrong secret, a wrong PKCE verifier and a reused code) and that the client accepts or refuses each
 * scenario as the table says.
 */

let stub: GoogleOidcStub;
let cfg: ReturnType<typeof resolveGoogleOidcConfig>;

beforeAll(async () => {
  stub = await startGoogleOidcStub();
  cfg = resolveGoogleOidcConfig({
    GOOGLE_CLIENT_ID: STUB_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: STUB_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI: STUB_REDIRECT_URI,
    GOOGLE_OIDC_STUB_URL: stub.url,
    NODE_ENV: 'test',
  });
});

afterAll(async () => {
  await stub.close();
});

beforeEach(() => {
  stub.reset();
});

/** Starts a sign-in: the address, a manual-redirect fetch, and what came back. */
async function startFlow() {
  const pkce = newPkce();
  const nonce = newNonce();
  const state = `state-${newNonce()}`;
  const url = buildAuthorizeUrl(cfg, { state, nonce, codeChallenge: pkce.challenge });
  const res = await fetch(url, { redirect: 'manual' });
  return { pkce, nonce, state, res };
}

const keysOf = async () =>
  createLocalJWKSet(
    (await (await fetch(cfg.jwksUri)).json()) as Parameters<typeof createLocalJWKSet>[0],
  );

async function run(
  scenario: StubScenario,
  over: { email?: string; name?: string; sub?: string } = {},
) {
  stub.next({ scenario, ...over });
  const { pkce, nonce, state, res } = await startFlow();
  expect(res.status).toBe(302);
  const back = new URL(res.headers.get('location') ?? '');
  expect(`${back.origin}${back.pathname}`).toBe(STUB_REDIRECT_URI);
  expect(back.searchParams.get('state')).toBe(state);
  const code = back.searchParams.get('code') as string;
  const idToken = await exchangeCode(cfg, { code, codeVerifier: pkce.verifier });
  return verifyGoogleIdToken(idToken, {
    nonce,
    clientId: cfg.clientId,
    issuers: cfg.issuers,
    jwksUri: cfg.jwksUri,
    keys: await keysOf(),
  });
}

describe('the stand-in provider: scenarios', () => {
  it.each(['new', 'existing', 'unconfirmed'] as const)(
    'scenario %s: the whole chain returns the table person',
    async (scenario) => {
      const out = await run(scenario);
      const row = STUB_SCENARIOS[scenario];
      expect(out).toEqual({ sub: row.sub, email: row.email, name: row.name });
      expect(out.email.endsWith('@stub.test')).toBe(true);
    },
  );

  it('scenario existing is the default when nothing is queued', async () => {
    const { pkce, nonce, res } = await startFlow();
    const code = new URL(res.headers.get('location') ?? '').searchParams.get('code') as string;
    const idToken = await exchangeCode(cfg, { code, codeVerifier: pkce.verifier });
    const out = await verifyGoogleIdToken(idToken, {
      nonce,
      clientId: cfg.clientId,
      issuers: cfg.issuers,
      jwksUri: cfg.jwksUri,
      keys: await keysOf(),
    });
    expect(out.email).toBe(STUB_SCENARIOS.existing.email);
  });

  it('every field of the person can be overridden through next', async () => {
    const out = await run('new', { email: 'Other@Stub.Test', name: 'Outra Pessoa', sub: 'sub-x' });
    expect(out).toEqual({ sub: 'sub-x', email: 'other@stub.test', name: 'Outra Pessoa' });
  });

  it('scenario unverified-email: the client refuses with email_unverified', async () => {
    await expect(run('unverified-email')).rejects.toMatchObject({ reason: 'email_unverified' });
  });

  it('scenario wrong-nonce: the client refuses with nonce', async () => {
    await expect(run('wrong-nonce')).rejects.toMatchObject({ reason: 'nonce' });
  });

  it('scenario cancelled: the redirect carries error=access_denied, the same state and no code', async () => {
    stub.next({ scenario: 'cancelled' });
    const { state, res } = await startFlow();
    expect(res.status).toBe(302);
    const back = new URL(res.headers.get('location') ?? '');
    expect(back.searchParams.get('error')).toBe('access_denied');
    expect(back.searchParams.get('state')).toBe(state);
    expect(back.searchParams.has('code')).toBe(false);
  });
});

describe('the stand-in provider: it checks what the real one checks', () => {
  async function codeFor(pkce = newPkce()) {
    const nonce = newNonce();
    const res = await fetch(
      buildAuthorizeUrl(cfg, { state: 's', nonce, codeChallenge: pkce.challenge }),
      {
        redirect: 'manual',
      },
    );
    return {
      pkce,
      code: new URL(res.headers.get('location') ?? '').searchParams.get('code') as string,
    };
  }

  it('/authorize answers 400 for a wrong redirect address, client id, challenge method and a missing nonce', async () => {
    const good = new URL(buildAuthorizeUrl(cfg, { state: 's', nonce: 'n', codeChallenge: 'c' }));
    const bad = (mutate: (u: URL) => void) => {
      const u = new URL(good);
      mutate(u);
      return fetch(u, { redirect: 'manual' });
    };
    expect(
      (await bad((u) => u.searchParams.set('redirect_uri', 'http://evil.test/cb'))).status,
    ).toBe(400);
    expect((await bad((u) => u.searchParams.set('client_id', 'other'))).status).toBe(400);
    expect((await bad((u) => u.searchParams.set('code_challenge_method', 'plain'))).status).toBe(
      400,
    );
    expect((await bad((u) => u.searchParams.delete('nonce'))).status).toBe(400);
    expect((await bad((u) => u.searchParams.set('response_type', 'token'))).status).toBe(400);
    expect((await bad((u) => u.searchParams.set('scope', 'email'))).status).toBe(400);
  });

  it('/token refuses a wrong client secret', async () => {
    const { pkce, code } = await codeFor();
    const wrong = { ...cfg, clientSecret: 'not-the-secret' };
    await expect(exchangeCode(wrong, { code, codeVerifier: pkce.verifier })).rejects.toMatchObject({
      reason: 'exchange',
    });
  });

  it('/token refuses a wrong redirect address', async () => {
    const { pkce, code } = await codeFor();
    const wrong = { ...cfg, redirectUri: 'http://localhost:3000/elsewhere' };
    await expect(exchangeCode(wrong, { code, codeVerifier: pkce.verifier })).rejects.toBeInstanceOf(
      GoogleAuthError,
    );
  });

  it('/token refuses a wrong PKCE verifier', async () => {
    const { code } = await codeFor();
    await expect(
      exchangeCode(cfg, { code, codeVerifier: newPkce().verifier }),
    ).rejects.toMatchObject({ reason: 'exchange' });
  });

  it('/token refuses an unknown code', async () => {
    await expect(
      exchangeCode(cfg, { code: 'never-issued', codeVerifier: newPkce().verifier }),
    ).rejects.toMatchObject({ reason: 'exchange' });
  });

  it('/token refuses a reused code', async () => {
    const { pkce, code } = await codeFor();
    expect(await exchangeCode(cfg, { code, codeVerifier: pkce.verifier })).toMatch(/\./);
    await expect(exchangeCode(cfg, { code, codeVerifier: pkce.verifier })).rejects.toMatchObject({
      reason: 'exchange',
    });
  });

  it('two parallel exchanges of one code give exactly one token and one refusal (GOOG-04 concurrency)', async () => {
    const { pkce, code } = await codeFor();
    const results = await Promise.allSettled([
      exchangeCode(cfg, { code, codeVerifier: pkce.verifier }),
      exchangeCode(cfg, { code, codeVerifier: pkce.verifier }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const refused = results.filter((r) => r.status === 'rejected');
    expect(refused).toHaveLength(1);
    expect((refused[0] as PromiseRejectedResult).reason).toMatchObject({ reason: 'exchange' });
  });

  it('/jwks serves a key with a kid and an alg', async () => {
    const body = (await (await fetch(cfg.jwksUri)).json()) as {
      keys: Array<{ kid?: string; alg?: string }>;
    };
    expect(body.keys).toHaveLength(1);
    expect(body.keys[0]?.kid).toBeTruthy();
    expect(body.keys[0]?.alg).toBe('RS256');
  });
});
