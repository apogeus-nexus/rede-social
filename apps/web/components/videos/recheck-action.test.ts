import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-09 task 2 (D-1000; T-12.12-52, T-12.12-53): the viewer's best-effort ask. It posts only `{ videoId }`,
 * never throws or redirects, and does not even make a request for an id that fails the rule.
 */
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ apiFetch }));

import { recheckYouTubeVideoAction } from './recheck-action';

const ID = 'abcDEF123_-';

beforeEach(() => {
  apiFetch.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('recheckYouTubeVideoAction', () => {
  it('posts exactly { videoId } to /v1/videos/recheck and answers ok on a 2xx', async () => {
    apiFetch.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(recheckYouTubeVideoAction(ID)).resolves.toEqual({ ok: true });
    expect(apiFetch).toHaveBeenCalledTimes(1);
    const [path, init] = apiFetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe('/v1/videos/recheck');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ videoId: ID });
    expect(Object.keys(JSON.parse(init.body as string))).toEqual(['videoId']);
  });

  it('answers ok false for a 4xx and a 5xx without throwing', async () => {
    for (const status of [400, 401, 403, 404, 429, 500, 503]) {
      apiFetch.mockResolvedValue(new Response(null, { status }));
      await expect(recheckYouTubeVideoAction(ID), String(status)).resolves.toEqual({ ok: false });
    }
  });

  it('answers ok false when the request throws, logging a short reason and never the id', async () => {
    apiFetch.mockRejectedValue(new Error(`network down for ${ID}`));
    await expect(recheckYouTubeVideoAction(ID)).resolves.toEqual({ ok: false });
    const logged = JSON.stringify(
      (console.error as unknown as { mock: { calls: unknown[] } }).mock.calls,
    );
    expect(logged).toContain('videos.recheck_failed');
    expect(logged).not.toContain(ID);
  });

  it('makes no request for an id that fails the rule', async () => {
    for (const bad of [
      '',
      '   ',
      'abc',
      'abcDEF123_-x',
      'abcDEF/123_',
      'https://youtu.be/abcDEF123_-',
    ]) {
      await expect(recheckYouTubeVideoAction(bad), bad).resolves.toEqual({ ok: false });
    }
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
