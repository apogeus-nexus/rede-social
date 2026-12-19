import { parseYouTubeVideoId, type YoutubeVideoKind } from '@rede-social/contracts/youtube';
import type { AttemptLimiter } from '../accounts/rate-limit';
import type { RequestContext } from '../auth/context';
import { ApiError } from '../http/api-error';
import { youtubeReadKey, youtubeReadLimiter } from './limits';
import { readOembed } from './oembed';

/**
 * Reads a pasted YouTube link for the administrator's import form (Phase 12.12 plan 03, VID-09, VID-10; D-988, D-990,
 * D-1000). The ORDER of the steps is the contract:
 *
 * 1. the pasted text is parsed into an 11-character id by `parseYouTubeVideoId`; an invalid link throws `invalid_link`
 *    with no limiter attempt and no request;
 * 2. one attempt of the tenant's outbound-read limiter is consumed (a refused one is `RATE_LIMITED`, no request);
 * 3. oEmbed is read on the constant host from the id alone (the text the administrator typed is never passed on);
 * 4. `embedding_off` and `not_found` close the import with `VALIDATION_FAILED { videos: reason }`; `could_not_read` is a
 *    normal answer with `titleUnavailable: true` and no title, and never refuses the import (UI-D-1040).
 *
 * Writes no log line: a link, a title or a channel name never reaches a log (T-12.12-15).
 */

/** How sure the suggestion of the kind is: the pasted path, an upstream probe, or no signal at all. */
export type YouTubeKindCertainty = 'url' | 'probe' | 'none';

export type YouTubeLinkRead = {
  videoId: string;
  title?: string;
  channelName?: string;
  /** Present (and `true`) only when the title could not be read; the form then asks for one. */
  titleUnavailable?: true;
  suggestedKind: YoutubeVideoKind;
  certainty: YouTubeKindCertainty;
  /** The id the cover is built from (`youtubeCoverUrl`); the same value as `videoId`. */
  coverId: string;
};

export type YouTubeReaderDeps = {
  fetchImpl?: typeof fetch;
  limiter?: AttemptLimiter;
};

/** True when the pasted text's path starts with `/shorts/`. Called only for text that already parsed as a YouTube link. */
function pathIsShorts(text: string): boolean {
  const trimmed = text.trim();
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    return url.pathname.startsWith('/shorts/');
  } catch {
    return false;
  }
}

export async function readYouTubeLink(
  ctx: Pick<RequestContext, 'tenantId'>,
  input: string,
  deps: YouTubeReaderDeps = {},
): Promise<YouTubeLinkRead> {
  const videoId = parseYouTubeVideoId(input);
  if (!videoId) throw new ApiError(400, 'VALIDATION_FAILED', { videos: 'invalid_link' });

  const limiter = deps.limiter ?? youtubeReadLimiter;
  if (!limiter.consume([youtubeReadKey(ctx.tenantId)])) throw new ApiError(429, 'RATE_LIMITED');

  const outcome = await readOembed(videoId, deps.fetchImpl);
  if (outcome.kind === 'embedding_off' || outcome.kind === 'not_found') {
    throw new ApiError(400, 'VALIDATION_FAILED', { videos: outcome.kind });
  }

  const short = pathIsShorts(input);
  return {
    videoId,
    ...(outcome.kind === 'ok' && outcome.title ? { title: outcome.title } : {}),
    ...(outcome.kind === 'ok' && outcome.channelName ? { channelName: outcome.channelName } : {}),
    ...(outcome.kind === 'ok' && outcome.title ? {} : { titleUnavailable: true as const }),
    suggestedKind: short ? 'short' : 'long',
    certainty: short ? 'url' : 'none',
    coverId: videoId,
  };
}
