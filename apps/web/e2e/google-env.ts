/**
 * Phase 14, plan 08 (GOOG-15, D-1066): the stand-in Google provider the Playwright run starts, and the
 * environment the API server of that run receives so that it talks to the stand-in and not to Google.
 *
 * These are COPIES of the constants of the API package's fixture
 * (`apps/api/tests/fixtures/google-oidc-stub.ts`): the web package must not import API tests.
 * `scripts/google-e2e-env.test.ts` reads that fixture as text and fails the moment a value here differs,
 * so the two cannot drift apart.
 *
 * They exist ONLY for the Playwright run (`playwright.config.ts` is the one importer outside the spec). No
 * workflow, example environment file or deploy document carries them, a repository guard
 * (`scripts/check-workflows.sh`) refuses the stand-in switch there, and the API itself refuses it in
 * production at boot and at runtime. Nothing in a production build imports this file.
 *
 * The stand-in listens on the loopback address `127.0.0.1` (the fixture binds nowhere else), and the
 * issuer the API trusts is that origin, so the address below is the one the API must be given.
 */

export const GOOGLE_STUB_PORT = 8799;
export const GOOGLE_STUB_URL = `http://127.0.0.1:${GOOGLE_STUB_PORT}`;
export const GOOGLE_STUB_CLIENT_ID = 'stub-client-id.apps.stub.test';
export const GOOGLE_STUB_CLIENT_SECRET = 'stub-client-secret-not-a-real-secret';
export const GOOGLE_STUB_REDIRECT_URI = 'http://localhost:3000/auth/google/callback';

/** The four variables the API server of the e2e run is started with (Google is OFF without them). */
export const googleApiEnv = {
  GOOGLE_CLIENT_ID: GOOGLE_STUB_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: GOOGLE_STUB_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI: GOOGLE_STUB_REDIRECT_URI,
  GOOGLE_OIDC_STUB_URL: GOOGLE_STUB_URL,
} as const;
