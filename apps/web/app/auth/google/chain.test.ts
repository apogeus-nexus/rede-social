import { createHash } from 'node:crypto';
import { TENANT_HOST_HEADER } from '@rede-social/contracts';
import {
  googleCallbackBodySchema,
  googleRedeemBodySchema,
  googleStartBodySchema,
} from '@rede-social/contracts/google';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The web half of the Google round trip (plan 14-07, D-1064, D-1067): start on the tenant host,
 * return through the platform host, conclude on the tenant host, run in order against a STAND-IN of
 * the three API routes. The stand-in validates every body with the shared contract and keeps its own
 * tables (state to bind hash, ticket to the same), computing the hash with an independent
 * `node:crypto` call. It tests the web side against the contract, not the API: plan 06 and plan 08
 * prove the real routes.
 */

const HOST = 'rede-demo.localhost';
const TOKEN_HASH = 'HASHED-ONE-TIME-TOKEN-0123456789';

const state = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  setCalls: [] as { name: string; value: string; options: Record<string, unknown> }[],
  verifyOtp: vi.fn(),
  createClient: vi.fn(),
  shell: {
    mode: 'tenant',
    host: 'rede-demo.localhost',
    slug: 'rede-demo',
    displayName: 'Rede Demo',
  } as
    | { mode: 'tenant'; host: string; slug: string; displayName: string }
    | { mode: 'platform'; host: string }
    | { mode: 'generic'; host: string },
}));

vi.mock('@/lib/env', () => ({ env: { API_URL: 'http://api.test' } }));
vi.mock('@/lib/tenant-host', () => ({
  getHostTenant: async () => state.shell,
  // The callback guard asks the public by-host lookup whether the address is a tenant host.
  resolveHostTenant: async (raw: string) => ({ mode: 'tenant', host: raw.split(':')[0] }),
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    state.createClient();
    return { auth: { verifyOtp: state.verifyOtp } };
  },
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = state.jar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string, options: Record<string, unknown> = {}) => {
      state.setCalls.push({ name, value, options });
      if (value === '' || options.maxAge === 0) state.jar.delete(name);
      else state.jar.set(name, value);
    },
    delete: (name: string) => {
      state.setCalls.push({ name, value: '', options: { deleted: true } });
      state.jar.delete(name);
    },
  }),
}));

import { GET as callbackGet } from './callback/route';
import { GET as concluirGet } from './concluir/route';
import { GET as startGet } from './route';

// ── the stand-in of the three API routes ─────────────────────────────────────────────────────
const standIn = {
  states: new Map<string, { bindHash: string; host: string; origem: string }>(),
  tickets: new Map<string, { bindHash: string; host: string; origem: string }>(),
  calls: [] as { path: string; body: unknown; headers: Headers }[],
  counter: 0,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function standInFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = new URL(
    typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
  );
  const body = JSON.parse(String(init?.body ?? '{}'));
  const headers = new Headers(init?.headers);
  standIn.calls.push({ path: url.pathname, body, headers });
  if (url.pathname === '/v1/public/auth/google/start') {
    const parsed = googleStartBodySchema.parse(body);
    const id = `state-${++standIn.counter}`;
    standIn.states.set(id, { bindHash: parsed.bindHash, host: parsed.host, origem: parsed.origem });
    return json({ url: `https://accounts.google.test/o/oauth2/v2/auth?state=${id}` });
  }
  if (url.pathname === '/v1/public/auth/google/callback') {
    const parsed = googleCallbackBodySchema.parse(body);
    const found = parsed.state ? standIn.states.get(parsed.state) : undefined;
    if (!found || !parsed.code) return json({ redirectTo: null });
    const ticket = `ticket-${++standIn.counter}`;
    standIn.tickets.set(ticket, found);
    return json({ redirectTo: `https://${found.host}/auth/google/concluir?ticket=${ticket}` });
  }
  if (url.pathname === '/v1/public/auth/google/redeem') {
    const parsed = googleRedeemBodySchema.parse(body);
    const found = standIn.tickets.get(parsed.ticket);
    const bindHash = createHash('sha256').update(parsed.bind).digest('base64url');
    if (!found || found.host !== headers.get(TENANT_HOST_HEADER) || found.bindHash !== bindHash) {
      return json({ outcome: 'refused' });
    }
    standIn.tickets.delete(parsed.ticket);
    return json({ outcome: 'ok', tokenHash: TOKEN_HASH, origem: found.origem });
  }
  return json({}, 404);
}

function req(path: string, host = HOST): NextRequest {
  return new NextRequest(`http://${host}:3000${path}`);
}

