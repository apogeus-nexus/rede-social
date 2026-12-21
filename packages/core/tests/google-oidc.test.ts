import { createHash } from 'node:crypto';
import { createLocalJWKSet, exportJWK, generateKeyPair, type JWK, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import type { GoogleOidcConfig } from '../server/auth/google-config';
import {
  buildAuthorizeUrl,
  exchangeCode,
  GoogleAuthError,
  type GoogleAuthReason,
  newNonce,
  newPkce,
  verifyGoogleIdToken,
} from '../server/auth/google-oidc';

/**
 * Phase 14 (GOOG-04, T-14-02, T-14-05): the authorization address, the code exchange and the ID-token
 * verification matrix. No database, no network: the key set is injected with `createLocalJWKSet`, the exchange
 * goes through an injected `fetch`. The API unit test of the stand-in provider drives the same code over real
 * HTTP.
 */

const CLIENT_ID = 'client-123.apps.googleusercontent.com';
const CLIENT_SECRET = 'GOCSPX-super-secret-value';
const ISSUER = 'https://accounts.google.com';
const NONCE = 'nonce-value-1234567890abcdef';

const CFG: GoogleOidcConfig = {
  clientId: CLIENT_ID,
  clientSecret: CLIENT_SECRET,
  redirectUri: 'https://app.example.com/auth/google/callback',
  authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  jwksUri: 'https://www.googleapis.com/oauth2/v3/certs',
  issuers: ['https://accounts.google.com', 'accounts.google.com'],
};

let signKey: CryptoKey;
let otherKey: CryptoKey;
let keys: ReturnType<typeof createLocalJWKSet>;

beforeAll(async () => {
  const a = await generateKeyPair('RS256');
  const b = await generateKeyPair('RS256');
  signKey = a.privateKey;
  otherKey = b.privateKey;
  const jwk: JWK = { ...(await exportJWK(a.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  keys = createLocalJWKSet({ keys: [jwk] });
});

type Claims = Record<string, unknown>;

const nowS = () => Math.floor(Date.now() / 1000);

async function sign(
  claims: Claims = {},
  opts: { iss?: string; aud?: string; exp?: number; key?: CryptoKey } = {},
): Promise<string> {
  const builder = new SignJWT({
    email: 'Pessoa@Example.com',
    email_verified: true,
    name: 'Pessoa Google',
    nonce: NONCE,
    ...claims,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(opts.iss ?? ISSUER)
    .setAudience(opts.aud ?? CLIENT_ID)
    .setIssuedAt(nowS() - 10)
    .setExpirationTime(opts.exp ?? nowS() + 3600);
  if (!('sub' in claims)) builder.setSubject('sub-1');
  return builder.sign(opts.key ?? signKey);
}

const verify = (token: string, over: { nonce?: string } = {}) =>
  verifyGoogleIdToken(token, {
    nonce: over.nonce ?? NONCE,
    clientId: CLIENT_ID,
    issuers: CFG.issuers,
    jwksUri: CFG.jwksUri,
    keys,
  });

async function reasonOf(promise: Promise<unknown>): Promise<GoogleAuthReason | 'accepted'> {
  try {
    await promise;
    return 'accepted';
  } catch (error) {
    expect(error).toBeInstanceOf(GoogleAuthError);
    return (error as GoogleAuthError).reason;
  }
}

const b64u = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('verifyGoogleIdToken: what is accepted', () => {
  it('returns the claims of a valid token, the e-mail trimmed and lower-cased', async () => {
    const out = await verify(
      await sign({ email: '  Pessoa@Example.com ', name: ' Pessoa  Google ' }),
    );
    expect(out).toEqual({ sub: 'sub-1', email: 'pessoa@example.com', name: ' Pessoa  Google ' });
  });

  it('accepts both Google spellings of the issuer', async () => {
    expect((await verify(await sign({}, { iss: 'https://accounts.google.com' }))).sub).toBe(
      'sub-1',
    );
    expect((await verify(await sign({}, { iss: 'accounts.google.com' }))).sub).toBe('sub-1');
  });

  it('gives an empty name when the provider sent none', async () => {
    const out = await verify(await sign({ name: undefined }));
    expect(out.name).toBe('');
  });

  it('accepts a token that expired 30 seconds ago (inside the 60 second tolerance)', async () => {
    const out = await verify(await sign({}, { exp: nowS() - 30 }));
    expect(out.sub).toBe('sub-1');
  });
});

describe('verifyGoogleIdToken: the refusal matrix, one reason each', () => {
  it('signature: a token signed by another key', async () => {
    expect(await reasonOf(verify(await sign({}, { key: otherKey })))).toBe('signature');
  });

  it('signature: an HS256 token is refused (the algorithm list is RS256 only)', async () => {
    const hs = await new SignJWT({ email: 'a@b.co', email_verified: true, nonce: NONCE })
      .setProtectedHeader({ alg: 'HS256', kid: 'k1' })
      .setIssuer(ISSUER)
      .setAudience(CLIENT_ID)
      .setSubject('sub-1')
      .setExpirationTime(nowS() + 3600)
      .sign(new TextEncoder().encode('0123456789abcdef0123456789abcdef'));
    expect(await reasonOf(verify(hs))).toBe('signature');
  });

  it('signature: an unsigned `none` token is refused', async () => {
    const none = `${b64u({ alg: 'none', typ: 'JWT' })}.${b64u({
      iss: ISSUER,
      aud: CLIENT_ID,
      sub: 'sub-1',
      exp: nowS() + 3600,
      email: 'a@b.co',
      email_verified: true,
      nonce: NONCE,
    })}.`;
    expect(await reasonOf(verify(none))).toBe('signature');
  });

  it('issuer: a token from another issuer', async () => {
    expect(await reasonOf(verify(await sign({}, { iss: 'https://evil.example.com' })))).toBe(
      'issuer',
    );
  });

  it('audience: a token minted for another client', async () => {
    expect(await reasonOf(verify(await sign({}, { aud: 'another-client' })))).toBe('audience');
  });

  it('expired: a token that expired 120 seconds ago (beyond the tolerance)', async () => {
    expect(await reasonOf(verify(await sign({}, { exp: nowS() - 120 })))).toBe('expired');
  });

  it('nonce: a nonce that is not the one the state carried', async () => {
    expect(await reasonOf(verify(await sign({ nonce: 'someone-elses-nonce' })))).toBe('nonce');
  });

  it('nonce: a token with no nonce at all', async () => {
    expect(await reasonOf(verify(await sign({ nonce: undefined })))).toBe('nonce');
  });

  it('email_unverified: email_verified false', async () => {
    expect(await reasonOf(verify(await sign({ email_verified: false })))).toBe('email_unverified');
  });

  it('email_unverified: email_verified absent', async () => {
    expect(await reasonOf(verify(await sign({ email_verified: undefined })))).toBe(
      'email_unverified',
    );
  });

  it('email_unverified: email_verified is the STRING "true", not the boolean', async () => {
    expect(await reasonOf(verify(await sign({ email_verified: 'true' })))).toBe('email_unverified');
  });

  it('malformed: no e-mail claim', async () => {
    expect(await reasonOf(verify(await sign({ email: undefined })))).toBe('malformed');
  });

  it('sub: an empty subject', async () => {
    expect(await reasonOf(verify(await sign({ sub: '' })))).toBe('sub');
  });

  it('sub: a missing subject', async () => {
    const token = await new SignJWT({ email: 'a@b.co', email_verified: true, nonce: NONCE })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(ISSUER)
      .setAudience(CLIENT_ID)
      .setExpirationTime(nowS() + 3600)
      .sign(signKey);
    expect(await reasonOf(verify(token))).toBe('sub');
  });

  it('malformed: a garbage string', async () => {
    expect(await reasonOf(verify('this is not a token'))).toBe('malformed');
    expect(await reasonOf(verify(''))).toBe('malformed');
  });

  it('keys: the key set cannot be fetched', async () => {
    const token = await sign();
    const failing = async () => {
      throw new TypeError('fetch failed');
    };
    expect(
      await reasonOf(
        verifyGoogleIdToken(token, {
          nonce: NONCE,
          clientId: CLIENT_ID,
          issuers: CFG.issuers,
          jwksUri: CFG.jwksUri,
          keys: failing as never,
        }),
      ),
    ).toBe('keys');
  });

  it('exchange: a failed exchange is its own reason (the verifier never produces it)', async () => {
    const failing = (async () => {
      throw new Error('boom');
    }) as unknown as typeof fetch;
    expect(
      await reasonOf(exchangeCode(CFG, { code: 'c', codeVerifier: 'v' }, { fetch: failing })),
    ).toBe('exchange');
  });

  it('every refusal carries a fixed message with no input in it', async () => {
    const secretToken = await sign({ email: 'private-person@example.com', email_verified: false });
    try {
      await verify(secretToken);
      expect.unreachable();
    } catch (error) {
      const message = (error as Error).message;
      expect(message).not.toContain('private-person');
      expect(message).not.toContain(secretToken.slice(0, 20));
      expect(message).not.toContain(NONCE);
    }
  });
});

describe('newPkce / newNonce / buildAuthorizeUrl', () => {
  it('newPkce returns a 43 character verifier whose S256 challenge matches, different every call', () => {
    const a = newPkce();
    const b = newPkce();
    expect(a.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.challenge).toBe(createHash('sha256').update(a.verifier).digest('base64url'));
    expect(a.verifier).not.toBe(b.verifier);
    expect(a.challenge).not.toBe(b.challenge);
  });

  it('newNonce is 32 base64url characters (24 random bytes) and differs every call', () => {
    const a = newNonce();
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(newNonce()).not.toBe(a);
  });

  it('buildAuthorizeUrl carries exactly the listed parameters and no offline-access one', () => {
    const url = new URL(buildAuthorizeUrl(CFG, { state: 'st', nonce: 'no', codeChallenge: 'ch' }));
    expect(`${url.origin}${url.pathname}`).toBe(CFG.authorizeUrl);
    expect([...url.searchParams.keys()].sort()).toEqual(
      [
        'client_id',
        'code_challenge',
        'code_challenge_method',
        'nonce',
        'prompt',
        'redirect_uri',
        'response_type',
        'scope',
        'state',
      ].sort(),
    );
    expect(url.searchParams.get('client_id')).toBe(CLIENT_ID);
    expect(url.searchParams.get('redirect_uri')).toBe(CFG.redirectUri);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('prompt')).toBe('select_account');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toBe('st');
    expect(url.searchParams.get('nonce')).toBe('no');
    expect(url.searchParams.get('code_challenge')).toBe('ch');
    expect(url.toString()).not.toMatch(/offline|access_type|refresh/i);
  });
});

describe('exchangeCode', () => {
  const idToken = 'header.payload.signature';

  it('posts the form fields with the verifier and the secret and returns the id_token', async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ id_token: idToken, access_token: 'x' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as unknown as typeof fetch;
    const out = await exchangeCode(
      CFG,
      { code: 'the-code', codeVerifier: 'the-verifier' },
      { fetch: fake },
    );
    expect(out).toBe(idToken);
    expect(seen?.url).toBe(CFG.tokenUrl);
    expect(seen?.init.method).toBe('POST');
    const form = new URLSearchParams(String(seen?.init.body));
    expect(Object.fromEntries(form)).toEqual({
      grant_type: 'authorization_code',
      code: 'the-code',
      redirect_uri: CFG.redirectUri,
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      code_verifier: 'the-verifier',
    });
    expect(seen?.init.signal).toBeInstanceOf(AbortSignal);
  });

  const failures: Array<[string, () => Promise<Response>]> = [
    ['a 400 answer', async () => new Response('{"error":"invalid_grant"}', { status: 400 })],
    [
      'a 200 body with no id_token',
      async () => new Response('{"access_token":"x"}', { status: 200 }),
    ],
    [
      'a 200 body with an empty id_token',
      async () => new Response('{"id_token":""}', { status: 200 }),
    ],
    ['a non-JSON body', async () => new Response('<html>nope</html>', { status: 200 })],
    [
      'a thrown fetch',
      async () => {
        throw new Error('connect ECONNREFUSED the-code the-verifier');
      },
    ],
  ];

  for (const [label, make] of failures) {
    it(`gives a GoogleAuthError "exchange" for ${label}, with no input in the message`, async () => {
      const fake = (async () => make()) as unknown as typeof fetch;
      try {
        await exchangeCode(
          CFG,
          { code: 'the-code', codeVerifier: 'the-verifier' },
          { fetch: fake },
        );
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(GoogleAuthError);
        expect((error as GoogleAuthError).reason).toBe('exchange');
        const message = (error as Error).message;
        for (const secret of ['the-code', 'the-verifier', CLIENT_SECRET, 'invalid_grant', 'nope']) {
          expect(message).not.toContain(secret);
        }
      }
    });
  }

  it('aborts a hung exchange after the timeout and reports "exchange"', async () => {
    const hung = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })) as unknown as typeof fetch;
    expect(
      await reasonOf(
        exchangeCode(CFG, { code: 'c', codeVerifier: 'v' }, { fetch: hung, timeoutMs: 20 }),
      ),
    ).toBe('exchange');
  });
});
