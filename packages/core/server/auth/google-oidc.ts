import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, errors, type JWTVerifyGetKey, jwtVerify } from 'jose';
import type { GoogleOidcConfig } from './google-config';

/**
 * Phase 14 (D-1067, GOOG-04): the OpenID Connect client of the "Entrar com Google" flow.
 *
 * Why the API runs the flow, and not the browser or Supabase (D-1067): the code is exchanged with a client
 * SECRET that lives only in the API's environment (Secret Manager in production), and one Google app serves
 * every tenant, which the native Supabase provider cannot do (it needs one console entry per project).
 *
 * The ID token returned by the exchange is the ONLY evidence of who the person is. `verifyGoogleIdToken`
 * trusts nothing else and checks, each for a reason:
 *  - signature, RS256 only against the provider's key set (a forged token; `none` and HS256 are refused);
 *  - issuer, one of Google's two spellings (a token minted by someone else);
 *  - audience, our own client id (a token Google issued to ANOTHER app, replayed here);
 *  - expiry, with 60 s of clock tolerance (a stale token);
 *  - nonce, the one the sealed state carried (a token from another sign-in: replay and injection);
 *  - `email_verified` is the boolean `true` (an address the provider never confirmed must not link accounts);
 *  - `sub` and `email` are usable strings.
 *
 * Errors carry a REASON CODE only: the message is built from the reason and never holds the code, the
 * verifier, the secret, the token or the e-mail, and nothing in this file logs. The ID token, the code and
 * the client secret exist only in this process's memory. No refresh token is ever requested.
 */

export type GoogleAuthReason =
  | 'signature'
  | 'issuer'
  | 'audience'
  | 'expired'
  | 'nonce'
  | 'email_unverified'
  | 'sub'
  | 'malformed'
  | 'keys'
  | 'exchange';

/** The one failure type of this module. `message` is fixed per reason; the reason is what callers read. */
export class GoogleAuthError extends Error {
  readonly reason: GoogleAuthReason;
  constructor(reason: GoogleAuthReason) {
    super(`google sign-in refused: ${reason}`);
    this.name = 'GoogleAuthError';
    this.reason = reason;
  }
}

/** What a verified ID token says about the person. `name` is as the provider sent it (or empty). */
export type GoogleIdentity = { sub: string; email: string; name: string };

const sha256Base64Url = (value: string): string =>
  createHash('sha256').update(value).digest('base64url');

/** A PKCE pair: a 43 character verifier (32 random bytes) and its S256 challenge. */
export function newPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: sha256Base64Url(verifier) };
}

/** An OIDC nonce: 24 random bytes. */
export const newNonce = (): string => randomBytes(24).toString('base64url');

/**
 * The address the browser is sent to. `scope` is exactly `openid email profile`, `prompt=select_account`
 * always lets the person choose the account, and there is deliberately NO offline-access parameter: no
 * refresh token is ever requested.
 */
export function buildAuthorizeUrl(
  cfg: GoogleOidcConfig,
  p: { state: string; nonce: string; codeChallenge: string },
): string {
  const url = new URL(cfg.authorizeUrl);
  url.searchParams.set('client_id', cfg.clientId);
  url.searchParams.set('redirect_uri', cfg.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('prompt', 'select_account');
  url.searchParams.set('state', p.state);
  url.searchParams.set('nonce', p.nonce);
  url.searchParams.set('code_challenge', p.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

export const EXCHANGE_TIMEOUT_MS = 10_000;

export type ExchangeOptions = {
  /** Test seam: the HTTP client. Production uses the global `fetch`. */
  fetch?: typeof fetch;
  /** Test seam: the exchange deadline. Production uses 10 seconds. */
  timeoutMs?: number;
};

/**
 * The server-side code exchange: a form POST to the token endpoint with the PKCE verifier and the client
 * secret. Returns the `id_token` string. Every failure (a refused code, a timeout, a body that is not JSON,
 * a body without an `id_token`) is ONE `GoogleAuthError('exchange')`; the answer body is never read into an
 * error and never forwarded.
 */
export async function exchangeCode(
  cfg: GoogleOidcConfig,
  p: { code: string; codeVerifier: string },
  options: ExchangeOptions = {},
): Promise<string> {
  const doFetch = options.fetch ?? fetch;
  try {
    const res = await doFetch(cfg.tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: p.code,
        redirect_uri: cfg.redirectUri,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        code_verifier: p.codeVerifier,
      }).toString(),
      signal: AbortSignal.timeout(options.timeoutMs ?? EXCHANGE_TIMEOUT_MS),
    });
    if (!res.ok) throw new GoogleAuthError('exchange');
    const body: unknown = await res.json();
    const idToken = (body as { id_token?: unknown } | null)?.id_token;
    if (typeof idToken !== 'string' || idToken === '') throw new GoogleAuthError('exchange');
    return idToken;
  } catch {
    // Whatever failed, the answer is the same fixed reason: never rethrow the raw error.
    throw new GoogleAuthError('exchange');
  }
}

