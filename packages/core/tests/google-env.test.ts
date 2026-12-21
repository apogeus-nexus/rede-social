import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GOOGLE_AUTHORIZE_URL,
  GOOGLE_ISSUERS,
  GOOGLE_JWKS_URL,
  GOOGLE_TOKEN_URL,
  googleConfigured,
  googleEnabledFor,
  resolveGoogleOidcConfig,
} from '../server/auth/google-config';
import { assertProductionEnv } from '../server/env';

/**
 * Phase 14-01 (D-1062, D-1066, GOOG-01, GOOG-15, GOOG-16): the three Google variables are all-or-none in
 * every environment, the stand-in provider cannot reach production, and the by-host fact follows the
 * resolved configuration. Pure: plain objects stand in for the environment; one case loads `env.ts`.
 */

const KEY = Buffer.alloc(32, 7).toString('base64');

const ID = 'client-id.apps.googleusercontent.com';
const SECRET = 'client-secret-value';
const REDIRECT = 'https://api.example.com/v1/auth/google/callback';
const LOCAL_REDIRECT = 'http://localhost:3000/auth/google/callback';

const base = { NODE_ENV: 'development' };
const check = (overrides: Record<string, unknown>) =>
  assertProductionEnv({ ...base, ...overrides } as never);

/** Everything else production demands, so only the Google rules are under test there. */
const productionBase = {
  NODE_ENV: 'production',
  DOMAIN_PROVIDER: 'fake',
  AUTH_ALLOW_LIST: 'local',
  MAIL_TRANSPORT: 'local',
  VIDEO_PROVIDER: 'fake',
  PUSH_TRANSPORT: 'fake',
  PAYMENTS_PROVIDERS: 'kiwify',
  PAYMENTS_SECRET_KEY: KEY,
};
const checkProd = (overrides: Record<string, unknown>) =>
  assertProductionEnv({ ...productionBase, ...overrides } as never);

const trio = {
  GOOGLE_CLIENT_ID: ID,
  GOOGLE_CLIENT_SECRET: SECRET,
  GOOGLE_REDIRECT_URI: REDIRECT,
};

