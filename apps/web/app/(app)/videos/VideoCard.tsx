import { cn, Skeleton } from '@rede-social/ui';
import { Play } from 'lucide-react';
import Link from 'next/link';
import { VideoUnavailable } from '@/components/videos/VideoUnavailable';
import { YouTubeCover } from '@/components/videos/YouTubeCover';
import type { VideoCardView } from '@/lib/videos-view';

/**
 * One column on a phone, two from `md`, three from `xl`; 16px of side padding (UI-D-1015). Lives here, in a
 * directive-less module, because `loading.tsx` (a Server Component) reads it too: a constant exported from a
 * `'use client'` module reaches a Server Component as a client reference, never as its string.
 */
export const VIDEOS_GRID = 'grid grid-cols-1 gap-x-4 gap-y-6 px-4 md:grid-cols-2 xl:grid-cols-3';

/** The thumb of a card and of its skeleton: one geometry, so nothing shifts when the list swaps in. */
export const VIDEO_CARD_THUMB =
  'relative aspect-video w-full overflow-hidden rounded-xl bg-bg-tertiary';

/**
 * One card of the Vídeos list (Phase 12.12 plan 10, VID-32; D-998, UI-D-1015, UI-D-1016): ONE link to the
 * page of the video, holding the 16:9 cover with a centred play circle, then the title and, only when there is
 * one, the description (two lines each). Title and description are React text (T-12.12-56).
 *
 * A flagged video keeps its card and its link: the cover is dimmed and the "Indisponível no YouTube" pill
 * replaces the play circle at the bottom-left of the thumb. The link's name is the view's `name`.
 */
export function VideoCard({ view }: { view: VideoCardView }) {
  return (
    <Link
      href={view.href}
      aria-label={view.name}
      data-video-card={view.id}
      className="group flex min-w-0 flex-col rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
    >
      <div className={VIDEO_CARD_THUMB}>
        <div data-video-thumb className={cn('absolute inset-0', view.unavailable && 'opacity-60')}>
          <YouTubeCover videoId={view.videoId} size="mqdefault" />
        </div>
        {view.unavailable ? (
          <VideoUnavailable size="pill" className="absolute bottom-2 left-2" />
        ) : (
          <span
            aria-hidden
            data-video-play
            className="absolute top-1/2 left-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55"
          >
            <Play size={18} aria-hidden className="text-white" />
          </span>
        )}
      </div>
      <p
        data-video-title
        className="mt-2 line-clamp-2 text-sm font-bold leading-snug text-text [overflow-wrap:anywhere]"
      >
        {view.title}
      </p>
      {view.description ? (
        <p
          data-video-description
          className="mt-1 line-clamp-2 text-xs font-normal leading-relaxed text-text-secondary [overflow-wrap:anywhere]"
        >
          {view.description}
        </p>
      ) : null}
    </Link>
  );
}

/**
 * A card at rest: the 16:9 thumb and two bars in the places of the title and the description, through the same
 * classes the card uses (UI-D-1017), so the list swaps in with nothing moving. Used by `loading.tsx` and by the
 * sentinel while a page is in flight.
 */
export function VideoCardSkeleton() {
  return (
    <div data-video-card-skeleton className="flex min-w-0 flex-col">
      <div className={VIDEO_CARD_THUMB}>
        <Skeleton variant="rect" className="h-full w-full rounded-none" />
      </div>
      <div data-skeleton-bar className="mt-2">
        <Skeleton className="h-4 w-3/4" />
      </div>
      <div data-skeleton-bar className="mt-1">
        <Skeleton className="h-3 w-1/2" />
      </div>
    </div>
  );
}
