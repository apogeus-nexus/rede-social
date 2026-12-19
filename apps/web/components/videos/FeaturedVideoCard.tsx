import { MonitorPlay, Play } from 'lucide-react';
import Link from 'next/link';
import { VideoUnavailable } from '@/components/videos/VideoUnavailable';
import { YouTubeCover } from '@/components/videos/YouTubeCover';
import type { FeaturedCardView } from '@/lib/videos-home-view';

/** The anchor's look: the whole card is the link, so the focus ring is the anchor's (UI-D-1011). */
const ANCHOR =
  'group mx-3 block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg md:mx-0';

export interface FeaturedVideoCardProps {
  /** Finished facts from `featuredCardView`; the card formats and decides nothing. */
  view: FeaturedCardView;
  /** The `section`'s accessible name, from the catalog. */
  region: string;
  /** The eyebrow words, from the catalog. */
  eyebrow: string;
}

/**
 * The featured video card of Início (Phase 12.12 plan 14, VID-31; D-997, D-1000, UI-D-1011 to UI-D-1013; E2): a
 * 216px photograph, YouTube's own thumbnail (the plan 09 `YouTubeCover`, `maxresdefault`) under a veil, with the
 * eyebrow, the title and the watch circle bottom-aligned over it, and the description under it on the card surface
 * only when there is one. The WHOLE card is one link to the video's page, named "Assistir: {title}": the watch
 * circle is a decorative `span`, never a button nested in the link, and the card links only inside the app (it
 * builds no thumbnail address and no link to YouTube: the cover owns every address).
 *
 * A flagged video keeps the card; the circle gives way to the plan 09 unavailable pill and the link still opens
 * the page that explains it. A cover that fails leaves the cover's own dark fill with its glyph, so the veil and
 * the white texts keep their contrast. Every text is React text: never HTML, never linkified, clamped at two lines.
 * No hook, no effect, no request: it renders on the server (the cover child is the client component).
 */
export function FeaturedVideoCard({ view, region, eyebrow }: FeaturedVideoCardProps) {
  return (
    <Link href={view.href} aria-label={view.name} className={ANCHOR}>
      <section aria-label={region} className="overflow-hidden rounded-2xl">
        <div
          data-featured-photo
          className="relative h-54 overflow-hidden rounded-2xl bg-bg-tertiary"
        >
          <YouTubeCover videoId={view.videoId} size="maxresdefault" className="absolute inset-0" />
          <div
            data-featured-veil
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/10"
          />
          <div data-featured-text className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-4">
            <div className="flex items-center gap-1.5">
              <MonitorPlay size={16} aria-hidden className="shrink-0 text-white/90" />
              <span className="font-bold text-white/90 text-xs uppercase">{eyebrow}</span>
            </div>
            <div className="flex items-end gap-3">
              <p className="line-clamp-2 min-w-0 flex-1 break-words font-bold text-base text-white md:text-xl">
                {view.title}
              </p>
              {view.unavailable ? (
                <VideoUnavailable size="pill" className="shrink-0" />
              ) : (
                <span
                  data-featured-watch
                  aria-hidden="true"
                  className="grid size-14 shrink-0 place-items-center rounded-full bg-white text-black"
                >
                  <Play size={24} aria-hidden className="ml-1 fill-current" />
                </span>
              )}
            </div>
          </div>
        </div>
        {view.description === null ? null : (
          <div data-featured-description className="bg-card px-4 py-3">
            <p className="line-clamp-2 break-words font-normal text-sm text-text-secondary">
              {view.description}
            </p>
          </div>
        )}
      </section>
    </Link>
  );
}
