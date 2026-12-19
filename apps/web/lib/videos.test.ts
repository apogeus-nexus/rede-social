import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '@/lib/api';

/**
 * 12.12-10 Task 1 (VID-32; D-995, D-998; T-12.12-58, T-12.12-61): the member loaders over `GET /v1/videos` and
 * `GET /v1/videos/{id}`. A list that cannot be read is `null` with one shape-only log line; a 404 on one video is
 * `not_found`; any other failure throws to the segment boundary; a 401 is a navigation outside the try block.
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

class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirect:${to}`);
  }
}
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));

import { ApiClientError } from '@/lib/bootstrap';
import { getVideo, getVideosPage, loadVideo, loadVideosPage } from '@/lib/videos';

const ID = '0e000000-0000-4000-8000-000000000001';
const VIDEO = { id: ID, videoId: 'abcDEF123_-', title: 'Um título secreto' };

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

describe('getVideosPage / loadVideosPage', () => {
  it('1. asks /v1/videos with no query for page one and parses the page', async () => {
    fetchMock.mockResolvedValue(answer(200, { items: [VIDEO], nextCursor: 'c1' }));
    expect(await loadVideosPage({})).toEqual({ items: [VIDEO], nextCursor: 'c1' });
    expect(fetchMock).toHaveBeenCalledWith('/v1/videos');
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('2. forwards the cursor verbatim, URL-encoded, and the limit', async () => {
    fetchMock.mockResolvedValue(answer(200, { items: [], nextCursor: null }));
    await getVideosPage({ cursor: 'a b/c=+', limit: 10 });
    expect(fetchMock).toHaveBeenCalledWith('/v1/videos?cursor=a+b%2Fc%3D%2B&limit=10');
  });

  it.each([500, 503, 404])(
    '3. a %i answer is null with one shape-only log line',
    async (status) => {
      fetchMock.mockResolvedValue(answer(status, { error: { code: 'X' } }));
      await expect(loadVideosPage({})).resolves.toBeNull();
      expect(errorLog).toHaveBeenCalledTimes(1);
      expect(errorLog).toHaveBeenCalledWith('videos.list_failed', {
        error: 'ApiClientError',
        status,
        code: 'X',
      });
    },
  );

  it('4. a rejected request is null and logs only the error name', async () => {
    fetchMock.mockRejectedValue(new TypeError('network down: Um título secreto'));
    await expect(loadVideosPage({})).resolves.toBeNull();
    expect(errorLog).toHaveBeenCalledWith('videos.list_failed', { error: 'TypeError' });
  });

  it('5. a body that fails the schema is null, and no title reaches the log', async () => {
    fetchMock.mockResolvedValue(
      answer(200, { items: [{ ...VIDEO, extra: 'Um título secreto' }], nextCursor: 1 }),
    );
    await expect(loadVideosPage({})).resolves.toBeNull();
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('secreto');
  });

  it('6. a 401 is a navigation to /entrar, performed outside the try block', async () => {
    fetchMock.mockResolvedValue(answer(401, { error: { code: 'UNAUTHORIZED' } }));
    await expect(loadVideosPage({})).rejects.toMatchObject({ to: '/entrar' });
    expect(errorLog).not.toHaveBeenCalled();
  });
});

describe('getVideo / loadVideo', () => {
  it('7. asks /v1/videos/{id} and answers ok with the parsed video', async () => {
    fetchMock.mockResolvedValue(answer(200, { ...VIDEO, description: 'texto', unavailable: true }));
    expect(await loadVideo(ID)).toEqual({
      status: 'ok',
      video: { ...VIDEO, description: 'texto', unavailable: true },
    });
    expect(fetchMock).toHaveBeenCalledWith(`/v1/videos/${ID}`);
  });

  it('8. the bare 404 is not_found and logs nothing', async () => {
    fetchMock.mockResolvedValue(answer(404, { error: { code: 'NOT_FOUND' } }));
    expect(await loadVideo(ID)).toEqual({ status: 'not_found' });
    expect(await getVideo(ID)).toEqual({ status: 'not_found' });
    expect(errorLog).not.toHaveBeenCalled();
  });

  it.each([500, 502, 403])(
    '9. a %i answer throws an ApiClientError for the boundary',
    async (status) => {
      fetchMock.mockResolvedValue(answer(status, { error: { code: 'BOOM' } }));
      const error = await loadVideo(ID).catch((caught) => caught);
      expect(error).toBeInstanceOf(ApiClientError);
      expect(error).toMatchObject({ status, code: 'BOOM' });
      expect(errorLog).toHaveBeenCalledWith('videos.read_failed', {
        error: 'ApiClientError',
        status,
        code: 'BOOM',
      });
    },
  );

  it('10. a body that fails the schema throws and logs no title', async () => {
    fetchMock.mockResolvedValue(answer(200, { id: ID, title: 'Um título secreto' }));
    await expect(loadVideo(ID)).rejects.toBeDefined();
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('secreto');
  });

  it('11. a 401 is a navigation outside the try block', async () => {
    fetchMock.mockResolvedValue(answer(401, { error: { code: 'UNAUTHORIZED' } }));
    await expect(loadVideo(ID)).rejects.toMatchObject({ to: '/entrar' });
  });

  it('12. the id is encoded into the path', async () => {
    fetchMock.mockResolvedValue(answer(404, {}));
    await getVideo('a/b');
    expect(fetchMock).toHaveBeenCalledWith('/v1/videos/a%2Fb');
  });
});
