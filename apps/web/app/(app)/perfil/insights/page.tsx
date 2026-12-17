import { PageHeader } from '@rede-social/ui';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { OwnerPanelSection } from '@/components/dashboard/OwnerPanelSection';
import { ActivitySkeleton } from '@/components/profile/activity/ActivitySkeleton';
import { ProfileSection } from '@/components/profile/ProfileSection';
import { requireBootstrap } from '@/lib/bootstrap';
import { getMemberActivity } from '@/lib/dashboard';
import { ownerPanelFlags } from '@/lib/owner-panel';
import { hasInsights } from '@/lib/profile-menu';
import { getHostTenant } from '@/lib/tenant-host';
import { ProfileActivity } from '../ProfileActivity';

/**
 * `/perfil/insights` (12.11-05, AJU-15, UI-D-1003): what `/perfil` used to carry under the person,
 * moved unchanged and reached from the profile's menu:
 * - "Sua atividade" (`MemberActivityReport`, 2026-10-13; 08.7-03 on real data), for the `member`
 *   role ONLY, on the member's OWN numbers of the nightly snapshot, in its own `Suspense`
 *   (`ProfileActivity`, `ActivitySkeleton`) with its own preparing and error cards;
 * - the owner's panel (`OwnerPanelSection`, 2026-10-15), for the `admin_tenant` role ONLY. Its six
 *   areas, lists and details navigate by the query on this page (`?area=membros`,
 *   `lib/owner-panel.ts`).
 *
 * The role is decided here, on the server, from the session's own bootstrap and before any read of
 * the numbers (T-12.11-12): every other role gets the not-found page. The API guards are unchanged.
 * The platform host has no membership, so it lands on `/inicio`, as `/perfil` does.
 */
export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const hostTenant = await getHostTenant();
  if (hostTenant.mode === 'platform') redirect('/inicio');

  const bootstrap = await requireBootstrap();
  const role = bootstrap.membership.role;
  if (!hasInsights(role)) notFound();
  // Started beside the catalog reads; the section awaits the same cached promise in its Suspense.
  if (role === 'member') void getMemberActivity();

  const [t, ta] = await Promise.all([
    getTranslations('profile.insights'),
    getTranslations('profile.activity'),
  ]);
  const tz = bootstrap.tenant.timezone;
  const nowMs = Date.now();

  return (
    <div className="flex flex-col gap-4 pb-6">
      <PageHeader
        title={t('title')}
        backHref="/perfil"
        backLabel={t('back')}
        className="md:static md:px-0"
      />

      {role === 'member' ? (
        <ProfileSection
          id="activity"
          title={ta('title')}
          meta={ta('period')}
          titleStyle="prominent"
        >
          <Suspense fallback={<ActivitySkeleton />}>
            <ProfileActivity tz={tz} nowMs={nowMs} />
          </Suspense>
        </ProfileSection>
      ) : (
        <OwnerPanelSection
          tenantName={bootstrap.tenant.displayName}
          branding={bootstrap.tenant.branding}
          host={hostTenant}
          query={await searchParams}
          timeZone={tz}
          flags={ownerPanelFlags(bootstrap.modules)}
        />
      )}
    </div>
  );
}
