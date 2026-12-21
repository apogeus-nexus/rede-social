import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Phase 14 (D-1056, D-1068, GOOG-18, T-14-17): the "Participar" screen stays after plan 09.2-27. A person
 * who signs in with Google and has no membership on the host is sent to `/participar` by the
 * `TENANT_HOST_MISMATCH` mapping of `bootstrapRedirectPath`; the screen reads the join contract and the
 * `join` and `signup` catalogs and calls `GET /v1/join/state` and `POST /v1/join` through `apiFetch`.
 * Only file reads, resolved from this file's own URL, so a deleted file fails the named test with the
 * reason instead of failing collection. The Phase 14 plan that explains this:
 * `.planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-02-PLAN.md`.
 */
const WHY =
  'Phase 14 (D-1056, D-1068, GOOG-18): a Google newcomer lands on this screen after the round trip. See .planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-02-PLAN.md before removing it.';

const pathOf = (relative: string) => fileURLToPath(new URL(`../${relative}`, import.meta.url));
const read = (relative: string) => readFileSync(pathOf(relative), 'utf8');

const KEPT_FILES = [
  'app/(auth)/participar/page.tsx',
  'app/(auth)/participar/actions.ts',
  'app/(auth)/AccessNotice.tsx',
  'lib/bootstrap.ts',
  'lib/api.ts',
  'messages/pt-BR/join.json',
  'messages/pt-BR/signup.json',
];

const JOIN_KEYS = [
  'title',
  'subtitle',
  'name',
  'nameHint',
  'submit',
  'pending',
  'decline',
  'accessRequired.retry',
  'refused.title',
  'refused.body',
  'refused.cta',
  'errors.validation',
  'errors.consents',
  'errors.staleConsent',
  'errors.generic',
  'fieldErrors.name',
];

const SIGNUP_KEYS = [
  'acceptRules',
  'acceptTerms',
  'viewRules',
  'rulesSheetTitle',
  'closeRules',
  'termsLink',
  'privacyLink',
  'notAllowed',
  'accessSubscribe',
  'accessNewTab',
];

/** Every catalog file wraps its keys in one root object named like the file; keys are read below it. */
function catalogRoot(file: string, root: string): Record<string, unknown> {
  const parsed = JSON.parse(read(file)) as Record<string, unknown>;
  const inner = parsed[root];
  expect(
    inner !== null && typeof inner === 'object' && !Array.isArray(inner),
    `${file} has no root object named '${root}'. ${WHY}`,
  ).toBe(true);
  return inner as Record<string, unknown>;
}

function valueAt(object: Record<string, unknown>, dotted: string): unknown {
  let cursor: unknown = object;
  for (const key of dotted.split('.')) {
    if (cursor === null || typeof cursor !== 'object') return undefined;
    cursor = (cursor as Record<string, unknown>)[key];
  }
  return cursor;
}

describe('the Participar surfaces are kept (Phase 14, D-1056, D-1068)', () => {
  it.each(KEPT_FILES)('1. %s still exists', (file) => {
    expect(existsSync(pathOf(file)), `${file} is gone. ${WHY}`).toBe(true);
  });

  it('2. the page reads the join state and the join contract subpath', () => {
    const page = read('app/(auth)/participar/page.tsx');
    expect(page, `the page no longer calls GET /v1/join/state. ${WHY}`).toContain('/v1/join/state');
    expect(page, `the page no longer reads @rede-social/contracts/join. ${WHY}`).toContain(
      '@rede-social/contracts/join',
    );
  });

  it('3. the actions post the join through apiFetch and keep the decline action', () => {
    const actions = read('app/(auth)/participar/actions.ts');
    expect(actions, `the actions no longer call apiFetch for POST /v1/join. ${WHY}`).toMatch(
      /apiFetch\(\s*'\/v1\/join'/,
    );
    expect(actions, `the actions no longer validate with joinFormSchema. ${WHY}`).toContain(
      'joinFormSchema',
    );
    expect(actions, `declineJoin is no longer exported. ${WHY}`).toMatch(
      /export\s+async\s+function\s+declineJoin/,
    );
  });

  it('4. bootstrapRedirectPath still maps TENANT_HOST_MISMATCH to /participar', () => {
    expect(
      read('lib/bootstrap.ts'),
      `TENANT_HOST_MISMATCH no longer returns /participar in bootstrapRedirectPath. ${WHY}`,
    ).toMatch(/case\s+'TENANT_HOST_MISMATCH'\s*:\s*return\s+'\/participar'/);
  });

  it('5. apiFetch is still exported', () => {
    expect(
      read('lib/api.ts'),
      `lib/api.ts no longer exports apiFetch, which the Participar page and actions call. ${WHY}`,
    ).toMatch(/export\s+async\s+function\s+apiFetch\b/);
  });

  it.each(JOIN_KEYS)('6. the join catalog keeps join.%s', (key) => {
    const root = catalogRoot('messages/pt-BR/join.json', 'join');
    const value = valueAt(root, key);
    expect(
      typeof value === 'string' && value.length > 0,
      `messages/pt-BR/join.json lost join.${key}. ${WHY}`,
    ).toBe(true);
  });

  it.each(SIGNUP_KEYS)('7. the signup catalog keeps signup.%s', (key) => {
    const root = catalogRoot('messages/pt-BR/signup.json', 'signup');
    const value = valueAt(root, key);
    expect(
      typeof value === 'string' && value.length > 0,
      `messages/pt-BR/signup.json lost signup.${key}. ${WHY}`,
    ).toBe(true);
  });
});
