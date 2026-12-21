import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The start handler's failure lines (plan 14-07 task 2, GOOG-09, D-1061): every way the start can
 * fail is the same 303 to `/<origem>?erro=google` on the person's own host, with no bind cookie
 * written, and nothing is logged.
 */
const state = vi.hoisted(() => ({
  set: vi.fn(),
  shell: { mode: 'tenant', host: 'rede-demo.localhost', slug: 'rede-demo', displayName: 'Rede' } as
    | { mode: 'tenant'; host: string; slug: string; displayName: string }
    | { mode: 'platform'; host: string }
    | { mode: 'generic'; host: string },
}));

vi.mock('@/lib/env', () => ({ env: { API_URL: 'http://api.test' } }));
vi.mock('@/lib/tenant-host', () => ({ getHostTenant: async () => state.shell }));
vi.mock('next/headers', () => ({ cookies: async () => ({ set: state.set }) }));

import { GET } from './route';

const HOST = 'rede-demo.localhost';
const logs = ['log', 'info', 'warn', 'error', 'debug'].map((m) =>
  vi.spyOn(console, m as 'log').mockImplementation(() => undefined),
);

function ask(query: string): Promise<Response> {
  return GET(new NextRequest(`http://${HOST}:3000/auth/google${query}`));
}

async function line(query: string): Promise<string> {
  const res = await ask(query);
  expect(res.status).toBe(303);
  expect(state.set).not.toHaveBeenCalled();
  return res.headers.get('location') ?? '';
}

function apiAnswers(body: unknown, status = 200): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
}

beforeEach(() => {
  state.set.mockReset();
  state.shell = { mode: 'tenant', host: HOST, slug: 'rede-demo', displayName: 'Rede' };
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const spy of logs) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockClear();
  }
});

describe('/auth/google start: every failure is one line', () => {
  it('no tenant host (platform and generic) goes to the origem page, with no API call and no cookie', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    state.shell = { mode: 'platform', host: 'app.localhost' };
    expect(await line('?origem=entrar')).toBe('/entrar?erro=google');
    state.shell = { mode: 'generic', host: 'localhost' };
    expect(await line('?origem=cadastro')).toBe('/cadastro?erro=google');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('a missing, unknown or hostile origem is /entrar, never echoed', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    for (const query of [
      '',
      '?origem=',
      '?origem=admin',
      '?origem=//evil.example',
      '?origem=<b>x</b>',
    ]) {
      expect(await line(query)).toBe('/entrar?erro=google');
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('an API that throws, times out, answers 404 or 500, or answers outside the contract', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new Error('boom'))),
    );
    expect(await line('?origem=entrar')).toBe('/entrar?erro=google');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new DOMException('slow', 'TimeoutError'))),
    );
    expect(await line('?origem=cadastro')).toBe('/cadastro?erro=google');
    apiAnswers({ detail: 'no' }, 404);
    expect(await line('?origem=entrar')).toBe('/entrar?erro=google');
    apiAnswers({ detail: 'no' }, 500);
    expect(await line('?origem=cadastro')).toBe('/cadastro?erro=google');
    apiAnswers({ nope: true });
    expect(await line('?origem=entrar')).toBe('/entrar?erro=google');
    apiAnswers({ url: 'https://x.test', extra: 1 });
    expect(await line('?origem=entrar')).toBe('/entrar?erro=google');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>', { status: 200 })),
    );
    expect(await line('?origem=entrar')).toBe('/entrar?erro=google');
  });

  it('an API url that is not an absolute http or https address is never followed', async () => {
    for (const url of [
      'javascript:alert(1)',
      '/relative',
      '//evil.example/x',
      'data:text/html,x',
      'not a url',
    ]) {
      apiAnswers({ url });
      expect(await line('?origem=entrar')).toBe('/entrar?erro=google');
    }
  });

  it('a good answer follows the address and writes the cookie only after it', async () => {
    apiAnswers({ url: 'https://accounts.google.test/auth?state=s' });
    const res = await ask('?origem=cadastro');
    expect(res.headers.get('location')).toBe('https://accounts.google.test/auth?state=s');
    expect(state.set).toHaveBeenCalledTimes(1);
  });
});
