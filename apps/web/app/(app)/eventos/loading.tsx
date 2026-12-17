import { getTranslations } from 'next-intl/server';
import { EventsSkeleton } from './EventsSections';

/**
 * `/eventos/loading.tsx` (UI-D-216, UI E02/loading): the headers of the two galleries that are always
 * drawn ("Meus eventos", "Próximos eventos") and two poster skeletons each, in the page's own
 * geometry so nothing shifts when the cards swap in.
 */
export default async function EventsLoading() {
  const t = await getTranslations('events');
  return (
    <div data-shell-full className="flex w-full flex-col">
      <h1 className="sr-only">{t('list.title')}</h1>
      <EventsSkeleton
        headers={[
          { title: t('sections.mine.title'), subtitle: t('sections.mine.subtitle') },
          { title: t('sections.upcoming.title'), subtitle: t('sections.upcoming.subtitle') },
        ]}
      />
    </div>
  );
}
