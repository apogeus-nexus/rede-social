// @vitest-environment node

import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import { apiFetch } from '@/lib/api';

/**
 * 12.12-12 Task 1 (VID-33; D-991, UI-D-1038): the management list's paging and refresh actions. A server action is a
 * public endpoint, so a bad cursor is refused HERE before any request; a valid one is forwarded verbatim; the page
 * comes back as finished row views; a failure is the closed word; a navigation the loader performs is not swallowed.
 * The transport (`apiFetch`) and the router are stubbed; the loader and the row view are real.
 */

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));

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
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

const actions = await import('./actions');
const mocked = vi.mocked(apiFetch);
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const ID = '0e000000-0000-4000-8000-000000000001';
const PAGE = {
  items: [
    {
      id: ID,
      videoId: 'abcDEF123_-',
      kind: 'long',
      title: 'Aula',
      inSection: true,
      featured: true,
      unavailable: true,
      links: { lesson: 2, live: 0, event: 0 },
    },
  ],
  nextCursor: 'c3',
};

beforeEach(() => {
  mocked.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('loadMoreManageAction', () => {
  it.each([
    ['empty', ''],
    ['oversized', 'x'.repeat(513)],
    ['not a string', undefined as unknown as string],
  ])('refuses a %s cursor with no request', async (_name, cursor) => {
    expect(await actions.loadMoreManageAction(cursor)).toEqual({ ok: false, code: 'generic' });
    expect(mocked).not.toHaveBeenCalled();
  });

  it('forwards a valid cursor verbatim and answers the finished row views', async () => {
    mocked.mockResolvedValue(json(200, PAGE));
    const out = await actions.loadMoreManageAction('opaque.cursor/+=');
    expect(mocked.mock.calls[0]?.[0]).toBe('/v1/videos/manage?cursor=opaque.cursor%2F%2B%3D');
    expect(out).toMatchObject({
      ok: true,
      nextCursor: 'c3',
      items: [
        {
          id: ID,
          href: `/videos/gerenciar/${ID}`,
          name: 'Aula, indisponível no YouTube',
          pills: [
            { key: 'section' },
            { key: 'lesson', label: 'Aula ×2' },
            { key: 'featured' },
            { key: 'unavailable' },
          ],
        },
      ],
    });
  });

  it('answers the closed word when the page could not be read', async () => {
    mocked.mockResolvedValue(json(500, { error: { code: 'BOOM' } }));
    expect(await actions.loadMoreManageAction('c')).toEqual({ ok: false, code: 'generic' });
  });

  it('does not swallow a navigation the loader performs', async () => {
    mocked.mockResolvedValue(json(401, { error: { code: 'UNAUTHORIZED' } }));
    await expect(actions.loadMoreManageAction('c')).rejects.toThrow('redirect:/entrar');
  });
});

describe('refreshManageAction', () => {
  it('reads page 1 with no cursor', async () => {
    mocked.mockResolvedValue(json(200, { items: [], nextCursor: null }));
    expect(await actions.refreshManageAction()).toEqual({ ok: true, items: [], nextCursor: null });
    expect(mocked.mock.calls[0]?.[0]).toBe('/v1/videos/manage');
  });

  it('answers the closed word on a failure', async () => {
    mocked.mockResolvedValue(json(500, { error: { code: 'BOOM' } }));
    expect(await actions.refreshManageAction()).toEqual({ ok: false, code: 'generic' });
  });
});

describe('module surface', () => {
  it('exports exactly the two actions', () => {
    expect(Object.keys(actions).sort()).toEqual(['loadMoreManageAction', 'refreshManageAction']);
  });
});
