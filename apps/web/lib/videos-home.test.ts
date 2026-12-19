import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { apiFetch } from '@/lib/api';
import { loadVideosHome, VIDEOS_HOME_TIMEOUT_MS } from '@/lib/videos-home';

/**
 * 12.12-14 (VID-30, VID-31, VID-38; D-996, D-997, T-12.12-81, T-12.12-83, T-12.12-84): the member's read of the
 * Videos home facts is SILENT and BOUNDED. A good body yields the facts; a 404 (an API that predates the route),
 * a 500, a rejected request, an aborted one, an unparsable body and a body with an unknown key each yield the
 * EMPTY facts, log once by SHAPE and never throw or redirect.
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

const FEATURED = {
  id: '3f1c7a52-8a43-4d0b-9d5e-2f6a1b9c0d11',
  videoId: 'dQw4w9WgXcQ',
  title: 'Aula aberta de dezembro',
  description: 'Uma conversa sobre o ano',
};
const EMPTY = { hasVisible: false, featured: null };

const fetchMock = vi.mocked(apiFetch);
let errorLog: MockInstance<typeof console.error>;

function answer(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}

beforeEach(() => {
  fetchMock.mockReset();
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => errorLog.mockRestore());

/** What was logged, flattened: a log line may carry only a status and a code (T-12.12-84). */
function loggedShapes(): unknown[] {
  return errorLog.mock.calls.map((call) => call[1]);
}

describe('loadVideosHome: a silent, bounded read (UI-D-1009)', () => {
  it('1. a good body is the parsed facts, asked of the home route with a 2000 ms wait, nothing logged', async () => {
    fetchMock.mockResolvedValue(answer(200, { hasVisible: true, featured: FEATURED }));

    expect(await loadVideosHome()).toEqual({ hasVisible: true, featured: FEATURED });
    expect(fetchMock).toHaveBeenCalledWith('/v1/videos/home', {
      signal: expect.any(AbortSignal),
    });
    expect(VIDEOS_HOME_TIMEOUT_MS).toBe(2000);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('2. an answer of {} (a tenant with no video) is the empty facts and is not a failure', async () => {
    fetchMock.mockResolvedValue(answer(200, {}));

    expect(await loadVideosHome()).toEqual(EMPTY);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('3. hasVisible alone gives the pill and no card; a missing hasVisible reads as false', async () => {
    fetchMock.mockResolvedValue(answer(200, { hasVisible: true }));
    expect(await loadVideosHome()).toEqual({ hasVisible: true, featured: null });

    fetchMock.mockResolvedValue(answer(200, { featured: FEATURED }));
    expect(await loadVideosHome()).toEqual({ hasVisible: false, featured: FEATURED });
  });

  it('4. a 404 (an API that predates the route) is the empty facts, logged once by shape', async () => {
    fetchMock.mockResolvedValue(answer(404, { error: { code: 'NOT_FOUND' } }));

    expect(await loadVideosHome()).toEqual(EMPTY);
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledWith('videos_home_failed', { status: 404, code: 'http' });
  });

  it('5. a 500 is the empty facts, logged once by shape', async () => {
    fetchMock.mockResolvedValue(answer(500, 'boom'));

    expect(await loadVideosHome()).toEqual(EMPTY);
    expect(errorLog).toHaveBeenCalledWith('videos_home_failed', { status: 500, code: 'http' });
  });

  it('6. a rejected request is the empty facts and is never rethrown', async () => {
    fetchMock.mockRejectedValue(new TypeError('network down'));

    expect(await loadVideosHome()).toEqual(EMPTY);
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledWith('videos_home_failed', {
      status: null,
      code: 'TypeError',
    });
  });

  it('7. an aborted request (the wait ran out) is the empty facts', async () => {
    fetchMock.mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'));

    expect(await loadVideosHome()).toEqual(EMPTY);
    expect(errorLog).toHaveBeenCalledWith('videos_home_failed', {
      status: null,
      code: 'TimeoutError',
    });
  });

  it('8. an unparsable body is the empty facts, with the status that was read', async () => {
    fetchMock.mockResolvedValue(answer(200, '<html>not json</html>'));

    expect(await loadVideosHome()).toEqual(EMPTY);
    expect(errorLog).toHaveBeenCalledWith('videos_home_failed', {
      status: 200,
      code: 'SyntaxError',
    });
  });

  it('9. a body with an unknown key, a false hasVisible or a featured id that is not a uuid is refused whole (T-12.12-81)', async () => {
    for (const body of [
      { hasVisible: true, extra: 1 },
      { hasVisible: false },
      { featured: { ...FEATURED, id: 'not-a-uuid' } },
      { featured: { ...FEATURED, videoId: 'short' } },
    ]) {
      fetchMock.mockResolvedValue(answer(200, body));
      expect(await loadVideosHome()).toEqual(EMPTY);
    }
    expect(errorLog).toHaveBeenCalledTimes(4);
  });

  it('10. no log line ever carries a title, an id or a description (T-12.12-84)', async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { featured: { ...FEATURED, id: 'bad' } }));
    fetchMock.mockResolvedValueOnce(answer(404, { featured: FEATURED }));
    fetchMock.mockRejectedValueOnce(new Error(`failed for ${FEATURED.title}`));
    await loadVideosHome();
    await loadVideosHome();
    await loadVideosHome();

    const shapes = loggedShapes();
    expect(shapes).toHaveLength(3);
    for (const shape of shapes) {
      expect(Object.keys(shape as object).sort()).toEqual(['code', 'status']);
    }
    const text = JSON.stringify(errorLog.mock.calls);
    expect(text).not.toContain(FEATURED.title);
    expect(text).not.toContain(FEATURED.id);
    expect(text).not.toContain(FEATURED.videoId);
    expect(text).not.toContain(FEATURED.description);
  });
});
