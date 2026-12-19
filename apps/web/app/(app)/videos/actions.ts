'use server';

import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { loadVideosPage } from '@/lib/videos';
import { type VideoCardView, type VideosMemberTranslator, videoCardView } from '@/lib/videos-view';

/**
 * The Vídeos list's paging and refresh (Phase 12.12 plan 10, VID-32; D-995, UI-D-1015), in the courses list's
 * `learn-actions.ts` conventions: a server action is a public endpoint, so a crafted cursor is refused HERE before
 * any request (the API validates it again); a valid cursor is forwarded VERBATIM and never decoded; a refusal the
 * bootstrap knows becomes a navigation inside `loadVideosPage`, OUTSIDE its try block, so it is never swallowed here;
 * anything else is the closed word `generic` the client maps to catalog copy.
 *
 * Every page comes back as FINISHED card views, so the client formats and sorts nothing.
 *
 * **This module must not re-export anything** (Turbopack drops re-exports from `'use server'`).
 */

export type VideosPageResult =
  | { ok: true; items: VideoCardView[]; nextCursor: string | null }
  | { ok: false; code: 'generic' };

/** The API clamps a cursor at the same length (`MANAGE_MAX_CURSOR_LENGTH`). */
const cursorSchema = z.string().min(1).max(600);

async function readPage(cursor: string | undefined): Promise<VideosPageResult> {
  const page = await loadVideosPage(cursor === undefined ? {} : { cursor });
  if (page === null) return { ok: false, code: 'generic' };
  const t = (await getTranslations('videos.member')) as unknown as VideosMemberTranslator;
  return {
    ok: true,
    items: page.items.map((item) => videoCardView(item, t)),
    nextCursor: page.nextCursor,
  };
}

/** One more page, APPENDED by the client (never replaces). */
export async function loadMoreVideosAction(cursor: string): Promise<VideosPageResult> {
  const parsed = cursorSchema.safeParse(cursor);
  if (!parsed.success) return { ok: false, code: 'generic' };
  return readPage(parsed.data);
}

/** Page 1 again: what `PullToRefresh` and the first-load retry call. */
export async function refreshVideosAction(): Promise<VideosPageResult> {
  return readPage(undefined);
}
