'use client';

import { EventCover, EventCoverMarks } from '@rede-social/module-events/ui';
import { useTranslations } from 'next-intl';
import type { FeaturedSlideView } from '@/lib/events-view';

/**
 * The featured events on top of `/eventos` (12.11-08, AJU-11, UI-D-996). It receives FINISHED slides
 * from the server (`featuredSlides`): it formats no instant and reads nothing of its own. A horizontal
 * scroll-snap track, one slide per full width; each slide is ONE link and its call to action is a
 * `span` inside it. From `md` two columns, cover 3fr and text 2fr.
 */
export function FeaturedCarousel({ slides }: { slides: FeaturedSlideView[] }) {
  const t = useTranslations('events');
  const total = slides.length;

  return (
    <section
      aria-roledescription={t('featured.roleDescription')}
      aria-label={t('featured.regionLabel')}
      data-events-featured
      className="mb-7"
    >
      <div className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain scrollbar-none">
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
    </section>
  );
}
