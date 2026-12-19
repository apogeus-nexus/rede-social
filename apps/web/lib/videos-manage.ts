import {
  type DestinationsView,
  destinationsViewSchema,
  type ImportVideoBody,
  type ManageVideoDetail,
  type ManageVideoList,
  manageVideoDetailSchema,
  manageVideoListSchema,
  type PatchVideoBody,
  type RecheckResult,
  type SetDestinationsBody,
  type TargetOptions,
  targetOptionsSchema,
  type YoutubeLinkRead,
  youtubeLinkReadSchema,
} from '@rede-social/module-videos/contracts';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { apiFetch } from '@/lib/api';
import { ApiClientError, bootstrapRedirectPath } from '@/lib/bootstrap';

/**
 * The web side of the staff routes of the YouTube library (Phase 12.12 plan 11, VID-33; D-988..D-992): read a pasted
 * link, import a long video, publish a Short and list the destination targets. Plan 12 extends this file with the
 * edit screen's reads.
 *
 * Every function here is a plain loader in `lib/media.ts`'s conventions: the session and the host travel with
 * `apiFetch`, the API re-derives the tenant, and nothing handed in can widen what may be read. A refusal is a CLOSED
 * result (`ok: false` with a code), never a raw message and never a throw, EXCEPT the refusals the shell turns into a
 * navigation (401, a blocked or suspended membership): those throw `ApiClientError` so the caller can follow
 * `bootstrapRedirectPath` OUTSIDE its try block (`callStaff`). No function logs a link, a title or a description:
 * the only log lines carry a status and a code.
 */

/** The closed vocabulary of a refusal (the API's `details.videos` words plus the transport ones). */
export const VIDEO_REFUSAL_CODES = [
  'invalid_link',
  'not_found',
  'embedding_off',
  'already_imported',
  'no_destination',
  'unknown_target',
  'short_uses_post',
  'forbidden',
  'rate_limited',
  'generic',
] as const;
export type VideoRefusal = (typeof VIDEO_REFUSAL_CODES)[number];

const WORD_CODES: ReadonlySet<string> = new Set([
  'invalid_link',
  'not_found',
  'embedding_off',
  'already_imported',
  'no_destination',
  'unknown_target',
  'short_uses_post',
]);

export type ReadLinkResult =
  | { ok: true; read: YoutubeLinkRead }
  | { ok: false; code: VideoRefusal };
export type ImportResult = { ok: true; id: string } | { ok: false; code: VideoRefusal };

/** The three kinds the picker lists. */
export type TargetKind = 'lesson' | 'live' | 'event';

type Envelope = {
  error?: { code?: string; details?: Record<string, unknown>; requestId?: string };
};

async function readEnvelope(res: Response): Promise<NonNullable<Envelope['error']> | null> {
  try {
    const body = (await res.json()) as Envelope;
    return body?.error && typeof body.error.code === 'string' ? body.error : null;
  } catch {
    return null;
  }
}

/**
 * Turns a non-2xx answer into a closed code. A 401, and a 403 that is not the plain `FORBIDDEN` (a blocked, suspended
 * or pending membership), are navigations: they throw `ApiClientError`. The shape-only log carries a status and a code.
 */
async function refusalOf(res: Response, label: string): Promise<VideoRefusal> {
  const envelope = await readEnvelope(res);
  const word = envelope?.details?.videos;
  if (res.status === 401 || (res.status === 403 && envelope?.code !== 'FORBIDDEN')) {
    throw new ApiClientError(
      res.status,
      envelope?.code ?? 'HTTP_ERROR',
      envelope?.details,
      envelope?.requestId,
    );
  }
  if (res.status === 403) return 'forbidden';
  if (res.status === 429) return 'rate_limited';
  if ((res.status === 400 || res.status === 409) && typeof word === 'string') {
    if (WORD_CODES.has(word)) return word as VideoRefusal;
  }
  console.error(label, { status: res.status, code: envelope?.code });
  return 'generic';
}

const postJson = (path: string, body: unknown) =>
  apiFetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

/** `POST /v1/videos/manage/youtube/read`: one pasted link, one read. Writes nothing. */
export async function readYouTubeLinkRequest(url: string): Promise<ReadLinkResult> {
  const res = await postJson('/v1/videos/manage/youtube/read', { url });
  if (res.ok) return { ok: true, read: youtubeLinkReadSchema.parse(await res.json()) };
  return { ok: false, code: await refusalOf(res, 'videos.manage.read_failed') };
}

const createdSchema = z.object({ id: z.uuid() });

/** `POST /v1/videos/manage`: a long video and where it appears, in one transaction. 201 answers the new row's id. */
export async function importLongVideoRequest(body: ImportVideoBody): Promise<ImportResult> {
  const res = await postJson('/v1/videos/manage', body);
  if (res.ok) return { ok: true, id: createdSchema.parse(await res.json()).id };
  return { ok: false, code: await refusalOf(res, 'videos.manage.import_failed') };
}

/** `POST /v1/feed/posts/youtube`: a Short published as a feed post. 201 answers the post. */
export async function publishShortRequest(body: {
  videoId: string;
  caption?: string;
  communityId?: string;
}): Promise<ImportResult> {
  const res = await postJson('/v1/feed/posts/youtube', body);
  if (res.ok) return { ok: true, id: createdSchema.parse(await res.json()).id };
  return { ok: false, code: await refusalOf(res, 'videos.manage.publish_short_failed') };
}

