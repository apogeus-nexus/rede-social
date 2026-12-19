import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import { manageRowView, type VideosManageTranslator, youtubeWatchUrl } from './videos-manage-view';

/**
 * 12.12-12 (VID-33; D-991, UI-D-1037; E11): the pure view of a management row, against the REAL pt-BR catalog.
 */
const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
const t = createTranslator({
  locale: 'pt-BR',
  messages,
  namespace: 'admin.videosManage',
}) as unknown as VideosManageTranslator;

const ID = 'dQw4w9WgXcQ';
const UUID = '00000000-0000-4000-8000-000000000001';
const POST = '00000000-0000-4000-8000-0000000000aa';

const item = (over: Record<string, unknown> = {}) =>
  ({
    id: UUID,
    videoId: ID,
    kind: 'long',
    title: 'Aula de abertura',
    inSection: true,
    featured: false,
    links: { lesson: 0, live: 0, event: 0 },
    ...over,
  }) as Parameters<typeof manageRowView>[0];

describe('manageRowView', () => {
  it('links a long video to its edit screen and names it by its title', () => {
    const view = manageRowView(item(), t);
    expect(view).toMatchObject({
      href: `/videos/gerenciar/${UUID}`,
      title: 'Aula de abertura',
      meta: 'Vídeo longo',
      name: 'Aula de abertura',
      unavailable: false,
    });
  });

  it('links a Short to its post and uses the caption excerpt as the title', () => {
    const view = manageRowView(
      item({
        kind: 'short',
        title: '',
        inSection: false,
        postId: POST,
        captionExcerpt: 'Dica rápida',
      }),
      t,
    );
    expect(view).toMatchObject({ href: `/post/${POST}`, title: 'Dica rápida', meta: 'Short' });
  });

  it('falls back to the catalog word for a Short with an empty caption and has no link without a post', () => {
    const view = manageRowView(item({ kind: 'short', title: '', inSection: false }), t);
    expect(view.title).toBe('Short');
    expect(view.href).toBeNull();
    const blank = manageRowView(
      item({ kind: 'short', inSection: false, postId: POST, captionExcerpt: '   ' }),
      t,
    );
    expect(blank.title).toBe('Short');
  });

  it('draws the pills in the fixed order, a count only above one', () => {
    const view = manageRowView(
      item({
        featured: true,
        unavailable: true,
        links: { lesson: 2, live: 1, event: 3 },
      }),
      t,
    );
    expect(view.pills.map((pill) => [pill.key, pill.label, pill.tone])).toEqual([
      ['section', 'Vídeos', 'neutral'],
      ['lesson', 'Aula ×2', 'neutral'],
      ['live', 'Live', 'neutral'],
      ['event', 'Evento ×3', 'neutral'],
      ['featured', 'Em destaque', 'brand'],
      ['unavailable', 'Indisponível no YouTube', 'warning'],
    ]);
  });

  it('draws only the pills the video has', () => {
    expect(manageRowView(item({ inSection: false }), t).pills).toEqual([]);
    expect(
      manageRowView(
        item({ inSection: false, links: { lesson: 1, live: 0, event: 0 } }),
        t,
      ).pills.map((pill) => pill.label),
    ).toEqual(['Aula']);
  });

  it('ends the accessible name of a flagged row with the unavailable words', () => {
    const view = manageRowView(item({ unavailable: true }), t);
    expect(view.unavailable).toBe(true);
    expect(view.name).toBe('Aula de abertura, indisponível no YouTube');
  });
});

describe('youtubeWatchUrl (T-12.12-70)', () => {
  it('builds the watch address only from an id that passes the shared rule', () => {
    expect(youtubeWatchUrl(ID)).toBe(`https://www.youtube.com/watch?v=${ID}`);
  });

  it.each([
    ['too short', 'abc'],
    ['an injection', 'x"onload=1&v=abcdefghijk'],
    ['a url', 'https://evil.test/x'],
    ['empty', ''],
    ['padded', ` ${ID}`],
  ])('answers null for %s', (_name, value) => {
    expect(youtubeWatchUrl(value)).toBeNull();
  });
});
