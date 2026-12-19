import { VIDEOS_PERMISSIONS } from '@rede-social/module-videos/contracts';
import { PageHeader } from '@rede-social/ui';
import { Settings } from 'lucide-react';
import Link from 'next/link';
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
 * control; a viewer holding `videos.manage` also gets the 44px "Gerenciar vídeos" link to the management list in the
 * header's `trailing` slot (Phase 12.12 plan 12, VID-19, D-991), and nobody else gets anything there. Nothing is sorted or filtered: the list is what `GET /v1/videos` answered, newest first.
 */
export default async function VideosPage() {
  const [bootstrap, t, tm] = await Promise.all([
    requireBootstrap(),
    getTranslations('videos.member'),
    getTranslations('admin.videosManage'),
  ]);
  if (!bootstrap.modules.some((module) => module.key === 'videos')) notFound();

  const canManage = bootstrap.permissions.includes(VIDEOS_PERMISSIONS.manage);
  const page = await loadVideosPage({});
  const view = (item: Parameters<typeof videoCardView>[0]) => videoCardView(item, t);

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col">
      <PageHeader
        title={t('title')}
        backHref="/inicio"
        backLabel={t('back')}
        className="md:static md:px-0"
        trailing={
          canManage ? (
            <Link
              href="/videos/gerenciar"
              aria-label={tm('headerButton')}
              className="inline-flex size-11 items-center justify-center rounded-full text-text hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <Settings aria-hidden size={22} />
            </Link>
          ) : undefined
        }
      />
      <VideosList
        initialItems={(page?.items ?? []).map(view)}
        initialCursor={page?.nextCursor ?? null}
        initialError={page === null}
        tenantName={bootstrap.tenant.displayName}
        canManage={canManage}
      />
    </div>
  );
}