describe('assertProductionEnv: Google is all-or-none (GOOG-16)', () => {
  it('none set: Google is off and the API boots as before, in every environment', () => {
    expect(() => check({})).not.toThrow();
    expect(() => checkProd({})).not.toThrow();
  });

  it('only GOOGLE_CLIENT_ID set: refuses, naming the other two', () => {
    expect(() => check({ GOOGLE_CLIENT_ID: ID })).toThrow(
      /GOOGLE_CLIENT_SECRET \(required when any GOOGLE_\* variable is set\)[\s\S]*GOOGLE_REDIRECT_URI \(required when any GOOGLE_\* variable is set\)/,
    );
    expect(() => check({ GOOGLE_CLIENT_ID: ID })).not.toThrow(/GOOGLE_CLIENT_ID/);
  });

  it('only GOOGLE_CLIENT_SECRET set: refuses, naming the other two', () => {
    expect(() => check({ GOOGLE_CLIENT_SECRET: SECRET })).toThrow(
      /GOOGLE_CLIENT_ID[\s\S]*GOOGLE_REDIRECT_URI/,
    );
    expect(() => check({ GOOGLE_CLIENT_SECRET: SECRET })).not.toThrow(/GOOGLE_CLIENT_SECRET/);
  });

  it('only GOOGLE_REDIRECT_URI set: refuses, naming the other two', () => {
    expect(() => check({ GOOGLE_REDIRECT_URI: LOCAL_REDIRECT })).toThrow(
      /GOOGLE_CLIENT_ID[\s\S]*GOOGLE_CLIENT_SECRET/,
    );
    expect(() => check({ GOOGLE_REDIRECT_URI: LOCAL_REDIRECT })).not.toThrow(/GOOGLE_REDIRECT_URI/);
  });

  it('id and secret without the redirect address: refuses naming exactly GOOGLE_REDIRECT_URI', () => {
    expect(() => check({ GOOGLE_CLIENT_ID: ID, GOOGLE_CLIENT_SECRET: SECRET })).toThrow(
      /GOOGLE_REDIRECT_URI/,
    );
    expect(() => check({ GOOGLE_CLIENT_ID: ID, GOOGLE_CLIENT_SECRET: SECRET })).not.toThrow(
      /GOOGLE_CLIENT_(ID|SECRET) \(/,
    );
  });

  it('id and redirect without the secret: refuses naming exactly GOOGLE_CLIENT_SECRET', () => {
    expect(() => check({ GOOGLE_CLIENT_ID: ID, GOOGLE_REDIRECT_URI: LOCAL_REDIRECT })).toThrow(
      /GOOGLE_CLIENT_SECRET \(/,
    );
    expect(() => check({ GOOGLE_CLIENT_ID: ID, GOOGLE_REDIRECT_URI: LOCAL_REDIRECT })).not.toThrow(
      /GOOGLE_(CLIENT_ID|REDIRECT_URI) \(/,
    );
  });

  it('secret and redirect without the id: refuses naming exactly GOOGLE_CLIENT_ID', () => {
    expect(() =>
      check({ GOOGLE_CLIENT_SECRET: SECRET, GOOGLE_REDIRECT_URI: LOCAL_REDIRECT }),
    ).toThrow(/GOOGLE_CLIENT_ID \(/);
    expect(() =>
      check({ GOOGLE_CLIENT_SECRET: SECRET, GOOGLE_REDIRECT_URI: LOCAL_REDIRECT }),
    ).not.toThrow(/GOOGLE_(CLIENT_SECRET|REDIRECT_URI) \(/);
  });

  it('all three set boots outside production, with the local redirect address', () => {
    expect(() =>
      check({ ...trio, GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback' }),
    ).not.toThrow();
    expect(() => check(trio)).not.toThrow();
  });

  it('lists the missing keys in the fixed order whatever order the variables were set in', () => {
    const message = (overrides: Record<string, unknown>) => {
      try {
        check(overrides);
      } catch (error) {
        return (error as Error).message;
      }
      return '';
    };
    const a = message({ GOOGLE_REDIRECT_URI: LOCAL_REDIRECT });
    const b = message({ GOOGLE_REDIRECT_URI: LOCAL_REDIRECT, GOOGLE_CLIENT_ID: undefined });
    expect(a).toBe(b);
    expect(a.indexOf('GOOGLE_CLIENT_ID')).toBeGreaterThan(-1);
    expect(a.indexOf('GOOGLE_CLIENT_ID')).toBeLessThan(a.indexOf('GOOGLE_CLIENT_SECRET'));
    // the other single: the secret set, the two others missing, still ID then REDIRECT
    const c = message({ GOOGLE_CLIENT_SECRET: SECRET });
    expect(c.indexOf('GOOGLE_CLIENT_ID')).toBeLessThan(c.indexOf('GOOGLE_REDIRECT_URI'));
  });
});

describe('assertProductionEnv: a blank value counts as unset (GOOG-16, .env.example)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('loading env.ts with blank Google variables reads them as undefined and boots', async () => {
    vi.resetModules();
    vi.stubEnv('GOOGLE_CLIENT_ID', '');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    vi.stubEnv('GOOGLE_REDIRECT_URI', '');
    const loaded = await import('../server/env');
    expect(loaded.env.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(loaded.env.GOOGLE_CLIENT_SECRET).toBeUndefined();
    expect(loaded.env.GOOGLE_REDIRECT_URI).toBeUndefined();
    const config = await import('../server/auth/google-config');
    expect(config.googleConfigured()).toBe(false);
  });

  it('one blank next to two real values is still a half set and refuses boot on import', async () => {
    vi.resetModules();
    vi.stubEnv('GOOGLE_CLIENT_ID', ID);
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    vi.stubEnv('GOOGLE_REDIRECT_URI', LOCAL_REDIRECT);
    await expect(import('../server/env')).rejects.toThrow(/GOOGLE_CLIENT_SECRET/);
  });
});

describe('assertProductionEnv: the production shape (D-1062)', () => {
  it('accepts a complete https set with the platform keyring', () => {
    expect(() =>
      checkProd({ ...trio, PLATFORM_MASTER_KEYS: JSON.stringify({ 1: KEY }) }),
    ).not.toThrow();
  });

  it('refuses a plain-http redirect address in production, and accepts the local one outside it', () => {
    expect(() =>
      checkProd({
        ...trio,
        GOOGLE_REDIRECT_URI: LOCAL_REDIRECT,
        PLATFORM_MASTER_KEYS: JSON.stringify({ 1: KEY }),
      }),
    ).toThrow(/GOOGLE_REDIRECT_URI \(must use https in production\)/);
    expect(() => check({ ...trio, GOOGLE_REDIRECT_URI: LOCAL_REDIRECT })).not.toThrow();
  });

  it('refuses Google on without the platform keyring in production, and not outside it', () => {
    expect(() => checkProd(trio)).toThrow(
      /PLATFORM_MASTER_KEYS \(required when Google is on: it seals the sign-in state and ticket\)/,
    );
    expect(() => check(trio)).not.toThrow();
  });

  it('does not ask for the keyring when Google is off', () => {
    expect(() => checkProd({})).not.toThrow();
  });
});

describe('assertProductionEnv: the stand-in provider (D-1066, GOOG-15)', () => {
  const STUB = 'http://127.0.0.1:4010';

  it('refuses GOOGLE_OIDC_STUB_URL in production, even with the full set', () => {
    expect(() =>
      checkProd({
        ...trio,
        GOOGLE_OIDC_STUB_URL: STUB,
        PLATFORM_MASTER_KEYS: JSON.stringify({ 1: KEY }),
      }),
    ).toThrow(/GOOGLE_OIDC_STUB_URL \(must not be set in production\)/);
  });

  it('refuses the stand-in without the three Google variables, naming them', () => {
    expect(() => check({ GOOGLE_OIDC_STUB_URL: STUB })).toThrow(
      /GOOGLE_CLIENT_ID[\s\S]*GOOGLE_CLIENT_SECRET[\s\S]*GOOGLE_REDIRECT_URI/,
    );
  });

  it('accepts the stand-in with the full set outside production', () => {
    expect(() => check({ ...trio, GOOGLE_OIDC_STUB_URL: STUB })).not.toThrow();
  });
});

describe('googleConfigured / googleEnabledFor (D-1055, GOOG-01)', () => {
  it('is configured only with all three values', () => {
    expect(googleConfigured({})).toBe(false);
    expect(googleConfigured({ GOOGLE_CLIENT_ID: ID })).toBe(false);
    expect(googleConfigured({ GOOGLE_CLIENT_ID: ID, GOOGLE_CLIENT_SECRET: SECRET })).toBe(false);
    expect(googleConfigured(trio)).toBe(true);
  });

  it('is enabled for an active host only, over each of the five host statuses', () => {
    for (const status of ['suspended', 'preparing', 'updating', 'unavailable']) {
      expect(googleEnabledFor(status, trio)).toBe(false);
    }
    expect(googleEnabledFor('active', trio)).toBe(true);
  });

  it('is never enabled while Google is off, whatever the status', () => {
    for (const status of ['active', 'suspended', 'preparing', 'updating', 'unavailable']) {
      expect(googleEnabledFor(status, {})).toBe(false);
    }
  });
});

describe('resolveGoogleOidcConfig (D-1066)', () => {
  it('throws when Google is not configured', () => {
    expect(() => resolveGoogleOidcConfig({})).toThrow(/not configured/);
  });

  it('answers the four real Google endpoints and the two issuer spellings', () => {
    const config = resolveGoogleOidcConfig(trio);
    expect(config).toEqual({
      clientId: ID,
      clientSecret: SECRET,
      redirectUri: REDIRECT,
      authorizeUrl: GOOGLE_AUTHORIZE_URL,
      tokenUrl: GOOGLE_TOKEN_URL,
      jwksUri: GOOGLE_JWKS_URL,
      issuers: GOOGLE_ISSUERS,
    });
    expect(GOOGLE_ISSUERS).toEqual(['https://accounts.google.com', 'accounts.google.com']);
  });

  it('swaps all four endpoints at once for the stand-in outside production', () => {
    const config = resolveGoogleOidcConfig({
      ...trio,
      NODE_ENV: 'test',
      GOOGLE_OIDC_STUB_URL: 'http://127.0.0.1:4010/',
    });
    expect(config.authorizeUrl).toBe('http://127.0.0.1:4010/authorize');
    expect(config.tokenUrl).toBe('http://127.0.0.1:4010/token');
    expect(config.jwksUri).toBe('http://127.0.0.1:4010/jwks');
    expect(config.issuers).toEqual(['http://127.0.0.1:4010']);
    expect(config.clientId).toBe(ID);
  });

  it('throws instead of returning the stand-in in production (the second, runtime refusal)', () => {
    expect(() =>
      resolveGoogleOidcConfig({
        ...trio,
        NODE_ENV: 'production',
        GOOGLE_OIDC_STUB_URL: 'http://127.0.0.1:4010',
      }),
    ).toThrow(/must not be set in production/);
  });
});
