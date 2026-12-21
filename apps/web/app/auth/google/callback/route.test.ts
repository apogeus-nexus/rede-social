import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The callback handler on the platform host (plan 14-07 task 2, GOOG-03, GOOG-09, GOOG-12): inert,
 * and the redirect is never ours to compose. The mocks of the session client and of the request
 * state throw if touched, so the inert cases fail loudly on any use.
 */
const touched = vi.hoisted(() => ({ cookies: vi.fn(), client: vi.fn(), headers: vi.fn() }));

vi.mock('@/lib/env', () => ({ env: { API_URL: 'http://api.test' } }));
// The public by-host lookup the guard asks: `rede-demo.localhost` (any port) is a verified tenant host.
vi.mock('@/lib/tenant-host', () => ({
  resolveHostTenant: async (raw: string) => {
    const host = raw.split(':')[0] ?? '';
    return host === 'rede-demo.localhost'
      ? { mode: 'tenant', host }
      : host === 'app.localhost'
        ? { mode: 'platform', host }
        : { mode: 'generic', host };
  },
}));
vi.mock('next/headers', () => ({
  cookies: async () => {
    touched.cookies();
    throw new Error('the callback must not touch cookies');
  },
  headers: async () => {
    touched.headers();
    throw new Error('the callback must not read request state');
  },
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    touched.client();
    throw new Error('the callback must not create a client');
  },
}));

import { GET } from './route';

const FAILURE = '/entrar?erro=google';
const logs = ['log', 'info', 'warn', 'error', 'debug'].map((m) =>
  vi.spyOn(console, m as 'log').mockImplementation(() => undefined),
);

function apiAnswers(body: unknown, status = 200) {
  const spy = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', spy);
  return spy;
}

async function follow(query: string): Promise<string> {
  const res = await GET(new NextRequest(`http://app.localhost:3000/auth/google/callback${query}`));
  expect(res.status).toBe(303);
  expect(res.headers.get('cache-control')).toBe('no-store');
  return res.headers.get('location') ?? '';
}

afterEach(() => {
  vi.unstubAllGlobals();
  expect(touched.cookies).not.toHaveBeenCalled();
  expect(touched.client).not.toHaveBeenCalled();
  expect(touched.headers).not.toHaveBeenCalled();
  for (const spy of logs) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockClear();
  }
});

describe('/auth/google/callback: markup, caps and failure lines', () => {
  it('with only an error, with no query and with an empty code it answers a line and never a 5xx', async () => {
    const spy = apiAnswers({ redirectTo: null });
    expect(await follow('?error=access_denied')).toBe(FAILURE);
    expect(await follow('')).toBe(FAILURE);
    expect(await follow('?code=&state=')).toBe(FAILURE);
    const bodies = spy.mock.calls.map((call) =>
      JSON.parse(String((call as unknown[])[1] && ((call as unknown[])[1] as RequestInit).body)),
    );
    expect(bodies).toEqual([{ error: 'access_denied' }, {}, {}]);
  });

  it('markup in the error text and a 4000-character state never reach the Location', async () => {
    apiAnswers({ redirectTo: 'https://rede-demo.localhost/entrar?erro=google' });
    const markup = encodeURIComponent('<script>alert(1)</script>');
    const long = 'x'.repeat(4000);
    for (const query of [`?error=${markup}`, `?state=${long}&code=c`]) {
      const location = await follow(query);
      expect(location).toBe('https://rede-demo.localhost/entrar?erro=google');
      expect(location).not.toContain('script');
      expect(location).not.toContain('xxxx');
    }
  });

  it('an API that is down, answers redirectTo null or a body outside the contract gives the failure line', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new Error('down'))),
    );
    expect(await follow('?code=c&state=s')).toBe(FAILURE);
    apiAnswers({ redirectTo: null });
    expect(await follow('?code=c&state=s')).toBe(FAILURE);
    apiAnswers({ redirectTo: 'https://x.test/entrar', other: 1 });
    expect(await follow('?code=c&state=s')).toBe(FAILURE);
    apiAnswers({ detail: 'x' }, 500);
    expect(await follow('?code=c&state=s')).toBe(FAILURE);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('not json', { status: 200 })),
    );
    expect(await follow('?code=c&state=s')).toBe(FAILURE);
  });
});

describe('/auth/google/callback: redirect guard', () => {
  it('follows only an absolute http or https address on the three allowed paths', async () => {
    for (const to of [
      'https://rede-demo.localhost/auth/google/concluir?ticket=t',
      'https://rede-demo.localhost/entrar?erro=google',
      'http://rede-demo.localhost:3000/cadastro?erro=google',
    ]) {
      apiAnswers({ redirectTo: to });
      expect(await follow('?code=c&state=s')).toBe(to);
    }
  });

  it('replaces an off-site path, javascript:, protocol-relative, relative or credentialed address with the failure line', async () => {
    for (const to of [
      'https://evil.example/entrar',
      'https://app.localhost/entrar',
      'https://unknown.localhost/entrar',
      'https://rede-demo.localhost/inicio',
      'https://rede-demo.localhost/auth/google/concluir/extra',
      'https://rede-demo.localhost/ENTRAR',
      'javascript:alert(1)',
      '//evil.example/entrar',
      '/entrar?erro=google',
      'entrar',
      'ftp://rede-demo.localhost/entrar',
      'https://user:pass@rede-demo.localhost/entrar',
      '',
    ]) {
      apiAnswers({ redirectTo: to });
      expect(await follow('?code=c&state=s'), to).toBe(FAILURE);
    }
  });
});

describe('/auth/google/callback: inert', () => {
  it('forwards exactly the present values, and touches no cookie, no client and no log, in success and failure', async () => {
    const spy = apiAnswers({
      redirectTo: 'https://rede-demo.localhost/auth/google/concluir?ticket=t',
    });
    await follow('?code=C&state=S&error=E&extra=1');
    expect(
      JSON.parse(
        String(
          (spy.mock.calls[0] as unknown[])[1] &&
            ((spy.mock.calls[0] as unknown[])[1] as RequestInit).body,
        ),
      ),
    ).toEqual({
      code: 'C',
      state: 'S',
      error: 'E',
    });
    apiAnswers({ redirectTo: null });
    await follow('?code=C');
    // The afterEach checks the three spies and the console.
  });
});
