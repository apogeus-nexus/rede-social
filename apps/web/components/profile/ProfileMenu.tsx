'use client';

import { BottomSheet } from '@rede-social/ui';
import { ChartColumn, ChevronRight, type LucideIcon, Menu, Pencil, Settings } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { PROFILE_HERO_ACTION } from '@/components/profile/ProfileHero';
import type { ProfileMenuGroup, ProfileMenuRowKey } from '@/lib/profile-menu';

const ICONS: Record<ProfileMenuRowKey, LucideIcon> = {
  editProfile: Pencil,
  insights: ChartColumn,
  settings: Settings,
};

const ROW =
  'flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-bg-hover active:bg-bg-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset';

/**
 * The profile's one three-line button and its menu (12.11-05, AJU-14, UI-D-999, UI-D-1000; D-984,
 * D-985): a `BottomSheet` (a card from `md`) with the groups the server computed
 * (`lib/profile-menu.ts`), each under its heading, over a bordered list. Choosing a row closes the
 * sheet and navigates, so going back returns to the profile with the sheet closed.
 */
export function ProfileMenu({ groups }: { groups: ProfileMenuGroup[] }) {
  const t = useTranslations('profile.menu');
  const [open, setOpen] = useState(false);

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
        </div>
      </BottomSheet>
    </>
  );
}
