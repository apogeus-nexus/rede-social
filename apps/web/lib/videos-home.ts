import { type MemberVideo, videosHomeSchema } from '@rede-social/module-videos/contracts';
import { cache } from 'react';
import { apiFetch } from '@/lib/api';

/**
 * The facts of the Videos home read (Phase 12.12 plan 14, VID-30, VID-31, VID-38; D-996, D-997): whether the
 * viewer sees at least one Section video (the Vídeos pill) and the one featured video (the card), finished
 * and non-optional so no caller reads an absent key. The title, the description and the ids are information
 * the card draws; they are never logged.
 */
export interface VideosHomeFacts {
  hasVisible: boolean;
  /** `id` is the library row (the page is `/videos/{id}`), `videoId` the 11-character YouTube id (cover only). */
  featured: MemberVideo | null;
}

/** How long Início may wait for the facts: a slow route must never hold the page back (planner decision). */
export const VIDEOS_HOME_TIMEOUT_MS = 2000;

/** What every failure yields: no pill and no card. */
const EMPTY: VideosHomeFacts = { hasVisible: false, featured: null };

/** The log line of a failed read: the SHAPE of the failure, never a title, an id or a description. */
function failureShape(
  error: unknown,
  status: number | null,
): { status: number | null; code: string } {
  return { status, code: error instanceof Error ? error.name : 'unknown' };
}

/**
 * `GET /v1/videos/home`, parsed with the contract's schema made strict (an unknown key is a body this web does
 * not know, so it is refused like any other): the facts, or the empty facts when the API could not answer.
 *
 * **It NEVER redirects and never throws** (the `loadExplorarBanner` rule): a 404 (an API that predates the
 * route), any non-2xx, a rejected request, a timeout, an unparsable body and a body the schema refuses all
 * yield `{ hasVisible: false, featured: null }` and ONE server-side `console.error('videos_home_failed',
 * { status, code })`, so a failed read is never the reason Início errors.
 *
 * Wrapped in React `cache`: the pills row and the featured card are two slots of one render and share ONE
 * request. Nothing is cached across requests (`apiFetch` is `no-store`), so a video un-featured between two
 * page loads simply gives the next page no card.
 */
export const loadVideosHome = cache(async (): Promise<VideosHomeFacts> => {
  let status: number | null = null;
  try {
    const res = await apiFetch('/v1/videos/home', {
      signal: AbortSignal.timeout(VIDEOS_HOME_TIMEOUT_MS),
    });
    status = res.status;
    if (!res.ok) {
      console.error('videos_home_failed', { status, code: 'http' });
      return EMPTY;
    }
    const parsed = videosHomeSchema.strict().parse(await res.json());
    return {
      hasVisible: parsed.hasVisible === true,
      featured: parsed.featured ?? null,
    };
  } catch (error) {
    console.error('videos_home_failed', failureShape(error, status));
    return EMPTY;
  }
});
