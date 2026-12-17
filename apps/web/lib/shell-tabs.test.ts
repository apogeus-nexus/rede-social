import { join } from 'node:path';
import {
  type NavModule,
  phoneChrome,
  withPhoneTabSlots,
  withRailMainSlots,
} from '@rede-social/core/ui';
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import { unnamedTopKeys } from '@/lib/phone-nav-layout';
import { PHONE_TAB_SLOTS, RAIL_MAIN_SLOTS, shellTabs } from './shell-tabs';

/**
 * 12.11-03 (AJU-06; D-986, UI-D-985, EDGE-AJU-06): the Explorar entry the host adds to the shell's
 * slots, who gets it and where it sits, on the phone and on the desktop rail.
 */

// `shellTabs` reads the registry for module labels, and the registry reaches the server's env.
vi.mock('@/lib/env', () => ({
  env: {
    API_URL: 'http://api.test',
    PLATFORM_HOST: 'rede-social.test',
    NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
  },
}));

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
const tRoot = createTranslator({ locale: 'pt-BR', messages }) as unknown as Parameters<
  typeof shellTabs
>[2];
const labels = { home: 'Início', profile: 'Perfil', memberNav: 'Membros' };

const slot = (key: string, order: number, badge?: 'unreadConversations'): NavModule => ({
  key: key as NavModule['key'],
  nav: {
    placement: 'topbar',
    label: key,
    icon: 'bell',
    href: `/${key}`,
    order,
    ...(badge ? { badge } : {}),
  },
});
const STORE = slot('store', 5);
const FEED = slot('feed', 8);
const CHAT = slot('chat', 20, 'unreadConversations');
const SOCIAL: NavModule = { key: 'social' };
const ALL = [STORE, FEED, CHAT, SOCIAL];

function build(permissions: string[] = ['social.participate'], modules: NavModule[] = ALL) {
  return shellTabs(
    { permissions, modules: modules as Parameters<typeof shellTabs>[0]['modules'] },
    labels,
    tRoot,
  );
}
const topKeys = (nav: ReturnType<typeof build>) => nav.topbar.map((item) => item.key);

describe('shellTabs: the Explorar entry (UI-D-985)', () => {
  it('a member gets it, immediately before the Loja, as a slot and never a tab', () => {
    const nav = build();

    expect(topKeys(nav)).toEqual(['explore', 'store', 'feed', 'chat']);
    expect(nav.topbar[0]).toEqual({
      key: 'explore',
      href: '/explorar',
      icon: 'compass',
      label: 'Explorar',
    });
    expect(nav.tabs.map((tab) => tab.key)).not.toContain('explore');
  });

  it('a moderator gets it too', () => {
    expect(topKeys(build(['moderation.manage']))).toContain('explore');
  });

  it.each([
    ['support_tenant (neither permission)', ['chat.support.reply'], ALL],
    ['social off', ['social.participate'], [STORE, FEED, CHAT]],
  ])('%s gets no entry', (_who, permissions, modules) => {
    expect(topKeys(build(permissions, modules))).not.toContain('explore');
  });

  it('without the Loja it sits before the lupa, and with neither it is first', () => {
    expect(topKeys(build(undefined, [FEED, CHAT, SOCIAL]))).toEqual(['explore', 'feed', 'chat']);
    expect(topKeys(build(undefined, [CHAT, SOCIAL]))).toEqual(['explore', 'chat']);
  });
});

