import {
  type PhoneLayout,
  phoneChrome,
  phoneTopRow,
  type ShellNav,
  withPhoneTabSlots,
  withSearchEntry,
} from '@rede-social/core/ui';
import type { getTranslations } from 'next-intl/server';
import type { requireBootstrap } from '@/lib/bootstrap';
import { PHONE_TAB_SLOTS, shellTabs } from '@/lib/shell-tabs';

type Translator = Awaited<ReturnType<typeof getTranslations>>;
type Bootstrap = Awaited<ReturnType<typeof requireBootstrap>>;

/**
 * One row of the profile menu's "Atalhos do topo" group (Phase 15, D-1086, UI-D-1095): a top-bar item
 * the phone's bar does not draw. Strings and a boolean only, so it crosses the server-client line; the
 * icon travels as a name and the label is the shell's own, already translated.
 */
export interface PhoneShortcut {
  key: string;
  href: string;
  icon: string;
  label: string;
  /** True for the third icon, which the bar withholds only below 360 px; false for an unnamed slot the cap of five kept out. */
  narrowOnly: boolean;
}

/**
 * The shell nav as far as it decides which items reach the phone's top: `shellTabs`, then the phone-tab
 * slots, then the search entry. It mirrors the pipeline in `apps/web/app/(app)/layout.tsx` for that one
 * purpose (a page cannot read the layout's nav). The layout's other wrappers (dots, areas, rail slots,
 * the conversations destination) change no item's place at the top, and the search key `'feed'` must
 * match the layout's.
 */
export function phoneShellNav(
  bootstrap: Pick<Bootstrap, 'modules' | 'permissions'>,
  words: { tApp: Translator; tRoot: Translator },
): ShellNav {
  const { tApp, tRoot } = words;
  return withSearchEntry(
    withPhoneTabSlots(
      shellTabs(
        bootstrap,
        {
          home: tApp('nav.home'),
          profile: tApp('nav.profile'),
          memberNav: tRoot('courses.memberNav'),
        },
        tRoot,
      ),
      PHONE_TAB_SLOTS,
    ),
    'feed',
    { label: tRoot('feed.searchBar.label'), shortLabel: tRoot('feed.searchBar.short') },
  );
}

/**
 * The top-bar items the phone does not always draw, as rows for the profile menu (MENU-09, MENU-11;
 * D-1086, D-1087): the third icon (narrow-only) and every icon the cap of five kept out, in the order
 * of the top list. It reads the same `phoneChrome` list and the same `phoneTopRow` helper the bar
 * reads, over the SAVED layout, so the bar and the sheet cannot disagree. A row copies exactly `key`,
 * `href`, `icon` and `label` of a shell item (never the item, never a stored key), so no badge, dot or
 * search words leak and no href comes from the saved menu. The search pill and the counters are never rows.
 */
export function phoneShortcuts(nav: ShellNav, layout: PhoneLayout | null): PhoneShortcut[] {
  const { top } = phoneChrome(nav.tabs, nav.topbar, layout);
  const { narrowHidden, overflow } = phoneTopRow(top);
  const rows = [
    ...(narrowHidden ? [{ item: narrowHidden, narrowOnly: true }] : []),
    ...overflow.map((item) => ({ item, narrowOnly: false })),
  ];
  return rows
    .toSorted((a, b) => top.indexOf(a.item) - top.indexOf(b.item))
    .map(({ item, narrowOnly }) => ({
      key: item.key,
      href: item.href,
      icon: item.icon,
      label: item.label,
      narrowOnly,
    }));
}
