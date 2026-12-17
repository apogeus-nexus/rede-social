'use client';

import { cn } from '@rede-social/ui';
import { CalendarX2, Check, Clock, MapPin, Ticket, Video } from 'lucide-react';
import type { ReactNode } from 'react';
import { EventCover } from './EventCover';

/**
 * The gallery poster of `/eventos` (2026-10-03), ported from the REINE prototype's `EventPoster`
 * onto `EventCover geometry="poster"`. Since 12.11-04 (AJU-13, UI-D-992) the 4/5 cover carries only the
 * pill at the top left and, when it applies, the tag; below it, left aligned, come the category, the
 * title, the place, the value and the note (the countdown on an event the viewer is in, "Últimas N
 * vagas" on a limited one that is not theirs). A line the host does not give draws no element. The
 * whole card stays ONE anchor, and it fills the width its host gives it (the gallery's 256px slot).
 *
 * **The value** (UI-D-993) is one finished string: a price, "Pago", "Gratuito", or nothing.
 *
 * **The tag** (Phase 10.1-12, UI-D-744; 10.2-14, D-784) is a second element, top right, on the same
 * over-media ground as the date pill: a glyph and one finished word, `whitespace-nowrap` so it stays one
 * line. The HOST decides when it exists ("Em breve" with `tagIcon="clock"` while the sale has not opened);
 * the default `tagIcon` is `ticket`. The `note` is a finished node (`ReactNode`, A-UI-9): the host passes
 * its live short count there, the module only places it, reads no clock and ships no word.
 *
 * Presentational and props-only: it fetches nothing, formats no date, resolves no URL and **ships no
 * words** (PWA-03). The host passes `href`, every label and the already-formatted strings; relative
 * labels are computed on the server from the request instant, so nothing here reads a clock. A plain
 * `<a>`, never `next/link`: a module must not depend on the framework (MOD-02).
 *
 * **The pill** says where the viewer stands. `registered` ("Inscrito") is the prototype's gold pill:
 * the tenant's BUTTON fill under its gradient, with the button's text (the brand until a tenant sets
 * button colours). Every other kind sits on the over-media ground `bg-black/60 backdrop-blur-sm`:
 * `participated` with a leading `Check`, `cancelled` with `CalendarX2` (never `bg-danger`: white on
 * the danger red is 3.8:1, UI-D-202), and the date, `Agora` and `Encerrado` bare. Uppercase by CSS,
 * except the start hour after the date (`3 FEV · 19h`, UI-D-994); `whitespace-nowrap` alone in its row,
 * so it never wraps into the photo.
 *
 * **Truncation is CSS only** (`truncate`, `line-clamp-2`): no `.slice()` of any string here, so a
 * multi-byte grapheme is never split and the 4/5 box never reflows.
 */
export type EventPosterBadgeKind =
  | 'registered'
  | 'participated'
  | 'date'
  | 'live'
  | 'ended'
  | 'cancelled';

export interface EventPosterBadge {
  kind: EventPosterBadgeKind;
  label: string;
  /** The start hour the host formatted (`19h`), drawn after the label and not uppercased. */
  time?: string;
}

export interface EventPosterProps {
  /** Built by the HOST (`/eventos/{id}`), never assembled inside the module. */
  href: string;
  /** The whole card's accessible name, composed by the host ("{title}, {when}"). */
  ariaLabel: string;
  title: string;
  /** The line above the title: the event's category ("Workshop"), or the host's fallback. */
  category: string;
  /** "São Paulo, SP", the venue name, or the host's "Online"; empty draws no place line. */
  place: string;
  placeKind: 'venue' | 'online';
  badge: EventPosterBadge;
  /**
   * The countdown ("Faltam 4 dias") or the spots line ("Últimas 3 vagas"); undefined for none. A finished
   * string, or a finished node the host built for a live count (10.2-14); the poster only places it.
   */
  note?: ReactNode;
  /** The finished value line ("R$ 80,00", "Pago", "Gratuito"); absent or empty draws none. */
  value?: string;
  coverAssetId: string | null;
  coverVariantWidths: readonly number[];
  coverAlt: string;
  /** A cancelled event's photo is desaturated (UI-D-202). */
  grayscale?: boolean;
  /** The first posters of a gallery load eagerly. */
  eager?: boolean;
  /** One finished word at the top right ("Em breve"); absent or empty draws none (UI-D-744). */
  tag?: string;
  /** The glyph of the tag: `ticket` (the default) or `clock` ("Em breve", 10.2-14, D-784). */
  tagIcon?: 'ticket' | 'clock';
}

