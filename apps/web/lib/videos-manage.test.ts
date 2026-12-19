import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '@/lib/api';
import { ApiClientError } from '@/lib/bootstrap';
import {
  callStaff,
  deleteVideoRequest,
  getManageDestinations,
  getManageVideo,
  getManageVideosPage,
  getTargets,
  importLongVideoRequest,
  loadManageDestinations,
  loadManageVideo,
  loadManageVideosPage,
  patchVideoRequest,
  publishShortRequest,
  putDestinationsRequest,
  readYouTubeLinkRequest,
  recheckVideoRequest,
} from './videos-manage';

/**
 * 12.12-11 (VID-33; D-988..D-990): the web side of the staff routes against a stubbed transport. What is stubbed:
 * `apiFetch` and `lib/env`. What is real: the schema parse, the closed refusal mapping and the error mapping.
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
vi.mock('next/navigation', () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const refusal = (status: number, code: string, details?: Record<string, unknown>) =>
  json(status, { error: { code, details } });

const ID = 'dQw4w9WgXcQ';
const UUID = '00000000-0000-4000-8000-000000000001';
const mocked = vi.mocked(apiFetch);

beforeEach(() => {
  mocked.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('readYouTubeLinkRequest', () => {
  it('posts { url } to the read route and returns the parsed answer on 200', async () => {
    mocked.mockResolvedValue(
      json(200, {
        videoId: ID,
        coverId: ID,
        title: 'Aula',
        suggestedKind: 'long',
        certainty: 'url',
      }),
    );
    const result = await readYouTubeLinkRequest(`https://youtu.be/${ID}`);
    expect(result).toEqual({
      ok: true,
      read: { videoId: ID, coverId: ID, title: 'Aula', suggestedKind: 'long', certainty: 'url' },
    });
    const [path, init] = mocked.mock.calls[0] as [string, RequestInit];
    expect(path).toBe('/v1/videos/manage/youtube/read');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ url: `https://youtu.be/${ID}` });
  });

  it.each([
    ['invalid_link', 400],
    ['not_found', 400],
    ['embedding_off', 400],
  ])('maps a 400 with details.videos %s to the closed refusal', async (word, status) => {
    mocked.mockResolvedValue(refusal(status, 'VALIDATION_FAILED', { videos: word }));
    expect(await readYouTubeLinkRequest('x')).toEqual({ ok: false, code: word });
  });

  it('maps 429 to rate_limited, a plain 403 to forbidden and any other failure to generic', async () => {
    mocked.mockResolvedValueOnce(refusal(429, 'RATE_LIMITED'));
    expect(await readYouTubeLinkRequest('x')).toEqual({ ok: false, code: 'rate_limited' });
    mocked.mockResolvedValueOnce(refusal(403, 'FORBIDDEN'));
    expect(await readYouTubeLinkRequest('x')).toEqual({ ok: false, code: 'forbidden' });
    mocked.mockResolvedValueOnce(json(500, { nope: true }));
    expect(await readYouTubeLinkRequest('x')).toEqual({ ok: false, code: 'generic' });
  });

  it('never throws for a refusal and never logs the link', async () => {
    const link = 'https://youtu.be/SEGREDO-no-log';
    mocked.mockResolvedValue(json(500, { error: { code: 'BOOM' } }));
    await readYouTubeLinkRequest(link);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('SEGREDO');
  });

  it('surfaces a 401 (and a blocked membership) as an ApiClientError for the caller to navigate', async () => {
    mocked.mockResolvedValueOnce(refusal(401, 'UNAUTHORIZED'));
    await expect(readYouTubeLinkRequest('x')).rejects.toBeInstanceOf(ApiClientError);
    mocked.mockResolvedValueOnce(refusal(403, 'MEMBERSHIP_BLOCKED'));
    await expect(readYouTubeLinkRequest('x')).rejects.toBeInstanceOf(ApiClientError);
  });
});

describe('importLongVideoRequest', () => {
  const body = {
    videoId: ID,
    title: 'Aula',
    destinations: { section: true, lessons: [], lives: [], events: [] },
  };

  it('posts to /v1/videos/manage and answers { ok: true, id } on 201', async () => {
    mocked.mockResolvedValue(json(201, { id: UUID, title: 'Aula', extra: 1 }));
    expect(await importLongVideoRequest(body)).toEqual({ ok: true, id: UUID });
    const [path, init] = mocked.mock.calls[0] as [string, RequestInit];
    expect(path).toBe('/v1/videos/manage');
    expect(JSON.parse(String(init.body))).toEqual(body);
  });

  it.each([
    [400, 'no_destination'],
    [400, 'unknown_target'],
    [409, 'already_imported'],
  ])('maps %s %s to its closed code', async (status, word) => {
    mocked.mockResolvedValue(refusal(status, 'X', { videos: word }));
    expect(await importLongVideoRequest(body)).toEqual({ ok: false, code: word });
  });

  it('maps 403 and 429 and an unknown word to the closed set', async () => {
    mocked.mockResolvedValueOnce(refusal(403, 'FORBIDDEN'));
    expect(await importLongVideoRequest(body)).toEqual({ ok: false, code: 'forbidden' });
    mocked.mockResolvedValueOnce(refusal(429, 'RATE_LIMITED'));
    expect(await importLongVideoRequest(body)).toEqual({ ok: false, code: 'rate_limited' });
    mocked.mockResolvedValueOnce(refusal(400, 'X', { videos: 'something_new' }));
    expect(await importLongVideoRequest(body)).toEqual({ ok: false, code: 'generic' });
  });

  it('surfaces a 401 for the action to turn into a navigation', async () => {
    mocked.mockResolvedValue(refusal(401, 'UNAUTHORIZED'));
    await expect(importLongVideoRequest(body)).rejects.toMatchObject({ status: 401 });
  });
});

describe('publishShortRequest', () => {
  it('posts to /v1/feed/posts/youtube and maps 201, 400 details.videos, 403, 409 and 429', async () => {
    mocked.mockResolvedValueOnce(json(201, { id: UUID }));
    expect(await publishShortRequest({ videoId: ID })).toEqual({ ok: true, id: UUID });
    expect(mocked.mock.calls[0]?.[0]).toBe('/v1/feed/posts/youtube');
    mocked.mockResolvedValueOnce(refusal(400, 'VALIDATION_FAILED', { videos: 'embedding_off' }));
    expect(await publishShortRequest({ videoId: ID })).toEqual({
      ok: false,
      code: 'embedding_off',
    });
    mocked.mockResolvedValueOnce(refusal(403, 'FORBIDDEN'));
    expect(await publishShortRequest({ videoId: ID })).toEqual({ ok: false, code: 'forbidden' });
    mocked.mockResolvedValueOnce(refusal(409, 'CONFLICT', { videos: 'already_imported' }));
    expect(await publishShortRequest({ videoId: ID })).toEqual({
      ok: false,
      code: 'already_imported',
    });
    mocked.mockResolvedValueOnce(refusal(429, 'RATE_LIMITED'));
    expect(await publishShortRequest({ videoId: ID })).toEqual({ ok: false, code: 'rate_limited' });
  });
});

describe('getTargets', () => {
  it('builds the query and parses the items', async () => {
    mocked.mockResolvedValue(
      json(200, { items: [{ id: UUID, title: 'Aula 1', context: 'Curso', gated: true }] }),
    );
    const out = await getTargets({ kind: 'lesson', q: 'au', limit: 10 });
    expect(out.items[0]).toMatchObject({ id: UUID, gated: true });
    expect(mocked.mock.calls[0]?.[0]).toBe('/v1/videos/manage/targets?kind=lesson&q=au&limit=10');
  });

  it('throws an ApiClientError carrying the status on a refusal', async () => {
    mocked.mockResolvedValue(refusal(500, 'BOOM'));
    await expect(getTargets({ kind: 'live' })).rejects.toMatchObject({ status: 500 });
  });
});

describe('callStaff', () => {
  it('answers the fallback and logs only the error name for an unknown failure', async () => {
    const out = await callStaff(
      'videos.test',
      async () => {
        throw new TypeError('echo SEGREDO');
      },
      'fallback',
    );
    expect(out).toBe('fallback');
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('SEGREDO');
  });

  it('navigates OUTSIDE the try block for a refusal the shell knows', async () => {
    await expect(
      callStaff(
        'videos.test',
        async () => {
          throw new ApiClientError(401, 'UNAUTHORIZED');
        },
        null,
      ),
    ).rejects.toThrow('redirect:/entrar');
  });
});

const ROW = {
  id: UUID,
  videoId: ID,
  kind: 'long',
  title: 'Aula',
  inSection: true,
  featured: false,
  links: { lesson: 0, live: 0, event: 0 },
};

describe('getManageVideosPage (12.12-12)', () => {
  it('parses the list answer and forwards the cursor verbatim', async () => {
    mocked.mockResolvedValue(json(200, { items: [ROW], nextCursor: 'c-2' }));
    const page = await getManageVideosPage({ cursor: 'opaque/+=cursor', limit: 20 });
    expect(page).toEqual({ items: [ROW], nextCursor: 'c-2' });
    expect(mocked.mock.calls[0]?.[0]).toBe(
      '/v1/videos/manage?cursor=opaque%2F%2B%3Dcursor&limit=20',
    );
  });

  it('asks the bare path with no query', async () => {
    mocked.mockResolvedValue(json(200, { items: [], nextCursor: null }));
    await getManageVideosPage();
    expect(mocked.mock.calls[0]?.[0]).toBe('/v1/videos/manage');
  });

  it('throws an ApiClientError carrying the status on a refusal', async () => {
    mocked.mockResolvedValue(refusal(500, 'BOOM'));
    await expect(getManageVideosPage()).rejects.toMatchObject({ status: 500, code: 'BOOM' });
  });
});

describe('loadManageVideosPage (12.12-12)', () => {
  it('answers null on a failure after a shape-only log (no title, no id)', async () => {
    mocked.mockResolvedValue(refusal(500, 'BOOM'));
    expect(await loadManageVideosPage()).toBeNull();
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain('videos.manage.list_failed');
    expect(logged).not.toContain(ID);
  });

  it('answers null when the answer is not the page shape', async () => {
    mocked.mockResolvedValue(json(200, { items: [{ nope: true }], nextCursor: null }));
    expect(await loadManageVideosPage()).toBeNull();
  });

  it('navigates, outside the try block, for a refusal the shell knows', async () => {
    mocked.mockResolvedValue(refusal(401, 'UNAUTHORIZED'));
    await expect(loadManageVideosPage()).rejects.toThrow('redirect:/entrar');
  });

  it('answers the page on success', async () => {
    mocked.mockResolvedValue(json(200, { items: [ROW], nextCursor: null }));
    expect(await loadManageVideosPage({})).toMatchObject({ items: [{ id: UUID }] });
  });
});

const DETAIL = { ...ROW, description: 'texto', linkRows: [{ kind: 'lesson', targetId: UUID }] };
const VIEW = {
  section: true,
  featured: false,
  items: [
    { kind: 'lesson', id: UUID, title: 'Aula 1', context: 'Curso A', gated: true, hasVideo: true },
    {
      kind: 'event',
      id: UUID,
      title: 'Encontro',
      startsAt: '2026-12-21T15:00:00.000Z',
      gated: false,
    },
  ],
};
const PUT_BODY = { section: true, lessons: [UUID], lives: [], events: [], featured: false };

describe('getManageVideo and getManageDestinations (12.12-12 task 2)', () => {
  it('reads one video from /v1/videos/manage/{id} and parses the detail', async () => {
    mocked.mockResolvedValue(json(200, DETAIL));
    expect(await getManageVideo(UUID)).toEqual({ status: 'ok', video: DETAIL });
    expect(mocked.mock.calls[0]?.[0]).toBe(`/v1/videos/manage/${UUID}`);
  });

  it('reads the labelled destinations with their gated and hasVideo facts', async () => {
    mocked.mockResolvedValue(json(200, VIEW));
    const out = await getManageDestinations(UUID);
    expect(out).toEqual({ status: 'ok', view: VIEW });
    expect(mocked.mock.calls[0]?.[0]).toBe(`/v1/videos/manage/${UUID}/destinations`);
  });

  it('answers not_found for a 404 on both reads', async () => {
    mocked.mockResolvedValue(refusal(404, 'NOT_FOUND'));
    expect(await getManageVideo(UUID)).toEqual({ status: 'not_found' });
    expect(await getManageDestinations(UUID)).toEqual({ status: 'not_found' });
  });

  it('throws an ApiClientError for any other failure and a parse error for a wrong shape', async () => {
    mocked.mockResolvedValueOnce(refusal(500, 'BOOM'));
    await expect(getManageVideo(UUID)).rejects.toMatchObject({ status: 500 });
    mocked.mockResolvedValueOnce(json(200, { nope: true }));
    await expect(getManageDestinations(UUID)).rejects.toBeTruthy();
  });
});

describe('loadManageVideo and loadManageDestinations (12.12-12 task 2)', () => {
  it('answers the loads, navigates for a known refusal and rethrows anything else after a shape-only log', async () => {
    mocked.mockResolvedValueOnce(json(200, DETAIL));
    expect(await loadManageVideo(UUID)).toMatchObject({ status: 'ok' });
    mocked.mockResolvedValueOnce(refusal(404, 'NOT_FOUND'));
    expect(await loadManageDestinations(UUID)).toEqual({ status: 'not_found' });
    mocked.mockResolvedValueOnce(refusal(401, 'UNAUTHORIZED'));
    await expect(loadManageVideo(UUID)).rejects.toThrow('redirect:/entrar');
    mocked.mockResolvedValueOnce(refusal(500, 'BOOM'));
    await expect(loadManageDestinations(UUID)).rejects.toMatchObject({ status: 500 });
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain('videos.manage.read_failed');
    expect(logged).not.toContain(UUID);
  });
});

describe('putDestinationsRequest (12.12-12 task 2)', () => {
  it('PUTs the body as given and answers the server view on 200', async () => {
    mocked.mockResolvedValue(json(200, VIEW));
    expect(await putDestinationsRequest(UUID, PUT_BODY)).toEqual({ ok: true, view: VIEW });
    const [path, init] = mocked.mock.calls[0] as [string, RequestInit];
    expect(path).toBe(`/v1/videos/manage/${UUID}/destinations`);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(String(init.body))).toEqual(PUT_BODY);
  });

  it.each([
    [400, 'no_destination'],
    [400, 'unknown_target'],
    [409, 'short_uses_post'],
  ])('maps %s %s to its closed code', async (status, word) => {
    mocked.mockResolvedValue(refusal(status, 'X', { videos: word }));
    expect(await putDestinationsRequest(UUID, PUT_BODY)).toEqual({ ok: false, code: word });
  });

  it('maps 403, 404 and 429 and surfaces a 401', async () => {
    mocked.mockResolvedValueOnce(refusal(403, 'FORBIDDEN'));
    expect(await putDestinationsRequest(UUID, PUT_BODY)).toEqual({ ok: false, code: 'forbidden' });
    mocked.mockResolvedValueOnce(refusal(404, 'NOT_FOUND'));
    expect(await putDestinationsRequest(UUID, PUT_BODY)).toEqual({ ok: false, code: 'not_found' });
    mocked.mockResolvedValueOnce(refusal(429, 'RATE_LIMITED'));
    expect(await putDestinationsRequest(UUID, PUT_BODY)).toEqual({
      ok: false,
      code: 'rate_limited',
    });
    mocked.mockResolvedValueOnce(refusal(401, 'UNAUTHORIZED'));
    await expect(putDestinationsRequest(UUID, PUT_BODY)).rejects.toMatchObject({ status: 401 });
  });
});

describe('patchVideoRequest (12.12-12 task 2)', () => {
  it('PATCHes exactly the body it is given and answers the detail on 200', async () => {
    mocked.mockResolvedValue(json(200, DETAIL));
    const out = await patchVideoRequest(UUID, { title: 'Novo', description: '' });
    expect(out).toEqual({ ok: true, video: DETAIL });
    const [path, init] = mocked.mock.calls[0] as [string, RequestInit];
    expect(path).toBe(`/v1/videos/manage/${UUID}`);
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({ title: 'Novo', description: '' });
  });

  it('maps 400 details.videos, 403, 404, 409 and 429 to closed results and never throws for them', async () => {
    const body = { title: 'Novo' };
    mocked.mockResolvedValueOnce(refusal(400, 'X', { videos: 'too_long' }));
    expect(await patchVideoRequest(UUID, body)).toEqual({ ok: false, code: 'generic' });
    mocked.mockResolvedValueOnce(refusal(403, 'FORBIDDEN'));
    expect(await patchVideoRequest(UUID, body)).toEqual({ ok: false, code: 'forbidden' });
    mocked.mockResolvedValueOnce(refusal(404, 'NOT_FOUND'));
    expect(await patchVideoRequest(UUID, body)).toEqual({ ok: false, code: 'not_found' });
    mocked.mockResolvedValueOnce(refusal(409, 'CONFLICT', { videos: 'short_uses_post' }));
    expect(await patchVideoRequest(UUID, body)).toEqual({ ok: false, code: 'short_uses_post' });
    mocked.mockResolvedValueOnce(refusal(429, 'RATE_LIMITED'));
    expect(await patchVideoRequest(UUID, body)).toEqual({ ok: false, code: 'rate_limited' });
  });
});

describe('recheckVideoRequest (12.12-12 task 2)', () => {
  it('POSTs with no body to /recheck and answers the server verdict', async () => {
    for (const status of ['ok', 'still_unavailable', 'could_not_read', 'unchanged']) {
      mocked.mockResolvedValueOnce(json(200, { status }));
      expect(await recheckVideoRequest(UUID)).toEqual({ ok: true, status });
    }
    const [path, init] = mocked.mock.calls[0] as [string, RequestInit];
    expect(path).toBe(`/v1/videos/manage/${UUID}/recheck`);
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
  });

  it('maps 404, 403 and 429 and answers generic for a wrong shape', async () => {
    mocked.mockResolvedValueOnce(refusal(404, 'NOT_FOUND'));
    expect(await recheckVideoRequest(UUID)).toEqual({ ok: false, code: 'not_found' });
    mocked.mockResolvedValueOnce(refusal(403, 'FORBIDDEN'));
    expect(await recheckVideoRequest(UUID)).toEqual({ ok: false, code: 'forbidden' });
    mocked.mockResolvedValueOnce(refusal(429, 'RATE_LIMITED'));
    expect(await recheckVideoRequest(UUID)).toEqual({ ok: false, code: 'rate_limited' });
    mocked.mockResolvedValueOnce(json(200, { status: 'weird' }));
    expect(await recheckVideoRequest(UUID)).toEqual({ ok: false, code: 'generic' });
  });
});

describe('deleteVideoRequest (12.12-12 task 3)', () => {
  it('DELETEs the id with no body and answers ok on 200 and on 204', async () => {
    mocked.mockResolvedValueOnce(json(200, { deleted: true }));
    expect(await deleteVideoRequest(UUID)).toEqual({ ok: true });
    mocked.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await deleteVideoRequest(UUID)).toEqual({ ok: true });
    const [path, init] = mocked.mock.calls[0] as [string, RequestInit];
    expect(path).toBe(`/v1/videos/manage/${UUID}`);
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
  });

  it('maps 404, 403, 409 and 429 to closed results and never throws for them', async () => {
    mocked.mockResolvedValueOnce(refusal(404, 'NOT_FOUND'));
    expect(await deleteVideoRequest(UUID)).toEqual({ ok: false, code: 'not_found' });
    mocked.mockResolvedValueOnce(refusal(403, 'FORBIDDEN'));
    expect(await deleteVideoRequest(UUID)).toEqual({ ok: false, code: 'forbidden' });
    mocked.mockResolvedValueOnce(refusal(409, 'CONFLICT', { videos: 'short_uses_post' }));
    expect(await deleteVideoRequest(UUID)).toEqual({ ok: false, code: 'short_uses_post' });
    mocked.mockResolvedValueOnce(refusal(429, 'RATE_LIMITED'));
    expect(await deleteVideoRequest(UUID)).toEqual({ ok: false, code: 'rate_limited' });
    mocked.mockResolvedValueOnce(json(500, { error: { code: 'BOOM' } }));
    expect(await deleteVideoRequest(UUID)).toEqual({ ok: false, code: 'generic' });
  });

  it('throws for a 401 so the caller can navigate', async () => {
    mocked.mockResolvedValueOnce(refusal(401, 'UNAUTHORIZED'));
    await expect(deleteVideoRequest(UUID)).rejects.toThrow();
  });
});
