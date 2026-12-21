import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../server/auth/context';
import { errorEnvelope } from '../server/http/api-error';

/**
 * Phase 14 (D-1068, GOOG-10, T-14-13): the identity lane (`requireIdentity`, mounted on `/v1/join/*`)
 * verifies the bearer against the project the REQUEST HOST selects, exactly as `requireAuth` does, so a
 * session minted by a tenant's own Supabase project (Google login creates the person there, D-1067) can
 * reach `GET /v1/join/state` and `POST /v1/join`. Proven without a database: the key set, the verifier and
 * the host resolver are replaced at the module boundary, so what is under test is the project chosen, the
 * ORDER (bearer present, host, host status, verification, identity) and the failure codes.
 * `vi.mock` is top level (Vitest 5).
 */
const CENTRAL = 'http://127.0.0.1:54321';
const TENANT_API = 'https://tenant-project.supabase.example';

type Resolution =
  | {
      kind: 'tenant';
      tenantId: string;
      status: 'active' | 'suspended' | 'preparing' | 'unavailable' | 'updating';
      displayName: string;
      apiUrl: string;
    }
  | { kind: 'unknown' };

const state = vi.hoisted(() => ({
  resolution: { kind: 'unknown' } as Resolution,
  rejectToken: false,
  jwksFor: vi.fn(),
  issuerFor: vi.fn(),
  jwtVerify: vi.fn(),
  resolveTenantHost: vi.fn(),
}));

vi.mock('jose', () => ({
  jwtVerify: async (...args: unknown[]) => {
    state.jwtVerify(...args);
    if (state.rejectToken) throw new Error('signature verification failed');
    return { payload: { sub: 'user-1', email: 'a@b.test' } };
  },
  createRemoteJWKSet: () => ({}),
}));
vi.mock('../server/auth/jwks', () => ({
  JWKS: {},
  JWT_ISSUER: 'issuer',
  jwksFor: (apiUrl: string) => {
    state.jwksFor(apiUrl);
    return {};
  },
  issuerFor: (apiUrl: string) => {
    state.issuerFor(apiUrl);
    return `${apiUrl}/auth/v1`;
  },
}));
vi.mock('../server/tenancy/tenant-host', () => ({
  resolveTenantHost: async (host: string) => {
    state.resolveTenantHost(host);
    return state.resolution;
  },
}));
vi.mock('../server/env', async (importOriginal) => {
  const original = await importOriginal<typeof import('../server/env')>();
  return { ...original, env: { ...original.env, SUPABASE_URL: CENTRAL } };
});

const { requireIdentity } = await import('../server/auth/require-identity');

function app() {
  const hono = new Hono<AppEnv>({ strict: false });
  hono.use('*', async (c, next) => {
    c.set('requestId', 'req-1');
    await next();
  });
  hono.onError((err, c) => {
    const { body, status } = errorEnvelope(err, 'req-1');
    return c.json(body, status);
  });
  hono.use('*', requireIdentity);
  hono.get('/v1/join/state', (c) =>
    c.json({
      identity: c.get('identity'),
      ctxUndefined: (c as unknown as { get(k: string): unknown }).get('ctx') === undefined,
    }),
  );
  return hono;
}

const call = (headers: Record<string, string>) => app().request('/v1/join/state', { headers });
const withBearer = (host?: string): Record<string, string> => ({
  authorization: 'Bearer token',
  ...(host ? { 'x-tenant-host': host } : {}),
});
const tenant = (
  status: Extract<Resolution, { kind: 'tenant' }>['status'] = 'active',
): Resolution => ({
  kind: 'tenant',
  tenantId: 'tenant-1',
  status,
  displayName: 'Rede Lab',
  apiUrl: TENANT_API,
});
const errorCode = async (res: Response) =>
  ((await res.json()) as { error?: { code: string } }).error?.code;

