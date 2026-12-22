import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  GOOGLE_STUB_CLIENT_ID,
  GOOGLE_STUB_CLIENT_SECRET,
  GOOGLE_STUB_PORT,
  GOOGLE_STUB_REDIRECT_URI,
  GOOGLE_STUB_URL,
  googleApiEnv,
} from '../e2e/google-env';

/**
 * Phase 14, plan 08 (GOOG-15, D-1066): the Playwright run starts the stand-in provider and tells the
 * API about it with the constants of `e2e/google-env.ts`. That file is a COPY of the constants of the
 * API package's fixture (the web package must not import API tests), so this test reads the fixture
 * source as text and fails the moment a copied value differs. It also pins that the STAND-IN (its switch
 * and its values) exists only in the e2e harness, never in a workflow. The three real names
 * (`GOOGLE_CLIENT_ID`, `GOOGLE_REDIRECT_URI`, `GOOGLE_CLIENT_SECRET`) do sit on the production API step since
 * plan 14-09 (D-1062), so only the switch and the stand-in's own values are forbidden there.
 */

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..');
const fixture = readFileSync(
  join(repoRoot, 'apps', 'api', 'tests', 'fixtures', 'google-oidc-stub.ts'),
  'utf8',
);

/** The string or number a top-level `export const NAME = ...;` of the fixture holds. */
function fixtureConstant(name: string): string {
  const match = new RegExp(`export const ${name} = ('([^']*)'|(\\d+));`).exec(fixture);
  if (!match) throw new Error(`the fixture no longer exports ${name} as a plain literal`);
  return match[2] ?? match[3] ?? '';
}

describe('google e2e constants equal the stand-in fixture', () => {
  it('copies the client id, the secret, the return address and the port', () => {
    expect(GOOGLE_STUB_CLIENT_ID).toBe(fixtureConstant('STUB_CLIENT_ID'));
    expect(GOOGLE_STUB_CLIENT_SECRET).toBe(fixtureConstant('STUB_CLIENT_SECRET'));
    expect(GOOGLE_STUB_REDIRECT_URI).toBe(fixtureConstant('STUB_REDIRECT_URI'));
    expect(String(GOOGLE_STUB_PORT)).toBe(fixtureConstant('STUB_PORT'));
  });

  it('points the API at the stand-in on that port, on the loopback address the fixture binds', () => {
    expect(GOOGLE_STUB_URL).toBe(`http://127.0.0.1:${fixtureConstant('STUB_PORT')}`);
    expect(fixture).toContain("listen(options.port ?? 0, '127.0.0.1'");
  });

  it('hands the API exactly the four variables, with the same values', () => {
    expect(Object.keys(googleApiEnv).sort()).toEqual([
      'GOOGLE_CLIENT_ID',
      'GOOGLE_CLIENT_SECRET',
      'GOOGLE_OIDC_STUB_URL',
      'GOOGLE_REDIRECT_URI',
    ]);
    expect(googleApiEnv.GOOGLE_CLIENT_ID).toBe(GOOGLE_STUB_CLIENT_ID);
    expect(googleApiEnv.GOOGLE_CLIENT_SECRET).toBe(GOOGLE_STUB_CLIENT_SECRET);
    expect(googleApiEnv.GOOGLE_REDIRECT_URI).toBe(GOOGLE_STUB_REDIRECT_URI);
    expect(googleApiEnv.GOOGLE_OIDC_STUB_URL).toBe(GOOGLE_STUB_URL);
  });
});

describe('the stand-in exists only in the e2e harness', () => {
  it('names neither the stand-in switch nor any of the stand-in values in a workflow file', () => {
    const dir = join(repoRoot, '.github', 'workflows');
    const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
    expect(files.length).toBeGreaterThan(0);
    const standInValues = [
      GOOGLE_STUB_CLIENT_ID,
      GOOGLE_STUB_CLIENT_SECRET,
      GOOGLE_STUB_REDIRECT_URI,
      GOOGLE_STUB_URL,
    ];
    for (const file of files) {
      const text = readFileSync(join(dir, file), 'utf8');
      expect(text.includes('GOOGLE_OIDC_STUB_URL'), `${file} names the stand-in switch`).toBe(
        false,
      );
      for (const value of standInValues) {
        expect(text.includes(value), `${file} holds the stand-in value ${value}`).toBe(false);
      }
    }
  });

  it('is started by the Playwright config and nowhere else in the web package config', () => {
    const config = readFileSync(join(here, '..', 'playwright.config.ts'), 'utf8');
    expect(config).toContain("from './e2e/google-env'");
    expect(config).toContain('google:stub');
    expect(config).toContain('googleApiEnv');
  });
});
