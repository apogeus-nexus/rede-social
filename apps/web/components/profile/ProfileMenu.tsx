'use client';

import { iconFor } from '@rede-social/core/ui';
import { BottomSheet, ConfirmDialog } from '@rede-social/ui';
import {
  Bell,
  ChartColumn,
  ChevronRight,
  GraduationCap,
  LifeBuoy,
  LogOut,
  type LucideIcon,
  Menu,
  MonitorPlay,
  Pencil,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Ticket,
  UserCog,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { logout } from '@/app/(app)/actions';
import { PROFILE_HERO_ACTION } from '@/components/profile/ProfileHero';
import { LogoutForm } from '@/components/shell/LogoutForm';
import type { PhoneShortcut } from '@/lib/phone-shortcuts';
import type { ProfileMenuGroup, ProfileMenuRowKey } from '@/lib/profile-menu';

const ICONS: Record<ProfileMenuRowKey, LucideIcon> = {
  editProfile: Pencil,
  insights: ChartColumn,
  notifications: Bell,
  purchased: ShoppingBag,
  events: Ticket,
  communities: Users,
  courses: GraduationCap,
  members: UserCog,
  moderation: ShieldCheck,
  store: Store,
  videos: MonitorPlay,
  settings: Settings,
  support: LifeBuoy,
};

const ROW =
  'flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-bg-hover active:bg-bg-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset';

// Literal strings, never built ones, so Tailwind sees them. The shortcuts group is phone-only (A3, the
// one `md:hidden` is its flip-point); a row the bar withholds only below 360 px (`PHONE_NARROW_PX`,
// proven by a test) is hidden from that width on, and so is the group when every row is of that kind.
const SHORTCUTS_GROUP = 'md:hidden';
const SHORTCUTS_GROUP_NARROW_ONLY = 'md:hidden min-[360px]:hidden';
const SHORTCUT_NARROW_ROW = 'min-[360px]:hidden';

/**
 * The profile's one three-line button and its menu (12.11-05, AJU-14, UI-D-999, UI-D-1000; D-984,
 * D-985): a `BottomSheet` (a card from `md`) with the groups the server computed
 * (`lib/profile-menu.ts`), each under its heading, over a bordered list. Choosing a row closes the
 * sheet and navigates, so going back returns to the profile with the sheet closed.
 *
 * "Sair da conta" (AJU-18, UI-D-1002) closes the sheet and asks in a danger `ConfirmDialog`. The
 * `LogoutForm` stays mounted OUTSIDE the sheet, so closing the sheet never unmounts it, and the
 * confirm submits it with `requestSubmit()`: that fires the form's submit handler, which forgets this
 * device's push subscription before the sign-out action runs (T-12.11-13). `submit()` would skip it.
 */
export function ProfileMenu({
  groups,
  shortcuts = [],
}: {
  groups: ProfileMenuGroup[];
  shortcuts?: PhoneShortcut[];
}) {
  const t = useTranslations('profile.menu');
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        type="button"
        aria-label={t('open')}
        aria-haspopup="dialog"
        data-profile-action
        className={PROFILE_HERO_ACTION}
        onClick={() => setOpen(true)}
      >
        <Menu aria-hidden size={20} />
      </button>

      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={t('title')}
        desktopCard
        initialFocus="title"
      >
        <div data-profile-menu className="flex flex-col gap-4 pb-2 text-left text-text">
          {shortcuts.length > 0 && (
            <section
              data-profile-menu-group="shortcuts"
              className={
                shortcuts.every((row) => row.narrowOnly)
                  ? SHORTCUTS_GROUP_NARROW_ONLY
                  : SHORTCUTS_GROUP
              }
            >
              <h3 className="mb-2 text-xs font-bold uppercase text-text-tertiary">
                {t('groups.shortcuts')}
              </h3>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
                {shortcuts.map((row) => {
                  const Icon = iconFor(row.icon);
                  return (
                    <li key={row.key} className={row.narrowOnly ? SHORTCUT_NARROW_ROW : undefined}>
                      <Link
                        href={row.href}
                        data-profile-menu-row={`shortcut-${row.key}`}
                        className={ROW}
                        onClick={() => setOpen(false)}
                      >
                        <Icon aria-hidden size={20} className="shrink-0" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm font-bold">{row.label}</span>
                          <span className="truncate text-xs text-text-tertiary">
                            {t('rows.shortcut.hint')}
                          </span>
                        </span>
                        <ChevronRight
                          aria-hidden
                          size={18}
                          className="shrink-0 text-text-tertiary"
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {groups.map((group) => (
            <section key={group.key} data-profile-menu-group={group.key}>
              <h3 className="mb-2 text-xs font-bold uppercase text-text-tertiary">
                {t(group.title)}
              </h3>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
                {group.rows.map((entry) => {
                  const Icon = ICONS[entry.icon];
                  return (
                    <li key={entry.key}>
                      <Link
                        href={entry.href}
                        data-profile-menu-row={entry.key}
                        className={ROW}
                        onClick={() => setOpen(false)}
                      >
                        <Icon aria-hidden size={20} className="shrink-0" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm font-bold">{t(entry.label)}</span>
                          <span className="truncate text-xs text-text-tertiary">
                            {t(entry.hint)}
                          </span>
                        </span>
                        <ChevronRight
                          aria-hidden
                          size={18}
                          className="shrink-0 text-text-tertiary"
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <button
            type="button"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-border text-sm font-bold text-danger transition-colors hover:bg-bg-hover active:bg-bg-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset"
            onClick={() => {
              setOpen(false);
              setLeaving(true);
            }}
          >
            <LogOut aria-hidden size={18} />
            {t('logout.action')}
          </button>
        </div>
      </BottomSheet>

      <LogoutForm action={logout} className="hidden">
        <button ref={submitRef} type="submit" tabIndex={-1} aria-hidden />
      </LogoutForm>

      <ConfirmDialog
        open={leaving}
        tone="danger"
        title={t('logout.title')}
        body={t('logout.body')}
        confirmLabel={t('logout.confirm')}
        cancelLabel={t('logout.cancel')}
        onConfirm={() => submitRef.current?.form?.requestSubmit()}
        onClose={() => setLeaving(false)}
      />
    </>
  );
}
