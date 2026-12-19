import { VIDEOS_PERMISSIONS } from '@rede-social/module-videos/contracts';
import { PageHeader } from '@rede-social/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireBootstrap } from '@/lib/bootstrap';
import { getHostTenant } from '@/lib/tenant-host';
import { loadManageVideosPage } from '@/lib/videos-manage';
import { manageRowView, type VideosManageTranslator } from '@/lib/videos-manage-view';
import { ManageList } from './ManageList';

/**
 * `/videos/gerenciar` (Phase 12.12 plan 12, VID-33; D-991, UI-D-1035, UI-D-1036) - the tenant admin's list of every
 * imported video, where it appears and which ones YouTube no longer plays.
 *
 * **`notFound()`, never a 403 screen**: on the platform host, for a bootstrap that does not list the `videos` module
 * and for any viewer without `videos.manage` in `bootstrap.permissions` (composed for `admin_tenant` only while the
 * module is effective). The API's guards re-decide on every call; this is UX, not the security boundary. There is NO
 * entry for this screen in `/criar` (D-991). Nothing is sorted or filtered: the rows are what `GET /v1/videos/manage`
 * answered, newest first. The import button and the unavailable notice live in `ManageList` because both depend on
 * client state (the rows loaded so far, the connection).
 */
export default async function ManageVideosPage() {
  const hostTenant = await getHostTenant();
  if (hostTenant.mode === 'platform') notFound();

  const bootstrap = await requireBootstrap();
  if (!bootstrap.modules.some((module) => module.key === 'videos')) notFound();
  if (!bootstrap.permissions.includes(VIDEOS_PERMISSIONS.manage)) notFound();

  const [t, ta, page] = await Promise.all([
    getTranslations('admin.videosManage'),
    getTranslations('admin'),
    loadManageVideosPage({}),
  ]);
  const translate = t as unknown as VideosManageTranslator;

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <PageHeader
        title={t('title')}
        backHref="/configuracoes"
        backLabel={ta('back')}
        className="md:static md:px-0"
      />
      <ManageList
        initialItems={(page?.items ?? []).map((item) => manageRowView(item, translate))}
        initialCursor={page?.nextCursor ?? null}
        initialError={page === null}
      />
    </div>
  );
}
