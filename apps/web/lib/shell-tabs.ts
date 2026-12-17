import { buildNav, type NavItem, type ShellNav, withTabOverrides } from '@rede-social/core/ui';
import { COURSE_PERMISSIONS } from '@rede-social/module-courses/contracts';
import type { getTranslations } from 'next-intl/server';
import type { requireBootstrap } from '@/lib/bootstrap';
import { EXPLORE_HREF, EXPLORE_SLOT_KEY, showsInicioTabs } from '@/lib/explore';
import { memberAreaTabOverrides } from '@/lib/member-area';
import { moduleLabelResolver } from '@/lib/registry';

type Translator = Awaited<ReturnType<typeof getTranslations>>;
type Bootstrap = Awaited<ReturnType<typeof requireBootstrap>>;

/**
 * The TopBar slots the desktop rail lists under Principal instead of the header's shortcuts
 * (`withRailMainSlots`): the Loja (2026-10-23), since 12.11-01 (UI-D-977) Mensagens with its
 * counter and, since 12.11-03 (UI-D-985), Explorar. The rail draws them in the ROW's order, not this
 * list's: Explorar, Loja, Mensagens.
 */
export const RAIL_MAIN_SLOTS = [EXPLORE_SLOT_KEY, 'store', 'chat'] as const;

/**
 * The TopBar slots the phone's BottomNav draws as its last tabs (`withPhoneTabSlots`, 2026-10-28):
 * the Loja alone. A second list since 12.11-01: Mensagens stays in the TopBar, the only bar that
 * draws its counter.
 */
export const PHONE_TAB_SLOTS = ['store'] as const;

/**
 * The nav with the Explorar entry among the slots (12.11-03, D-986, UI-D-985): immediately before the
 * Loja, else before the lupa (`feed`), else first. It is the HOST's entry, not a module manifest's: a
 * slot, so on the phone it starts at the top (the default bar is full), and the school may move it to
 * the bar or hide it in "Menu do app" like any other.
 */
function withExploreSlot(nav: ShellNav, entry: NavItem): ShellNav {
  const anchor = ['store', 'feed']
    .map((key) => nav.topbar.findIndex((slot) => slot.key === key))
    .find((index) => index >= 0);
  return { ...nav, topbar: nav.topbar.toSpliced(anchor ?? 0, 0, entry) };
}

/**
 * The nav with the Ferramentas tab (the tenant's tools, announced): after Comunidades, else after
 * Início. It is the HOST's entry, not a module manifest's, so every tenant caller has it.
 */
function withToolsTab(nav: ShellNav, label: string): ShellNav {
  const anchor = ['communities', 'home']
    .map((key) => nav.tabs.findIndex((tab) => tab.key === key))
    .find((index) => index >= 0);
  return {
    ...nav,
    tabs: nav.tabs.toSpliced((anchor ?? -1) + 1, 0, {
      key: 'tools',
      href: '/ferramentas',
      icon: 'wrench',
      label,
    }),
  };
}

/**
 * The shell's tabs and slots for this caller (2026-10-28, shared by the tenant layout and Marca's
 * phone bar order, so both read the same bar). The manifest nav is role-blind (one Cursos entry for
 * everyone), so the host decides per request, as with dots and areas: a caller without
 * `courses.manage` (member, support_tenant) gets the Membros tab pointing at the member area; an
 * admin keeps Cursos -> the hub (also current while previewing the member area, 2026-10-22).
 * Ferramentas (`withToolsTab`) and the apps square (`ShellNav.hub`) are added for every tenant
 * caller, before the Explorar gate; the platform shell builds its own nav and never comes here.
 */
export function shellTabs(
  bootstrap: Pick<Bootstrap, 'modules' | 'permissions'>,
  labels: { home: string; profile: string; memberNav: string },
  tRoot: Translator,
): ShellNav {
  const tabbed = withToolsTab(
    withTabOverrides(
      buildNav(bootstrap.modules, {
        home: labels.home,
        profile: labels.profile,
        module: moduleLabelResolver(tRoot),
      }),
      memberAreaTabOverrides({
        canManage: bootstrap.permissions.includes(COURSE_PERMISSIONS.manage),
        label: labels.memberNav,
      }),
    ),
    tRoot('tools.nav'),
  );
  // The phone's apps square: the host's too, so it is on both return paths below.
  const nav: ShellNav = {
    ...tabbed,
    hub: { key: 'apps', href: '/apps', icon: 'layout-grid', label: tRoot('apps.nav') },
  };
  // Listed only for a viewer the page lets in (`showsInicioTabs`): the entry grants nothing.
  if (!showsInicioTabs(bootstrap.permissions, bootstrap.modules)) return nav;
  return withExploreSlot(nav, {
    key: EXPLORE_SLOT_KEY,
    href: EXPLORE_HREF,
    icon: 'compass',
    label: tRoot('social.tabs.explore'),
  });
}
