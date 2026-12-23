import { describe, expect, it } from 'vitest';
import {
  buildNav,
  type NavLabels,
  type NavModule,
  PHONE_NARROW_PX,
  PHONE_TOP_CLUSTER_MAX,
  phoneChrome,
  phoneTopRow,
  withPhoneLayout,
} from '../ui';

/**
 * Phase 15-02 (MENU-07, MENU-08, MENU-09; D-1086, D-1087, UI-D-1092, UI-D-1093): the one pure function
 * that decides what the phone's top bar draws. It takes the top list `phoneChrome` returns and answers
 * the search pill, the icon cluster (at most five), the icon that leaves below 360px and the icon the
 * cap takes out of the bar.
 */

type Item = { key: string; badge?: 'unreadNotifications' | 'unreadConversations'; search?: object };

const item = (key: string): Item => ({ key });
const counter = (key: string, badge: Item['badge'] = 'unreadNotifications'): Item => ({
  key,
  badge,
});
const searchItem = (key: string): Item => ({ key, search: { label: 'Buscar' } });
const keys = (list: ReadonlyArray<{ key: string }>) => list.map((entry) => entry.key);

describe('phoneTopRow: the constants (MENU-08, MENU-09)', () => {
  it('the cluster holds at most 5 icons and the narrow rule starts at 360px', () => {
    expect(PHONE_TOP_CLUSTER_MAX).toBe(5);
    expect(PHONE_NARROW_PX).toBe(360);
  });
});

