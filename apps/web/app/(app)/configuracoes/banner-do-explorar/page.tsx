import {
  EXPLORAR_BANNER_PAGES,
  type ExplorarBannerAdminAnswer,
  explorarBannerAdminAnswerSchema,
  SOCIAL_PERMISSIONS,
} from '@rede-social/module-social/contracts';
import { PageHeader } from '@rede-social/ui';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { apiFetch } from '@/lib/api';
import { ApiClientError, bootstrapRedirectPath, requireBootstrap } from '@/lib/bootstrap';
import { getHostTenant } from '@/lib/tenant-host';
import { saveExplorarBannerAction, setExplorarBannerEnabledAction } from './actions';
import { BannerForm } from './BannerForm';

/**
 * `GET /v1/social/admin/explorar-banner`, mapped like every admin loader (the Regras pattern, UI-D-952): a session
 * or membership refusal follows the shipped `(app)` navigation, a 403 `FORBIDDEN` (the permission was lost since the
 * bootstrap was read) is `notFound()`, anything else is a real render error. `redirect` and `notFound` throw, so both
 * sit OUTSIDE the try/catch (Next 16). Page-local on purpose: it is not a shared import.
 */
async function loadAdminExplorarBanner(): Promise<ExplorarBannerAdminAnswer> {
  let path: string | null = null;
  let forbidden = false;
  let failure: unknown = null;
  try {
    const res = await apiFetch('/v1/social/admin/explorar-banner');
    if (res.ok) return explorarBannerAdminAnswerSchema.parse(await res.json());
    let code = 'HTTP_ERROR';
    let details: Record<string, unknown> | undefined;
    try {
      const body = (await res.json()) as {
        error?: { code?: string; details?: Record<string, unknown> };
      };
      if (typeof body?.error?.code === 'string') code = body.error.code;
      details = body?.error?.details;
    } catch {
      // A non-JSON body keeps the generic code.
    }
    failure = new ApiClientError(res.status, code, details);
  } catch (error) {
    failure = error;
  }
  if (failure instanceof ApiClientError) {
    path = bootstrapRedirectPath(failure);
    forbidden = failure.status === 403 && failure.code === 'FORBIDDEN';
  }
  if (path) redirect(path);
  if (forbidden) notFound();
  throw failure;
}

/**
 * `/configuracoes/banner-do-explorar` (D-946, D-955, D-956, UI-D-945, BANNER-30, BANNER-31) — the tenant admin
 * edits the ONE banner members see at the top of Explorar.
 *
 * **`notFound()`, never a 403 screen**: on the platform host and for any viewer without
 * `social.banner.manage` in `bootstrap.permissions` — the SAME composed value the API's `requirePermission` reads,
 * composed for `admin_tenant` only while `social` is effective (a member, a moderator and `support_tenant` never
 * hold it). The web never decides who may edit by anything else. No cache directive: the banner and its page list
 * are read per request.
 *
 * The page labels of the destination picker are the nav catalog's own words (`<module>.nav`), resolved here from
 * the root translator the way the shell's tab labels are; the LIST of selectable pages and which are available come
 * from the API's answer, never from the web's own module list.
 */
export default async function ExplorarBannerAdminPage() {
  const hostTenant = await getHostTenant();
  if (hostTenant.mode === 'platform') notFound();

  const bootstrap = await requireBootstrap();
  if (!bootstrap.permissions.includes(SOCIAL_PERMISSIONS.bannerManage)) notFound();

  const [t, ta, root, view] = await Promise.all([
    getTranslations('admin.explorarBanner'),
    getTranslations('admin'),
    getTranslations(),
    loadAdminExplorarBanner(),
  ]);
  const pageLabels: Record<string, string> = {};
  for (const page of EXPLORAR_BANNER_PAGES) {
    pageLabels[page.key] = root.has(`${page.module}.nav`) ? root(`${page.module}.nav`) : page.key;
  }

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <PageHeader
        title={t('title')}
        backHref="/configuracoes"
        backLabel={ta('back')}
        className="md:static md:px-0"
      />
      <BannerForm
        view={view}
        pageLabels={pageLabels}
        action={saveExplorarBannerAction}
        setEnabledAction={setExplorarBannerEnabledAction}
      />
    </div>
  );
}
