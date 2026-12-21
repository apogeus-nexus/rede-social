import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Phase 14 (D-1056, D-1068, GOOG-18, T-14-17): the join contract and its `./join` subpath stay after
 * plan 09.2-27. The kept identity lane (`GET /v1/join/state`, `POST /v1/join`) and the `/participar`
 * screen read its state, body, form and response schemas, and a Google newcomer is sent to that screen.
 * Plan: `.planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-02-PLAN.md`.
 */
const WHY =
  'Phase 14 (D-1056, D-1068, GOOG-18): the join contract must stay, because a Google newcomer joins through /participar. See .planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-02-PLAN.md before removing it.';

const pathOf = (relative: string) => fileURLToPath(new URL(`../${relative}`, import.meta.url));

describe('the join contract is kept (Phase 14, D-1056, D-1068)', () => {
  it('1. src/join.ts still exists', () => {
    expect(existsSync(pathOf('src/join.ts')), `src/join.ts is gone. ${WHY}`).toBe(true);
  });

  it('2. package.json still maps the ./join subpath to ./src/join.ts', () => {
    const pkg = JSON.parse(readFileSync(pathOf('package.json'), 'utf8')) as {
      exports?: Record<string, unknown>;
    };
    expect(pkg.exports?.['./join'], `the ./join subpath is gone from exports. ${WHY}`).toBe(
      './src/join.ts',
    );
  });

  it('3. the state, body, form and response schemas still behave', async () => {
    // A dynamic import inside the test body: a deleted file fails THIS test, with the reason, and not collection.
    const join = await import('../src/join').catch((error: unknown) => {
      throw new Error(`../src/join cannot be imported (${String(error)}). ${WHY}`);
    });

    for (const state of ['joinable', 'member', 'access_required', 'platform_admin']) {
      expect(join.JOIN_STATES, `JOIN_STATES lost '${state}'. ${WHY}`).toContain(state);
    }
    expect(
      join.joinStateSchema?.safeParse({ state: 'joinable' }).success,
      `joinStateSchema no longer parses a bare joinable state. ${WHY}`,
    ).toBe(true);

    const consents = { tenantRulesVersion: 1, platformTermsVersion: 1 };
    expect(
      join.joinFormSchema?.safeParse({
        name: 'Maria Souza',
        consents,
        acceptRules: true,
        acceptTerms: true,
      }).success,
      `joinFormSchema no longer accepts a body with both consent boxes ticked. ${WHY}`,
    ).toBe(true);
    expect(
      join.joinFormSchema?.safeParse({
        name: 'Maria Souza',
        consents,
        acceptRules: false,
        acceptTerms: true,
      }).success,
      `joinFormSchema no longer refuses a body with the rules box unticked. ${WHY}`,
    ).toBe(false);

    const body = join.joinBodySchema?.parse({ name: '  Maria Souza  ', consents });
    expect(body?.name, `joinBodySchema no longer trims the name. ${WHY}`).toBe('Maria Souza');

    expect(
      join.joinResponseSchema?.safeParse({ outcome: 'joined', tenantSlug: 'rede-lab' }).success,
      `joinResponseSchema no longer parses a joined outcome with a slug. ${WHY}`,
    ).toBe(true);
  });
});
