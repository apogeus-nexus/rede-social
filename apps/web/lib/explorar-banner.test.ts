import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '@/lib/api';
import { loadExplorarBanner } from '@/lib/explorar-banner';

/**
 * 12.9-05 (BANNER-28, UI-D-941): the member's read of the Explorar banner is SILENT. A good body
 * yields the banner; a rejection, a 404, a 500, a body that is not the strict member answer and a
 * body with an extra key each yield `null`, log once by shape, and never throw or redirect.
 */

vi.mock('@/lib/env', () => ({
  env: {
    API_URL: 'http://api.test',
    PLATFORM_HOST: 'rede-social.test',
    NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
  },
}));
vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));

const IMAGE = '0e000000-0000-4000-8000-000000000001';
const GOOD = {
  imageAssetId: IMAGE,
  text: 'Novidade',
  label: 'Saiba mais',
  href: '/loja',
  external: false,
};

const fetchMock = vi.mocked(apiFetch);
let errorLog: ReturnType<typeof vi.spyOn>;

function answer(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}

beforeEach(() => {
  fetchMock.mockReset();
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => errorLog.mockRestore());

describe('loadExplorarBanner: a silent read (UI-D-941)', () => {
  it('1. a good body is the banner, asked of the member route, with nothing logged', async () => {
    fetchMock.mockResolvedValue(answer(200, { banner: GOOD }));

    expect(await loadExplorarBanner()).toEqual(GOOD);
    expect(fetchMock).toHaveBeenCalledWith('/v1/social/explorar-banner');
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('2. { banner: null } is null and is not a failure: nothing is logged', async () => {
    fetchMock.mockResolvedValue(answer(200, { banner: null }));

    expect(await loadExplorarBanner()).toBeNull();
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('3. a rejected request is null, logged once by shape, and never rethrown', async () => {
    fetchMock.mockRejectedValue(new TypeError('network down'));

    await expect(loadExplorarBanner()).resolves.toBeNull();
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledWith('explorar_banner_failed', {
      status: null,
      code: 'TypeError',
    });
  });

  it.each([404, 500, 403, 401])(
    '4. a %i answer is null, logged once with its status',
    async (status) => {
      fetchMock.mockResolvedValue(answer(status, { error: { code: 'X' } }));

      await expect(loadExplorarBanner()).resolves.toBeNull();
      expect(errorLog).toHaveBeenCalledTimes(1);
      expect(errorLog).toHaveBeenCalledWith('explorar_banner_failed', { status, code: 'http' });
    },
  );

  it('5. a 200 with a malformed body is null and logged once', async () => {
    fetchMock.mockResolvedValue(answer(200, '<html>not json'));

    await expect(loadExplorarBanner()).resolves.toBeNull();
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog.mock.calls[0]?.[0]).toBe('explorar_banner_failed');
  });

  it('6. a 200 with an extra key fails the strict schema: null, logged once', async () => {
    fetchMock.mockResolvedValue(answer(200, { banner: { ...GOOD, enabled: true } }));

    await expect(loadExplorarBanner()).resolves.toBeNull();
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  it('7. a log line carries the shape only: never the text, the label or a link', async () => {
    fetchMock.mockResolvedValue(answer(200, { banner: { ...GOOD, imageAssetId: 'not-a-uuid' } }));

    await expect(loadExplorarBanner()).resolves.toBeNull();
    const logged = JSON.stringify(errorLog.mock.calls);
    expect(logged).not.toContain('Novidade');
    expect(logged).not.toContain('Saiba mais');
    expect(logged).not.toContain('/loja');
  });
});
