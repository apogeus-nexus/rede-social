import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { app } from '../../src/app';

/**
 * Phase 14 (D-1068, GOOG-18, T-14-17): the identity lane stays after plan 09.2-26. A person who signs in
 * with Google is created in the tenant's own project (D-1067) and, when not yet a member, reaches
 * "Participar" through `GET /v1/join/state` and `POST /v1/join`. This standing test has no database and
 * fails, saying why, if a later removal takes the lane away. Plan: `.planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-02-PLAN.md`.
 */
const WHY =
  'Phase 14 (D-1068, GOOG-18): the identity lane must stay, because a Google newcomer reaches Participar through it. See .planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-02-PLAN.md before removing it.';

const fromRepo = (path: string) => new URL(`../../../../${path}`, import.meta.url);
const read = (path: string) => readFileSync(fileURLToPath(fromRepo(path)), 'utf8');

const KEPT = [
  'apps/api/src/routes/join.ts',
  'packages/core/server/tenancy/join.ts',
  'packages/core/server/auth/require-identity.ts',
];

describe('the identity lane is kept (Phase 14, D-1068)', () => {
  it.each(KEPT)('1. %s still exists', (path) => {
    expect(existsSync(fileURLToPath(fromRepo(path))), `${path} is gone. ${WHY}`).toBe(true);
  });

  it('2. GET /v1/join/state and POST /v1/join are still mounted', () => {
    const mounted = app.routes.map((route) => `${route.method} ${route.path}`);
    expect(mounted, `GET /v1/join/state is not mounted. ${WHY}`).toContain('GET /v1/join/state');
    expect(mounted, `POST /v1/join is not mounted. ${WHY}`).toContain('POST /v1/join');
  });

  it('3. the lane verifies the bearer against the host project (verificationProjectOf)', () => {
    expect(
      read('packages/core/server/auth/require-identity.ts'),
      `require-identity.ts no longer chooses its project through verificationProjectOf, so a session of a tenant's own project would be refused. ${WHY}`,
    ).toContain('verificationProjectOf');
  });

  it.each(['apps/api/src/routes/join.ts', 'packages/core/server/tenancy/join.ts'])(
    '4. %s reads no password probe (plan 09.2-26 drops that fact)',
    (path) => {
      expect(
        read(path),
        `${path} calls identityHasPassword, which plan 09.2-26 drops from the database. ${WHY}`,
      ).not.toContain('identityHasPassword');
    },
  );
});
