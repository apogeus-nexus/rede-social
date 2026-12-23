'use client';

import { Avatar, Badge, cn } from '@rede-social/ui';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AreaMenu } from './AreaMenu';
import {
  activeArea,
  activeTabChrome,
  iconFor,
  isNavItemActive,
  isNavSlotCurrent,
  type NavArea,
  type NavItem,
  PHONE_TOP_CLUSTER_MAX,
  type PhoneLayout,
  phoneChrome,
  phoneTopRow,
} from './nav';
import { useLiveCounters } from './realtime/LiveCountersProvider';
import { slotAccessibleName, slotBadgeStyle, useSlotBadgeLabel } from './realtime/SlotBadgeLabels';
import { TenantLogo } from './TenantLogo';

export interface TopBarProps {
  brand: { displayName: string; logoUrl: string | null };
  /** Registry `topbar` slots (bell, support chat …) in order; empty this phase. */
  slots: ReadonlyArray<NavItem>;
  /**
   * The server-rendered counters. Inside a `LiveCountersProvider` (the tenant shell) the live value
   * wins; without one (the platform shell, tests) this static prop is what the slots show.
   */
  counters: {
    unreadNotifications: number;
    unreadConversations: number;
    /** 07-09: the chat slot draws a member's `dot` or the staff `count` (default). */
    conversationsBadge?: 'dot' | 'count';
  };
  avatar: { src: string | null; alt: string };
  /** Accessible name of the avatar link (`/perfil`). */
  profileLabel: string;
  profileHref?: string;
  /**
   * The shell's tab row (`nav.tabs`). When given, the bar is not rendered while the active tab or
   * slot declares `chrome: 'media'` (UI-D-81, UI-D-423).
   */
  tabs?: ReadonlyArray<NavItem>;
  /**
   * 2026-10-06: the shell's areas (`nav.areas`). Inside one (with `tabs`), the bar names it beside
   * the logo ("· Eventos") and its right side collapses into the area's menu (`AreaMenu`).
   * 2026-10-24: a slot's area too ("· Loja"), on the pages no tab claims (`activeArea` reads the
   * tabs, then `slots`); its menu leaves that slot out of its shortcuts.
   */
  areas?: ReadonlyArray<NavArea>;
  /**
   * 2026-11-05: the administrator's arrangement of the phone (`ShellNav.phoneLayout`): the bar's
   * right side draws the items `phoneChrome` puts at the top (a tab included), in its order.
   */
  layout?: PhoneLayout;
}

/**
 * Phase 12.8 (UI-D-923): the wrapper and the slot cluster for a bar of four or fewer slots (today's
 * classes, byte for byte) and for five or more (the dense ladder). Literal strings, never built, so
 * Tailwind sees every class.
 */
const BAR_CLASSES = 'flex h-12 items-center justify-between px-4';
const BAR_CLASSES_DENSE = 'flex h-12 items-center justify-between px-2 min-[360px]:px-4';
const CLUSTER_CLASSES = 'flex shrink-0 items-center gap-1 min-[360px]:gap-3';
const CLUSTER_CLASSES_DENSE =
  'flex shrink-0 items-center gap-0 min-[360px]:gap-1 min-[396px]:gap-2';
/** 12.11-02 (UI-D-979): beside the search pill the icons abut, so the pill takes what is left. */
const CLUSTER_CLASSES_SEARCH = 'flex shrink-0 items-center gap-0';
/**
 * 15-02 (UI-D-1092): the one icon that leaves below 360px (`phoneTopRow().narrowHidden`). It goes
 * through `cn` AFTER the base classes, so tailwind-merge drops the base `inline-flex` that would
 * otherwise out-rank `hidden`. The breakpoint is `PHONE_NARROW_PX`; a test ties the two.
 */
const NARROW_HIDDEN_CLASSES = 'hidden min-[360px]:inline-flex';

/** The separator between the brand and the area's name: a glyph, not copy (never translated). */
const AREA_SEPARATOR = '· ';

