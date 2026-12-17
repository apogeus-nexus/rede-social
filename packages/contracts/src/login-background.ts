import { z } from 'zod';

/**
 * The login screen's background (quick 261217-ody): a photo file, a video file or a YouTube video,
 * stored in `tenants.branding.loginBackground` and painted behind the public pages of the tenant's
 * host.
 *
 * Pure module, re-exported by `./branding` (so client components import it through
 * `@rede-social/contracts/branding`).
 */

export const LOGIN_BACKGROUND_TYPES = ['photo', 'video', 'youtube'] as const;
export type LoginBackgroundType = (typeof LOGIN_BACKGROUND_TYPES)[number];

/** A YouTube video id: exactly 11 of `[A-Za-z0-9_-]`. Nothing else may reach an iframe URL. */
export const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** A stored media file's public URL: `http` or `https`, never `javascript:` or `data:`. */
const mediaUrlSchema = z.url({ protocol: /^https?$/ });

/**
 * The stored shape and the wire shape. For YouTube ONLY the id is kept: the link the administrator
 * typed is parsed once and dropped, and every frame URL is built by our code.
 */
export const loginBackgroundSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('photo'), url: mediaUrlSchema }),
  z.object({ type: z.literal('video'), url: mediaUrlSchema }),
  z.object({ type: z.literal('youtube'), videoId: z.string().regex(YOUTUBE_VIDEO_ID_RE) }),
]);
export type LoginBackground = z.infer<typeof loginBackgroundSchema>;

/** The hosts of `packages/modules/feed/server/embed-url.ts`, plus `youtube-nocookie.com`. */
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);
const YOUTUBE_SHORT_HOST = 'youtu.be';

/**
 * The video id of a pasted YouTube link (`/watch?v=`, `youtu.be/`, `/shorts/`, `/embed/`), with or
 * without the scheme, or `null`. Any other host, userinfo, an explicit port, a non-http scheme and
 * free text are `null`.
 */
export function parseYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed === '') return null;
  let url: URL;
  try {
    url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username !== '' || url.password !== '' || url.port !== '') return null;

  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split('/').filter(Boolean);
  let candidate: string | null | undefined = null;
  if (host === YOUTUBE_SHORT_HOST) {
    candidate = segments.length === 1 ? segments[0] : null;
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (url.pathname === '/watch') candidate = url.searchParams.get('v');
    else if (segments.length === 2 && (segments[0] === 'shorts' || segments[0] === 'embed')) {
      candidate = segments[1];
    }
  }
  return candidate && YOUTUBE_VIDEO_ID_RE.test(candidate) ? candidate : null;
}

/** Body of `PUT /v1/admin/branding/login-background/youtube`: the pasted link, nothing else. */
export const loginBackgroundYoutubeBodySchema = z
  .object({ url: z.string().trim().min(1).max(500) })
  .strict();
export type LoginBackgroundYoutubeBody = z.infer<typeof loginBackgroundYoutubeBodySchema>;
