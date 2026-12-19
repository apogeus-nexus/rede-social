// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '@/lib/api';
import { importLongVideoAction, publishShortAction, readYouTubeLinkAction } from './actions';

/**
 * 12.12-11 Task 1 (VID-33; D-988, D-989; T-12.12-62, T-12.12-64, T-12.12-66): the import screen's actions. A link the
 * shared parser refuses never makes a request; an import body is validated by the contract's strict schema first
 * (a title of 101 code points is refused locally); a refusal the shell knows becomes a navigation.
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

const mocked = vi.mocked(apiFetch);
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const ID = 'dQw4w9WgXcQ';
const UUID = '00000000-0000-4000-8000-000000000001';
const BODY = {
  videoId: ID,
  title: 'Aula',
  destinations: { section: true, lessons: [], lives: [], events: [] },
};

beforeEach(() => {
  mocked.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('readYouTubeLinkAction', () => {
  it.each([
    'not a link',
    'https://evil.example/watch?v=dQw4w9WgXcQ',
    'https://user:pw@www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com:8080/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
    '',
  ])('refuses %j with invalid_link and makes no request', async (link) => {
    expect(await readYouTubeLinkAction(link)).toEqual({ ok: false, code: 'invalid_link' });
    expect(mocked).not.toHaveBeenCalled();
  });

  it('reads a valid link', async () => {
    mocked.mockResolvedValue(
      json(200, { videoId: ID, coverId: ID, suggestedKind: 'long', certainty: 'none' }),
    );
    const res = await readYouTubeLinkAction(`https://youtu.be/${ID}`);
    expect(res.ok).toBe(true);
    expect(mocked).toHaveBeenCalledTimes(1);
  });

  it('navigates for a 401 and answers generic for an unexpected failure', async () => {
    mocked.mockResolvedValueOnce(json(401, { error: { code: 'UNAUTHORIZED' } }));
    await expect(readYouTubeLinkAction(`https://youtu.be/${ID}`)).rejects.toThrow(
      'redirect:/entrar',
    );
    mocked.mockRejectedValueOnce(new Error('network down'));
    expect(await readYouTubeLinkAction(`https://youtu.be/${ID}`)).toEqual({
      ok: false,
      code: 'generic',
    });
  });
});

describe('importLongVideoAction', () => {
  it('validates with importVideoBodySchema BEFORE any request: 101 code points is refused locally', async () => {
    const res = await importLongVideoAction({ ...BODY, title: '😀'.repeat(101) });
    expect(res).toEqual({ ok: false, code: 'generic' });
    expect(mocked).not.toHaveBeenCalled();
  });

  it('refuses an extra key and an empty destination set without a request', async () => {
    expect(await importLongVideoAction({ ...BODY, kind: 'short' })).toEqual({
      ok: false,
      code: 'generic',
    });
    expect(
      await importLongVideoAction({
        ...BODY,
        destinations: { section: false, lessons: [], lives: [], events: [] },
      }),
    ).toEqual({ ok: false, code: 'generic' });
    expect(mocked).not.toHaveBeenCalled();
  });

  it('accepts 100 emoji (code points) and imports', async () => {
    mocked.mockResolvedValue(json(201, { id: UUID }));
    const res = await importLongVideoAction({ ...BODY, title: '😀'.repeat(100) });
    expect(res).toEqual({ ok: true, id: UUID });
  });

  it('answers the closed code of a refusal and never a message', async () => {
    mocked.mockResolvedValue(
      json(409, {
        error: { code: 'CONFLICT', message: 'segredo', details: { videos: 'already_imported' } },
      }),
    );
    const res = await importLongVideoAction(BODY);
    expect(res).toEqual({ ok: false, code: 'already_imported' });
    expect(JSON.stringify(res)).not.toContain('segredo');
  });
});

describe('publishShortAction', () => {
  it('validates with createYoutubePostSchema BEFORE any request (extra key, bad id, caption over the cap)', async () => {
    expect(await publishShortAction({ videoId: 'short', caption: '' })).toEqual({
      ok: false,
      code: 'generic',
    });
    expect(await publishShortAction({ videoId: ID, kind: 'short' })).toEqual({
      ok: false,
      code: 'generic',
    });
    expect(await publishShortAction({ videoId: ID, caption: 'x'.repeat(2201) })).toEqual({
      ok: false,
      code: 'generic',
    });
    expect(mocked).not.toHaveBeenCalled();
  });

  it('posts to the feed route and answers the post id', async () => {
    mocked.mockResolvedValue(json(201, { id: UUID }));
    expect(await publishShortAction({ videoId: ID, caption: 'oi' })).toEqual({
      ok: true,
      id: UUID,
    });
    expect(mocked.mock.calls[0]?.[0]).toBe('/v1/feed/posts/youtube');
  });

  it('answers a closed code and navigates for a 401', async () => {
    mocked.mockResolvedValueOnce(
      json(400, { error: { code: 'VALIDATION_FAILED', details: { videos: 'not_found' } } }),
    );
    expect(await publishShortAction({ videoId: ID })).toEqual({ ok: false, code: 'not_found' });
    mocked.mockResolvedValueOnce(json(401, { error: { code: 'UNAUTHORIZED' } }));
    await expect(publishShortAction({ videoId: ID })).rejects.toThrow('redirect:/entrar');
  });
});
