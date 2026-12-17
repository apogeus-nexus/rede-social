import { getTranslations } from 'next-intl/server';
import { ConversationsSkeleton } from './ConversationsList';

/**
 * `/conversas` loading (UI-D-863, UC E1 loading): THREE skeleton rows at the row's own geometry (a 40px circle,
 * two bars, the time bar) in the same 680px column, `aria-busy`, so the swap to the rows moves nothing. No visible
 * title (12.11-01, UI-D-986): the screen-reader h1 renders at once. The skeleton is the list's own, shared with the
 * retry after a failed first read and the load-more sentinel.
 */
export default async function ConversationsLoading() {
  const t = await getTranslations('chat');
  return (
    <div aria-busy data-conversations-loading className="pt-2">
      <h1 className="sr-only">{t('conversations.title')}</h1>
      <div className="mx-auto w-full max-w-[680px]">
        <ConversationsSkeleton count={3} />
      </div>
    </div>
  );
}
