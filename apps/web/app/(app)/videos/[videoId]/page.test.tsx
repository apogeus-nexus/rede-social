// @vitest-environment node

import { join } from 'node:path';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';

/**
 * 12.12-10 Task 1 (VID-32; D-998, UI-D-1018..UI-D-1021; T-12.12-56, T-12.12-58): the page of one video. A non-uuid id
 * is `notFound()` with NO request; the API's 404 is `notFound()`; a found video draws the back link without a title,
 * the player in embed mode, the single `h1` and the description.
 */

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
const mocks = vi.hoisted(() => ({
  loadVideo: vi.fn(),
}));

class NotFound extends Error {}
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new NotFound('notFound');
  },
}));
vi.mock('@/lib/videos', () => ({ loadVideo: (...args: unknown[]) => mocks.loadVideo(...args) }));
vi.mock('@/components/videos/YouTubePlayer', () => ({ YouTubePlayer: () => null }));
vi.mock('@/app/(app)/cursos/ReadMoreText', () => ({ ReadMoreText: () => null }));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

const { default: Page } = await import('./page');
const { YouTubePlayer } = await import('@/components/videos/YouTubePlayer');
const { ReadMoreText } = await import('@/app/(app)/cursos/ReadMoreText');

const ID = '0e000000-0000-4000-8000-000000000001';
const VIDEO = { id: ID, videoId: 'abcDEF123_-', title: 'Uma aula aberta' };

beforeEach(() => {
  mocks.loadVideo.mockReset();
});

const call = (videoId: string) => Page({ params: Promise.resolve({ videoId }) });

interface Parts {
  header: ReactElement<Record<string, unknown>>;
  player: ReactElement<Record<string, unknown>>;
  h1: ReactElement<{ children: string; className: string }>;
  rest: ReactElement<{ children: unknown; className?: string }>[];
}
function parts(tree: ReactElement): Parts {
  const column = (tree.props as { children: ReactElement[] }).children;
  const body = (column[1] as ReactElement<{ children: unknown[] }>).props.children as (
    | ReactElement
    | null
    | false
  )[];
  return {
    header: column[0] as ReactElement<Record<string, unknown>>,
    player: body[0] as ReactElement<Record<string, unknown>>,
    h1: body[1] as Parts['h1'],
    rest: body.slice(2).filter(Boolean) as Parts['rest'],
  };
}

describe('/videos/{id}: the gate', () => {
  it.each(['gerenciar', 'home', 'abc', '../x', '0e000000-0000-4000-8000-00000000000'])(
    'a non-uuid id (%s) is notFound() with NO request',
    async (id) => {
      await expect(call(id)).rejects.toBeInstanceOf(NotFound);
      expect(mocks.loadVideo).not.toHaveBeenCalled();
    },
  );

  it('the API 404 (not a live Section row, whatever the reason) is notFound()', async () => {
    mocks.loadVideo.mockResolvedValue({ status: 'not_found' });
    await expect(call(ID)).rejects.toBeInstanceOf(NotFound);
    expect(mocks.loadVideo).toHaveBeenCalledWith(ID);
  });

  it('a failure other than the 404 is thrown to the segment boundary, not swallowed', async () => {
    mocks.loadVideo.mockRejectedValue(new Error('boom'));
    await expect(call(ID)).rejects.toThrow('boom');
  });
});

describe('/videos/{id}: a found video', () => {
  it('draws the back link to /videos and NO title in the header', async () => {
    mocks.loadVideo.mockResolvedValue({ status: 'ok', video: VIDEO });
    const { header } = parts((await call(ID)) as ReactElement);
    expect(header.props).toMatchObject({ backHref: '/videos', backLabel: 'Voltar' });
    expect(header.props.title).toBeUndefined();
  });

  it('mounts the player in embed mode with the maxres cover and the server flag', async () => {
    mocks.loadVideo.mockResolvedValue({ status: 'ok', video: { ...VIDEO, unavailable: true } });
    const { player } = parts((await call(ID)) as ReactElement);
    expect(player.type).toBe(YouTubePlayer);
    expect(player.props).toMatchObject({
      videoId: 'abcDEF123_-',
      title: 'Uma aula aberta',
      mode: 'embed',
      coverSize: 'maxresdefault',
      unavailable: true,
    });
  });

  it('the single h1 is the title, 20/700, wrapping and never truncated', async () => {
    const long = 'palavra '.repeat(40).trim();
    mocks.loadVideo.mockResolvedValue({ status: 'ok', video: { ...VIDEO, title: long } });
    const { h1 } = parts((await call(ID)) as ReactElement);
    expect(h1.type).toBe('h1');
    expect(h1.props.children).toBe(long);
    for (const klass of ['text-xl', 'font-bold']) expect(h1.props.className).toContain(klass);
    expect(h1.props.className).not.toContain('truncate');
    expect(h1.props.className).not.toContain('line-clamp');
  });

  it('draws the description through ReadMoreText clamped at four lines with the catalog labels', async () => {
    mocks.loadVideo.mockResolvedValue({
      status: 'ok',
      video: { ...VIDEO, description: 'linha um\nlinha dois' },
    });
    const withText = parts((await call(ID)) as ReactElement);
    expect(withText.rest).toHaveLength(1);
    const block = withText.rest[0] as ReactElement<Record<string, unknown>>;
    expect(block.type).toBe(ReadMoreText);
    expect(block.props).toMatchObject({
      text: 'linha um\nlinha dois',
      clampLines: 4,
      moreLabel: 'Ver mais',
      lessLabel: 'Ver menos',
    });
    expect(typeof block.props.id).toBe('string');
  });

  it('draws no description block at all without one (empty, blank or absent)', async () => {
    mocks.loadVideo.mockResolvedValue({ status: 'ok', video: { ...VIDEO, description: '   ' } });
    expect(parts((await call(ID)) as ReactElement).rest).toHaveLength(0);
    mocks.loadVideo.mockResolvedValue({ status: 'ok', video: { ...VIDEO, description: '' } });
    expect(parts((await call(ID)) as ReactElement).rest).toHaveLength(0);
    mocks.loadVideo.mockResolvedValue({ status: 'ok', video: VIDEO });
    expect(parts((await call(ID)) as ReactElement).rest).toHaveLength(0);
  });
});
