import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import { type VideosMemberTranslator, videoCardView } from '@/lib/videos-view';

/**
 * 12.12-10 Task 1 (VID-32; D-998, UI-D-1015, UI-D-1016): the pure card view, with a REAL translator over the real
 * pt-BR catalog.
 */
const t = createTranslator({
  locale: 'pt-BR',
  messages: loadMessages(join(process.cwd(), 'messages', 'pt-BR')),
  namespace: 'videos.member',
}) as unknown as VideosMemberTranslator;

const ID = '0e000000-0000-4000-8000-000000000001';
const ITEM = { id: ID, videoId: 'abcDEF123_-', title: 'Aula aberta' };

describe('videoCardView', () => {
  it('builds the href, keeps the 11-character id and names the card by its title', () => {
    expect(videoCardView({ ...ITEM, description: 'Uma conversa' }, t)).toEqual({
      id: ID,
      href: `/videos/${ID}`,
      videoId: 'abcDEF123_-',
      title: 'Aula aberta',
      description: 'Uma conversa',
      unavailable: false,
      name: 'Aula aberta',
    });
  });

  it('an absent or blank description is null (the card then draws no block)', () => {
    expect(videoCardView(ITEM, t).description).toBeNull();
    expect(videoCardView({ ...ITEM, description: '' }, t).description).toBeNull();
    expect(videoCardView({ ...ITEM, description: '  \n ' }, t).description).toBeNull();
  });

  it('a flagged item names the card with the unavailable sentence and the title interpolated', () => {
    const view = videoCardView({ ...ITEM, unavailable: true }, t);
    expect(view.unavailable).toBe(true);
    expect(view.name).toBe('Aula aberta, indisponível no YouTube');
  });

  it('a title with markup and quotes stays plain text in the name', () => {
    const view = videoCardView({ ...ITEM, title: 'Ele disse "oi" <b>x</b>', unavailable: true }, t);
    expect(view.name).toBe('Ele disse "oi" <b>x</b>, indisponível no YouTube');
  });
});