beforeEach(() => {
  state.resolution = { kind: 'unknown' };
  state.rejectToken = false;
  state.jwksFor.mockClear();
  state.issuerFor.mockClear();
  state.jwtVerify.mockClear();
  state.resolveTenantHost.mockClear();
});

describe('requireIdentity - the project is chosen from the host (D-1068)', () => {
  it('1. a registered tenant host verifies against that tenant project and sets the identity', async () => {
    state.resolution = tenant();
    const res = await call(withBearer('lab.test'));
    expect(res.status).toBe(200);
    expect(state.jwksFor).toHaveBeenCalledWith(TENANT_API);
    expect(state.issuerFor).toHaveBeenCalledWith(TENANT_API);
    expect(state.jwksFor).not.toHaveBeenCalledWith(CENTRAL);
    const body = (await res.json()) as {
      identity: { userId: string; email: string | null; hostTenant: { kind: string } };
    };
    expect(body.identity.userId).toBe('user-1');
    expect(body.identity.email).toBe('a@b.test');
    expect(body.identity.hostTenant.kind).toBe('tenant');
  });

  it.each([
    ['no x-tenant-host', undefined, { kind: 'unknown' } as Resolution],
    ['an unknown host', 'nobody.test', { kind: 'unknown' } as Resolution],
    ['the platform host', 'app.platform.test', { kind: 'unknown' } as Resolution],
  ])('2. %s verifies against the central project', async (_label, host, resolution) => {
    state.resolution = resolution;
    const res = await call(withBearer(host));
    expect(res.status).toBe(200);
    expect(state.jwksFor).toHaveBeenCalledWith(CENTRAL);
    expect(state.issuerFor).toHaveBeenCalledWith(CENTRAL);
    expect(state.jwksFor).not.toHaveBeenCalledWith(TENANT_API);
  });
});

describe('requireIdentity - order and failure codes (GOOG-10)', () => {
  it('3. no Authorization header is 401 UNAUTHENTICATED before any host lookup or key lookup', async () => {
    state.resolution = tenant();
    const res = await call({ 'x-tenant-host': 'lab.test' });
    expect(res.status).toBe(401);
    expect(await errorCode(res)).toBe('UNAUTHENTICATED');
    expect(state.resolveTenantHost).not.toHaveBeenCalled();
    expect(state.jwksFor).not.toHaveBeenCalled();
  });

  it('4. a token the key set rejects is 401 INVALID_TOKEN and the handler never ran', async () => {
    state.resolution = tenant();
    state.rejectToken = true;
    const res = await call(withBearer('lab.test'));
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error?: { code: string }; identity?: unknown };
    expect(body.error?.code).toBe('INVALID_TOKEN');
    expect(body.identity).toBeUndefined();
  });

  it.each([
    ['preparing', 'TENANT_PREPARING'],
    ['unavailable', 'TENANT_UNAVAILABLE'],
    ['updating', 'TENANT_UPDATING'],
  ] as const)('5. a %s tenant is 503 %s before any key lookup', async (status, code) => {
    state.resolution = tenant(status);
    const res = await call(withBearer('lab.test'));
    expect(res.status).toBe(503);
    expect(await errorCode(res)).toBe(code);
    expect(state.jwksFor).not.toHaveBeenCalled();
    expect(state.jwtVerify).not.toHaveBeenCalled();
  });

  it('6. a suspended tenant is NOT refused here: the identity is set and the join answers it', async () => {
    state.resolution = tenant('suspended');
    const res = await call(withBearer('lab.test'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { identity: { userId: string } };
    expect(body.identity.userId).toBe('user-1');
    expect(state.jwksFor).toHaveBeenCalledWith(TENANT_API);
  });
});

describe('requireIdentity - it stays an identity lane (D-305, GOOG-14)', () => {
  it('7. the handler sees ctx undefined: the lane never selects a membership', async () => {
    state.resolution = tenant();
    const res = await call(withBearer('lab.test'));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { ctxUndefined: boolean }).ctxUndefined).toBe(true);
  });
});
