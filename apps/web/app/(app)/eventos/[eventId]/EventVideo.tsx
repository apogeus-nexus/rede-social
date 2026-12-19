import type { YoutubeCard } from '@rede-social/contracts/youtube';
import { SectionTitle } from '@rede-social/ui';
import { getTranslations } from 'next-intl/server';
import { YouTubePlayer } from '@/components/videos/YouTubePlayer';
import { youtubeBlockTitle } from '@/lib/video-blocks-view';

export interface EventVideoProps {
  /** The event's YouTube card, exactly as the event read carried it (the API decided who may see it, plan 08). */
  card: YoutubeCard;
  /** The event's title: the frame's name when the card has none (UI-D-1050, planner assumption A-13-1). */
  eventTitle: string;
}

/**
 * The event page's "Vídeo do evento" section (Phase 12.12 plan 13, VID-24; D-992, D-994, A-UI-12, UI-D-1034,
 * UI-D-1050; T-12.12-75, T-12.12-80): a labelled section with the plan 09 player in `facade` mode (16:9: the cover and
 * the 48px play circle, the frame loads only on the tap, so a page with this block holds no iframe until then) and
 * the video's own title under it, wrapping and never cut off (planner assumption A-13-3).
 *
 * The page draws it only when the event read carries a card, so a viewer the API gave no card to gets no block and no
 * frame. A flagged video shows the player's unavailable slot and keeps the title; every other block of the event
 * stays. Text is React text and attribute values only, never HTML; no address is built here (the player owns it).
 */
export async function EventVideo({ card, eventTitle }: EventVideoProps) {
  const t = await getTranslations('videos');
  const own = card.title?.trim();
  return (
    <section data-testid="event-video" aria-labelledby="event-video-title" className="px-4">
      <SectionTitle id="event-video-title" variant="group" className="mb-3">
        {t('blocks.event.title')}
      </SectionTitle>
      <YouTubePlayer
        mode="facade"
        videoId={card.videoId}
        title={youtubeBlockTitle(card, eventTitle)}
        unavailable={card.unavailable === true}
        aspectClassName="aspect-video"
        coverSize="maxresdefault"
      />
      {own ? (
        <p className="mt-2 text-sm font-bold text-text [overflow-wrap:anywhere]">{own}</p>
      ) : null}
    </section>
  );
}
