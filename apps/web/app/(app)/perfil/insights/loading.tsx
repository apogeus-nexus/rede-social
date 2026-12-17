import { PageHeader } from '@rede-social/ui';
import { getTranslations } from 'next-intl/server';
import { ActivitySkeleton } from '@/components/profile/activity/ActivitySkeleton';

/** `/perfil/insights` while the page reads the bootstrap (12.11-05): the header and the report's shape. */
export default async function InsightsLoading() {
  const t = await getTranslations('profile.insights');
  return (
    <div className="flex flex-col gap-4 pb-6" aria-busy>
      <PageHeader
        title={t('title')}
        backHref="/perfil"
        backLabel={t('back')}
        className="md:static md:px-0"
      />
      <ActivitySkeleton />
    </div>
  );
}
