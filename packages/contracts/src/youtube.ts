import { z } from 'zod';

/**
 * The shared YouTube contract (Phase 12.12 plan 01, VID-07; D-988, D-998): the ONE definition of the
 * video id rule, the length caps, the closed vocabularies, the strict bodies, the card and the cover
 * URL builder, read by the kernel reader, the API, the web and every module that attaches a video.
 *
 * Pure module with no Node-only import: client components import it through
 * `@rede-social/contracts/youtube`. The login background's parser used to live in `login-background.ts`,
 * which now re-exports it from here, so an importer of either path gets the same binding.
 *
 * **Nothing the administrator typed ever becomes a frame, image or request URL.** The pasted link is
 * parsed once into an id that passed `YOUTUBE_VIDEO_ID_RE`, and every URL is built by our code from that
 * id (T-12.12-01).
 */

/** A YouTube video id: exactly 11 of `[A-Za-z0-9_-]`, compared case-sensitively. Nothing else may reach an iframe URL. */
export const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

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

// ── The caps (D-998) ─────────────────────────────────────────────────────────────────────────────

/**
 * Title and description caps, counted in Unicode code points. The database counts with `char_length`
 * (code points too), so a title of 100 emoji is accepted by the contract and by the database alike and
 * the contract is never looser than the database.
 */
export const YOUTUBE_TITLE_MAX = 100;
export const YOUTUBE_DESCRIPTION_MAX = 1000;

const codePointLength = (value: string): number => [...value].length;

/** A video's title: trimmed, at least one character, at most `YOUTUBE_TITLE_MAX` code points. */
export const youtubeTitleSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => codePointLength(value) <= YOUTUBE_TITLE_MAX, 'too_long');

/** A video's description: trimmed, may be empty, at most `YOUTUBE_DESCRIPTION_MAX` code points. */
export const youtubeDescriptionSchema = z
  .string()
  .trim()
  .refine((value) => codePointLength(value) <= YOUTUBE_DESCRIPTION_MAX, 'too_long');

// ── The closed vocabularies ──────────────────────────────────────────────────────────────────────

/** A library video is a long video (Vídeos list, lessons, lives, events) or a Short (a Reels post). */
export const YOUTUBE_VIDEO_KINDS = ['long', 'short'] as const;
export type YoutubeVideoKind = (typeof YOUTUBE_VIDEO_KINDS)[number];

/** Why reading a pasted link can be refused; `could_not_read` is a normal answer with no title. */
export const YOUTUBE_READ_REFUSALS = [
  'invalid_link',
  'not_found',
  'embedding_off',
  'could_not_read',
] as const;
export type YoutubeReadRefusal = (typeof YOUTUBE_READ_REFUSALS)[number];

/** Where a long video can be attached besides the Vídeos list. */
export const YOUTUBE_DESTINATION_KINDS = ['lesson', 'live', 'event'] as const;
export type YoutubeDestinationKind = (typeof YOUTUBE_DESTINATION_KINDS)[number];

/** The cooldown, in seconds, between two re-checks of the same video's availability. */
export const YOUTUBE_RECHECK_COOLDOWN_SECONDS = 300;

// ── The strict bodies and the card ───────────────────────────────────────────────────────────────

/** The longest pasted link the read route accepts (the same cap as the login background's). */
export const YOUTUBE_READ_MAX_LINK = 500;

/** Body of `POST /v1/videos/manage/youtube/read`: the pasted link, nothing else (D-09). */
export const youtubeReadBodySchema = z
  .object({ url: z.string().trim().min(1).max(YOUTUBE_READ_MAX_LINK) })
  .strict();
export type YoutubeReadBody = z.infer<typeof youtubeReadBodySchema>;

/**
 * What a member's read carries about a video attached to a post, lesson, live or event: the id (the
 * only thing a frame is built from), an optional title and `unavailable: true` when the video can no
 * longer be played. `unavailable` is only ever the literal `true`; absence means available.
 */
export const youtubeCardSchema = z
  .object({
    videoId: z.string().regex(YOUTUBE_VIDEO_ID_RE),
    title: z.string().optional(),
    unavailable: z.literal(true).optional(),
  })
  .strict();
export type YoutubeCard = z.infer<typeof youtubeCardSchema>;

// ── The cover ────────────────────────────────────────────────────────────────────────────────────

/** The two cover sizes offered: the 16:9 ones. The 4:3 thumbnail with black bars is not (A-UI-13). */
export type YoutubeCoverSize = 'mqdefault' | 'maxresdefault';

/**
 * The cover image URL of a video, built ONLY from an id that passed `YOUTUBE_VIDEO_ID_RE`; `null` for
 * anything else. There is no host parameter: the host is the constant below.
 */
export function youtubeCoverUrl(videoId: string, size: YoutubeCoverSize): string | null {
  if (!YOUTUBE_VIDEO_ID_RE.test(videoId)) return null;
  return `https://i.ytimg.com/vi/${videoId}/${size}.jpg`;
}
