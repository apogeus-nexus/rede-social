import { PURPOSE_WIDTHS } from '@rede-social/contracts/media';
import { MediaImage } from '@rede-social/core/ui';
import { Card } from '@rede-social/ui';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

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
  /** `live` is the member's anchor; `preview` is the admin's inert copy. */
  mode: 'live' | 'preview';
  /** The words ride as props: this file ships no pt-BR (the host owns the catalog). */
  newTabLabel: string;
  /** The preview's two placeholders (the admin screen passes them; the member's card never needs them). */
  textPlaceholder?: string;
  labelPlaceholder?: string;
}

/**
 * The Explorar banner card (12.9-05, UI-D-938/939): image, text, divider and a 44 px action row, all
 * inside ONE anchor. The text and the label are tenant data, drawn as React text (never HTML, never
 * linkified, never clamped).
 */
export function ExplorarBannerCard({ view, newTabLabel: _newTabLabel }: ExplorarBannerCardProps) {
  const card = (
    <Card className="flex flex-col">
      <span aria-hidden className="block">
        {view.imageAssetId ? (
          <MediaImage
            assetId={view.imageAssetId}
            widths={PURPOSE_WIDTHS.cover}
            alt=""
            ratio="aspect-video"
            sizes="(min-width: 768px) 680px, calc(100vw - 32px)"
            eager
          />
        ) : null}
      </span>
      <p className="break-words p-4 text-sm font-normal leading-normal text-text">
        {view.text}
        <span className="sr-only">{NAME_SEPARATOR}</span>
      </p>
      <span className="flex min-h-11 items-center justify-between gap-3 border-t border-border px-4 transition-colors group-hover:bg-card-hover motion-reduce:transition-none">
        <span className="min-w-0 break-words text-sm font-bold text-brand">{view.label}</span>
        <ChevronRight aria-hidden size={20} className="shrink-0 text-brand" />
      </span>
    </Card>
  );

  return (
    <Link
      href={view.href}
      className="group block rounded-xl transition-opacity active:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg motion-reduce:transition-none"
    >
      {card}
    </Link>
  );
}
