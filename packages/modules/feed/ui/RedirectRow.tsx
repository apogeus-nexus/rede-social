import { cn } from '@rede-social/ui';
import { ChevronRight } from 'lucide-react';

export type RedirectRowProps = {
  /** The admin's own text, drawn as React text: never HTML, never linkified, never clamped. */
  label: string;
  /** An app-page path (`/loja`) when `external` is false, an `https://` address when it is true. */
  href: string;
  external: boolean;
  /** The screen-reader-only suffix of an external row (the host's catalog; the module ships no pt-BR). */
  newTabLabel: string;
  /**
   * `live` is the member's anchor. `preview` is the composer's inert copy (a `div`, `aria-hidden`, no
   * link, no focus stop): the same look classes, so the preview and the member's row cannot drift.
   */
  mode?: 'live' | 'preview';
};

/**
 * The look, shared by the live anchor and the inert preview so the two cannot differ (UI-D-961). The
 * `border-y` belongs to the row: a post without a row carries no divider (UI-D-962).
 */
const ROW_CLASSES =
  'flex min-h-11 w-full items-center justify-between gap-3 border-y border-border px-4 py-2';

/** Live-only states: hover, pressed, inset focus ring (the row is full-bleed in a card that clips). */
const LIVE_CLASSES =
  'transition-colors hover:bg-card-hover active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand motion-reduce:transition-none';

/**
 * Defense in depth (T-12.10-23): an external address must begin with `https://`, an app-page path with
 * exactly one `/` (not `//host`, not `/\`). The API's rule and the table's CHECK are the control; this
 * only keeps a corrupted row from ever becoming a script-scheme or protocol-relative anchor.
 */
function isSafeHref(href: string, external: boolean): boolean {
  if (external) return href.startsWith('https://') && href.length > 'https://'.length;
  return href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/\\');
}

/**
 * The post's redirect row (12.10-06, UI-D-960/961, REDIR-19/20): ONE anchor, nothing inside it is
 * interactive. An app page is a plain same-tab `<a>` (as `PostHeader`'s profile
 * link is); an external address is a plain anchor with `target="_blank"` and `rel="noopener noreferrer"`
 * plus a screen-reader-only suffix after the label (WCAG 2.5.3: the name still starts with what the
 * member sees). The chevron is the SAME glyph for both kinds and `aria-hidden`. Props only: no fetching,
 * no counter, no event of its own, no words of its own.
 */
export function RedirectRow({
  label,
  href,
  external,
  newTabLabel,
  mode = 'live',
}: RedirectRowProps) {
  const body = (
    <>
      <span className="min-w-0 break-words text-sm font-bold text-brand">
        {label}
        {mode === 'live' && external ? <span className="sr-only">{newTabLabel}</span> : null}
      </span>
      <ChevronRight aria-hidden size={20} className="shrink-0 text-brand" />
    </>
  );

  if (mode === 'preview') {
    return (
      <div aria-hidden data-testid="post-redirect-row" data-mode="preview" className={ROW_CLASSES}>
        {body}
      </div>
    );
  }

  if (!isSafeHref(href, external)) return null;

  const classes = cn(ROW_CLASSES, LIVE_CLASSES);

  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="post-redirect-row"
        className={classes}
      >
        {body}
      </a>
    );
  }

  // A plain `<a>` rather than `next/link`, as `PostHeader`'s profile link is: a module package must not
  // depend on the web framework (MOD-02), and the host app is free to intercept the navigation.
  return (
    <a href={href} data-testid="post-redirect-row" className={classes}>
      {body}
    </a>
  );
}
