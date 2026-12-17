import { buttonClasses, cn } from '@rede-social/ui';
import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { ExplorarBody } from '@/app/(app)/inicio/ExplorarBody';
import { ExplorarSkeleton } from '@/app/(app)/inicio/ExplorarSkeleton';
import { ExplorarBannerCard } from '@/components/explorar-banner/ExplorarBannerCard';
import { requireBootstrap } from '@/lib/bootstrap';
import { loadExplorarBanner } from '@/lib/explorar-banner';
import { showsInicioTabs } from '@/lib/explore';
import { explorarStoriesRowKind } from '@/lib/story-view';
import { getHostTenant } from '@/lib/tenant-host';

/** The destination of "Encontrar pessoas": the member directory (D-466). */
const FIND_HREF = '/membros';

/**
 * The same 44x44 round hit area the shipped `IconButton` draws, as a LINK: `IconButton` is a
 * `<button>`, and `/membros` is a route, so a button inside an anchor (or the reverse) would nest two
 * interactive controls. Visible below 360px only; the labelled button takes over from 360px up.
 */
const FIND_ICON_LINK = cn(
  'relative inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-text transition-colors',
  'hover:bg-bg-hover active:bg-bg-tertiary',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
  'min-[360px]:hidden',
);

const FIND_BUTTON_LINK = buttonClasses({
  variant: 'outline',
  size: 'sm',
  hitArea: true,
  className: 'hidden shrink-0 whitespace-nowrap min-[360px]:inline-flex',
});

/**
 * "Encontrar pessoas" (UI-D-492, moved here by UI-D-983): a right-aligned row to `/membros`, an
 * outline `sm` button with the `UserPlus` glyph from 360px up and a 44x44 icon link with the SAME
 * text as its accessible name below that (two classes toggling at the breakpoint, never a media
 * query in JavaScript). For a viewer holding `social.participate` ONLY: a moderator is outside the
 * follow graph (D-467), so for them it would be a dead end.
 */
function FindPeopleRow({ label }: { label: string }) {
  return (
    <div className="flex justify-end px-4 pt-3 md:px-0">
      <Link href={FIND_HREF} className={FIND_BUTTON_LINK} data-testid="inicio-find-people">
        <UserPlus aria-hidden size={16} />
        {label}
      </Link>
      <Link
        href={FIND_HREF}
        aria-label={label}
        className={FIND_ICON_LINK}
        data-testid="inicio-find-people-icon"
      >
        <UserPlus aria-hidden size={20} />
      </Link>
    </div>
  );
}

/**
 * `/explorar` (12.11-03, D-986, UI-D-982; until then `/inicio?aba=explorar`, D-479): top to bottom, a
 * screen-reader-only h1, "Encontrar pessoas", the school's banner, and `ExplorarBody`'s story row
 * (10-12) and feed with its composer. No `PageHeader`, no home widgets, no profile nudge. The menu
 * entry that leads here is the host's (`shellTabs`).
 *
 * The gate is the server's and comes before any read: the platform host, and any viewer
 * `showsInicioTabs` refuses, go to `/inicio` (UI-D-984).
 */
export default async function ExplorarPage() {
  const hostTenant = await getHostTenant();
  if (hostTenant.mode === 'platform') redirect('/inicio');

  const bootstrap = await requireBootstrap();
  if (!showsInicioTabs(bootstrap.permissions, bootstrap.modules)) redirect('/inicio');

  // 12.9-05 (D-947, D-950, UI-D-938/941/943): the tenant's banner, awaited HERE, before the
  // `Suspense`, so it is part of the first paint and outside the skeleton fallback (the skeleton and
  // the body are untouched, and a tenant without a banner sees no reserved space and no collapse).
  // The cost is one API round trip before the first byte of Explorar. `loadExplorarBanner` never
  // throws or redirects: a failed read is `null` and the page stands without it.
  const [t, banner] = await Promise.all([getTranslations(), loadExplorarBanner()]);
  return (
    <div className="flex flex-col gap-3">
      <h1 className="sr-only">{t('social.tabs.explore')}</h1>
      {bootstrap.permissions.includes('social.participate') ? (
        <FindPeopleRow label={t('social.find.cta')} />
      ) : null}
      {banner ? (
        <div className="px-4 md:px-0">
          <ExplorarBannerCard
            view={banner}
            mode="live"
            newTabLabel={t('social.explore.banner.newTab')}
          />
        </div>
      ) : null}
      <Suspense
        fallback={
          <ExplorarSkeleton
            storiesRow={explorarStoriesRowKind(bootstrap.permissions, bootstrap.modules) !== null}
          />
        }
      >
        <ExplorarBody bootstrap={bootstrap} />
      </Suspense>
    </div>
  );
}