describe('phoneTopRow: the cap of five (MENU-09)', () => {
  it('six icons: the cluster keeps five and the last non-counter is the overflow', () => {
    const top = [
      item('a'),
      item('b'),
      item('c'),
      item('d'),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    const row = phoneTopRow(top);
    expect(keys(row.cluster)).toEqual(['a', 'b', 'c', 'n', 'm']);
    expect(keys(row.overflow)).toEqual(['d']);
    expect(row.cluster.length).toBeLessThanOrEqual(PHONE_TOP_CLUSTER_MAX);
  });

  it('exactly five icons leave the overflow empty (an array, never null)', () => {
    const top = [
      item('a'),
      item('b'),
      item('c'),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    const row = phoneTopRow(top);
    expect(keys(row.cluster)).toEqual(['a', 'b', 'c', 'n', 'm']);
    expect(row.overflow).toEqual([]);
    expect(Array.isArray(row.overflow)).toBe(true);
  });

  it('seven icons: the two that leave are the last two non-counters, in the order they came', () => {
    const top = [
      item('a'),
      item('b'),
      item('c'),
      item('d'),
      item('e'),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    const row = phoneTopRow(top);
    expect(keys(row.cluster)).toEqual(['a', 'b', 'c', 'n', 'm']);
    expect(keys(row.overflow)).toEqual(['d', 'e']);
  });

  it('a named item never leaves while an unnamed one is still in the cluster', () => {
    // phoneChrome puts the named items first and appends the unnamed: the unnamed ones leave first.
    const top = [
      item('named1'),
      item('named2'),
      item('named3'),
      item('unnamed1'),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    const row = phoneTopRow(top);
    expect(keys(row.overflow)).toEqual(['unnamed1']);
    expect(keys(row.cluster)).toEqual(['named1', 'named2', 'named3', 'n', 'm']);
  });

  it('a counter never leaves, even when only counters are left to take out', () => {
    const top = [
      counter('n1'),
      counter('n2'),
      counter('n3'),
      counter('n4'),
      counter('n5'),
      counter('n6'),
    ];
    const row = phoneTopRow(top);
    expect(row.cluster).toHaveLength(6);
    expect(row.overflow).toEqual([]);
  });
});

describe('phoneTopRow: the search (MENU-07)', () => {
  it('the first item carrying search is the pill, in neither list and not counted toward five', () => {
    const top = [
      item('a'),
      item('b'),
      searchItem('lupa'),
      item('c'),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    const row = phoneTopRow(top);
    expect(row.search).toBe(top[2]);
    expect(keys(row.cluster)).toEqual(['a', 'b', 'c', 'n', 'm']);
    expect(keys(row.overflow)).toEqual([]);
  });

  it('a second item carrying search stays an icon of the cluster', () => {
    const top = [searchItem('lupa'), searchItem('other'), counter('n')];
    const row = phoneTopRow(top);
    expect(row.search).toBe(top[0]);
    expect(keys(row.cluster)).toEqual(['other', 'n']);
  });

  it('the search item next to the overflow item never overflows', () => {
    const top = [
      item('a'),
      item('b'),
      item('c'),
      item('d'),
      searchItem('lupa'),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    const row = phoneTopRow(top);
    expect(row.search?.key).toBe('lupa');
    expect(keys(row.overflow)).toEqual(['d']);
  });

  it('a list holding only the search item answers an empty cluster and that item as search', () => {
    const only = searchItem('lupa');
    const row = phoneTopRow([only]);
    expect(row.search).toBe(only);
    expect(row.cluster).toEqual([]);
    expect(row.narrowHidden).toBeNull();
    expect(row.overflow).toEqual([]);
  });
});

describe('phoneTopRow: the icon that leaves below 360px (MENU-08)', () => {
  it('with exactly five icons it is the third non-counter by position', () => {
    const top = [
      item('a'),
      item('b'),
      item('c'),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    const row = phoneTopRow(top);
    expect(row.narrowHidden).toBe(top[2]);
  });

  it('a counter sitting between named items is skipped: the third NON-counter leaves', () => {
    const top = [
      item('a'),
      counter('n'),
      item('b'),
      item('c'),
      counter('m', 'unreadConversations'),
    ];
    const row = phoneTopRow(top);
    expect(row.cluster).toHaveLength(5);
    expect(row.narrowHidden).toBe(top[3]);
  });

  it('a counter is never chosen even when it is the third item of the row', () => {
    const top = [
      item('a'),
      item('b'),
      counter('n'),
      item('c'),
      counter('m', 'unreadConversations'),
    ];
    const row = phoneTopRow(top);
    expect(row.narrowHidden).toBe(top[3]);
    expect(row.narrowHidden?.badge).toBeUndefined();
  });

  it('with fewer than three non-counters it is the last non-counter', () => {
    const top = [item('a'), counter('n1'), counter('n2'), counter('n3'), item('b')];
    const row = phoneTopRow(top);
    expect(row.cluster).toHaveLength(5);
    expect(row.narrowHidden).toBe(top[4]);
  });

  it('with a single non-counter it is that one', () => {
    const top = [counter('n1'), counter('n2'), counter('n3'), counter('n4'), item('a')];
    expect(phoneTopRow(top).narrowHidden).toBe(top[4]);
  });

  it('five counters and no other icon answer null', () => {
    const top = [counter('n1'), counter('n2'), counter('n3'), counter('n4'), counter('n5')];
    expect(phoneTopRow(top).narrowHidden).toBeNull();
  });

  it('a cluster of four has no narrowHidden, five has one, six (capped to five) still has exactly one', () => {
    const four = [item('a'), item('b'), counter('n'), counter('m', 'unreadConversations')];
    expect(phoneTopRow(four).narrowHidden).toBeNull();
    const five = [
      item('a'),
      item('b'),
      item('c'),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    expect(phoneTopRow(five).narrowHidden).not.toBeNull();
    const six = [
      item('a'),
      item('b'),
      item('c'),
      item('d'),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    const row = phoneTopRow(six);
    expect(row.cluster).toHaveLength(5);
    expect(row.narrowHidden).toBe(six[2]);
  });

  it('a legacy menu (two named plus an unnamed appended slot) loses its third icon too, whatever its origin', () => {
    const top = [
      item('named1'),
      item('named2'),
      item('appended'),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    expect(phoneTopRow(top).narrowHidden).toBe(top[2]);
  });

  it('the icon that leaves is chosen by position, never by label or alphabetically', () => {
    const top = [
      item('z'),
      item('y'),
      item('x'),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    expect(phoneTopRow(top).narrowHidden?.key).toBe('x');
  });

  it('keys that differ only in case or accent are two items, none merged or trimmed', () => {
    const top = [
      item('Loja'),
      item('loja'),
      item('lójá'),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    const row = phoneTopRow(top);
    expect(keys(row.cluster)).toEqual(['Loja', 'loja', 'lójá', 'n', 'm']);
    expect(row.narrowHidden?.key).toBe('lójá');
  });
});

describe('phoneTopRow: empty, order and purity (MENU-07, MENU-09)', () => {
  it('an empty list answers an empty row', () => {
    expect(phoneTopRow([])).toEqual({
      cluster: [],
      search: undefined,
      narrowHidden: null,
      overflow: [],
    });
  });

  it('a frozen input passes, the objects are the input ones, in the input order', () => {
    const a = item('a');
    const b = item('b');
    const c = item('c');
    const d = item('d');
    const n = counter('n');
    const m = counter('m', 'unreadConversations');
    const input = Object.freeze([a, b, c, d, n, m]);
    const row = phoneTopRow(input);
    expect(row.cluster[0]).toBe(a);
    expect(row.cluster[1]).toBe(b);
    expect(row.cluster[2]).toBe(c);
    expect(row.cluster[3]).toBe(n);
    expect(row.cluster[4]).toBe(m);
    expect(row.overflow[0]).toBe(d);
    expect(input).toEqual([a, b, c, d, n, m]);
  });

  it('an overflow item is reported by the exact key it carries', () => {
    const top = [
      item('a'),
      item('b'),
      item('c'),
      item(' Árvore '),
      counter('n'),
      counter('m', 'unreadConversations'),
    ];
    expect(phoneTopRow(top).overflow.map((entry) => entry.key)).toEqual([' Árvore ']);
  });
});

describe('phoneChrome stays as it is (D-1087, UI-D-1096)', () => {
  const modules: NavModule[] = [
    {
      key: 'reels',
      nav: { label: 'Reels', icon: 'film', href: '/reels', order: 1, placement: 'topbar' },
    },
    {
      key: 'store',
      nav: { label: 'Loja', icon: 'shopping-bag', href: '/loja', order: 5, placement: 'topbar' },
    },
    {
      key: 'help',
      nav: { label: 'Ajuda', icon: 'search', href: '/ajuda', order: 6, placement: 'topbar' },
    },
    {
      key: 'extra',
      nav: { label: 'Extra', icon: 'search', href: '/extra', order: 7, placement: 'topbar' },
    },
    {
      key: 'notifications',
      nav: {
        label: 'Notificações',
        icon: 'bell',
        href: '/notificacoes',
        order: 10,
        placement: 'topbar',
        badge: 'unreadNotifications',
      },
    },
    {
      key: 'chat',
      nav: {
        label: 'Mensagens',
        icon: 'send',
        href: '/chat',
        order: 20,
        placement: 'topbar',
        badge: 'unreadConversations',
      },
    },
  ];
  const labels: NavLabels = { home: 'Início', profile: 'Perfil', module: () => null };

  it('three named top items still come back with the unnamed slot appended and the counters last: six, uncapped', () => {
    const nav = withPhoneLayout(buildNav(modules, labels), {
      bar: [],
      top: ['reels', 'store', 'help'],
      hidden: [],
    });
    const top = phoneChrome(nav.tabs, nav.topbar, nav.phoneLayout).top;
    expect(top.map((slot) => slot.key)).toEqual([
      'reels',
      'store',
      'help',
      'extra',
      'notifications',
      'chat',
    ]);
    const row = phoneTopRow(top);
    expect(keys(row.cluster)).toEqual(['reels', 'store', 'help', 'notifications', 'chat']);
    expect(keys(row.overflow)).toEqual(['extra']);
  });
});
