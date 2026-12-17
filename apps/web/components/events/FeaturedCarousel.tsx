'use client';

import { EventCover, EventCoverMarks } from '@rede-social/module-events/ui';
import { cn } from '@rede-social/ui';
import { Pause, Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FeaturedSlideView } from '@/lib/events-view';

/**
 * The featured events on top of `/eventos` (12.11-08, AJU-11, UI-D-996). It receives FINISHED slides
 * from the server (`featuredSlides`): it formats no instant and reads nothing of its own. A horizontal
 * scroll-snap track, one slide per full width; each slide is ONE link and its call to action is a
 * `span` inside it. From `md` two columns, cover 3fr and text 2fr.
 *
 * **Movement** (UI-D-997): it advances every 5 s and wraps, unless the viewer paused it (that stays
 * until they press play), a mouse is over it, it is being touched, keyboard focus is inside, or the
 * device asks for reduced motion (then there is no advance and no pause button). One slide has no
 * dot, no button and no timer. There is ONE timer, restarted whenever the current slide changes.
 */
const ADVANCE_MS = 5000;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}
const readReducedMotion = () => window.matchMedia(REDUCED_MOTION).matches;
/** The server cannot know: it renders the pause button, and the client corrects after hydration. */
const serverReducedMotion = () => false;

/** `:focus-visible` is the browser's own "this focus came from the keyboard". */
function fromKeyboard(element: Element): boolean {
  try {
    return element.matches(':focus-visible');
  } catch {
    return true;
  }
}

const CONTROL =
  'flex h-11 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand';

export function FeaturedCarousel({ slides }: { slides: FeaturedSlideView[] }) {
  const t = useTranslations('events');
  const total = slides.length;
  const reduced = useSyncExternalStore(
    subscribeReducedMotion,
    readReducedMotion,
    serverReducedMotion,
  );
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [touched, setTouched] = useState(false);
  const [focused, setFocused] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  /** The slide a programmatic scroll is heading to, so the slides it passes by are not reported. */
  const targetRef = useRef<number | null>(null);
  // A refresh may bring fewer slides than the current index.
  const current = Math.min(index, total - 1);
  const moving = total > 1 && !reduced && !paused && !hovered && !touched && !focused;

  const goTo = useCallback(
    (next: number) => {
      setIndex(next);
      const track = trackRef.current;
      if (!track || typeof track.scrollTo !== 'function') return;
      const left = next * track.clientWidth;
      targetRef.current = track.scrollLeft === left ? null : next;
      track.scrollTo({ left, behavior: reduced ? 'auto' : 'smooth' });
    },
    [reduced],
  );

  useEffect(() => {
    if (!moving) return;
    const timer = setTimeout(() => goTo((current + 1) % total), ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [moving, current, total, goTo]);

  function onScroll() {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const at = Math.round(track.scrollLeft / track.clientWidth);
    if (targetRef.current !== null) {
      if (at === targetRef.current) targetRef.current = null;
      return;
    }
    setIndex(Math.max(0, Math.min(total - 1, at)));
  }

  /** The viewer's own gesture takes over from a scroll still under way. */
  function ownScroll() {
    targetRef.current = null;
  }

  return (
    <section
      aria-roledescription={t('featured.roleDescription')}
      aria-label={t('featured.regionLabel')}
      data-events-featured
      className="mb-7"
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setHovered(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') setHovered(false);
      }}
      onTouchStart={() => {
        ownScroll();
        setTouched(true);
      }}
      onTouchEnd={() => setTouched(false)}
      onTouchCancel={() => setTouched(false)}
      onWheel={ownScroll}
      onFocus={(event) => {
        if (fromKeyboard(event.target)) setFocused(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <div
        ref={trackRef}
        onScroll={onScroll}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain scrollbar-none"
      >
        {slides.map((slide, index) => (
          // biome-ignore lint/a11y/useSemanticElements: a carousel slide is a group, not a fieldset
          <div
            key={slide.id}
            role="group"
            aria-roledescription={t('featured.slideRole')}
            aria-label={t('featured.slideLabel', { index: index + 1, total })}
            className="w-full shrink-0 snap-center px-4"
          >
            <a
              href={slide.href}
              aria-label={`${slide.ariaLabel}, ${slide.cta}`}
              className="block rounded-xl transition-opacity active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset md:grid md:grid-cols-[3fr_2fr] md:items-center md:gap-4"
            >
              <EventCover
                geometry="banner"
                coverAssetId={slide.coverAssetId}
                coverVariantWidths={slide.coverVariantWidths}
                coverAlt={slide.coverAlt}
                eager={index === 0}
              >
                <EventCoverMarks badge={slide.badge} tag={slide.tag} tagIcon="clock" />
              </EventCover>
              <div className="mt-3 flex min-w-0 flex-col gap-1 md:mt-0">
                <p className="truncate text-xs font-bold uppercase tracking-wider text-text-tertiary">
                  {slide.category}
                </p>
                <h2 className="line-clamp-2 text-base font-bold break-words text-text md:text-xl">
                  {slide.title}
                </h2>
                {slide.place ? (
                  <p className="truncate text-xs text-text-secondary">{slide.place}</p>
                ) : null}
                <div className="mt-1 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    {slide.value ? (
                      <p className="truncate text-sm font-bold tabular-nums text-text">
                        {slide.value}
                      </p>
                    ) : null}
                    {slide.note ? (
                      <p className="text-xs font-bold text-text-secondary">{slide.note}</p>
                    ) : null}
                  </div>
                  <span className="inline-flex h-10 shrink-0 items-center rounded-xl bg-button bg-(image:--button-image) px-4 text-sm font-bold text-on-button">
                    {slide.cta}
                  </span>
                </div>
              </div>
            </a>
          </div>
        ))}
      </div>
      {total > 1 ? (
        <div className="mt-1 flex items-center justify-center">
          {slides.map((slide, position) => (
            <button
              key={slide.id}
              type="button"
              aria-label={t('featured.goTo', { index: position + 1, total })}
              aria-current={position === current ? 'true' : undefined}
              onClick={() => goTo(position)}
              className={cn(CONTROL, 'px-1.5')}
            >
              <span
                aria-hidden
                className={cn(
                  'block h-2 rounded-full',
                  position === current ? 'w-5 bg-text' : 'w-2 bg-text-tertiary',
                )}
              />
            </button>
          ))}
          {reduced ? null : (
            <button
              type="button"
              aria-label={paused ? t('featured.resume') : t('featured.pause')}
              onClick={() => setPaused((value) => !value)}
              className={cn(CONTROL, 'w-11 text-text-secondary')}
            >
              {paused ? <Play size={16} aria-hidden /> : <Pause size={16} aria-hidden />}
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}
