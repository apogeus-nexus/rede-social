'use client';

import { Button, buttonClasses, EmptyState, InfiniteScroll, PullToRefresh } from '@rede-social/ui';
import { CircleAlert, MonitorPlay } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useState, useSyncExternalStore } from 'react';
import type { VideoCardView } from '@/lib/videos-view';
import { loadMoreVideosAction, refreshVideosAction } from './actions';
import { VIDEOS_GRID, VideoCard, VideoCardSkeleton } from './VideoCard';

export interface VideosListProps {
  /** The first page the SERVER rendered, as finished card views. */
  initialItems: VideoCardView[];
  initialCursor: string | null;
  /** `true` when the server could not read the first page. */
  initialError?: boolean;
  /** The tenant's display name (the list region's name and the member's empty body). */
  tenantName: string;
  /** The viewer holds `videos.manage`: the empty state offers the import. */
  canManage: boolean;
}

/** Two placeholder cards while a page is in flight. */
const LOAD_MORE_SKELETONS = [0, 1];

/** The import screen of plan 11 (the empty state's CTA for a manager). */
const IMPORT_HREF = '/videos/gerenciar/importar';

const CTA = buttonClasses({ variant: 'brand', size: 'md' });

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** `navigator.onLine`, kept current by the two window events; the server render assumes online. */
function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

/**
 * The member's Vídeos list (Phase 12.12 plan 10, VID-32; D-995, UI-D-1015, UI-D-1017; E3), the courses grid's state
 * machine on video cards: append-never-replace keyset paging through the shipped `InfiniteScroll` sentinel (two
 * skeleton cards while a page is in flight), `PullToRefresh`, and four states: an unreadable first page (the shipped
 * error card with its retry, the offline sentence while the device has no connection), an empty first page (the member
 * body, or the admin body and the import CTA), the grid, and a LOAD-MORE failure (an inline alert and a retry under
 * the loaded cards).
 *
 * Every card arrives finished, so nothing here sorts, filters or formats; a video never shows twice (the appended
 * page is de-duplicated by id). The list adds no search, no chips and no other control.
 */
export function VideosList({
  initialItems,
  initialCursor,
  initialError,
  tenantName,
  canManage,
}: VideosListProps) {
  const t = useTranslations('videos.member');
  const online = useOnline();

  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [firstLoadFailed, setFirstLoadFailed] = useState(Boolean(initialError));
  const [pageFailed, setPageFailed] = useState(false);

  // The SERVER sent a different first page (a navigation, not a refresh): re-seed rather than merge.
  const [seed, setSeed] = useState(initialItems);
  if (seed !== initialItems) {
    setSeed(initialItems);
    setItems(initialItems);
    setCursor(initialCursor);
    setFirstLoadFailed(Boolean(initialError));
    setPageFailed(false);
  }

  /** Page 1 again; the cards never become skeletons, so a pull shows only the brand loader. */
  const refresh = useCallback(async () => {
    try {
      const page = await refreshVideosAction();
      if (!page.ok) {
        setFirstLoadFailed(items.length === 0);
        return;
      }
      setItems(page.items);
      setCursor(page.nextCursor);
      setFirstLoadFailed(false);
      setPageFailed(false);
    } catch (error) {
      console.error('videos.list_refresh_failed', {
        error: error instanceof Error ? error.name : 'unknown',
      });
      setFirstLoadFailed(items.length === 0);
    }
  }, [items.length]);

  /** APPEND: every card already on screen keeps its order and its DOM position. */
  const loadMore = useCallback(async () => {
    if (!cursor) return;
    try {
      const page = await loadMoreVideosAction(cursor);
      if (!page.ok) {
        setPageFailed(true);
        return;
      }
      setPageFailed(false);
      setItems((previous) => {
        // A video can never show twice, even if a page boundary moved under a concurrent write.
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...page.items.filter((item) => !seen.has(item.id))];
      });
      setCursor(page.nextCursor);
    } catch (error) {
      // The sentinel hook swallows a rejection; without this catch a dead network would spin forever.
      console.error('videos.list_load_more_failed', {
        error: error instanceof Error ? error.name : 'unknown',
      });
      setPageFailed(true);
    }
  }, [cursor]);

  /** Re-arms the sentinel (which is on screen under the retry) rather than fetching twice. */
  const retryPage = useCallback(() => setPageFailed(false), []);

  const retryFirst = useCallback(() => {
    setFirstLoadFailed(false);
    void refresh();
  }, [refresh]);

  let body: ReactNode;
  if (firstLoadFailed && items.length === 0) {
    body = (
      <div className="px-4 pt-4">
        <EmptyState
          variant="card"
          icon={CircleAlert}
          data-videos-error
          title={online ? t('errors.list') : t('errors.offline')}
          action={
            <Button variant="outline" onClick={retryFirst}>
              {t('errors.retry')}
            </Button>
          }
        />
      </div>
    );
  } else if (items.length === 0) {
    body = (
      <div className="px-4 pt-4">
        <EmptyState
          variant="card"
          icon={MonitorPlay}
          data-videos-empty
          title={t('empty.title')}
          body={canManage ? t('empty.bodyAdmin') : t('empty.bodyMember', { tenant: tenantName })}
          action={
            canManage ? (
              <Link href={IMPORT_HREF} className={CTA}>
                {t('empty.cta')}
              </Link>
            ) : undefined
          }
        />
      </div>
    );
  } else {
    body = (
      <>
        <ul
          aria-label={t('region', { tenant: tenantName })}
          data-testid="videos-grid"
          className={`${VIDEOS_GRID} pt-3 pb-6`}
        >
          {items.map((item) => (
            <li key={item.id} className="min-w-0">
              <VideoCard view={item} />
            </li>
          ))}
        </ul>

        {/* The sentinel stands down while a page is refused, so a failed page cannot spin. */}
        <InfiniteScroll
          hasMore={cursor !== null}
          enabled={!pageFailed}
          onLoadMore={loadMore}
          skeleton={
            <div aria-hidden className={`${VIDEOS_GRID} pb-6`}>
              {LOAD_MORE_SKELETONS.map((key) => (
                <VideoCardSkeleton key={key} />
              ))}
            </div>
          }
        />

        {pageFailed ? (
          <div
            role="alert"
            data-videos-page-error
            className="mt-3 flex flex-col items-center gap-3 px-4 pb-6 text-center"
          >
            <p className="text-sm font-normal text-danger">{t('errors.loadMore')}</p>
            <Button variant="outline" onClick={retryPage}>
              {t('errors.retry')}
            </Button>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <PullToRefresh onRefresh={refresh}>
      <section className="flex flex-col pb-6">{body}</section>
    </PullToRefresh>
  );
}
