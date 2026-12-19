import { PageHeader, Skeleton } from '@rede-social/ui';
import { getTranslations } from 'next-intl/server';

/**
 * `/videos/gerenciar/importar/loading.tsx` (UI-D-1039, UI-D-1040): the `PageHeader` bar over the 680 px column and one
 * skeleton card, `aria-hidden`, at the height of the first card (the link field and its button), so nothing shifts
 * when the screen swaps in.
 */
export default async function ImportVideoLoading() {
  const [t, ta] = await Promise.all([
    getTranslations('admin.videosImport'),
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
        <Skeleton variant="rect" className="h-40" />
      </div>
    </div>
  );
}
