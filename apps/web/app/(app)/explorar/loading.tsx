import { getTranslations } from 'next-intl/server';
import { ExplorarSkeleton } from '@/app/(app)/inicio/ExplorarSkeleton';

/**
 * `/explorar` loading (12.11-03, UI-D-982): the screen-reader h1 and the feed's own first paint. It
 * reads nothing of the viewer, so it draws no story circles: the page's `Suspense` fallback, which
 * knows who gets the row, draws them.
 */
export default async function ExplorarLoading() {
  const t = await getTranslations('social');
  return (
    <div className="flex flex-col gap-3">
      <h1 className="sr-only">{t('tabs.explore')}</h1>
      <ExplorarSkeleton />
    </div>
  );
}
