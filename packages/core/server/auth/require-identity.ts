import { createMiddleware } from 'hono/factory';
import { ApiError } from '../http/api-error';
import type { AppEnv } from './context';
import {
  assertBearerPresent,
  resolveRequestHost,
  verificationProjectOf,
  verifyBearer,
} from './require-auth';

/**
 * The identity lane (08.1, D-305): a verified Bearer and the resolved host, and NOTHING about a
 * membership. Mounted on `/v1/join/*` and nowhere else — the only routes a session with no
 * membership on the host may reach, because joining is how that membership comes to exist. The lane
 * stays after Phase 14 (D-1068): a person who signs in with Google is created in the tenant's own
 * project (D-1067) and reaches "Participar" through it.
 *
 * It sets `c.var.identity` and never sets `ctx`, so no tenant-lane handler (which reads `ctx`) can run
 * behind it, and it never opens a tenant-lane transaction. Writes behind it go through the admin lane
 * with explicit guards (`packages/core/server/tenancy/join.ts`). A forged `x-tenant-host` from a direct
 * API caller can only name which community the call is about, never grant one: the join refuses
 * blocked, removed and platform identities and requires both consents (T-08.1-07).
 *
 * The bearer is verified against the project the HOST selects (`verificationProjectOf`, as `requireAuth`
 * does, D-538), never the project a token names for itself: a session signed by a tenant's own project is
 * accepted only for that tenant's host, and a session of any other project is a 401 (T-14-13). Order: bearer
 * present, then the host, then the host status, then verification, then the identity. A tenant that is
 * `preparing`, `unavailable` or `updating` answers the same 503 codes `requireAuth` does before any key
 * lookup, because a project still coming up has no keys to verify against. A `suspended` tenant passes on
 * purpose: `joinState` answers it as the fact `suspended` and `joinTenant` answers 403 `TENANT_SUSPENDED`
 * with the tenant name, so the lane does not pre-empt those answers.
 */
export const requireIdentity = createMiddleware<AppEnv>(async (c, next) => {
  assertBearerPresent(c);
  const { host, hostTenant } = await resolveRequestHost(c);
  if (hostTenant.kind === 'tenant') {
    // The three project-held codes, copied from `requireAuth` on purpose (not a shared helper): that lane
    // is the hot, heavily tested path and the two lanes' refusal codes should not be coupled.
    switch (hostTenant.status) {
      case 'preparing':
        throw new ApiError(503, 'TENANT_PREPARING');
      case 'unavailable':
        throw new ApiError(503, 'TENANT_UNAVAILABLE');
      case 'updating':
        throw new ApiError(503, 'TENANT_UPDATING');
      default:
        break;
    }
  }
  const payload = await verifyBearer(c, verificationProjectOf(hostTenant));
  c.set('identity', {
    userId: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    host,
    hostTenant,
  });
  const log = c.get('logger');
  if (log) c.set('logger', log.child({ userId: payload.sub }));
  await next();
});
