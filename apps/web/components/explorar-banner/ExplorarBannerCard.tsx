import { PURPOSE_WIDTHS } from '@rede-social/contracts/media';
import { MediaImage } from '@rede-social/core/ui';
import { Card, cn } from '@rede-social/ui';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { ExplorarBannerPreviewImage } from './ExplorarBannerPreviewImage';

/**
 * Punctuation, not copy: the screen-reader-only comma that makes the link's accessible name read
 * "{text}, {label}". A constant because a comma is not an allowed JSX literal and is no catalog string.
 */
const NAME_SEPARATOR = ', ';

/**
 * What the card draws (UI-D-942). `href` and `external` come from the server already reduced; the
 * first three are nullable only for the admin's draft preview (plan 12.9-08), never for a member.
 */
export interface ExplorarBannerCardView {
  imageAssetId: string | null;
  text: string | null;
  label: string | null;
  href: string;
  external: boolean;
}

export interface ExplorarBannerCardProps {
  view: ExplorarBannerCardView;
  /** `live` is the member's anchor; `preview` is the admin's inert copy (no link, no focus, no hover). */
  mode: 'live' | 'preview';
  /** The words ride as props: this file ships no pt-BR (the host owns the catalog). */
  newTabLabel: string;
  /** The preview's two placeholders (the admin screen passes them; the member's card never needs them). */
  textPlaceholder?: string;
  labelPlaceholder?: string;
  /**
   * Preview only (12.9-08): the object URL of the picture the admin just picked, drawn in the same 16:9 box with
   * the same failure fallback. The live card ignores it, so the member's markup cannot depend on it.
   */
  imageSrc?: string | null;
}

/** The brand-colour 16:9 area: an image that failed, or no image yet. Plain, with no glyph and no text. */
const BRAND_AREA = <span className="block aspect-video bg-brand" />;

/** The anchor's look, shared by the app-page `Link` and the external `<a>` so the two cannot differ. */
const ANCHOR_CLASSES =
  'group block rounded-xl transition-opacity active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg motion-reduce:transition-none';

/**
 * The Explorar banner card (12.9-05, UI-D-938/939/940/942): image, text, a divider and a 44 px action
 * row. In `live` mode all of it sits inside ONE anchor (an app page through the app's `Link`, same
 * tab; an external address as `<a target="_blank" rel="noopener noreferrer">` with a screen-reader-only
 * suffix); in `preview` mode it is a plain `div` so a tap in the admin screen goes nowhere and the
 * member's geometry cannot drift from the admin's preview (D-957).
 *
 * The text and the label are tenant data, drawn as React text: never HTML, never linkified, never
 * clamped (`break-words` instead). The image is decorative (`alt=""`): the text is the screen-reader
 * content. Props only, no fetching and no words of its own.
 */
export function ExplorarBannerCard({
  view,
  mode,
  newTabLabel,
  textPlaceholder,
  labelPlaceholder,
  imageSrc,
}: ExplorarBannerCardProps) {
  const live = mode === 'live';
  const text = view.text || null;
  const label = view.label || null;

  const card = (
    <Card className="flex flex-col">
      <span aria-hidden className="block">
        {!live && imageSrc ? (
          <ExplorarBannerPreviewImage src={imageSrc} fallback={BRAND_AREA} />
        ) : view.imageAssetId ? (
          <MediaImage
            assetId={view.imageAssetId}
            widths={PURPOSE_WIDTHS.cover}
            alt=""
            ratio="aspect-video"
            sizes="(min-width: 768px) 680px, calc(100vw - 32px)"
            eager
            fallback={BRAND_AREA}
          />
        ) : (
          BRAND_AREA
        )}
      </span>
      <p
        className={cn(
          'break-words p-4 text-sm font-normal leading-normal',
          text ? 'text-text' : 'text-text-tertiary',
        )}
      >
        {text ?? textPlaceholder}
        <span className="sr-only">{NAME_SEPARATOR}</span>
      </p>
      <span
        className={cn(
          'flex min-h-11 items-center justify-between gap-3 border-t border-border px-4',
          live && 'transition-colors group-hover:bg-card-hover motion-reduce:transition-none',
        )}
      >
        <span
          className={cn(
            'min-w-0 break-words text-sm font-bold',
            label ? 'text-brand' : 'text-text-tertiary',
          )}
        >
          {label ?? labelPlaceholder}
          {live && view.external ? <span className="sr-only">{` ${newTabLabel}`}</span> : null}
        </span>
        <ChevronRight
          aria-hidden
          size={20}
          className={cn('shrink-0', label ? 'text-brand' : 'text-text-tertiary')}
        />
      </span>
    </Card>
  );

  if (!live) return <div>{card}</div>;

  if (view.external) {
    return (
      <a href={view.href} target="_blank" rel="noopener noreferrer" className={ANCHOR_CLASSES}>
        {card}
      </a>
    );
  }

  return (
    <Link href={view.href} className={ANCHOR_CLASSES}>
      {card}
    </Link>
  );
}
