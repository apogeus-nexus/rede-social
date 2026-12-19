'use server';

import { parseYouTubeVideoId } from '@rede-social/contracts/youtube';
import { createYoutubePostSchema } from '@rede-social/module-feed/contracts';
import { importVideoBodySchema } from '@rede-social/module-videos/contracts';
import {
  callStaff,
  type ImportResult,
  importLongVideoRequest,
  publishShortRequest,
  type ReadLinkResult,
  readYouTubeLinkRequest,
} from '@/lib/videos-manage';

/**
 * The import screen's server actions on the TENANT LANE (Phase 12.12 plan 11, VID-33; D-988, D-989, T-12.12-62,
 * T-12.12-64, T-12.12-66).
 *
 * The SAME shared parser and the SAME strict Zod the API runs validate BEFORE any request, so a link that is not a
 * YouTube video and a body with an extra key never leave the server tier. Results are closed unions (`ok` with
 * data, or `ok: false` with a code of the `details.videos` vocabulary), never a message. A refusal the shell turns
 * into a navigation (401, a blocked membership) is performed OUTSIDE the try block by `callStaff`. Nothing a typed
 * link, title or description says reaches a log line.
 *
 * **This module must not re-export anything** (Turbopack drops re-exports from `'use server'`).
 */

export type ReadYouTubeLinkResult = ReadLinkResult;
export type ImportLongVideoResult = ImportResult;

/** `POST /v1/videos/manage/youtube/read` for one pasted link; an unparsable link is refused without a request. */
export async function readYouTubeLinkAction(url: string): Promise<ReadYouTubeLinkResult> {
  if (typeof url !== 'string' || parseYouTubeVideoId(url) === null) {
    return { ok: false, code: 'invalid_link' };
  }
  return callStaff<ReadYouTubeLinkResult>(
    'videos.import.read_failed',
    () => readYouTubeLinkRequest(url),
    { ok: false, code: 'generic' },
  );
}

/** `POST /v1/videos/manage`: a long video and its destinations, validated by the contract's strict body first. */
export async function importLongVideoAction(input: unknown): Promise<ImportLongVideoResult> {
  const body = importVideoBodySchema.safeParse(input);
  if (!body.success) return { ok: false, code: 'generic' };
  return callStaff<ImportLongVideoResult>(
    'videos.import.import_failed',
    () => importLongVideoRequest(body.data),
    { ok: false, code: 'generic' },
  );
}

/**
 * `POST /v1/feed/posts/youtube` (plan 06): a Short published as a feed post. Validated by the feed contract's strict
 * body first (an extra key, a bad id or a caption over the cap never leaves the server tier). An empty caption and an
 * absent community are OMITTED from the request, so the body is exactly what the contract allows.
 */
export async function publishShortAction(input: unknown): Promise<ImportLongVideoResult> {
  const body = createYoutubePostSchema.safeParse(input);
  if (!body.success) return { ok: false, code: 'generic' };
  const { videoId, caption, communityId } = body.data;
  return callStaff<ImportLongVideoResult>(
    'videos.import.publish_short_failed',
    () =>
      publishShortRequest({
        videoId,
        ...(caption ? { caption } : {}),
        ...(communityId ? { communityId } : {}),
      }),
    { ok: false, code: 'generic' },
  );
}
