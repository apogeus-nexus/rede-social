import {
  type MemberVideo,
  type MemberVideoList,
  memberVideoListSchema,
  memberVideoSchema,
} from '@rede-social/module-videos/contracts';
import { redirect } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { ApiClientError, bootstrapRedirectPath } from '@/lib/bootstrap';

/**
 * The web side of the member routes of the YouTube library (Phase 12.12 plan 10, VID-32; D-995, D-998): the
 * list of the Vídeos section and one video, in `lib/media.ts`'s conventions. The session and the host travel
 * with `apiFetch` and the API re-derives the tenant, so nothing handed in can widen what may be read. The web
 * adds no source, no filter and no sort: it lists and opens only what these two routes answer (T-12.12-58).
 *
 * No function logs a title, a description or an id: the only log lines carry a status and a code.
 */

/** The query the list sends; `cursor` is OPAQUE and is forwarded verbatim, never parsed. */
export type VideosQuery = { cursor?: string; limit?: number };

/** Reads the envelope's code and details without ever throwing on a non-JSON body. */
async function apiError(res: Response): Promise<ApiClientError> {
  let code = 'HTTP_ERROR';
  let details: Record<string, unknown> | undefined;
  try {
    const body = (await res.json()) as {
      error?: { code?: string; details?: Record<string, unknown> };
    };
    if (typeof body?.error?.code === 'string') code = body.error.code;
    details = body?.error?.details;
  } catch {
    // A non-JSON body keeps the generic code.
  }
  return new ApiClientError(res.status, code, details);
}

/** `GET /v1/videos`: one page of the Section, newest first exactly as the API orders it. */
export async function getVideosPage(query: VideosQuery = {}): Promise<MemberVideoList> {
  const search = new URLSearchParams();
  if (query.cursor) search.set('cursor', query.cursor);
  if (query.limit) search.set('limit', String(query.limit));
  const qs = search.toString();
  const res = await apiFetch(qs === '' ? '/v1/videos' : `/v1/videos?${qs}`);
  if (!res.ok) throw await apiError(res);
  return memberVideoListSchema.parse(await res.json());
}

/**
 * One page of the list, or `null` when the API could not answer or answered something that is not the page: the
 * screen then draws its own retry card. A refusal the bootstrap knows becomes a navigation, performed OUTSIDE the
 * try block (Next 16: `redirect()` throws).
 */
export async function loadVideosPage(query: VideosQuery = {}): Promise<MemberVideoList | null> {
  let path: string | null = null;
  let page: MemberVideoList | null = null;
  try {
    page = await getVideosPage(query);
  } catch (error) {
    if (error instanceof ApiClientError) path = bootstrapRedirectPath(error);
    if (!path) {
      console.error('videos.list_failed', {
        error: error instanceof Error ? error.name : 'unknown',
        ...(error instanceof ApiClientError ? { status: error.status, code: error.code } : {}),
      });
    }
  }
  if (path) redirect(path);
  return page;
}

export type VideoLoad = { status: 'ok'; video: MemberVideo } | { status: 'not_found' };

/** `GET /v1/videos/{id}`: the API's bare 404 is every "not a live Section row" (a miss, a hidden, a foreign one). */
export async function getVideo(id: string): Promise<VideoLoad> {
  const res = await apiFetch(`/v1/videos/${encodeURIComponent(id)}`);
  if (res.status === 404) return { status: 'not_found' };
  if (!res.ok) throw await apiError(res);
  return { status: 'ok', video: memberVideoSchema.parse(await res.json()) };
}

/**
 * One video for the page: `{ status: 'ok' }`, `{ status: 'not_found' }` for the API's 404, and a THROWN
 * `ApiClientError` (or the parse error) for any other failure, so the segment's `error.tsx` draws the retry card.
 * A refusal the bootstrap knows is a navigation OUTSIDE the try block.
 */
export async function loadVideo(id: string): Promise<VideoLoad> {
  let path: string | null = null;
  let failure: unknown = null;
  let result: VideoLoad | null = null;
  try {
    result = await getVideo(id);
  } catch (error) {
    if (error instanceof ApiClientError) path = bootstrapRedirectPath(error);
    if (!path) {
      console.error('videos.read_failed', {
        error: error instanceof Error ? error.name : 'unknown',
        ...(error instanceof ApiClientError ? { status: error.status, code: error.code } : {}),
      });
      failure = error;
    }
  }
  if (path) redirect(path);
  if (failure !== null || result === null) throw failure ?? new Error('videos.read_failed');
  return result;
}