beforeEach(() => {
  state.jar.clear();
  state.setCalls.length = 0;
  state.verifyOtp.mockReset();
  state.verifyOtp.mockResolvedValue({ error: null });
  state.createClient.mockReset();
  state.shell = { mode: 'tenant', host: HOST, slug: 'rede-demo', displayName: 'Rede Demo' };
  standIn.states.clear();
  standIn.tickets.clear();
  standIn.calls.length = 0;
  standIn.counter = 0;
  vi.stubGlobal('fetch', vi.fn(standInFetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Runs the start and returns the Google address and the bind the browser now holds. */
async function start(origem = 'entrar'): Promise<{ location: string; bind: string }> {
  const res = await startGet(req(`/auth/google?origem=${origem}`));
  expect(res.status).toBe(303);
  return { location: res.headers.get('location') ?? '', bind: state.jar.get('google_bind') ?? '' };
}

describe('Google web chain (tracer)', () => {
  it('start: sets the bind cookie, sends only its hash and 303s to the address the API returned', async () => {
    const res = await startGet(req('/auth/google?origem=entrar'));
    expect(res.status).toBe(303);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('location')).toBe(
      'https://accounts.google.test/o/oauth2/v2/auth?state=state-1',
    );
    const bind = state.jar.get('google_bind') ?? '';
    expect(bind).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const sent = standIn.calls[0];
    expect(sent?.path).toBe('/v1/public/auth/google/start');
    const body = googleStartBodySchema.parse(sent?.body);
    expect(body.host).toBe(HOST);
    expect(body.origem).toBe('entrar');
    expect(body.bindHash).toBe(createHash('sha256').update(bind).digest('base64url'));
    expect(JSON.stringify(sent?.body)).not.toContain(bind);
    const cookie = state.setCalls.find((c) => c.name === 'google_bind');
    expect(cookie?.options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/auth/google',
      maxAge: 600,
    });
    expect(cookie?.options).not.toHaveProperty('domain');
  });

  it('return: forwards exactly the code and the state and follows the redirectTo; touches no cookie and no client', async () => {
    await start();
    state.setCalls.length = 0;
    const res = await callbackGet(
      req('/auth/google/callback?code=C&state=state-1', 'platform.localhost'),
    );
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(
      `https://${HOST}/auth/google/concluir?ticket=ticket-2`,
    );
    const sent = standIn.calls.at(-1);
    expect(sent?.path).toBe('/v1/public/auth/google/callback');
    expect(sent?.body).toEqual({ code: 'C', state: 'state-1' });
    expect(state.setCalls).toEqual([]);
    expect(state.createClient).not.toHaveBeenCalled();
  });

  it('conclude: redeems with the bind cookie and the host, opens the session once and lands on /inicio with the bind spent', async () => {
    const { bind } = await start();
    const back = await callbackGet(
      req('/auth/google/callback?code=C&state=state-1', 'p.localhost'),
    );
    const ticketUrl = new URL(back.headers.get('location') ?? '');
    state.setCalls.length = 0;
    const res = await concluirGet(req(`${ticketUrl.pathname}${ticketUrl.search}`));
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/inicio');
    expect(res.headers.get('cache-control')).toBe('no-store');
    const sent = standIn.calls.at(-1);
    expect(sent?.path).toBe('/v1/public/auth/google/redeem');
    const body = googleRedeemBodySchema.parse(sent?.body);
    expect(body).toEqual({ ticket: 'ticket-2', bind });
    expect(sent?.headers.get(TENANT_HOST_HEADER)).toBe(HOST);
    expect(state.verifyOtp).toHaveBeenCalledTimes(1);
    expect(state.verifyOtp).toHaveBeenCalledWith({ type: 'magiclink', token_hash: TOKEN_HASH });
    const spent = state.setCalls.find((c) => c.name === 'google_bind');
    expect(spent?.value).toBe('');
    expect(spent?.options).toMatchObject({ path: '/auth/google', maxAge: 0 });
    expect(state.jar.has('google_bind')).toBe(false);
    // The token hash is in no header, no cookie value and no Location.
    expect([...res.headers.values()].join('|')).not.toContain(TOKEN_HASH);
    expect(state.setCalls.map((c) => c.value).join('|')).not.toContain(TOKEN_HASH);
  });

  it('conclude: a valid remembered deep link wins over /inicio and is spent', async () => {
    await start();
    const back = await callbackGet(
      req('/auth/google/callback?code=C&state=state-1', 'p.localhost'),
    );
    const ticketUrl = new URL(back.headers.get('location') ?? '');
    state.jar.set('rede_continue', '/post/abc123');
    state.setCalls.length = 0;
    const res = await concluirGet(req(`${ticketUrl.pathname}${ticketUrl.search}`));
    expect(res.headers.get('location')).toBe('/post/abc123');
    expect(state.jar.has('rede_continue')).toBe(false);
  });

  it('the stand-in refuses a bind other than the one hashed at start (the web hashes in the contract form)', async () => {
    await start();
    const back = await callbackGet(
      req('/auth/google/callback?code=C&state=state-1', 'p.localhost'),
    );
    const ticketUrl = new URL(back.headers.get('location') ?? '');
    // A second start from the same browser replaces the cookie: the earlier ticket dies with it.
    await start();
    const res = await concluirGet(req(`${ticketUrl.pathname}${ticketUrl.search}`));
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/entrar?erro=google');
    expect(state.verifyOtp).not.toHaveBeenCalled();
  });
});
