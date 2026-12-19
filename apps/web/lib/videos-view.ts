import type { MemberVideo } from '@rede-social/module-videos/contracts';

/**
 * What a card of the Vídeos list draws (Phase 12.12 plan 10, VID-32; D-998, UI-D-1015, UI-D-1016): finished
 * facts, so the component formats and sorts nothing. Only title and description are information (D-998): no
 * number, duration, date, channel or count exists in this shape.
 */
export interface VideoCardView {
  id: string;
  /** The page of this video. */
  href: string;
  /** The 11-character id: the cover goes through `YouTubeCover`, which gates it by `YOUTUBE_VIDEO_ID_RE`. */
  videoId: string;
  title: string;
  /** `null` when there is none: the card then draws no block and no space. */
  description: string | null;
  unavailable: boolean;
  /** The link's accessible name: the title, or the unavailable sentence with the title interpolated. */
  name: string;
}

/** The `videos.member` translator, passed in by the host (the file builds no URL and no HTML). */
export type VideosMemberTranslator = (key: string, values?: Record<string, string>) => string;

export function videoCardView(item: MemberVideo, t: VideosMemberTranslator): VideoCardView {
  const unavailable = item.unavailable === true;
  const description = item.description?.trim() ? item.description : null;
  return {
    id: item.id,
    href: `/videos/${item.id}`,
    videoId: item.videoId,
    title: item.title,
    description,
    unavailable,
    name: unavailable ? t('card.nameUnavailable', { title: item.title }) : item.title,
  };
}
