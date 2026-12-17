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

// ── The file uploads (photo and video) ───────────────────────────────────────────────────────────
//
// `POST /v1/admin/branding/login-background/uploads` mints a signed Storage target in the public
// `login-background` bucket; `…/uploads/{uploadId}/complete` verifies the STORED object by the kind
// in the id and records its public URL.

/** The public bucket both kinds live in (the API signs into it, the browser resumes into it). */
export const LOGIN_BACKGROUND_BUCKET = 'login-background';

export const LOGIN_BACKGROUND_UPLOAD_KINDS = ['photo', 'video'] as const;
export type LoginBackgroundUploadKind = (typeof LOGIN_BACKGROUND_UPLOAD_KINDS)[number];

export const LOGIN_BACKGROUND_PHOTO_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const LOGIN_BACKGROUND_VIDEO_MIMES = ['video/mp4'] as const;

/** Per kind. The bucket's own limit is the video cap; the photo cap is enforced by the API. */
export const LOGIN_BACKGROUND_MAX_BYTES = {
  photo: 5 * 1024 * 1024,
  video: 20 * 1024 * 1024,
} as const satisfies Record<LoginBackgroundUploadKind, number>;

const sizeSchema = z.number().int().positive();

/** Body of the upload start. No maximum on `size`: an oversized file is the route's 413. */
export const loginBackgroundUploadBodySchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('photo'),
      mime: z.enum(LOGIN_BACKGROUND_PHOTO_MIMES),
      size: sizeSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal('video'),
      mime: z.enum(LOGIN_BACKGROUND_VIDEO_MIMES),
      size: sizeSchema,
    })
    .strict(),
]);
export type LoginBackgroundUploadBody = z.infer<typeof loginBackgroundUploadBodySchema>;

/**
 * The stateless upload id, `<kind>-<uuid>.<ext>`: the extension is bound to the kind by the pattern
 * itself, and no path separator can pass.
 */
export const LOGIN_BACKGROUND_UPLOAD_ID_RE =
  /^(?:photo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp)|video-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.mp4)$/;
export const loginBackgroundUploadIdSchema = z.string().regex(LOGIN_BACKGROUND_UPLOAD_ID_RE);
/** Path params of the upload completion (no tenant id, by design). */
export const loginBackgroundUploadParamsSchema = z.object({
  uploadId: loginBackgroundUploadIdSchema,
});
