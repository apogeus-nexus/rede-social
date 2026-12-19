'use server';

import { parseYouTubeVideoId } from '@rede-social/contracts/youtube';
import { importVideoBodySchema } from '@rede-social/module-videos/contracts';
import {
  callStaff,
  type ImportResult,
  importLongVideoRequest,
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

/** RED-PHASE STUB (12.12-11 task 2): inert on purpose, replaced in full by the GREEN commit. */
export async function publishShortAction(_input: unknown): Promise<ImportLongVideoResult> {
  return { ok: false, code: 'generic' };
}
