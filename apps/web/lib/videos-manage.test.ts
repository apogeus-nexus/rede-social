import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '@/lib/api';
import { ApiClientError } from '@/lib/bootstrap';
import {
  callStaff,
  getTargets,
  importLongVideoRequest,
  publishShortRequest,
  readYouTubeLinkRequest,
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