const slotLinkClasses =
  'relative inline-flex h-11 w-11 items-center justify-center rounded-full text-text transition-colors hover:bg-bg-hover active:bg-bg-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg';

/** The search pill's 44px hit area; the 40px pill is drawn inside it. */
const searchLinkClasses =
  'flex h-11 w-full min-w-11 items-center rounded-full active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg';

/**
 * Mobile TopBar ported from the prototype (UI-SPEC §Shell Contract): fixed under the safe area,
 * tenant identity on the left, registry slots + the avatar link on the right. The identity is the
 * logo as-is and ALONE (D-26, product decision 2026-10-02: the name is no longer drawn beside it);
 * the display name shows only without a logo, or when the logo fails to load (`TenantLogo`). Either
 * way the home link's accessible name is the display name exactly once (the img's alt, or the text).
 * The right side's geometry is fixed (slots then avatar) so the bar never reflows when later
 * modules declare slots; the brand is the only flexible element (the logo box caps at 120px, the
 * name truncates). The home link never narrows under 44px (`min-w-11`, the slots' tap target): a
 * square logo alone is only 28px wide. Hidden on desktop (`md:hidden`) — the rail carries the same
 * information there.
 *
 * The search pill (12.11-02, UI-D-978 to UI-D-980). While the slot the host marked as the search
 * (`NavItem.search`, `withSearchEntry`) sits at the top of the phone, it is not an icon: a pill that
 * links to it takes the logo's place and the remaining slots (the CLUSTER) stand beside it with no
 * gap. The pill is a link, never a text field. Its wrapper is a `@container`: below 144px the pill
 * reads its short words, below 104px the icon alone, the accessible name always the long ones. On the
 * search page itself the home link comes back (the page has its own field) and the slot stays out of
 * the cluster. Inside an area the bar draws neither logo nor pill, only the area's name, and the
 * area's menu keeps the search among its shortcuts. Without a marked slot at the top (no `feed`
 * module, or the administrator moved or hid it) the bar is the one with the logo.
 *
 * How many icons the bar draws (Phase 12.8, UI-D-923; 12.11-02; Phase 15, D-1086, D-1087). The
 * default top row of a tenant is the search (the pill), Notificações and Mensagens plus the avatar:
 * the Reels is a TAB and the Loja a bottom-bar tab (`withPhoneTabSlots`), so neither sits at the top.
 * The "Menu do app" editor lets the administrator put at most three items of their own at the top
 * (`PHONE_TOP_MAX` in the contract, counted apart from the two counters), so FIVE icons is the full
 * bar. `phoneChrome` appends after them every slot the saved menu does not name, so a sixth could
 * arise; `phoneTopRow` never lets the cluster draw more than five (the one that would be sixth is
 * listed in the profile menu's "Atalhos do topo" group and in the area's menu). Below 360px the
 * cluster draws at most four: the third icon that is not a counter is `hidden
 * min-[360px]:inline-flex` (in the DOM, out of sight, out of the tab order and out of the
 * accessibility tree), so a very narrow phone keeps its logo. No script, so no flash and no
 * hydration mismatch. Inside an area the menu is a list and keeps every top item, whatever the width.
 *
 * The geometry is chosen by the CLUSTER's length, as plain string constants. With FOUR OR FEWER icons
 * the padding is `px-4`; with FIVE the padding is `px-2` below 360px (the dense ladder). Each target
 * stays 44px (`h-11 w-11`). Beside the home link the gap is `gap-1` below 360px and `gap-3` from
 * 360px (dense: 0 below 360px, 4px from 360px and 8px from 396px); beside the pill it is always 0.
 *
 * With the pill, its width is `W - 2 * padding - (n * 44 + 36)` (36 is the avatar ring), n being the
 * cluster's icons:
 *
 * | W (px) | n = 2 | n = 3 | n = 4 | n = 5 |
 * | ------ | ----- | ----- | ----- | ----- |
 * | 320    | 164   | 120   | 76    | 48    |
 * | 360    | 204   | 160   | 116   | 72    |
 * | 390    | 234   | 190   | 146   | 102   |
 *
 * With the home link, its width is `W - 2 * padding - (n * 44 + 36 + n * gap)`:
 *
 * | W (px)     | padding | gap | n = 3 | n = 4 | n = 5 |
 * | ---------- | ------- | --- | ----- | ----- | ----- |
 * | 320        | 16 / 8  | 4 / 0 | 108 | 60    | 48    |
 * | 359        | 16 / 8  | 4 / 0 | 147 | 99    | 87    |
 * | 360        | 16      | 12 / 4 | 124 | 68   | 52    |
 * | 375        | 16      | 12 / 4 | 139 | 83   | 67    |
 * | 376        | 16      | 12 / 4 | 140 | 84   | 68    |
 * | 390        | 16      | 12 / 4 | 154 | 98   | 82    |
 * | 396        | 16      | 12 / 8 | 160 | 104  | 68    |
 * | 412        | 16      | 12 / 8 | 176 | 120  | 84    |
 *
 * (padding and gap read "four or fewer / five" where two values are shown). With four icons below
 * 360px (the third one hidden) the home link is 92px at 320 and 131px at 359. At 320px the dense
 * bar's `gap-0` leaves the 44px targets abutting and the 24px glyphs 20px apart. The contract
 * guarantees the home link's 44px tap target, never a wide wordmark's legibility: a 176 x 40
 * wordmark drawn `object-contain` shrinks to about 48 x 11px at 320px with five icons, and a square
 * logo stays whole.
 *
 * `data-shell-topbar` is what tokens.css hides while a full-screen surface declares
 * `data-shell-hide="chrome"` (the story viewer); `data-shell-brand` marks the home link and
 * `data-shell-search` the pill, for tests.
 *
 * Media chrome (UI-D-81): while the active nav entry declares `chrome: 'media'` the bar is not
 * rendered at all, so the video surface owns the top of the screen. The rule is declarative — it reads
 * the active entry's declaration through `activeTabChrome` over the tabs AND the slots (UI-D-423: Reels
 * reached from its TopBar slot while Cursos holds the tab) — because a pathname check in
 * `@rede-social/core/ui` would couple the kernel to a module (MOD-02). The desktop rail keeps the
 * tenant identity there.
 */
