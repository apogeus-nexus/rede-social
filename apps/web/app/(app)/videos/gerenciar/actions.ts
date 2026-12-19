'use server';

import { MANAGE_MAX_CURSOR_LENGTH } from '@rede-social/module-videos/contracts';
import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { loadManageVideosPage } from '@/lib/videos-manage';
import {
  type ManageRowView,
  manageRowView,
  type VideosManageTranslator,
} from '@/lib/videos-manage-view';

/**
 * The management list's paging and refresh on the TENANT LANE (Phase 12.12 plan 12, VID-33; D-991, UI-D-1038), in the
 * member list's conventions (`videos/actions.ts`): a server action is a public endpoint, so a crafted cursor is
 * refused HERE before any request (the API validates it again); a valid cursor is forwarded VERBATIM and never
 * decoded; a refusal the shell knows becomes a navigation inside `loadManageVideosPage`, OUTSIDE its try block;
 * anything else is the closed word `generic` the client maps to catalog copy. Every page comes back as FINISHED row
 * views, so the client formats and sorts nothing.
 *
 * **This module must not re-export anything** (Turbopack drops re-exports from `'use server'`).
 */

export type ManagePageResult =
  | { ok: true; items: ManageRowView[]; nextCursor: string | null }
  | { ok: false; code: 'generic' };

const cursorSchema = z.string().min(1).max(MANAGE_MAX_CURSOR_LENGTH);

/** One more page, APPENDED by the client (never replaces). */
export async function loadMoreManageAction(cursor: string): Promise<ManagePageResult> {
  const parsed = cursorSchema.safeParse(cursor);
  if (!parsed.success) return { ok: false, code: 'generic' };
  const page = await loadManageVideosPage({ cursor: parsed.data });
  if (page === null) return { ok: false, code: 'generic' };
  const t = (await getTranslations('admin.videosManage')) as unknown as VideosManageTranslator;
  return {
    ok: true,
    items: page.items.map((item) => manageRowView(item, t)),
    nextCursor: page.nextCursor,
  };
}

/** Page 1 again: what the first-load retry calls. */
export async function refreshManageAction(): Promise<ManagePageResult> {
  const page = await loadManageVideosPage({});
  if (page === null) return { ok: false, code: 'generic' };
  const t = (await getTranslations('admin.videosManage')) as unknown as VideosManageTranslator;
  return {
    ok: true,
    items: page.items.map((item) => manageRowView(item, t)),
    nextCursor: page.nextCursor,
  };
}
