import { Card, PageHeader, Skeleton } from '@rede-social/ui';
import { getTranslations } from 'next-intl/server';

/**
 * `/videos/gerenciar/{id}` loading (Phase 12.12 plan 12, VID-33; UI-D-1048, E13): the header over the 680 px column,
 * the 16:9 cover and two cards, `aria-hidden`, at the real geometry so nothing shifts when the screen swaps in.
 */
export default async function EditVideoLoading() {
  const [t, ta] = await Promise.all([
    getTranslations('admin.videosManage'),
    getTranslations('admin'),
  ]);
  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <PageHeader
        title={t('title')}
        backHref="/videos/gerenciar"
        backLabel={ta('back')}
        className="md:static md:px-0"
      />
      <div aria-hidden className="flex flex-col gap-4">
        <Skeleton variant="rect" className="aspect-video h-auto rounded-xl" />
        <Card className="p-4 md:p-6">
          <Skeleton variant="rect" className="h-40" />
        </Card>
        <Card className="p-4 md:p-6">
          <Skeleton variant="rect" className="h-48" />
        </Card>
      </div>
    </div>
  );
}