export function TopBar({
  brand,
  slots,
  counters,
  avatar,
  profileLabel,
  profileHref = '/perfil',
  tabs,
  areas,
  layout,
}: TopBarProps) {
  const pathname = usePathname() ?? '';
  const onProfile = isNavItemActive(pathname, profileHref);
  const live = useLiveCounters();
  const labelFor = useSlotBadgeLabel();
  const shown = live ?? counters;
  // 2026-10-24: the slots too, so a slot's area (the Loja's) holds on the pages no tab claims.
  const area = tabs ? activeArea(tabs, areas, pathname, slots) : null;
  // 2026-10-28: a `phoneTab` slot (the Loja) is the BottomNav's; the bar and its menus leave it out.
  // 2026-11-05: the administrator may move items here, tabs included, or out (`phoneChrome`).
  const barSlots = phoneChrome(tabs ?? [], slots, layout).top;
  // 12.11-02 (UI-D-978): the slot the host marked as the search, while it is at the top of the phone.
  // It leaves the icon cluster; the pill stands for it, except on the search page and in an area.
  // 15-02 (D-1086, D-1087): `phoneTopRow` is the one rule for the cluster (at most five icons), the
  // icon that leaves below 360px and the one the cap drops; the area's menu keeps the uncapped list.
  const row = phoneTopRow(barSlots);
  const searchSlot = row.search;
  const cluster = row.cluster;
  const narrowHidden = row.narrowHidden;
  const pill =
    searchSlot?.search && !area && !isNavItemActive(pathname, searchSlot.href)
      ? { href: searchSlot.href, words: searchSlot.search }
      : null;
  // Phase 12.8 (UI-D-923): five or more icons take the dense ladder; four or fewer keep today's classes.
  const dense = cluster.length >= PHONE_TOP_CLUSTER_MAX;
  const clusterClasses = dense ? CLUSTER_CLASSES_DENSE : CLUSTER_CLASSES;

  // UI-D-423: the lookup reads the slots too, so a media entry that yielded its tab (Reels while
  // Cursos is a tab) still owns the screen when reached from its TopBar slot.
  if (tabs && activeTabChrome([...tabs, ...slots], pathname) === 'media') return null;

  return (
    <header
      data-shell-topbar
      className="fixed inset-x-0 top-0 z-50 border-b border-border bg-bg-secondary pt-[var(--safe-top)] md:hidden"
    >
      <div className={dense ? BAR_CLASSES_DENSE : BAR_CLASSES}>
        {pill ? (
          // The container query's box has no padding, so 144px and 104px are the pill's outer width.
          <div className="@container flex min-w-11 flex-1">
            <Link
              href={pill.href}
              data-shell-search
              aria-label={pill.words.label}
              className={searchLinkClasses}
            >
              <span className="flex h-10 w-full items-center gap-2 rounded-full bg-bg-input px-3 text-sm text-text-secondary @max-[104px]:justify-center">
                <Search aria-hidden size={20} strokeWidth={1.5} className="shrink-0" />
                <span className="truncate @max-[144px]:hidden">{pill.words.label}</span>
                <span className="hidden truncate @max-[144px]:inline @max-[104px]:sr-only">
                  {pill.words.shortLabel}
                </span>
              </span>
            </Link>
          </div>
        ) : area && searchSlot ? (
          // UI-D-980: with search on, an area names itself alone, with no logo and no pill.
          <div className="flex min-w-0 items-center gap-2">
            <span
              data-shell-area={area.key}
              className="min-w-0 truncate text-base font-bold leading-tight text-text"
            >
              {area.label}
            </span>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-2">
            <Link href="/inicio" data-shell-brand className="flex h-11 min-w-11 items-center">
              <TenantLogo logoUrl={brand.logoUrl} displayName={brand.displayName} size="topbar" />
            </Link>
            {area ? (
              <span
                data-shell-area={area.key}
                className="min-w-0 truncate text-sm font-semibold text-text-secondary"
              >
                <span aria-hidden>{AREA_SEPARATOR}</span>
                {area.label}
              </span>
            ) : null}
          </div>
        )}

        {area ? (
          <AreaMenu
            area={area}
            slots={barSlots}
            counters={shown}
            profile={{ href: profileHref, label: profileLabel }}
            pathname={pathname}
          />
        ) : (
          <div data-shell-slots className={pill ? CLUSTER_CLASSES_SEARCH : clusterClasses}>
            {cluster.map((slot) => {
              const Icon = iconFor(slot.icon);
              const active = isNavSlotCurrent(pathname, slot);
              const count = slot.badge ? shown[slot.badge] : 0;
              // D-237/D-238: the chat slot follows `conversationsBadge` (member dot, staff count).
              const style = slotBadgeStyle(slot.badge, shown.conversationsBadge);
              return (
                <Link
                  key={slot.key}
                  href={slot.href}
                  data-slot={slot.key}
                  aria-label={slotAccessibleName(slot.label, slot.badge, count, labelFor, style)}
                  aria-current={active ? 'page' : undefined}
                  data-shell-narrow-hidden={slot === narrowHidden ? '' : undefined}
                  className={cn(
                    slotLinkClasses,
                    slot === narrowHidden && NARROW_HIDDEN_CLASSES,
                    active && 'text-brand',
                  )}
                >
                  <Icon aria-hidden size={24} strokeWidth={active ? 2 : 1.5} />
                  {count > 0 ? (
                    <span aria-hidden className="absolute top-0.5 right-0.5">
                      <Badge count={count} variant={style} />
                    </span>
                  ) : null}
                </Link>
              );
            })}

            <Link
              href={profileHref}
              aria-label={profileLabel}
              aria-current={onProfile ? 'page' : undefined}
              className={cn(
                'inline-flex rounded-full border-2 transition-colors active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
                onProfile ? 'border-brand' : 'border-transparent',
              )}
            >
              <Avatar size="sm" src={avatar.src} alt={avatar.alt} />
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