describe('where it is drawn (UI-D-985, EDGE-AJU-06)', () => {
  it('on the desktop rail it reads Explorar, Loja, Mensagens', () => {
    const nav = withRailMainSlots(build(), RAIL_MAIN_SLOTS);

    expect(nav.topbar.filter((item) => item.railMain).map((item) => item.key)).toEqual([
      'explore',
      'store',
      'chat',
    ]);
  });

  it('on the phone it starts at the top, never in the default bar', () => {
    const nav = withPhoneTabSlots(build(), PHONE_TAB_SLOTS);
    const chrome = phoneChrome(nav.tabs, nav.topbar);

    expect(chrome.top.map((item) => item.key)).toEqual(['explore', 'feed', 'chat']);
    expect(chrome.bar.map((item) => item.key)).not.toContain('explore');
  });

  it('a saved menu with two top items shows it at the top and leaves it unnamed', () => {
    const nav = withPhoneTabSlots(build(), PHONE_TAB_SLOTS);
    const layout = { bar: ['home', 'profile'], top: ['store', 'feed'], hidden: [] };
    const top = phoneChrome(nav.tabs, nav.topbar, layout).top.map((item) => item.key);

    expect(top).toContain('explore');
    expect(unnamedTopKeys(top, layout)).toContain('explore');
  });

  it("a saved menu's order wins on the phone", () => {
    const nav = withPhoneTabSlots(build(), PHONE_TAB_SLOTS);
    const layout = { bar: ['home', 'explore', 'profile'], top: ['feed'], hidden: ['store'] };

    // `tools` is not named by this menu, so the phone keeps it at the end of the bar.
    expect(phoneChrome(nav.tabs, nav.topbar, layout).bar.map((item) => item.key)).toEqual([
      'home',
      'explore',
      'profile',
      'tools',
    ]);
  });

  it('a saved menu naming it for a viewer the rule refuses is ignored for that key', () => {
    const nav = withPhoneTabSlots(build(['chat.support.reply']), PHONE_TAB_SLOTS);
    const layout = { bar: ['home', 'explore', 'profile'], top: ['feed'], hidden: [] };
    const chrome = phoneChrome(nav.tabs, nav.topbar, layout);

    expect([...chrome.bar, ...chrome.top].map((item) => item.key)).not.toContain('explore');
  });
});

describe('shellTabs: the Ferramentas tab', () => {
  const COMMUNITIES: NavModule = {
    key: 'communities',
    nav: { label: 'Comunidades', icon: 'users', href: '/comunidades', order: 20 },
  };
  const tabKeys = (nav: ReturnType<typeof build>) => nav.tabs.map((tab) => tab.key);

  it('sits right after Comunidades', () => {
    const nav = build(undefined, [...ALL, COMMUNITIES]);

    expect(tabKeys(nav)).toEqual(['home', 'communities', 'tools', 'profile']);
    expect(nav.tabs.find((tab) => tab.key === 'tools')).toEqual({
      key: 'tools',
      href: '/ferramentas',
      icon: 'wrench',
      label: 'Ferramentas',
    });
  });

  it('without a Comunidades tab it sits after Início', () => {
    expect(tabKeys(build())).toEqual(['home', 'tools', 'profile']);
  });

  it.each([
    ['a member', ['social.participate']],
    ['a moderator', ['moderation.manage']],
    ['neither social nor moderation', ['chat.support.reply']],
    ['no permission at all', []],
  ])('is there for %s', (_who, permissions) => {
    expect(tabKeys(build(permissions))).toContain('tools');
  });
});

describe('shellTabs: the apps square (ShellNav.hub)', () => {
  it.each([
    ['a member', ['social.participate']],
    ['a moderator', ['moderation.manage']],
    ['neither social nor moderation', ['chat.support.reply']],
    ['no permission at all', []],
  ])('is set for %s, apart from the tabs and the slots', (_who, permissions) => {
    const nav = build(permissions);

    expect(nav.hub).toEqual({ key: 'apps', href: '/apps', icon: 'layout-grid', label: 'Apps' });
    expect([...nav.tabs, ...nav.topbar].map((item) => item.key)).not.toContain('apps');
  });

  it("survives the layout's chain of nav helpers", () => {
    const nav = withPhoneTabSlots(withRailMainSlots(build(), RAIL_MAIN_SLOTS), PHONE_TAB_SLOTS);

    expect(nav.hub?.href).toBe('/apps');
  });
});
