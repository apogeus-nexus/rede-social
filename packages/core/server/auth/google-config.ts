import { env } from '../env';

/**
 * Phase 14 (D-1062, D-1066, GOOG-15, GOOG-16): the ONE resolved Google OpenID Connect configuration.
 *
 * Every reader (the start route, the callback, the id-token check) asks this file and nothing else, so
 * "which identity provider does this API trust" has a single answer. The stand-in provider used by the
 * end-to-end run swaps ALL four endpoints (authorize, token, keys, issuer) at once, so a half-real flow
 * (real authorize, fake token) can never occur. It is refused in production twice: at boot by
 * `assertProductionEnv`, and here at runtime, where `resolveGoogleOidcConfig` throws instead of returning.
 *
 * The three Google variables are API-and-worker only; nothing here is ever read by the web.
 */

/** The parameter type of every function here, so tests pass a plain object instead of `process.env`. */
export type GoogleEnvInput = {
  GOOGLE_CLIENT_ID?: string | undefined;
  GOOGLE_CLIENT_SECRET?: string | undefined;
  GOOGLE_REDIRECT_URI?: string | undefined;
  GOOGLE_OIDC_STUB_URL?: string | undefined;
  NODE_ENV?: string | undefined;
};

export const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
/** Google signs id tokens with either spelling of its issuer. */
export const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'] as const;

export type GoogleOidcConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  authorizeUrl: string;
  tokenUrl: string;
  jwksUri: string;
  issuers: readonly string[];
};

/** True when all three Google variables are set (the boot check guarantees "all or none"). */
export function googleConfigured(e: GoogleEnvInput = env): boolean {
  return !!(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET && e.GOOGLE_REDIRECT_URI);
}

/**
 * D-1055: whether a host offers the Google button. Only an `active` tenant of a configured API does: a
 * suspended, preparing, updating or unavailable tenant never starts a Google flow.
 */
export function googleEnabledFor(status: string, e: GoogleEnvInput = env): boolean {
  return status === 'active' && googleConfigured(e);
}

/** The endpoint set the flow uses: Google's, or (outside production only) the stand-in provider's. */
export function resolveGoogleOidcConfig(e: GoogleEnvInput = env): GoogleOidcConfig {
  if (!(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET && e.GOOGLE_REDIRECT_URI)) {
    throw new Error('Google login is not configured');
  }
  const base = {
    clientId: e.GOOGLE_CLIENT_ID,
    clientSecret: e.GOOGLE_CLIENT_SECRET,
    redirectUri: e.GOOGLE_REDIRECT_URI,
  };
  const stub = e.GOOGLE_OIDC_STUB_URL;
  if (stub) {
    if (e.NODE_ENV === 'production') {
      throw new Error('GOOGLE_OIDC_STUB_URL must not be set in production');
    }
    const root = stub.replace(/\/+$/, '');
    return {
      ...base,
      authorizeUrl: `${root}/authorize`,
      tokenUrl: `${root}/token`,
      jwksUri: `${root}/jwks`,
      issuers: [new URL(stub).origin],
    };
  }
  return {
    ...base,
    authorizeUrl: GOOGLE_AUTHORIZE_URL,
    tokenUrl: GOOGLE_TOKEN_URL,
    jwksUri: GOOGLE_JWKS_URL,
    issuers: GOOGLE_ISSUERS,
  };
}
