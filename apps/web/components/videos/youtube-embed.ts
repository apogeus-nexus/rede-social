import { YOUTUBE_VIDEO_ID_RE } from '@rede-social/contracts/youtube';

/**
 * The privacy-host frame URL builder (Phase 12.12 plan 09, VID-28, UI-D-1019, UI-D-1052; T-12.12-49).
 *
 * The ONE place a YouTube frame URL is made. It takes an id that must pass `YOUTUBE_VIDEO_ID_RE` and
 * the page origin, nothing else: no host, no path and no text the administrator typed ever reaches the
 * address. Everything is composed with `URL` and `searchParams`, never by concatenating caller text.
 * The host is the same one `frame-src` of the policy names (`apps/web/lib/csp.ts`).
 */
export const YOUTUBE_EMBED_HOST = 'https://www.youtube-nocookie.com';

export interface YoutubeEmbedOptions {
  /** The page origin (`window.location.origin`): the IFrame API checks it on every message. */
  origin: string;
  /** Adds `autoplay=1`; only after a viewer's tap (nothing autoplays outside a tap, UI-D-1050). */
  autoplay?: boolean;
  /** Adds `loop=1` and `playlist=<id>` (the player's own rule for looping one video). */
  loop?: boolean;
}

/** The page origin when it is an http or https origin, else `null`. */
function safeOrigin(origin: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  return parsed.origin;
}

/** The embed URL of a video, or `null` for an id that fails the regex or an origin that is no http(s) origin. */
export function youtubeEmbedUrl(videoId: string, options: YoutubeEmbedOptions): string | null {
  if (typeof videoId !== 'string' || !YOUTUBE_VIDEO_ID_RE.test(videoId)) return null;
  const origin = safeOrigin(options.origin);
  if (origin === null) return null;
  const url = new URL(`/embed/${videoId}`, YOUTUBE_EMBED_HOST);
  url.searchParams.set('enablejsapi', '1');
  url.searchParams.set('playsinline', '1');
  url.searchParams.set('rel', '0');
  url.searchParams.set('origin', origin);
  if (options.autoplay) url.searchParams.set('autoplay', '1');
  if (options.loop) {
    url.searchParams.set('loop', '1');
    url.searchParams.set('playlist', videoId);
  }
  return url.toString();
}