/** Upper bound on distinct remote key sets held in one process (one per provider address). */
export const GOOGLE_JWKS_MAP_MAX = 8;

const remoteKeys = new Map<string, JWTVerifyGetKey>();

/** The memoised remote key set of one address, in a small bounded map (oldest dropped first). */
function remoteKeysFor(jwksUri: string): JWTVerifyGetKey {
  const hit = remoteKeys.get(jwksUri);
  if (hit) return hit;
  const created = createRemoteJWKSet(new URL(jwksUri));
  if (remoteKeys.size >= GOOGLE_JWKS_MAP_MAX) {
    const oldest = remoteKeys.keys().next();
    if (!oldest.done) remoteKeys.delete(oldest.value);
  }
  remoteKeys.set(jwksUri, created);
  return created;
}

/** One reason for a failure of `jwtVerify`. The jose error is never forwarded. */
function reasonOfJoseError(error: unknown): GoogleAuthReason {
  // JWTExpired extends JWTClaimValidationFailed, so it is tested first.
  if (error instanceof errors.JWTExpired) return 'expired';
  if (error instanceof errors.JWTClaimValidationFailed) {
    if (error.claim === 'iss') return 'issuer';
    if (error.claim === 'aud') return 'audience';
    if (error.claim === 'exp') return 'expired';
    return 'malformed';
  }
  if (
    error instanceof errors.JWSSignatureVerificationFailed ||
    error instanceof errors.JWKSNoMatchingKey ||
    error instanceof errors.JWKSMultipleMatchingKeys ||
    error instanceof errors.JOSEAlgNotAllowed
  ) {
    return 'signature';
  }
  if (error instanceof errors.JWSInvalid || error instanceof errors.JWTInvalid) return 'malformed';
  // A key-set fetch that timed out, answered badly or never connected (a TypeError from fetch).
  return 'keys';
}

export type VerifyExpectations = {
  /** The nonce the sealed state carried. */
  nonce: string;
  /** Our own client id: the audience. */
  clientId: string;
  /** The accepted issuers (Google's two spellings, or the stand-in's origin). */
  issuers: readonly string[];
  /** The address of the provider's key set. */
  jwksUri: string;
  /** Test seam: a key resolver. Production fetches and caches the key set of `jwksUri`. */
  keys?: JWTVerifyGetKey;
};

/**
 * Verifies an ID token and returns the person's claims, or throws `GoogleAuthError` with the reason.
 * The e-mail is trimmed and lower-cased; `sub` and `name` come back as the provider sent them.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  expect: VerifyExpectations,
): Promise<GoogleIdentity> {
  let claims: Record<string, unknown>;
  try {
    const { payload } = await jwtVerify(idToken, expect.keys ?? remoteKeysFor(expect.jwksUri), {
      issuer: [...expect.issuers],
      audience: expect.clientId,
      algorithms: ['RS256'],
      clockTolerance: 60,
      requiredClaims: ['exp'],
    });
    claims = payload;
  } catch (error) {
    throw new GoogleAuthError(reasonOfJoseError(error));
  }

  if (claims.nonce !== expect.nonce) throw new GoogleAuthError('nonce');
  if (claims.email_verified !== true) throw new GoogleAuthError('email_unverified');
  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  if (email === '') throw new GoogleAuthError('malformed');
  if (typeof claims.sub !== 'string' || claims.sub === '') throw new GoogleAuthError('sub');
  return {
    sub: claims.sub,
    email,
    name: typeof claims.name === 'string' ? claims.name : '',
  };
}