/** `GET /v1/videos/manage/targets?kind&q&limit`: the picker's rows for one kind. Throws `ApiClientError` on a refusal. */
export async function getTargets(query: {
  kind: TargetKind;
  q?: string;
  limit?: number;
}): Promise<TargetOptions> {
  const search = new URLSearchParams({ kind: query.kind });
  if (query.q) search.set('q', query.q);
  if (query.limit) search.set('limit', String(query.limit));
  const res = await apiFetch(`/v1/videos/manage/targets?${search.toString()}`);
  if (!res.ok) {
    const envelope = await readEnvelope(res);
    throw new ApiClientError(
      res.status,
      envelope?.code ?? 'HTTP_ERROR',
      envelope?.details,
      envelope?.requestId,
    );
  }
  return targetOptionsSchema.parse(await res.json());
}

/** The query the management list sends; `cursor` is OPAQUE and is forwarded verbatim, never parsed. */
export type ManageVideosQuery = { cursor?: string; limit?: number };

/** Reads the envelope into an `ApiClientError` without ever throwing on a non-JSON body. */
async function apiErrorOf(res: Response): Promise<ApiClientError> {
  const envelope = await readEnvelope(res);
  return new ApiClientError(
    res.status,
    envelope?.code ?? 'HTTP_ERROR',
    envelope?.details,
    envelope?.requestId,
  );
}

/** `GET /v1/videos/manage`: one page of the library, newest first exactly as the API orders it. */
export async function getManageVideosPage(query: ManageVideosQuery = {}): Promise<ManageVideoList> {
  const search = new URLSearchParams();
  if (query.cursor) search.set('cursor', query.cursor);
  if (query.limit) search.set('limit', String(query.limit));
  const qs = search.toString();
  const res = await apiFetch(qs === '' ? '/v1/videos/manage' : `/v1/videos/manage?${qs}`);
  if (!res.ok) throw await apiErrorOf(res);
  return manageVideoListSchema.parse(await res.json());
}

/**
 * One page of the management list, or `null` when the API could not answer or answered something that is not the
 * page: the screen then draws its own retry card. A refusal the shell knows becomes a navigation, performed OUTSIDE
 * the try block (Next 16: `redirect()` throws). The log line carries a status and a code, never a title.
 */
export async function loadManageVideosPage(
  query: ManageVideosQuery = {},
): Promise<ManageVideoList | null> {
  let path: string | null = null;
  let page: ManageVideoList | null = null;
  try {
    page = await getManageVideosPage(query);
  } catch (error) {
    if (error instanceof ApiClientError) path = bootstrapRedirectPath(error);
    if (!path) {
      console.error('videos.manage.list_failed', {
        error: error instanceof Error ? error.name : 'unknown',
        ...(error instanceof ApiClientError ? { status: error.status, code: error.code } : {}),
      });
    }
  }
  if (path) redirect(path);
  return page;
}

// ── Plan 12 Task 2: the edit screen's requests (RED-PHASE STUBS: inert, replaced in full by the GREEN commit) ──────

export type ManageVideoLoad = { status: 'ok'; video: ManageVideoDetail } | { status: 'not_found' };
export type DestinationsLoad = { status: 'ok'; view: DestinationsView } | { status: 'not_found' };
export type SaveDestinationsResult =
  | { ok: true; view: DestinationsView }
  | { ok: false; code: VideoRefusal };
export type PatchVideoResult =
  | { ok: true; video: ManageVideoDetail }
  | { ok: false; code: VideoRefusal };
export type RecheckVideoResult =
  | { ok: true; status: RecheckResult['status'] }
  | { ok: false; code: VideoRefusal };

export async function getManageVideo(_id: string): Promise<ManageVideoLoad> {
  return { status: 'not_found' };
}
export async function getManageDestinations(_id: string): Promise<DestinationsLoad> {
  return { status: 'not_found' };
}
export async function loadManageVideo(_id: string): Promise<ManageVideoLoad> {
  return { status: 'not_found' };
}
export async function loadManageDestinations(_id: string): Promise<DestinationsLoad> {
  return { status: 'not_found' };
}
export async function putDestinationsRequest(
  _id: string,
  _body: SetDestinationsBody,
): Promise<SaveDestinationsResult> {
  return { ok: false, code: 'generic' };
}
export async function patchVideoRequest(
  _id: string,
  _body: PatchVideoBody,
): Promise<PatchVideoResult> {
  return { ok: false, code: 'generic' };
}
export async function recheckVideoRequest(_id: string): Promise<RecheckVideoResult> {
  return { ok: false, code: 'generic' };
}

/**
 * Runs a staff call for a server action: a refusal the shell knows (`bootstrapRedirectPath`) becomes a navigation
 * PERFORMED OUTSIDE the try block (Next 16: `redirect()` throws and a catch would swallow it); anything else logs
 * only the error's NAME (a message could echo a typed value) and answers `fallback`.
 */
export async function callStaff<T>(label: string, run: () => Promise<T>, fallback: T): Promise<T> {
  let path: string | null = null;
  let result = fallback;
  try {
    result = await run();
  } catch (error) {
    if (error instanceof ApiClientError) path = bootstrapRedirectPath(error);
    if (!path) {
      console.error(label, {
        error: error instanceof Error ? error.name : 'unknown',
        ...(error instanceof ApiClientError ? { status: error.status, code: error.code } : {}),
      });
    }
  }
  if (path) redirect(path);
  return result;
}
