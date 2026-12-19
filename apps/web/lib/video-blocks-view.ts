import type { YoutubeCard } from '@rede-social/contracts/youtube';
import { z } from 'zod';

/**
 * The pure helpers the three destinations of a YouTube video share on the web (Phase 12.12 plan 13, VID-22,
 * VID-23, VID-24; UI-D-1050, T-12.12-76): the lesson page, the live replay and the event section on the
 * member side, and the read-only linked row of the three admin forms. No React, no I/O, no address built
 * from text: the player of plan 09 owns every YouTube URL.
 */

/**
 * The accessible title of a frame (UI-D-1050, planner assumption A-13-1): the card's own title, trimmed, or
 * the destination's title when the card has none. A frame never has an empty title while the fallback holds
 * text. The text is returned unchanged otherwise (quotes, angle brackets, emoji and combining accents are
 * React text and attribute values, never HTML).
 */
export function youtubeBlockTitle(card: Pick<YoutubeCard, 'title'>, fallback: string): string {
  const own = card.title?.trim();
  return own ? own : fallback;
}

/**
 * The manage-screen address of a library video, only for a uuid (the same `z.uuid()` rule the Início card
 * of plan 14 uses); anything else is `null`, so a malformed id never becomes a link (T-12.12-76).
 */
export function youtubeManageHref(id: string): string | null {
  return z.uuid().safeParse(id).success ? `/videos/gerenciar/${id}` : null;
}
