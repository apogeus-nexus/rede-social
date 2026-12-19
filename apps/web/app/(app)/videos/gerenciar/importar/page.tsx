import { FEED_PERMISSIONS } from '@rede-social/module-feed/contracts';
import { VIDEOS_PERMISSIONS } from '@rede-social/module-videos/contracts';
import { PageHeader } from '@rede-social/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireBootstrap } from '@/lib/bootstrap';
import { listAllCommunities } from '@/lib/communities';
import { getHostTenant } from '@/lib/tenant-host';
import { loadTargetsAction } from '../targets-action';
import { importLongVideoAction, publishShortAction, readYouTubeLinkAction } from './actions';
import { ImportForm } from './ImportForm';

/**
 * `/videos/gerenciar/importar` (Phase 12.12 plan 11, VID-33; D-988, D-991, UI-D-1035, UI-D-1039) - the tenant admin
 * pastes the link of one of the community's YouTube videos and chooses where it appears.
 *
 * **`notFound()`, never a 403 screen**: on the platform host, for a bootstrap that does not list the `videos` module
 * and for any viewer without `videos.manage` in `bootstrap.permissions` (composed for `admin_tenant` only while the
 * module is effective, so a member and `support_tenant` get the shell's not-found). The API's guards re-decide on
 * every call; this is UX, not the security boundary. There is NO entry for this screen in `/criar` (D-991).
 * Nothing is read here: the form reads the link the admin pastes, per click.
 */
export default async function ImportVideoPage() {
  const hostTenant = await getHostTenant();
  if (hostTenant.mode === 'platform') notFound();

  const bootstrap = await requireBootstrap();
  if (!bootstrap.modules.some((module) => module.key === 'videos')) notFound();
  if (!bootstrap.permissions.includes(VIDEOS_PERMISSIONS.manage)) notFound();

  // D-990: the Short option exists only for a viewer who may publish posts (`feed.post.create`, composed), and the
  // community row only while the `communities` module is on AND the viewer may post in at least one community,
  // filtered by `viewer.actions.post` exactly as the compose page does (the API re-validates the destination).
  const canShort = bootstrap.permissions.includes(FEED_PERMISSIONS.create);
  const communitiesOn = bootstrap.modules.some((module) => module.key === 'communities');
  const postable =
    canShort && communitiesOn
      ? (await listAllCommunities()).filter((item) => item.viewer.actions.post)
      : [];
  const communities =
    postable.length > 0
      ? postable.map((item) => ({
          id: item.id,
          name: item.name,
          coverAssetId: item.coverAssetId,
          coverVariantWidths: item.coverVariantWidths,
        }))
      : null;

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
      <ImportForm
        readAction={readYouTubeLinkAction}
        importAction={importLongVideoAction}
        publishAction={publishShortAction}
        loadTargets={loadTargetsAction}
        canShort={canShort}
        communities={communities}
      />
    </div>
  );
}
