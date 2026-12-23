import { join } from 'node:path';
import type { NavItem, NavModule, ShellNav } from '@rede-social/core/ui';
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import { type PhoneShortcut, phoneShellNav, phoneShortcuts } from './phone-shortcuts';

/**
 * Phase 15-03 (MENU-09, MENU-11; D-1086, D-1087, UI-D-1095): the rows of the profile menu's "Atalhos
 * do topo" group, computed from the same top list and the same helper the phone's top bar reads.
 */

// `phoneShellNav` goes through `shellTabs`, which reads the registry, which reaches the server's env.
vi.mock('@/lib/env', () => ({
  env: {
    API_URL: 'http://api.test',
    PLATFORM_HOST: 'rede-social.test',
    NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
  },
}));

const item = (key: string, extra: Partial<NavItem> = {}): NavItem => ({
  key,
  href: `/${key}`,
  icon: 'bell',
  label: `Label ${key}`,
  ...extra,
});
const counter = (key: string, badge: NavItem['badge'] = 'unreadNotifications') =>
  item(key, { badge });

const tabs = [item('home'), item('profile')];
const navOf = (topbar: NavItem[]): ShellNav => ({ tabs, topbar });
/** Three plain icons and the two counters: exactly five, the cluster the narrow rule applies to. */
const FIVE = [
  item('a'),
  item('b'),
  item('c'),
  counter('notifications'),
  counter('chat', 'unreadConversations'),
];

describe('phoneShortcuts: empty (MENU-11)', () => {
  it('is empty when the top holds four icons or fewer', () => {
    expect(phoneShortcuts(navOf([item('a'), item('b'), counter('n'), counter('c')]), null)).toEqual(
      [],
    );
  });

  it('is empty when the top holds only counters, or nothing, or the nav has no top slot', () => {
    expect(
      phoneShortcuts(navOf([counter('n'), counter('c', 'unreadConversations')]), null),
    ).toEqual([]);
    expect(phoneShortcuts(navOf([]), null)).toEqual([]);
    expect(phoneShortcuts({ tabs: [], topbar: [] }, null)).toEqual([]);
  });
});

describe('phoneShortcuts: the narrow-only row (MENU-11 precision)', () => {
  it('is exactly one row for the third non-counter of a five-icon cluster, with no extra data', () => {
    const third = item('c', {
      badge: undefined,
      dot: { description: 'Há novidades' },
      search: undefined,
      chrome: 'media',
    });
    const rows = phoneShortcuts(
      navOf([item('a'), item('b'), third, counter('n'), counter('m', 'unreadConversations')]),
      null,
    );
    expect(rows).toEqual<PhoneShortcut[]>([
      { key: 'c', href: '/c', icon: 'bell', label: 'Label c', narrowOnly: true },
    ]);
  });
});

describe('phoneShortcuts: overflow rows and ordering (MENU-11)', () => {
  const layout = { bar: ['home', 'profile'], top: ['a', 'b', 'c'], hidden: [] };

  it('lists the unnamed slot the cap kept out, after the narrow row (the top list order)', () => {
    const nav = navOf([item('a'), item('b'), item('c'), item('d'), ...FIVE.slice(3)]);
    const rows = phoneShortcuts(nav, layout);
    expect(rows.map((row) => [row.key, row.narrowOnly])).toEqual([
      ['c', true],
      ['d', false],
    ]);
  });

  it('never makes the search slot a row, first or last of the top', () => {
    const search = item('feed', { search: { label: 'Buscar na rede', shortLabel: 'Buscar' } });
    const first = phoneShortcuts(navOf([search, ...FIVE]), null);
    const last = phoneShortcuts(navOf([...FIVE, search]), null);
    expect(first.map((row) => row.key)).toEqual(['c']);
    expect(last.map((row) => row.key)).toEqual(['c']);
  });

  it('adds no row for a saved key that has no shell item, and every href is a slot of the nav', () => {
    const nav = navOf([item('a'), item('b'), item('c'), item('d'), ...FIVE.slice(3)]);
    const rows = phoneShortcuts(nav, { ...layout, top: ['ghost', 'a', 'b', 'c'] });
    expect(rows.map((row) => row.key)).not.toContain('ghost');
    const hrefs = new Set([...nav.tabs, ...nav.topbar].map((slot) => slot.href));
    expect(rows.every((row) => hrefs.has(row.href))).toBe(true);
    expect(rows.length).toBeGreaterThan(0);
  });

  it('keeps two slots with the same label as two rows with different keys', () => {
    const nav = navOf([
      item('a'),
      item('b'),
      item('c', { label: 'Mesmo nome' }),
      item('d', { label: 'Mesmo nome' }),
      ...FIVE.slice(3),
    ]);
    const rows = phoneShortcuts(nav, null);
    expect(rows.map((row) => row.label)).toEqual(['Mesmo nome', 'Mesmo nome']);
    expect(rows.map((row) => row.key)).toEqual(['c', 'd']);
  });
});

describe("phoneShellNav (MENU-09: the layout's pipeline, for the profile page)", () => {
  const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
  const tApp = createTranslator({
    locale: 'pt-BR',
    messages,
    namespace: 'app' as never,
  }) as unknown as Parameters<typeof phoneShellNav>[1]['tApp'];
  const tRoot = createTranslator({ locale: 'pt-BR', messages }) as unknown as Parameters<
    typeof phoneShellNav
  >[1]['tRoot'];

  const slot = (key: string, order: number): NavModule => ({
    key: key as NavModule['key'],
    nav: { placement: 'topbar', label: key, icon: 'bell', href: `/${key}`, order },
  });
  const modules = [slot('store', 5), slot('feed', 8), { key: 'social' } as NavModule];

  it('has the kernel tabs, the store as a phone tab and the feed slot as the search', () => {
    const nav = phoneShellNav(
      { permissions: ['social.participate'], modules } as Parameters<typeof phoneShellNav>[0],
      { tApp, tRoot },
    );
    expect(nav.tabs.map((tab) => tab.key)).toEqual(expect.arrayContaining(['home', 'profile']));
    expect(nav.topbar.find((entry) => entry.key === 'store')?.phoneTab).toBe(true);
    const feed = nav.topbar.find((entry) => entry.key === 'feed');
    expect(feed?.search).toEqual({
      label: tRoot('feed.searchBar.label'),
      shortLabel: tRoot('feed.searchBar.short'),
    });
  });
});
