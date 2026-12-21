import type { GoogleOidcConfig } from './google-config';

/**
 * INERT PLACEHOLDER (plan 14-03, TDD RED commit). Every export exists so the tests can load the module and
 * fail on their ASSERTIONS; none of it does real work. The next commit replaces this whole file with the
 * real client. Nothing imports this module yet.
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

export class GoogleAuthError extends Error {
  readonly reason: GoogleAuthReason;
  constructor(reason: GoogleAuthReason) {
    super('inert');
    this.reason = reason;
  }
}

export type GoogleIdentity = { sub: string; email: string; name: string };

export const newPkce = (): { verifier: string; challenge: string } => ({
  verifier: '',
  challenge: '',
});

export const newNonce = (): string => '';

export const buildAuthorizeUrl = (
  _cfg: GoogleOidcConfig,
  _p: { state: string; nonce: string; codeChallenge: string },
): string => '';

export async function exchangeCode(
  _cfg: GoogleOidcConfig,
  _p: { code: string; codeVerifier: string },
  _options: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<string> {
  return '';
}

export async function verifyGoogleIdToken(
  _idToken: string,
  _expect: {
    nonce: string;
    clientId: string;
    issuers: readonly string[];
    jwksUri: string;
    keys?: unknown;
  },
): Promise<GoogleIdentity> {
  return { sub: '', email: '', name: '' };
}
