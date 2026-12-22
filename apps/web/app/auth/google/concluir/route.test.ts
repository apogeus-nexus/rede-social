import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The concluir handler (plan 14-07 task 2, GOOG-03, GOOG-09, GOOG-12; D-1061, D-495): every failure
 * is the same line on the page the person started from, the access gate is the existing
 * `nao-liberado` notice, the bind cookie is spent on every outcome, and the one-time token hash is
 * used only as the argument of `verifyOtp`.
 */
const TOKEN_HASH = 'SECRET-TOKEN-HASH-9876543210';
const HOST = 'rede-demo.localhost';

const state = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  sets: [] as { name: string; value: string; options: Record<string, unknown> }[],
  verifyOtp: vi.fn(),
  clientThrows: false,
  shell: { mode: 'tenant', host: 'rede-demo.localhost', slug: 'rede-demo', displayName: 'Rede' } as
    | { mode: 'tenant'; host: string; slug: string; displayName: string }
    | { mode: 'platform'; host: string }
    | { mode: 'generic'; host: string },
}));

vi.mock('@/lib/env', () => ({ env: { API_URL: 'http://api.test' } }));
vi.mock('@/lib/tenant-host', () => ({ getHostTenant: async () => state.shell }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    if (state.clientThrows) throw new Error('cookie store failure SECRET-CLIENT-DETAIL');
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
      state.sets.push({ name, value, options });
      if (value === '' || options.maxAge === 0) state.jar.delete(name);
      else state.jar.set(name, value);
    },
    delete: (name: string) => {
      state.sets.push({ name, value: '', options: { deleted: true } });
      state.jar.delete(name);
    },
  }),
}));

import { GET } from './route';

const logs = ['log', 'info', 'warn', 'error', 'debug'].map((m) =>
  vi.spyOn(console, m as 'log').mockImplementation(() => undefined),
);

function apiAnswers(body: unknown, status = 200) {
  const spy = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', spy);
  return spy;
}

async function conclude(query = '?ticket=T1'): Promise<Response> {
  return GET(new NextRequest(`http://${HOST}:3000/auth/google/concluir${query}`));
}

/** Everything a browser could see of an answer, joined, to prove the token hash never shows. */
function everythingVisible(res: Response): string {
  return [
    res.headers.get('location'),
    [...res.headers.values()].join('|'),
    state.sets.map((c) => `${c.name}=${c.value}`).join('|'),
  ].join('||');
}

beforeEach(() => {
  state.jar.clear();
  state.sets.length = 0;
  state.verifyOtp.mockReset();
  state.clientThrows = false;
  state.verifyOtp.mockResolvedValue({ error: null });
  state.shell = { mode: 'tenant', host: HOST, slug: 'rede-demo', displayName: 'Rede' };
  state.jar.set('google_bind', 'BIND-SECRET');
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const spy of logs) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockClear();
  }
});

function bindSpent(): boolean {
  return state.sets.some(
    (c) => c.name === 'google_bind' && c.value === '' && c.options.path === '/auth/google',
  );
}

describe('/auth/google/concluir: every failure is one line', () => {
  it('no tenant host, a missing, empty or oversized ticket and a missing or empty bind never reach the API', async () => {
    const spy = apiAnswers({ outcome: 'ok', tokenHash: TOKEN_HASH });
    state.shell = { mode: 'platform', host: 'app.localhost' };
    expect((await conclude()).headers.get('location')).toBe('/entrar?erro=google');
    state.shell = { mode: 'generic', host: 'localhost' };
    expect((await conclude()).headers.get('location')).toBe('/entrar?erro=google');
    state.shell = { mode: 'tenant', host: HOST, slug: 'rede-demo', displayName: 'Rede' };
    for (const query of ['', '?ticket=', `?ticket=${'t'.repeat(4097)}`]) {
      state.jar.set('google_bind', 'BIND-SECRET');
      const res = await conclude(query);
      expect(res.headers.get('location')).toBe('/entrar?erro=google');
      expect(bindSpent()).toBe(true);
    }
    state.jar.delete('google_bind');
    expect((await conclude()).headers.get('location')).toBe('/entrar?erro=google');
    state.jar.set('google_bind', '');
    expect((await conclude()).headers.get('location')).toBe('/entrar?erro=google');
    expect(spy).not.toHaveBeenCalled();
    expect(state.verifyOtp).not.toHaveBeenCalled();
  });

  it('an API that fails, times out, answers an error or answers outside the contract ends on the line, bind spent', async () => {
    const attempts: (() => void)[] = [
      () =>
        vi.stubGlobal(
          'fetch',
          vi.fn(async () => Promise.reject(new Error('boom'))),
        ),
      () =>
        vi.stubGlobal(
          'fetch',
          vi.fn(async () => Promise.reject(new DOMException('slow', 'TimeoutError'))),
        ),
      () => apiAnswers({ detail: 'x' }, 500),
      () => apiAnswers({ outcome: 'ok' }),
      () => apiAnswers({ outcome: 'maybe' }),
      () => apiAnswers({ outcome: 'refused', extra: 1 }),
      () =>
        vi.stubGlobal(
          'fetch',
          vi.fn(async () => new Response('<html>', { status: 200 })),
        ),
    ];
    for (const attempt of attempts) {
      state.jar.set('google_bind', 'BIND-SECRET');
      state.sets.length = 0;
      attempt();
      const res = await conclude();
      expect(res.status).toBe(303);
      expect(res.headers.get('location')).toBe('/entrar?erro=google');
      expect(bindSpent()).toBe(true);
    }
    expect(state.verifyOtp).not.toHaveBeenCalled();
  });

  it('a refused ticket ends on the origem page and never calls verifyOtp', async () => {
    apiAnswers({ outcome: 'refused' });
    expect((await conclude()).headers.get('location')).toBe('/entrar?erro=google');
    apiAnswers({ outcome: 'refused', origem: 'cadastro' });
    state.jar.set('google_bind', 'BIND-SECRET');
    const res = await conclude();
    expect(res.headers.get('location')).toBe('/cadastro?erro=google');
    expect(bindSpent()).toBe(true);
    expect(state.verifyOtp).not.toHaveBeenCalled();
  });
});

