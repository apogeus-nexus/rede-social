'use client';

import { Button, buttonClasses, Card, EmptyState, InfiniteScroll } from '@rede-social/ui';
import { CircleAlert, MonitorPlay, Plus, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useOffline } from 'next/offline';
import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useState, useTransition } from 'react';
import type { ManageRowView } from '@/lib/videos-manage-view';
import { loadMoreManageAction, refreshManageAction } from './actions';
import { VideoManageRow, VideoManageRowSkeleton } from './VideoManageRow';

export interface ManageListProps {
  /** The first page the SERVER rendered, as finished row views. */
  initialItems: ManageRowView[];
  initialCursor: string | null;
  /** `true` when the server could not read the first page. */
  initialError?: boolean;
}

/** The import screen of plan 11. */
const IMPORT_HREF = '/videos/gerenciar/importar';

/** Two placeholder rows while a page is in flight. */
const LOAD_MORE_SKELETONS = [0, 1];

const CTA = 'w-full md:w-auto';

/**
 * The management list (Phase 12.12 plan 12, VID-33; D-991, UI-D-1036, UI-D-1037, UI-D-1038; E11), the member list's
 * state machine on rows: the brand "Importar do YouTube" button (the screen's one brand fill), the warning notice
 * when a LOADED row is flagged (the API list has no total, so the count can grow while the admin scrolls; it does
 * not filter, has no dismiss, `role="status"`), the outlined card of rows with hairlines, and keyset load more through
 * the shipped `InfiniteScroll`. States: an unreadable first page (the shipped error card with its retry), an empty
 * list (the empty card carries the SAME import button, so the header button is not drawn twice), and a load-more
 * failure (the loaded rows stay, an alert and a retry under them). Offline: the shell draws its own banner, the
 * loaded rows stay and the import button is disabled with its reason.
 *
 * Every row arrives finished, so nothing here sorts, filters or formats; a video never shows twice (an appended page
 * is de-duplicated by id).
 */
export function ManageList({ initialItems, initialCursor, initialError }: ManageListProps) {
  const t = useTranslations('admin.videosManage');
  const ta = useTranslations('admin');
  const offline = useOffline();

  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [firstLoadFailed, setFirstLoadFailed] = useState(Boolean(initialError));
  const [pageFailed, setPageFailed] = useState(false);
  const [retrying, startRetry] = useTransition();

  // The SERVER sent a different first page (a navigation, not a refresh): re-seed rather than merge.
  const [seed, setSeed] = useState(initialItems);
  if (seed !== initialItems) {
    setSeed(initialItems);
    setItems(initialItems);
    setCursor(initialCursor);
    setFirstLoadFailed(Boolean(initialError));
    setPageFailed(false);
  }

  /** APPEND: every row already on screen keeps its order and its DOM position. */
  const loadMore = useCallback(async () => {
    if (!cursor) return;
    try {
      const page = await loadMoreManageAction(cursor);
      if (!page.ok) {
        setPageFailed(true);
        return;
      }
      setPageFailed(false);
      setItems((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...page.items.filter((item) => !seen.has(item.id))];
      });
      setCursor(page.nextCursor);
    } catch (error) {
      // The sentinel hook swallows a rejection; without this catch a dead network would spin forever.
      console.error('videos.manage.list_load_more_failed', {
        error: error instanceof Error ? error.name : 'unknown',
      });
      setPageFailed(true);
    }
  }, [cursor]);

  /** Re-arms the sentinel (which is on screen under the retry) rather than fetching twice. */
  const retryPage = useCallback(() => setPageFailed(false), []);

  const retryFirst = useCallback(() => {
    startRetry(async () => {
      try {
        const page = await refreshManageAction();
        if (!page.ok) return;
        setItems(page.items);
        setCursor(page.nextCursor);
        setFirstLoadFailed(false);
        setPageFailed(false);
      } catch (error) {
        console.error('videos.manage.list_refresh_failed', {
          error: error instanceof Error ? error.name : 'unknown',
        });
      }
    });
  }, []);

  const flagged = items.filter((item) => item.unavailable).length;

  const importButton = offline ? (
    <div className="flex flex-col gap-1">
      <Button disabled fullWidth className="md:w-auto">
        <Plus aria-hidden size={18} />
        {t('import.cta')}
      </Button>
      <p role="status" className="text-xs font-normal text-text-secondary">
        {t('import.offline')}
      </p>
    </div>
  ) : (
    <Link
      href={IMPORT_HREF}
      className={`${buttonClasses({ variant: 'brand', size: 'md' })} ${CTA}`}
    >
      <Plus aria-hidden size={18} />
      {t('import.cta')}
    </Link>
  );

  let body: ReactNode;
  if (firstLoadFailed && items.length === 0) {
    body = (
      <EmptyState
        variant="card"
        icon={CircleAlert}
        data-videos-manage-error
        title={t('errors.list')}
        action={
          <Button variant="outline" loading={retrying} onClick={retryFirst}>
            {ta('errors.retry')}
          </Button>
        }
      />
    );
  } else if (items.length === 0) {
    body = (
      <EmptyState
        variant="card"
        icon={MonitorPlay}
        data-videos-manage-empty
        title={t('empty.title')}
        body={t('empty.body')}
        action={importButton}
      />
    );
  } else {
    body = (
      <>
        {importButton}
        {flagged > 0 ? (
          <div
            role="status"
            data-videos-manage-notice
            className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2"
          >
            <TriangleAlert aria-hidden size={14} className="mt-1 shrink-0 text-warning" />
            <p className="min-w-0 break-words text-sm font-normal text-text">
              {t('notice', { n: flagged })}
            </p>
          </div>
        ) : null}
        <Card className="overflow-hidden p-0">
          <ul
            aria-label={t('region')}
            data-testid="videos-manage-list"
            className="divide-y divide-border"
          >
            {items.map((item) => (
              <li key={item.id} className="min-w-0">
                <VideoManageRow view={item} />
              </li>
            ))}
          </ul>
          {/* The sentinel stands down while a page is refused, so a failed page cannot spin. */}
          <InfiniteScroll
            hasMore={cursor !== null}
            enabled={!pageFailed}
            onLoadMore={loadMore}
            skeleton={
              <div aria-hidden className="divide-y divide-border border-t border-border">
                {LOAD_MORE_SKELETONS.map((key) => (
                  <VideoManageRowSkeleton key={key} />
                ))}
              </div>
            }
          />
          {pageFailed ? (
            <div
              role="alert"
              data-videos-manage-page-error
              className="flex flex-col items-center gap-3 border-t border-border px-4 py-4 text-center"
            >
              <p className="text-sm font-normal text-danger">{t('errors.loadMore')}</p>
              <Button variant="outline" onClick={retryPage}>
                {ta('errors.retry')}
              </Button>
            </div>
          ) : null}
        </Card>
      </>
    );
  }

  return <section className="flex flex-col gap-4 pb-6">{body}</section>;
}
