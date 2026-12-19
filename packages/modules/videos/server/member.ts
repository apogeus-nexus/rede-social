import { withTenantTx } from '@rede-social/core/db/tenant-tx';
import type { RequestContext } from '@rede-social/core/server/auth/context';
import { ApiError } from '@rede-social/core/server/http/api-error';
import { encodeCursor } from '@rede-social/core/server/paging';
import { recheckAsMember } from '@rede-social/core/server/youtube/availability';
import { sql } from 'drizzle-orm';
import type {
  MemberRecheckBody,
  MemberVideo,
  MemberVideoList,
  MemberVideoQuery,
  RecheckResult,
  VideosHome,
} from '../contracts/index';
import { decodeListCursor, ISO_MICROSECONDS } from './service';

/**
 * What a member reads of the YouTube library (Phase 12.12 plan 05, VID-20, VID-21, VID-11; D-995, D-996, D-997,
 * D-998, D-1000; T-12.12-25, T-12.12-29, T-12.12-30). Reads run in the caller's own transaction under the member
 * policy of `youtube_videos`, and EVERY statement repeats the visibility rule beside it (layer 2): the caller's
 * tenant, `deleted_at is null`, `in_section` and `kind = 'long'`. A destination-only long video, a Short, a removed
 * row and another tenant's row therefore never reach any answer here, whatever role the caller holds (a staff user
 * reads one video through the manage route).
 *
 * - **Every key that does not apply is ABSENT** (never `false`, never `null`): `description` when empty,
 *   `unavailable` unless it is the literal `true`, `hasVisible` and `featured` on the home answer.
 * - **The library uuid is the id of a read; the author, the Section flag, the links and the availability stamps never
 *   leave.**
 * - **A member never supplies a verdict.** The recheck takes the 11-character id and nothing else; the kernel
 *   function claims the 300-second cooldown atomically, reads oEmbed itself and writes the flag through its definer
 *   function. An id the tenant never imported answers `unchanged`, exactly like a cooled-down one.
 * - **Nothing here logs** a title, a description or a link (T-12.12-15).
 */

type MemberRow = {
  id: string;
  video_id: string;
  title: string;
  description: string;
  unavailable: boolean;
  cursor_at: string;
};

function toMemberVideo(row: MemberRow): MemberVideo {
  return {
    id: row.id,
    videoId: row.video_id,
    title: row.title,
    ...(row.description ? { description: row.description } : {}),
    ...(row.unavailable ? { unavailable: true as const } : {}),
  };
}

/** The visibility rule and the projection, written once so the list, the by-id read and home cannot disagree. */
const SECTION_SELECT = (tenantId: string) => sql`
  select v.id::text as id, v.video_id, v.title, v.description,
         (v.unavailable_at is not null) as unavailable,
         to_char(v.created_at at time zone 'utc', ${ISO_MICROSECONDS}) as cursor_at
    from public.youtube_videos v
   where v.tenant_id = ${tenantId}::uuid and v.deleted_at is null
     and v.in_section and v.kind = 'long'`;

/** `GET /`: the Section, newest first (`created_at desc, id desc`) in keyset pages. */
export async function listSectionVideos(
  ctx: RequestContext,
  query: MemberVideoQuery,
): Promise<MemberVideoList> {
  const after = decodeListCursor(query.cursor);
  const where = after
    ? sql`and (v.created_at, v.id) < (${after.n}::timestamptz, ${after.id}::uuid)`
    : sql``;
  const rows = await withTenantTx(ctx, (tx) =>
    tx.execute<MemberRow>(sql`
      ${SECTION_SELECT(ctx.tenantId)} ${where}
      order by v.created_at desc, v.id desc limit ${query.limit + 1}`),
  );
  const page = rows.slice(0, query.limit);
  const last = page[page.length - 1];
  const nextCursor =
    rows.length > query.limit && last ? encodeCursor({ n: last.cursor_at, id: last.id }) : null;
  return { items: page.map(toMemberVideo), nextCursor };
}

/** `GET /{id}`: one Section video with its full description; anything else is the bare 404. */
export async function getSectionVideo(ctx: RequestContext, id: string): Promise<MemberVideo> {
  const [row] = await withTenantTx(ctx, (tx) =>
    tx.execute<MemberRow>(sql`${SECTION_SELECT(ctx.tenantId)} and v.id = ${id}::uuid limit 1`),
  );
  if (!row) throw new ApiError(404, 'NOT_FOUND');
  return toMemberVideo(row);
}

/**
 * `GET /home`: two independent statements in one transaction (does the viewer see at least one Section video; which
 * is the featured one), so the answer never depends on how many Section rows exist. A tenant with no videos answers
 * `{}`; the featured row counts only while it is live and in the Section.
 */
export async function homeFacts(ctx: RequestContext): Promise<VideosHome> {
  const { visible, featured } = await withTenantTx(ctx, async (tx) => {
    const [exists] = await tx.execute<{ visible: boolean }>(sql`
      select exists (
        select 1 from public.youtube_videos v
         where v.tenant_id = ${ctx.tenantId}::uuid and v.deleted_at is null
           and v.in_section and v.kind = 'long') as visible`);
    const [hero] = await tx.execute<MemberRow>(sql`
      ${SECTION_SELECT(ctx.tenantId)} and v.featured limit 1`);
    return { visible: exists?.visible === true, featured: hero };
  });
  return {
    ...(visible ? { hasVisible: true as const } : {}),
    ...(featured ? { featured: toMemberVideo(featured) } : {}),
  };
}

/**
 * `POST /recheck`: a member's request to look again at a video's availability. Nothing is taken from the client but
 * the id; the answer is the kernel's closed status.
 */
export async function memberRecheck(
  ctx: RequestContext,
  body: MemberRecheckBody,
): Promise<RecheckResult> {
  return { status: await recheckAsMember(ctx, body.videoId) };
}