const BADGE = 'inline-flex items-center whitespace-nowrap rounded-full uppercase';

/** "Inscrito": the prototype's gold pill, which is its button's gold. */
const BADGE_REGISTERED =
  'bg-button bg-(image:--button-image) px-3 py-1 text-[11px] font-semibold tracking-[0.5px] text-on-button';

/** Every other state, on the over-media ground. */
const BADGE_GROUND =
  'gap-1 bg-black/60 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white backdrop-blur-sm';

/**
 * What sits over a cover: the pill at the top left and, when there is one, the tag at the top right.
 * Shared by the poster and by the featured carousel's banner (12.11-08).
 */
export function EventCoverMarks({
  badge,
  tag,
  tagIcon = 'ticket',
}: Pick<EventPosterProps, 'badge' | 'tag' | 'tagIcon'>) {
  const TagIcon = tagIcon === 'clock' ? Clock : Ticket;
  return (
    <>
      <span className="absolute top-3 left-3">
        <span
          data-testid="event-poster-pill"
          data-kind={badge.kind}
          className={cn(BADGE, badge.kind === 'registered' ? BADGE_REGISTERED : BADGE_GROUND)}
        >
          {badge.kind === 'cancelled' ? <CalendarX2 size={10} strokeWidth={3} aria-hidden /> : null}
          {badge.kind === 'participated' ? <Check size={10} strokeWidth={3} aria-hidden /> : null}
          {badge.time ? (
            <span>
              {badge.label} <span aria-hidden>·</span>{' '}
              <span className="normal-case">{badge.time}</span>
            </span>
          ) : (
            badge.label
          )}
        </span>
      </span>
      {tag ? (
        <span className="absolute top-3 right-3">
          <span data-testid="event-poster-tag" className={cn(BADGE, BADGE_GROUND)}>
            <TagIcon size={10} strokeWidth={3} aria-hidden />
            {tag}
          </span>
        </span>
      ) : null}
    </>
  );
}

export function EventPoster({
  href,
  ariaLabel,
  title,
  category,
  place,
  placeKind,
  badge,
  note,
  value,
  coverAssetId,
  coverVariantWidths,
  coverAlt,
  grayscale = false,
  eager = false,
  tag,
  tagIcon = 'ticket',
}: EventPosterProps) {
  const PlaceIcon = placeKind === 'online' ? Video : MapPin;

  return (
    <a
      href={href}
      aria-label={ariaLabel}
      data-testid="event-poster"
      className="block rounded-xl transition-opacity active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
    >
      <EventCover
        geometry="poster"
        coverAssetId={coverAssetId}
        coverVariantWidths={coverVariantWidths}
        coverAlt={coverAlt}
        grayscale={grayscale}
        eager={eager}
      >
        <EventCoverMarks badge={badge} tag={tag} tagIcon={tagIcon} />
      </EventCover>
      <div className="mt-2 flex min-w-0 flex-col gap-1">
        <p
          data-testid="event-poster-category"
          className="truncate text-xs font-bold uppercase tracking-wider text-text-tertiary"
        >
          {category}
        </p>
        <h3
          data-testid="event-poster-title"
          className="line-clamp-2 text-sm font-bold break-words text-text"
        >
          {title}
        </h3>
        {place ? (
          <p
            data-testid="event-poster-place"
            className="flex min-w-0 items-center gap-1 text-xs text-text-secondary"
          >
            <PlaceIcon size={14} aria-hidden className="shrink-0" />
            <span className="min-w-0 truncate">{place}</span>
          </p>
        ) : null}
        {value ? (
          <p data-testid="event-poster-value" className="text-sm font-bold tabular-nums text-text">
            {value}
          </p>
        ) : null}
        {note ? (
          <p
            data-testid="event-poster-note"
            className="text-xs font-bold tabular-nums break-words text-text-secondary"
          >
            {note}
          </p>
        ) : null}
      </div>
    </a>
  );
}
