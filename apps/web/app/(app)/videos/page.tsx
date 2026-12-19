import { PageHeader } from '@rede-social/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireBootstrap } from '@/lib/bootstrap';
import { loadVideosPage } from '@/lib/videos';
import { videoCardView } from '@/lib/videos-view';
import { VideosList } from './VideosList';

/**
 * `/videos` (Phase 12.12 plan 10, VID-32, VID-37; D-995, D-998, UI-D-1014, UI-D-1051) - the member's list of the
 * community's YouTube videos.
 *
 * `notFound()` when the bootstrap does not list the `videos` module (a module that is off has no screen). With it
 * on: the header "Vídeos" with the back link to `/inicio`, then the list. No search, no category chips and no other
 * control; the admin's "Gerenciar vídeos" button joins the header's `trailing` slot in plan 12, so the slot is left
 * empty here. Nothing is sorted or filtered: the list is what `GET /v1/videos` answered, newest first.
 */
export default async function VideosPage() {
  const [bootstrap, t] = await Promise.all([requireBootstrap(), getTranslations('videos.member')]);
  if (!bootstrap.modules.some((module) => module.key === 'videos')) notFound();

  const page = await loadVideosPage({});
  const view = (item: Parameters<typeof videoCardView>[0]) => videoCardView(item, t);

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col">
      <PageHeader
        title={t('title')}
        backHref="/inicio"
        backLabel={t('back')}
        className="md:static md:px-0"
      />
      <VideosList
        initialItems={(page?.items ?? []).map(view)}
        initialCursor={page?.nextCursor ?? null}
        initialError={page === null}
        tenantName={bootstrap.tenant.displayName}
        canManage={bootstrap.permissions.includes('videos.manage')}
      />
    </div>
  );
}
