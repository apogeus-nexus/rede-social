import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.10-08 (REDIR-35, REDIR-32; D-973, T-12.10-40): the composer's page options come from
 * `GET /v1/feed/redirect-pages`, labelled from the nav catalog, in the API's order. The read is SILENT:
 * every failure yields an empty array, one log line carrying the failure's shape only, and never a throw
 * or a redirect, so a failed read never blocks the composer.
 */

const mocks = vi.hoisted(() => ({
  /** Every function handed to React `cache`, captured at import time (a per-test mock reset would clear a spy). */
  cached: [] as unknown[],
  navLabels: {} as Record<string, string>,
}));

vi.mock('@/lib/env', () => ({
  env: {
    API_URL: 'http://api.test',
    PLATFORM_HOST: 'rede-social.test',
    NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
  },
}));
vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: (fn: unknown) => {
    mocks.cached.push(fn);
    return fn;
  },
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async () => {
    const translate = (key: string) => mocks.navLabels[key] ?? key;
    translate.has = (key: string) => key in mocks.navLabels;
    return translate;
  },
}));

const { apiFetch } = await import('@/lib/api');
const { loadRedirectPageOptions } = await import('@/lib/redirect-pages');

const fetchMock = vi.mocked(apiFetch);
let errorLog: ReturnType<typeof vi.spyOn>;

function answer(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}

const GOOD = {
  pages: [
    { key: 'loja', available: true },
    { key: 'eventos', available: false },
    { key: 'cursos', available: true },
  ],
};

beforeEach(() => {
  fetchMock.mockReset();
  mocks.navLabels = {
    'store.nav': 'Loja',
    'events.nav': 'Eventos',
    'courses.nav': 'Cursos',
  };
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => errorLog.mockRestore());

describe('loadRedirectPageOptions: the picker list (REDIR-35)', () => {
  it('1. a good body yields the options in the API order with the nav label and the flag', async () => {
    fetchMock.mockResolvedValue(answer(200, GOOD));

    expect(await loadRedirectPageOptions()).toEqual([
      { key: 'loja', label: 'Loja', available: true },
      { key: 'eventos', label: 'Eventos', available: false },
      { key: 'cursos', label: 'Cursos', available: true },
    ]);
    expect(fetchMock).toHaveBeenCalledWith('/v1/feed/redirect-pages');
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('2. a page with no nav label falls back to its key', async () => {
    mocks.navLabels = { 'store.nav': 'Loja' };
    fetchMock.mockResolvedValue(answer(200, GOOD));

    const options = await loadRedirectPageOptions();

    expect(options.map((option) => option.label)).toEqual(['Loja', 'eventos', 'cursos']);
  });

  it('3. the loader is wrapped in React cache, so one render pass reads once', async () => {
    expect(mocks.cached).toHaveLength(1);
    expect(mocks.cached[0]).toBeTypeOf('function');
  });
});

describe('loadRedirectPageOptions: a silent read (REDIR-32, T-12.10-40)', () => {
  it('4. a rejected request is an empty list, logged once by shape, never rethrown', async () => {
    fetchMock.mockRejectedValue(new TypeError('network down'));

    expect(await loadRedirectPageOptions()).toEqual([]);
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog.mock.calls[0]?.[1]).toEqual({ status: null, code: 'TypeError' });
  });

  it.each([403, 404, 500])(
    '5. a %i answer is an empty list, logged once with its status',
    async (status) => {
      fetchMock.mockResolvedValue(
        answer(status, { error: { code: 'X', message: 'segredo da Loja' } }),
      );

      expect(await loadRedirectPageOptions()).toEqual([]);
      expect(errorLog).toHaveBeenCalledTimes(1);
      expect(errorLog.mock.calls[0]?.[1]).toEqual({ status, code: 'http' });
      expect(JSON.stringify(errorLog.mock.calls)).not.toContain('segredo');
    },
  );

  it('6. a non-JSON body is an empty list, logged once, and the log carries no body text', async () => {
    fetchMock.mockResolvedValue(answer(200, 'meu-texto-privado'));

    expect(await loadRedirectPageOptions()).toEqual([]);
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('meu-texto-privado');
  });

  it('7. a body with an extra key fails the strict schema: empty list, logged once', async () => {
    fetchMock.mockResolvedValue(answer(200, { ...GOOD, extra: 'https://exemplo.com.br/x' }));

    expect(await loadRedirectPageOptions()).toEqual([]);
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('exemplo');
  });

  it('8. a page with an extra key fails the strict schema too', async () => {
    fetchMock.mockResolvedValue(
      answer(200, { pages: [{ key: 'loja', available: true, href: '/loja' }] }),
    );

    expect(await loadRedirectPageOptions()).toEqual([]);
  });
});
