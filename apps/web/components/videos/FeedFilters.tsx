import { cn } from '@rede-social/ui';
import { CalendarDays, Layers, LayoutGrid, MonitorPlay, Radio } from 'lucide-react';
import Link from 'next/link';
import type { ComponentType } from 'react';
import type { FilterPill, FilterPillKey } from '@/lib/videos-home-view';

/** The glyph of each pill (UI-D-1008). The name is never drawn: it is the link's `aria-label`. */
const GLYPHS: Record<FilterPillKey, ComponentType<{ size?: number; strokeWidth?: number }>> = {
  all: LayoutGrid,
  courses: Layers,
  videos: MonitorPlay,
  events: CalendarDays,
  lives: Radio,
};

/**
 * The cell's look (UI-D-1007): the current one is filled with the brand-aware button tokens, the others sit on
 * the card surface. `h-12` and a cell of about 52px at 320px keep the 44px hit area on both axes.
 */
const CELL =
  'grid h-12 place-items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text focus-visible:ring-offset-2 focus-visible:ring-offset-bg motion-reduce:transition-none';
const CURRENT = 'border-transparent bg-button bg-(image:--button-image) text-on-button';
/** The current glyph is drawn filled ("LayoutGrid filled when current", UI-D-1008). */
const FILLED_GLYPH = '[&_svg]:fill-current';
const OTHER = 'border-border bg-card text-text hover:bg-card-hover';

export interface FeedFiltersProps {
  /** Already built and gated by `filterPills`; never empty here (an empty list is no row, decided upstream). */
  pills: readonly FilterPill[];
  /** The `nav`'s accessible name ("Conteúdos"), from the catalog. */
  label: string;
}

/**
 * The shortcut row under the stories on Início (Phase 12.12 plan 14, VID-30; D-996, UI-D-1006, UI-D-1007): a `nav`
 * with a `ul` of equal cells, each a LINK to that content's own screen (it filters nothing), glyph only. It
 * renders on the server with no hook, no effect and no request: the host resolved every fact before the page
 * streamed, so the row is never inserted after the first post has painted (UI-D-1010).
 */
export function FeedFilters({ pills, label }: FeedFiltersProps) {
  return (
    <nav aria-label={label} className="px-3 md:px-0">
      <ul className="flex gap-2">
        {pills.map((pill) => {
          const Glyph = GLYPHS[pill.key];
          return (
            <li key={pill.key} className="min-w-0 flex-1">
              <Link
                href={pill.href}
                aria-label={pill.label}
                aria-current={pill.current ? 'page' : undefined}
                className={cn(CELL, pill.current ? CURRENT : OTHER)}
              >
                <span aria-hidden className={pill.current ? FILLED_GLYPH : undefined}>
                  <Glyph size={22} strokeWidth={1.9} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
