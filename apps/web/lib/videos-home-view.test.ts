import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import {
  FILTER_PILL_KEYS,
  type FilterPillsInput,
  featuredCardView,
  filterPills,
} from '@/lib/videos-home-view';

/**
 * 12.12-14 (VID-30; D-996; UI-D-1006 to UI-D-1009; EDGE-VID-38, EDGE-VID-30): the pills of the row. A REAL translator
 * over the real pt-BR catalog, so the labels are the catalog's words and not literals of this file.
 */

const t = createTranslator({
  locale: 'pt-BR',
  messages: loadMessages(),
  namespace: 'videos.home',
} as never) as unknown as FilterPillsInput['t'];

const MEMBER: FilterPillsInput = {
  modules: ['feed', 'stories', 'courses', 'videos', 'events'],
  permissions: ['feed.post.create'],
  hasVisible: true,
  t,
};

const keys = (input: FilterPillsInput) => filterPills(input).map((pill) => pill.key);

describe('filterPills: the five pills, their gates and their order (UI-D-1008)', () => {
  it('1. a member of a tenant with everything on gets the five pills in the fixed order, each a link to its own screen', () => {
    expect(filterPills(MEMBER)).toEqual([
      { key: 'all', href: '/inicio', label: 'Tudo', current: true },
      { key: 'courses', href: '/area-membros/cursos', label: 'Cursos', current: false },
      { key: 'videos', href: '/videos', label: 'Vídeos', current: false },
      { key: 'events', href: '/eventos', label: 'Eventos', current: false },
      { key: 'lives', href: '/area-membros/lives', label: 'Lives', current: false },
    ]);
    expect(FILTER_PILL_KEYS).toEqual(['all', 'courses', 'videos', 'events', 'lives']);
  });

  it('2. a viewer holding courses.manage gets the manager hrefs for Cursos and Lives (EDGE-VID-30)', () => {
    const pills = filterPills({ ...MEMBER, permissions: ['courses.manage'] });
    expect(pills.find((pill) => pill.key === 'courses')?.href).toBe('/cursos');
    expect(pills.find((pill) => pill.key === 'lives')?.href).toBe('/cursos/lives');
    expect(pills.find((pill) => pill.key === 'videos')?.href).toBe('/videos');
  });

  it('3. Cursos and Lives need the courses module, Eventos the events module, each on its own', () => {
    expect(keys({ ...MEMBER, modules: ['videos', 'events'] })).toEqual(['all', 'videos', 'events']);
    expect(keys({ ...MEMBER, modules: ['videos', 'courses'] })).toEqual([
      'all',
      'courses',
      'videos',
      'lives',
    ]);
  });

  it('4. Vídeos needs the videos module AND a visible video: either gate failing leaves the others in place', () => {
    expect(keys({ ...MEMBER, hasVisible: false })).toEqual(['all', 'courses', 'events', 'lives']);
    expect(keys({ ...MEMBER, modules: ['courses', 'events'], hasVisible: true })).toEqual([
      'all',
      'courses',
      'events',
      'lives',
    ]);
  });

  it('5. the order is fixed whatever order the bootstrap lists its modules in (EDGE-VID-38 ordering)', () => {
    const orders = [
      ['feed', 'stories', 'courses', 'videos', 'events'],
      ['events', 'videos', 'courses', 'stories', 'feed'],
      ['videos', 'feed', 'events', 'stories', 'courses'],
    ];
    const results = orders.map((modules) => keys({ ...MEMBER, modules }));
    expect(results[0]).toEqual(['all', 'courses', 'videos', 'events', 'lives']);
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
  });

  it('6. when only Tudo would remain there is no row at all: an empty list (UI-D-1009)', () => {
    expect(filterPills({ ...MEMBER, modules: ['feed', 'stories'] })).toEqual([]);
    expect(filterPills({ ...MEMBER, modules: ['feed', 'videos'], hasVisible: false })).toEqual([]);
    expect(filterPills({ ...MEMBER, modules: [] })).toEqual([]);
  });

  it('7. one extra pill besides Tudo is enough for a two-cell row (EDGE-VID-38 adjacency)', () => {
    expect(keys({ ...MEMBER, modules: ['videos'] })).toEqual(['all', 'videos']);
    expect(keys({ ...MEMBER, modules: ['events'], hasVisible: false })).toEqual(['all', 'events']);
  });

  it('8. Tudo is the only current pill, and the labels are the catalog words', () => {
    const pills = filterPills(MEMBER);
    expect(pills.filter((pill) => pill.current).map((pill) => pill.key)).toEqual(['all']);
    expect(pills.map((pill) => pill.label)).toEqual([
      'Tudo',
      'Cursos',
      'Vídeos',
      'Eventos',
      'Lives',
    ]);
  });
});

describe('featuredCardView: what the card draws (UI-D-1011, UI-D-1012; EDGE-VID-31)', () => {
  const ID = '3f1c7a52-8a43-4d0b-9d5e-2f6a1b9c0d11';
  const FEATURED = {
    id: ID,
    videoId: 'dQw4w9WgXcQ',
    title: 'Aula aberta',
    description: 'Uma conversa',
  };

  it('1. a featured video gives its page, title, description, the accessible name and the available state', () => {
    expect(featuredCardView(FEATURED, t)).toEqual({
      href: `/videos/${ID}`,
      videoId: 'dQw4w9WgXcQ',
      title: 'Aula aberta',
      description: 'Uma conversa',
      name: 'Assistir: Aula aberta',
      unavailable: false,
    });
  });

  it('2. a missing featured video draws no card (null, undefined)', () => {
    expect(featuredCardView(null, t)).toBeNull();
    expect(featuredCardView(undefined, t)).toBeNull();
  });

  it('3. an id that is not a uuid draws no card, so the web never links an address it cannot route (T-12.12-81)', () => {
    for (const id of ['', 'gerenciar', '123', `${ID}/../x`, `${ID}?a=1`, 'javascript:alert(1)']) {
      expect(featuredCardView({ ...FEATURED, id }, t)).toBeNull();
    }
  });

  it('4. a blank or missing description is none, a real one is kept as it came', () => {
    expect(featuredCardView({ ...FEATURED, description: '   ' }, t)?.description).toBeNull();
    expect(featuredCardView({ ...FEATURED, description: '' }, t)?.description).toBeNull();
    const { description: _omit, ...without } = FEATURED;
    expect(featuredCardView(without, t)?.description).toBeNull();
    expect(featuredCardView({ ...FEATURED, description: ' Texto ' }, t)?.description).toBe(
      ' Texto ',
    );
  });

  it('5. unavailable true is carried; the name keeps the title, whatever its length', () => {
    expect(featuredCardView({ ...FEATURED, unavailable: true }, t)?.unavailable).toBe(true);
    expect(featuredCardView({ ...FEATURED, title: 'A' }, t)?.name).toBe('Assistir: A');
    const longest = 'L'.repeat(300);
    expect(featuredCardView({ ...FEATURED, title: longest }, t)?.name).toBe(`Assistir: ${longest}`);
  });
});
