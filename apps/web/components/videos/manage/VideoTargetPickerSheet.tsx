'use client';

import {
  BottomSheet,
  Button,
  cn,
  EmptyState,
  SearchBar,
  StatusPill,
  useDebounce,
} from '@rede-social/ui';
import { Check, SearchX } from 'lucide-react';
import { useIsPresent } from 'motion/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { DestinationTarget } from './destinations-state';

/**
 * The generic target picker of the destinations group (Phase 12.12 plan 11, VID-33; D-992, UI-D-1043; T-12.12-67,
 * T-12.12-68): a `BottomSheet` with a search field and radio rows, used for lessons, lives and events alike.
 *
 * Presentational and props-only: it fetches nothing by itself (the host passes `loadTargets`) and ships no words (the
 * host passes every label). The body is mounted only while the sheet is open, so each opening starts fresh: an empty
 * search, four wordless row skeletons, then the rows. Typing is debounced 300 ms into one read, and a REQUEST COUNTER
 * makes a slow older answer never overwrite a newer one. A rejected loader is the error state, with a retry. A row
 * already chosen is tinted with a `Check`; a row whose destination already holds a video carries the host's flag.
 */
export type PickerLoadResult = { ok: true; items: DestinationTarget[] } | { ok: false };

export interface VideoTargetPickerLabels {
  /** The search field's accessible name. */
  search: string;
  /** The clear control's accessible name. */
  clear: string;
  /** Announced while the list loads. */
  loading: string;
  emptyTitle: string;
  emptyBody: string;
  error: string;
  retry: string;
  /** The flag on a row whose destination already holds a video. */
  hasVideo: string;
  /** The accessible name of the check on the chosen row. */
  selected: string;
}

export interface VideoTargetPickerSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  selectedIds: readonly string[];
  /** Reads one page for a (possibly empty) search text. */
  loadTargets: (query: string) => Promise<PickerLoadResult>;
  onSelect: (target: DestinationTarget) => void;
  labels: VideoTargetPickerLabels;
}

const SEARCH_MAX = 80;
const SKELETON_ROWS = [0, 1, 2, 3];

const ROW =
  'flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg';

type Status = 'loading' | 'ready' | 'error';

function PickerBody({
  selectedIds,
  loadTargets,
  onSelect,
  labels,
}: Omit<VideoTargetPickerSheetProps, 'open' | 'onClose' | 'title'>) {
  const [query, setQuery] = useState('');
  const debounced = useDebounce(query, 300);
  const [status, setStatus] = useState<Status>('loading');
  const [items, setItems] = useState<DestinationTarget[]>([]);
  const [attempt, setAttempt] = useState(0);
  // The host's loader may be a new function on every render: reading it from a ref keeps the effect's deps honest.
  const loader = useRef(loadTargets);
  loader.current = loadTargets;
  const counter = useRef(0);
  // While the sheet slides out (`AnimatePresence` keeps the last open render) the rows are already gone from the page.
  const present = useIsPresent();

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the retry trigger, `debounced` the search.
  useEffect(() => {
    counter.current += 1;
    const mine = counter.current;
    setStatus('loading');
    loader
      .current(debounced)
      .then((res) => {
        if (mine !== counter.current) return;
        if (res.ok) {
          setItems(res.items);
          setStatus('ready');
        } else {
          setStatus('error');
        }
      })
      .catch(() => {
        if (mine !== counter.current) return;
        setStatus('error');
      });
    return () => {
      counter.current += 1;
    };
  }, [debounced, attempt]);

  let list: ReactNode;
  if (status === 'loading') {
    list = (
      <div aria-hidden className="flex flex-col gap-2">
        {SKELETON_ROWS.map((index) => (
          <div
            key={index}
            data-testid="target-picker-skeleton"
            className="h-12 w-full animate-pulse rounded-xl bg-bg-tertiary"
          />
        ))}
      </div>
    );
  } else if (status === 'error') {
    list = (
      <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
        <p className="text-sm font-normal text-text-secondary">{labels.error}</p>
        <Button type="button" variant="outline" onClick={() => setAttempt((n) => n + 1)}>
          {labels.retry}
        </Button>
      </div>
    );
  } else if (items.length === 0) {
    list = (
      <EmptyState variant="card" icon={SearchX} title={labels.emptyTitle} body={labels.emptyBody} />
    );
  } else {
    list = (
      <div role="radiogroup" className="flex flex-col gap-2">
        {items.map((item) => {
          const chosen = selectedIds.includes(item.id);
          return (
            // biome-ignore lint/a11y/useSemanticElements: a one-of-many row with a tinted body and a flag, not a bare radio input.
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={chosen}
              onClick={() => onSelect(item)}
              className={cn(
                ROW,
                chosen
                  ? 'border-brand/40 bg-brand/10'
                  : 'border-border bg-card hover:bg-card-hover',
              )}
            >
              <span className="line-clamp-2 min-w-0 flex-1 break-words text-sm font-normal text-text">
                {item.label}
              </span>
              {item.hasVideo ? <StatusPill tone="neutral">{labels.hasVideo}</StatusPill> : null}
              {chosen ? (
                <Check
                  aria-label={labels.selected}
                  data-testid="target-picker-check"
                  size={20}
                  strokeWidth={2.5}
                  className="shrink-0 text-brand"
                />
              ) : null}
            </button>
          );
        })}
      </div>
    );
  }

  if (!present) return null;

  return (
    <div className="flex flex-col gap-3">
      <SearchBar
        value={query}
        onChange={setQuery}
        clearLabel={labels.clear}
        ariaLabel={labels.search}
        maxLength={SEARCH_MAX}
        enterKeyHint="search"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
      <span className="sr-only" aria-live="polite">
        {status === 'loading' ? labels.loading : ''}
      </span>
      {list}
    </div>
  );
}

export function VideoTargetPickerSheet({
  open,
  onClose,
  title,
  selectedIds,
  loadTargets,
  onSelect,
  labels,
}: VideoTargetPickerSheetProps) {
  return (
    <BottomSheet open={open} onClose={onClose} title={title} initialFocus="title">
      {open ? (
        <PickerBody
          selectedIds={selectedIds}
          loadTargets={loadTargets}
          onSelect={onSelect}
          labels={labels}
        />
      ) : null}
    </BottomSheet>
  );
}
