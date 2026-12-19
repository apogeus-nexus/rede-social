import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import { FILTER_PILL_KEYS, type FilterPillsInput, filterPills } from '@/lib/videos-home-view';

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
