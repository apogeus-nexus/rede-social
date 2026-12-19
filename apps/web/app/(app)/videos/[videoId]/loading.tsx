import { PageHeader, Skeleton } from '@rede-social/ui';
import { getTranslations } from 'next-intl/server';

/**
 * `/videos/{id}` loading (Phase 12.12 plan 10, VID-32; UI-D-1020, E4): the back-only header and, at the real
 * geometry of the page, the 16:9 box, a title bar and two text bars, `aria-hidden`; a screen reader hears one line.
 * The page's own `h1` is the video's title, so none is drawn here.
 */
export default async function VideoLoading() {
  const t = await getTranslations('videos.member');
  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col">
      <PageHeader backHref="/videos" backLabel={t('back')} className="md:static md:px-0" />
      <p className="sr-only">{t('page.loading')}</p>
      <div data-video-page-skeleton aria-hidden className="flex flex-col gap-2 px-4 pb-8">
        <Skeleton variant="rect" className="aspect-video h-auto w-full rounded-xl" />
        <div data-skeleton-bar>
          <Skeleton className="h-6 w-3/4" />
        </div>
        <div data-skeleton-bar>
          <Skeleton className="h-3.5 w-full" />
        </div>
        <div data-skeleton-bar>
          <Skeleton className="h-3.5 w-2/3" />
        </div>
      </div>
    </div>
  );
}
