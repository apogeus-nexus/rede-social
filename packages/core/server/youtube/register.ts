import {
  YOUTUBE_VIDEO_ID_RE,
  YOUTUBE_VIDEO_KINDS,
  type YoutubeVideoKind,
} from '@rede-social/contracts/youtube';
import { sql } from 'drizzle-orm';
import type { Tx } from '../../db/tenant-tx';
import type { RequestContext } from '../auth/context';
import { ApiError } from '../http/api-error';

/**
 * The write side of the YouTube library (Phase 12.12 plan 03, VID-01; D-988; T-12.12-17). Pure tenant lane, in the
 * caller's transaction, under the `admin_tenant` policies of `youtube_videos` with an explicit tenant in the statement.
 *
 * `registerYouTubeVideo` is the ONE function that inserts a library row. The tenant and the author come from `ctx` only,
 * never from the input. A second LIVE import of the same video (the partial unique index of plan 02) returns no row
 * WITHOUT aborting the transaction (`on conflict ... do nothing`), and the function then throws
 * `CONFLICT { videos: 'already_imported' }`. A Short is never put in the section (the database CHECK is the second wall).
 * The title and description are stored as the route validated them (trim and the caps of the shared contract); nothing is
 * read from YouTube here, and nothing is logged.
 */

export type RegisterInput = {
  videoId: string;
  kind: YoutubeVideoKind;
  title: string;
  description?: string;
  /** Shown in the members' Vídeos section; ignored (forced off) for a Short. */
  inSection?: boolean;
};

/** Inserts one library row and answers its id. */
export async function registerYouTubeVideo(
  tx: Tx,
  ctx: Pick<RequestContext, 'userId' | 'tenantId'>,
  input: RegisterInput,
): Promise<string> {
  if (!YOUTUBE_VIDEO_ID_RE.test(input.videoId) || !YOUTUBE_VIDEO_KINDS.includes(input.kind)) {
    throw new ApiError(400, 'VALIDATION_FAILED', { videos: 'invalid_link' });
  }
  const inSection = input.kind === 'long' && input.inSection === true;
  const description = input.description?.trim() ?? '';
  const rows = await tx.execute<{ id: string }>(sql`
    insert into public.youtube_videos
      (tenant_id, video_id, kind, title, description, in_section, created_by_user_id)
    values
      (${ctx.tenantId}::uuid, ${input.videoId}, ${input.kind}, ${input.title}, ${description}, ${inSection}, ${ctx.userId}::uuid)
    on conflict (tenant_id, video_id) where deleted_at is null do nothing
    returning id::text as id`);
  const created = rows[0]?.id;
  if (!created) throw new ApiError(409, 'CONFLICT', { videos: 'already_imported' });
  return created;
}

/**
 * The live library row of a video id in a tenant, with the id of the live post that references it (a Short's post), or
 * `null`. The post id comes from a read-only join on `feed_posts.youtube_video_id`, SQL only: no module is imported.
 */
export async function findLiveVideoByVideoId(
  tx: Tx,
  tenantId: string,
  videoId: string,
): Promise<{ id: string; kind: YoutubeVideoKind; postId?: string } | null> {
  const rows = await tx.execute<{ id: string; kind: YoutubeVideoKind; post_id: string | null }>(sql`
    select v.id::text as id, v.kind, p.id::text as post_id
      from public.youtube_videos v
      left join public.feed_posts p
        on p.tenant_id = v.tenant_id and p.youtube_video_id = v.id and p.deleted_at is null
     where v.tenant_id = ${tenantId}::uuid
       and v.video_id = ${videoId}
       and v.deleted_at is null
     order by p.created_at desc nulls last
     limit 1`);
  const row = rows[0];
  if (!row) return null;
  return { id: row.id, kind: row.kind, ...(row.post_id ? { postId: row.post_id } : {}) };
}
