// @vitest-environment node

import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';

/**
 * 12.12-10 Task 2 (VID-32; D-995, UI-D-1015): the paging and refresh actions of the Vídeos list. A server action is
 * a public endpoint, so a bad cursor is refused HERE before any request; a valid one is forwarded verbatim; the page
 * comes back as finished card views; a failure is the closed word; a redirect the loader performs is not swallowed.
 * The module exports exactly the two actions (a `'use server'` file cannot re-export, and types are erased).
 */

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
const mocks = vi.hoisted(() => ({ loadVideosPage: vi.fn() }));

vi.mock('@/lib/videos', () => ({
  loadVideosPage: (...args: unknown[]) => mocks.loadVideosPage(...args),
}));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

const actions = await import('./actions');

const ID = '0e000000-0000-4000-8000-000000000001';
const ID2 = '0e000000-0000-4000-8000-000000000002';
const PAGE = {
  items: [
    { id: ID, videoId: 'abcDEF123_-', title: 'Aula', description: 'texto' },
    { id: ID2, videoId: 'zzzDEF123_-', title: 'Outra', unavailable: true as const },
  ],
  nextCursor: 'c3',
};

beforeEach(() => mocks.loadVideosPage.mockReset());

describe('loadMoreVideosAction', () => {
  it.each([
    ['empty', ''],
    ['oversized', 'x'.repeat(601)],
  ])('refuses a %s cursor with no request', async (_name, cursor) => {
    expect(await actions.loadMoreVideosAction(cursor)).toEqual({ ok: false, code: 'generic' });
    expect(mocks.loadVideosPage).not.toHaveBeenCalled();
  });

  it('refuses a cursor that is not a string with no request', async () => {
    const bad = (await actions.loadMoreVideosAction(undefined as unknown as string)) as unknown;
    expect(bad).toEqual({ ok: false, code: 'generic' });
    expect(mocks.loadVideosPage).not.toHaveBeenCalled();
  });

  it('forwards a valid cursor verbatim (never parsed) and answers the finished card views', async () => {
    mocks.loadVideosPage.mockResolvedValue(PAGE);
    const cursor = 'eyJ0IjoiMjAyNi0xMi0xOSIsImkiOiJ4In0=';
    const result = await actions.loadMoreVideosAction(cursor);
    expect(mocks.loadVideosPage).toHaveBeenCalledWith({ cursor });
    expect(result).toEqual({
      ok: true,
      nextCursor: 'c3',
      items: [
        {
          id: ID,
          href: `/videos/${ID}`,
          videoId: 'abcDEF123_-',
          title: 'Aula',
          description: 'texto',
          unavailable: false,
          name: 'Aula',
        },
        {
          id: ID2,
          href: `/videos/${ID2}`,
          videoId: 'zzzDEF123_-',
          title: 'Outra',
          description: null,
          unavailable: true,
          name: 'Outra, indisponível no YouTube',
        },
      ],
    });
  });

  it('answers the closed failure word when the loader could not read', async () => {
    mocks.loadVideosPage.mockResolvedValue(null);
    expect(await actions.loadMoreVideosAction('c2')).toEqual({ ok: false, code: 'generic' });
  });

  it('does not swallow a navigation the loader performs', async () => {
    mocks.loadVideosPage.mockRejectedValue(
      Object.assign(new Error('redirect:/entrar'), { to: '/entrar' }),
    );
    await expect(actions.loadMoreVideosAction('c2')).rejects.toMatchObject({ to: '/entrar' });
  });
});

describe('refreshVideosAction', () => {
  it('asks page 1 (no cursor) and answers the same shape', async () => {
    mocks.loadVideosPage.mockResolvedValue({ items: [], nextCursor: null });
    expect(await actions.refreshVideosAction()).toEqual({ ok: true, items: [], nextCursor: null });
    expect(mocks.loadVideosPage).toHaveBeenCalledWith({});
  });

  it('answers the failure word for an unreadable page', async () => {
    mocks.loadVideosPage.mockResolvedValue(null);
    expect(await actions.refreshVideosAction()).toEqual({ ok: false, code: 'generic' });
  });
});

describe('the module surface', () => {
  it('exports exactly the two actions and re-exports nothing', () => {
    expect(Object.keys(actions).sort()).toEqual(['loadMoreVideosAction', 'refreshVideosAction']);
  });
});
