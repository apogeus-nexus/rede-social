import { VIDEOS_PERMISSIONS } from '@rede-social/module-videos/contracts';
import { PageHeader } from '@rede-social/ui';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { requireBootstrap } from '@/lib/bootstrap';
import { getHostTenant } from '@/lib/tenant-host';
import { loadManageDestinations, loadManageVideo } from '@/lib/videos-manage';
import { loadTargetsAction } from '../targets-action';
import { deleteVideoAction, recheckVideoAction, saveVideoAction } from './actions';
import { EditForm } from './EditForm';

/**
 * `/videos/gerenciar/{id}` (Phase 12.12 plan 12, VID-33; D-990, D-991, D-992, UI-D-1046, UI-D-1048) - the tenant
 * admin edits one library video: its title and description, where it appears, whether it is featured, and the check
 * that YouTube still plays it.
 *
 * **`notFound()`, never a 403 screen**: on the platform host, without the `videos` module, without `videos.manage`,
 * for an id that is not a uuid (checked BEFORE any request) and for an id the API answers 404 to (unknown, another
 * tenant's, removed). A SHORT is edited as the post it is (`short_uses_post`): its address redirects to `/post/{id}`,
 * or is `notFound()` when the row has no post. The API's guards re-decide on every call.
 */
export default async function EditVideoPage({ params }: { params: Promise<{ videoId: string }> }) {
  const { videoId } = await params;

  const hostTenant = await getHostTenant();
  if (hostTenant.mode === 'platform') notFound();

  const bootstrap = await requireBootstrap();
  if (!bootstrap.modules.some((module) => module.key === 'videos')) notFound();
  if (!bootstrap.permissions.includes(VIDEOS_PERMISSIONS.manage)) notFound();
  if (!z.uuid().safeParse(videoId).success) notFound();

  const loaded = await loadManageVideo(videoId);
  if (loaded.status === 'not_found') notFound();
  const { video } = loaded;
  if (video.kind === 'short') {
    if (video.postId) redirect(`/post/${video.postId}`);
    notFound();
  }

  const destinations = await loadManageDestinations(videoId);
  if (destinations.status === 'not_found') notFound();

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
      <EditForm
        item={video}
        destinations={destinations.view}
        saveAction={saveVideoAction}
        recheckAction={recheckVideoAction}
        deleteAction={deleteVideoAction}
        loadTargets={loadTargetsAction}
      />
    </div>
  );
}
