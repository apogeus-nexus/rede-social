import { YOUTUBE_VIDEO_ID_RE } from '@rede-social/contracts/branding';

/**
 * The login screen's background on the web (quick 261217-ody). Client-safe: the public layout (server)
 * and the Marca card (client) both build the player's URL here.
 */

/**
 * The muted, looping, control-less player of one video, or `null` for anything that is not an
 * 11-character id. The id is the ONLY stored text that reaches the URL. Muted plus `playsinline` is
 * what lets a browser autoplay; `playlist` repeating the id is YouTube's loop switch.
 */
export function youtubeBackgroundSrc(videoId: string): string | null {
  if (!YOUTUBE_VIDEO_ID_RE.test(videoId)) return null;
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=1&loop=1&playlist=${videoId}&controls=0&playsinline=1&rel=0&disablekb=1`;
}
