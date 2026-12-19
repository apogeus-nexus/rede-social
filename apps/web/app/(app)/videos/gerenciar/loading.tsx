import { Card, PageHeader } from '@rede-social/ui';
import { getTranslations } from 'next-intl/server';
import { VideoManageRowSkeleton } from './VideoManageRow';

/** Five rows at the real height: the first screen of the list on a phone. */
const SKELETON_ROWS = [0, 1, 2, 3, 4];

/**
 * `/videos/gerenciar` loading (Phase 12.12 plan 12, VID-33; UI-D-1038, E11): the header over the 680 px column and
 * skeleton rows of the real geometry in the list's own card, `aria-hidden`, so nothing shifts when the screen swaps
 * in. The header's title is the screen's `h1`.
 */
export default async function ManageVideosLoading() {
  const [t, ta] = await Promise.all([
    getTranslations('admin.videosManage'),
    getTranslations('admin'),
  ]);
  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <PageHeader
        title={t('title')}
        backHref="/configuracoes"
        backLabel={ta('back')}
        className="md:static md:px-0"
      />
      <div aria-hidden className="flex flex-col gap-4">
        <Card className="overflow-hidden p-0">
          <div className="divide-y divide-border">
            {SKELETON_ROWS.map((key) => (
              <VideoManageRowSkeleton key={key} />
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
