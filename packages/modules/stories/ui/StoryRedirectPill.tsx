import { buttonClasses, cn } from '@rede-social/ui';
import { ChevronRight } from 'lucide-react';

export type StoryRedirectPillProps = {
  /** The admin's own text, drawn as React text: never HTML, never linkified, never clamped. */
  label: string;
  /** An external `https://` address. A story button is always one; anything else draws nothing. */
  href: string;
  /** The screen-reader-only suffix (the host's catalog; the module ships no pt-BR). */
  newTabLabel?: string;
  /**
   * Fired from the anchor's own click, WITHOUT preventing it: the viewer pauses its story on it and the
   * browser still opens the new tab (D-976). The pill counts nothing and calls nothing else (D-982).
   */
  onActivate?: () => void;
  /**
   * `live` is the member's anchor. `preview` is the composer's inert copy: a `span`, `aria-hidden`, no link,
   * no tab stop, no suffix and no address guard (there is no anchor to guard), the same look classes so the
   * preview and the member's pill cannot drift.
   */
  mode?: 'live' | 'preview';
};

/**
 * The pill's look (UI-D-963, A-UI-5): the shipped brand button of the `md` size so the fill is the tenant's
 * `bg-button` and the ink its computed `text-on-button` (a guaranteed pair under every preset), made round,
 * allowed to grow for a label that wraps (the sketch's measured addition: `h-auto min-h-11 py-2`), with a soft
 * shadow and a neutral hairline because a brand fill has no guaranteed edge against an arbitrary photograph.
 */
const PILL_LOOK =
  'rounded-full max-w-full h-auto min-h-11 py-2 shadow-[0_2px_8px_rgba(0,0,0,0.4)] ring-1 ring-white/40';

/** The viewer's controls wear a white focus ring (UI-D-973), here with the black offset. */
const LIVE_FOCUS = 'focus-visible:ring-white focus-visible:ring-offset-black/60';

const BODY_CLASSES = 'min-w-0 break-words text-center';

/**
 * Defense in depth (T-12.10-30): the address must begin with `https://`. The API's rule and the table's CHECK
 * are the control; this only keeps a corrupted row from ever becoming a script-scheme anchor.
 */
function isSafeHref(href: string): boolean {
  return href.startsWith('https://') && href.length > 'https://'.length;
}

/**
 * The story's redirect pill (12.10-10, UI-D-963..UI-D-966, UI-D-973): ONE anchor with `target="_blank"` and
 * `rel="noopener noreferrer"`, the label 14/700 left of a `ChevronRight` 18 marked `aria-hidden`, wrapping to a
 * second line when it must, never truncated. The accessible name is the label followed by a screen-reader-only
 * suffix, so it starts with what the member sees. Props only: no fetching, no counter, no words of its own.
 */
export function StoryRedirectPill({
  label,
  href,
  newTabLabel = '',
  onActivate,
  mode = 'live',
}: StoryRedirectPillProps) {
  if (mode === 'preview') {
    return (
      <span
        aria-hidden
        data-testid="story-redirect-pill"
        data-mode="preview"
        className={buttonClasses({ variant: 'brand', size: 'md', className: PILL_LOOK })}
      >
        <span className={BODY_CLASSES}>{label}</span>
        <ChevronRight aria-hidden size={18} className="shrink-0" />
      </span>
    );
  }

  if (!isSafeHref(href)) return null;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="story-redirect-pill"
      className={cn(
        buttonClasses({ variant: 'brand', size: 'md', className: PILL_LOOK }),
        LIVE_FOCUS,
      )}
      onClick={() => onActivate?.()}
    >
      <span className={BODY_CLASSES}>
        {label}
        {newTabLabel !== '' ? <span className="sr-only">{newTabLabel}</span> : null}
      </span>
      <ChevronRight aria-hidden size={18} className="shrink-0" />
    </a>
  );
}
