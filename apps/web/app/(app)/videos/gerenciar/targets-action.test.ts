// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '@/lib/api';
import { loadTargetsAction } from './targets-action';

/**
 * 12.12-11 Task 3 (VID-33; D-992): the picker's loader. `kind` is validated against the closed set and `q` at most 80
 * characters BEFORE any request; the call is `GET /v1/videos/manage/targets` with the limit; the answer is plain data
 * or `{ ok: false }`; a refusal the shell knows is a navigation.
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
const UUID = '00000000-0000-4000-8000-000000000001';

beforeEach(() => {
  mocked.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('loadTargetsAction', () => {
  it.each([
    [{ kind: 'course' }],
    [{ kind: 'lesson', q: 'x'.repeat(81) }],
    [{ kind: 'lesson', extra: 1 }],
    [{}],
    [null],
  ])('refuses %j before any request', async (input) => {
    expect(await loadTargetsAction(input)).toEqual({ ok: false });
    expect(mocked).not.toHaveBeenCalled();
  });

  it('forwards kind, q and the limit and answers the items as plain data', async () => {
    mocked.mockResolvedValue(
      json(200, {
        items: [
          { id: UUID, title: 'Aula 1', context: 'Curso A', gated: true, hasVideo: true },
          { id: '00000000-0000-4000-8000-000000000002', title: 'Aula 2', gated: false },
        ],
      }),
    );
    const res = await loadTargetsAction({ kind: 'lesson', q: 'au' });
    expect(res).toEqual({
      ok: true,
      items: [
        { id: UUID, title: 'Aula 1', context: 'Curso A', gated: true, hasVideo: true },
        { id: '00000000-0000-4000-8000-000000000002', title: 'Aula 2', gated: false },
      ],
    });
    expect(mocked.mock.calls[0]?.[0]).toBe('/v1/videos/manage/targets?kind=lesson&q=au&limit=30');
  });

  it('sends no q for an empty search', async () => {
    mocked.mockResolvedValue(json(200, { items: [] }));
    expect(await loadTargetsAction({ kind: 'event', q: '' })).toEqual({ ok: true, items: [] });
    expect(mocked.mock.calls[0]?.[0]).toBe('/v1/videos/manage/targets?kind=event&limit=30');
  });

  it('answers { ok: false } for a failure and navigates for a 401', async () => {
    mocked.mockResolvedValueOnce(json(500, { error: { code: 'BOOM' } }));
    expect(await loadTargetsAction({ kind: 'live' })).toEqual({ ok: false });
    mocked.mockResolvedValueOnce(json(401, { error: { code: 'UNAUTHORIZED' } }));
    await expect(loadTargetsAction({ kind: 'live' })).rejects.toThrow('redirect:/entrar');
  });
});