describe('/auth/google/concluir: the access gate', () => {
  it('not_allowed ends on the nao-liberado notice of the origem page', async () => {
    apiAnswers({ outcome: 'not_allowed', origem: 'cadastro' });
    expect((await conclude()).headers.get('location')).toBe('/cadastro?erro=nao-liberado');
    state.jar.set('google_bind', 'BIND-SECRET');
    apiAnswers({ outcome: 'not_allowed', origem: 'entrar' });
    expect((await conclude()).headers.get('location')).toBe('/entrar?erro=nao-liberado');
    state.jar.set('google_bind', 'BIND-SECRET');
    apiAnswers({ outcome: 'not_allowed' });
    expect((await conclude()).headers.get('location')).toBe('/entrar?erro=nao-liberado');
    expect(state.verifyOtp).not.toHaveBeenCalled();
  });

  it('a verifyOtp error the allow-list recognises ends on nao-liberado', async () => {
    apiAnswers({ outcome: 'ok', tokenHash: TOKEN_HASH, origem: 'cadastro' });
    state.verifyOtp.mockResolvedValue({
      error: { status: 403, code: 'unexpected_failure', message: 'EMAIL_NOT_ALLOWED' },
    });
    const res = await conclude();
    expect(res.headers.get('location')).toBe('/cadastro?erro=nao-liberado');
    expect(bindSpent()).toBe(true);
  });

  it('WR-05: a throw from createClient or from verifyOtp ends on the origem line, bind spent, nothing leaked or logged', async () => {
    for (const where of ['createClient', 'verifyOtp'] as const) {
      apiAnswers({ outcome: 'ok', tokenHash: TOKEN_HASH, origem: 'cadastro' });
      state.clientThrows = where === 'createClient';
      state.verifyOtp.mockReset();
      if (where === 'verifyOtp') {
        state.verifyOtp.mockRejectedValue(new Error('network SECRET-OTP-DETAIL'));
      }
      state.jar.set('google_bind', 'BIND-SECRET');
      state.sets.length = 0;

      const res = await conclude();

      expect(res.status).toBe(303);
      expect(res.headers.get('location')).toBe('/cadastro?erro=google');
      expect(bindSpent()).toBe(true);
      expect(state.jar.has('google_bind')).toBe(false);
      expect(everythingVisible(res)).not.toContain(TOKEN_HASH);
      expect(everythingVisible(res)).not.toContain('SECRET-');
      if (where === 'createClient') expect(state.verifyOtp).not.toHaveBeenCalled();
    }
  });

  it('any other verifyOtp error, otp_expired included, ends on the generic Google line', async () => {
    for (const error of [
      { status: 403, code: 'otp_expired', message: 'Email link is invalid or has expired' },
      { status: 500, code: 'unexpected_failure', message: 'boom' },
      { message: 'network' },
    ]) {
      apiAnswers({ outcome: 'ok', tokenHash: TOKEN_HASH, origem: 'entrar' });
      state.verifyOtp.mockResolvedValue({ error });
      state.jar.set('google_bind', 'BIND-SECRET');
      state.sets.length = 0;
      const res = await conclude();
      expect(res.status).toBe(303);
      expect(res.headers.get('location')).toBe('/entrar?erro=google');
      expect(bindSpent()).toBe(true);
      expect(everythingVisible(res)).not.toContain(TOKEN_HASH);
    }
  });
});

describe('/auth/google/concluir: secrecy and the landing', () => {
  it('the token hash is only the argument of verifyOtp, in success and in every failure', async () => {
    apiAnswers({ outcome: 'ok', tokenHash: TOKEN_HASH, origem: 'entrar' });
    const res = await conclude();
    expect(res.headers.get('location')).toBe('/inicio');
    expect(state.verifyOtp).toHaveBeenCalledWith({ type: 'magiclink', token_hash: TOKEN_HASH });
    expect(everythingVisible(res)).not.toContain(TOKEN_HASH);
    expect(await res.text()).not.toContain(TOKEN_HASH);
    expect(bindSpent()).toBe(true);
  });

  it('a protocol-relative or off-list rede_continue lands on /inicio with the cookie spent', async () => {
    for (const unsafe of [
      '//evil.example/post/1',
      '/\\evil.example',
      '/configuracoes',
      'https://evil.example',
    ]) {
      apiAnswers({ outcome: 'ok', tokenHash: TOKEN_HASH, origem: 'entrar' });
      state.jar.set('google_bind', 'BIND-SECRET');
      state.jar.set('rede_continue', unsafe);
      const res = await conclude();
      expect(res.headers.get('location'), unsafe).toBe('/inicio');
      expect(state.jar.has('rede_continue')).toBe(false);
    }
  });

  it('the bind is spent on success when present, and a missing cookie sets nothing', async () => {
    apiAnswers({ outcome: 'ok', tokenHash: TOKEN_HASH });
    state.jar.delete('google_bind');
    await conclude();
    expect(state.sets.filter((c) => c.name === 'google_bind')).toEqual([]);
  });
});
