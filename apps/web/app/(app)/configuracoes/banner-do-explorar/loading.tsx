import { PageHeader, Skeleton } from '@rede-social/ui';
import { getTranslations } from 'next-intl/server';

/**
 * `/configuracoes/banner-do-explorar/loading.tsx` (UI-D-952, UI-D-945): the `PageHeader` bar over the page's
 * 680 px column, then a skeleton at the height of each block the screen draws (the switch card, the preview, the
 * "Imagem e texto" card and the "Botão" card), all `aria-hidden`, so nothing shifts when the screen swaps in.
 */
export default async function ExplorarBannerAdminLoading() {
  const [t, ta] = await Promise.all([
    getTranslations('admin.explorarBanner'),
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
        <Skeleton variant="rect" className="h-24" />
        <Skeleton variant="rect" className="h-72" />
        <Skeleton variant="rect" className="h-80" />
        <Skeleton variant="rect" className="h-96" />
      </div>
    </div>
  );
}
