import { cn, Skeleton, StatusPill } from '@rede-social/ui';
import { ChevronRight, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { YouTubeCover } from '@/components/videos/YouTubeCover';
import type { ManageRowView } from '@/lib/videos-manage-view';

/**
 * One row of the management list (Phase 12.12 plan 12, VID-33; D-991, UI-D-1037; E11): the `ListRow` look of the
 * courses and lives lists (copied, not imported: the module's row draws a 16:10 thumb), with an 80px 16:9 thumb, the
 * title on two lines (15/700), the meta (12 tertiary) and the pills under it, wrapping. A flagged row dims its cover
 * like the member card and carries the warning pill with its glyph. Below 360px the chevron is not drawn.
 *
 * ONE anchor per row (a long video: its edit screen; a Short: its post, where the post's own edit and delete live),
 * or a plain block for a Short that has no post. Every word arrives finished in the view. Server-renderable on
 * purpose (no directive): the list and its skeleton share the geometry constants below.
 */

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand';
const ROW = 'flex min-h-14 w-full items-center gap-3 px-4 py-3';
/** The thumb of a row and of its skeleton: one geometry, so nothing shifts when the list swaps in. */
export const MANAGE_THUMB =
  'relative block w-20 shrink-0 aspect-video overflow-hidden rounded-lg bg-bg-tertiary';

export function VideoManageRow({ view }: { view: ManageRowView }) {
  const body = (
    <>
      <span data-testid="video-manage-thumb" className={MANAGE_THUMB}>
        <span
          data-video-thumb
          className={cn('absolute inset-0 block', view.unavailable && 'opacity-60')}
        >
          <YouTubeCover videoId={view.videoId} size="mqdefault" />
        </span>
      </span>
      <span className="min-w-0 flex-1">
        {/* No `block` beside `line-clamp-2`: the display utility would win the cascade over the clamp's own box. */}
        <span
          data-testid="video-manage-title"
          className="line-clamp-2 text-[15px] font-bold leading-snug text-text [overflow-wrap:anywhere]"
        >
          {view.title}
        </span>
        <span
          data-testid="video-manage-meta"
          className="mt-0.5 block text-xs font-normal text-text-tertiary"
        >
          {view.meta}
        </span>
        {view.pills.length > 0 ? (
          <span className="mt-1.5 flex flex-wrap items-center gap-1">
            {view.pills.map((pill) => (
              <StatusPill
                key={pill.key}
                tone={pill.tone}
                data-testid="video-manage-pill"
                data-pill={pill.key}
                data-tone={pill.tone}
                className="shrink-0"
              >
                {pill.key === 'unavailable' ? (
                  <TriangleAlert aria-hidden size={14} className="shrink-0" />
                ) : null}
                {pill.label}
              </StatusPill>
            ))}
          </span>
        ) : null}
      </span>
    </>
  );

  if (view.href === null) {
    return (
      <div data-video-manage-row={view.id} className={ROW}>
        {body}
      </div>
    );
  }
  return (
    <Link
      href={view.href}
      aria-label={view.name}
      data-video-manage-row={view.id}
      className={cn(ROW, 'transition-colors hover:bg-card-hover active:bg-bg-active', FOCUS)}
    >
      {body}
      <ChevronRight
        aria-hidden
        size={18}
        className="hidden shrink-0 text-text-tertiary min-[360px]:block"
      />
    </Link>
  );
}

/** A row at rest: the thumb and two bars through the same classes, for `loading.tsx` and the load-more sentinel. */
export function VideoManageRowSkeleton() {
  return (
    <div data-video-manage-skeleton className={ROW}>
      <span className={MANAGE_THUMB}>
        <Skeleton variant="rect" className="h-full w-full rounded-none" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-3 w-1/3" />
      </span>
    </div>
  );
}
