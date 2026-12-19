import { PageHeader } from '@rede-social/ui';
import { getTranslations } from 'next-intl/server';
import { VIDEOS_GRID, VideoCardSkeleton } from './VideoCard';

/** Six cards: two rows on a tablet, three on a wide screen (UI-D-1017). */
const SKELETON_CARDS = [0, 1, 2, 3, 4, 5];

/**
 * `/videos` loading (Phase 12.12 plan 10, VID-32; UI-D-1017, E3): the header over the list column and six cards of
 * the real geometry (a 16:9 box and two bars each), `aria-hidden`, in the list's own grid classes so nothing shifts
 * when the screen swaps in. The header's title is the screen's `h1`.
 */
export default async function VideosLoading() {
  const t = await getTranslations('videos.member');
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col">
      <PageHeader
        title={t('title')}
        backHref="/inicio"
        backLabel={t('back')}
        className="md:static md:px-0"
      />
      <div aria-hidden className={`${VIDEOS_GRID} pt-3 pb-6`}>
        {SKELETON_CARDS.map((key) => (
          <VideoCardSkeleton key={key} />
        ))}
      </div>
    </div>
  );
}
