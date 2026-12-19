import { type Tx, withTenantTx } from '@rede-social/core/db/tenant-tx';
import type { RequestContext } from '@rede-social/core/server/auth/context';
import { ApiError } from '@rede-social/core/server/http/api-error';
import { decodeCursor, encodeCursor } from '@rede-social/core/server/paging';
import {
  applyAvailabilityInTx,
  recheckAsAdmin,
} from '@rede-social/core/server/youtube/availability';
import { youtubeReadKey, youtubeReadLimiter } from '@rede-social/core/server/youtube/limits';
import { type OembedOutcome, readOembed } from '@rede-social/core/server/youtube/oembed';
import { readYouTubeLink } from '@rede-social/core/server/youtube/reader';
import {
  findLiveVideoByVideoId,
  registerYouTubeVideo,
} from '@rede-social/core/server/youtube/register';
import { type SQL, sql } from 'drizzle-orm';
import type {
  DeleteVideoResult,
  DestinationsView,
  ImportVideoBody,
  ManageVideo,
  ManageVideoDetail,
  ManageVideoList,
  ManageVideoQuery,
  PatchVideoBody,
  RecheckResult,
  SetDestinationsBody,
  TargetOptions,
  TargetQuery,
  YoutubeLinkRead,
} from '../contracts/index';
import {
  applySetDestinations,
  isEmptyDestinationSet,
  listTargets,
  noDestination,
  readDestinationsView,
  resolveTargets,
  writeLinks,
} from './destinations';

/**
 * The staff half of the videos module (Phase 12.12 plan 04, VID-09, VID-11, VID-15, VID-16, VID-19; D-988, D-989,
 * D-991, D-998, D-1000). A PURE TENANT LANE: every statement runs in the caller's own transaction under the
 * `admin_tenant` policies of `youtube_videos` and `youtube_video_links`, with an explicit `tenant_id` predicate
 * beside RLS (layer 2). The routes pass only `ctx` and the validated input; the tenant is `ctx.tenantId`, never a
 * body, query or path value.
 *
 * - **Every write re-reads the live `tenant_modules` row** in its own transaction (`requireVideosOn`): the
 *   30-second flags cache is never the authority of a write. A missing row is off.
 * - **The row is locked `FOR UPDATE` before it changes**, so a patch and a delete of one video serialise: the
 *   loser sees `deleted_at` and answers the bare 404, and a deleted video is never resurrected.
 * - **oEmbed is read OUTSIDE every transaction** and the availability flag is written only from that server read
 *   (`applyAvailabilityInTx`); a `could_not_read` answer, or a refused limiter attempt, saves the text and changes
 *   no flag.
 * - **Nothing here logs** a title, a description or a link (T-12.12-15).
 */

/** The authority of a write: the live module row of the caller's tenant, read in the given transaction. */
export async function requireVideosOn(
  tx: Tx,
  ctx: Pick<RequestContext, 'tenantId'>,
): Promise<void> {
  const rows = await tx.execute<{ enabled: boolean }>(sql`
    select enabled from public.tenant_modules
     where tenant_id = ${ctx.tenantId}::uuid and module_key = 'videos'
     limit 1`);
  if (rows[0]?.enabled !== true) throw new ApiError(404, 'MODULE_DISABLED');
}

/**
 * The per-tenant advisory lock of every destination write and every import (the profile form's `adminLock` shape,
 * key `videos:{tenantId}`): two admins' imports, destination writes and featuring never interleave, so two simultaneous
 * imports of one video end with one row and one `already_imported`, and two admins featuring two videos end with
 * exactly one featured row and no `23505` reaching a caller. The unique indexes stay as the backstop.
 */
export const videosLock = (tx: Tx, tenantId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`videos:${tenantId}`}, 0))`);

// ── POST /manage/youtube/read ────────────────────────────────────────────────────────────────────

/**
 * Reads a pasted link (the kernel reader owns the order: parse, limiter, one oEmbed read, the Short suggestion) and
 * adds the already-imported answer. The reader runs OUTSIDE any transaction; the lookup is a short read-only one.
 */
export async function readLink(ctx: RequestContext, url: string): Promise<YoutubeLinkRead> {
  const read = await readYouTubeLink(ctx, url);
  const duplicate = await withTenantTx(ctx, (tx) =>
    findLiveVideoByVideoId(tx, ctx.tenantId, read.videoId),
  );
  return { ...read, ...(duplicate ? { duplicate } : {}) };
}

// ── The list and one video ───────────────────────────────────────────────────────────────────────

type VideoRow = {
  id: string;
  video_id: string;
  kind: 'long' | 'short';
  title: string;
  description: string;
  in_section: boolean;
  featured: boolean;
  unavailable: boolean;
  lesson: number;
  live: number;
  event: number;
  post_id: string | null;
  caption_excerpt: string | null;
  cursor_at: string;
};

export const ISO_MICROSECONDS = sql.raw(`'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`);
const CURSOR_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,6})?Z$/;

/**
 * A cursor's instant must be one this service could have issued BEFORE it reaches a `::timestamptz` cast: the
 * shape alone is not enough (`2026-02-30` matches and still fails the cast), so the calendar fields must survive a
 * UTC round trip. Anything else is page 1, like every tampered cursor (T-03-21).
 */
function isCursorInstant(value: string): boolean {
  const match = CURSOR_INSTANT.exec(value);
  if (!match) return false;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (year < 1000) return false;
  const at = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return (
    at.getUTCFullYear() === year &&
    at.getUTCMonth() === month - 1 &&
    at.getUTCDate() === day &&
    at.getUTCHours() === hour &&
    at.getUTCMinutes() === minute &&
    at.getUTCSeconds() === second
  );
}

export function decodeListCursor(raw: string | undefined) {
  const decoded = decodeCursor(raw);
  return decoded && isCursorInstant(decoded.n) ? decoded : null;
}

/**
 * THE projection, written once for the list and the single read so the two cannot disagree about what a row is.
 * ONE statement per page: the link counts come from a lateral aggregate over `youtube_video_links_video_idx`, and
 * the Short's post (id and the first 120 characters of its caption) from a lateral read of at most one live post
 * of the same tenant, so there is no per-row statement. `left(btrim(...), 120)` counts characters, which in a
 * UTF-8 database are code points. The post join exists only for a Short.
 */
function projection(tenantId: string, where: SQL, tail: SQL): SQL {
  return sql`
    select v.id::text as id, v.video_id, v.kind, v.title, v.description, v.in_section, v.featured,
           (v.unavailable_at is not null) as unavailable,
           coalesce(l.lesson, 0)::int as lesson, coalesce(l.live, 0)::int as live, coalesce(l.event, 0)::int as event,
           p.id::text as post_id, nullif(left(btrim(p.caption), 120), '') as caption_excerpt,
           to_char(v.created_at at time zone 'utc', ${ISO_MICROSECONDS}) as cursor_at
      from public.youtube_videos v
      left join lateral (
        select count(*) filter (where k.target_kind = 'lesson') as lesson,
               count(*) filter (where k.target_kind = 'live') as live,
               count(*) filter (where k.target_kind = 'event') as event
          from public.youtube_video_links k
         where k.tenant_id = v.tenant_id and k.video_uuid = v.id
      ) l on true
      left join lateral (
        select fp.id, fp.caption
          from public.feed_posts fp
         where fp.tenant_id = v.tenant_id and fp.youtube_video_id = v.id
           and fp.deleted_at is null and v.kind = 'short'
         order by fp.created_at desc, fp.id desc
         limit 1
      ) p on true
     where v.tenant_id = ${tenantId}::uuid and v.deleted_at is null ${where}
     ${tail}`;
}

function toManageVideo(row: VideoRow): ManageVideo {
  return {
    id: row.id,
    videoId: row.video_id,
    kind: row.kind,
    title: row.title,
    inSection: row.in_section,
    featured: row.featured,
    ...(row.unavailable ? { unavailable: true as const } : {}),
    links: { lesson: row.lesson, live: row.live, event: row.event },
    ...(row.post_id ? { postId: row.post_id } : {}),
    ...(row.caption_excerpt ? { captionExcerpt: row.caption_excerpt } : {}),
  };
}

/** `GET /manage`: live rows of the tenant, Shorts included, newest first with `id desc` as the tiebreaker. */
export async function listVideos(
  ctx: RequestContext,
  query: ManageVideoQuery,
): Promise<ManageVideoList> {
  const after = decodeListCursor(query.cursor);
  const where = after
    ? sql`and (v.created_at, v.id) < (${after.n}::timestamptz, ${after.id}::uuid)`
    : sql``;
  const rows = await withTenantTx(ctx, (tx) =>
    tx.execute<VideoRow>(
      projection(
        ctx.tenantId,
        where,
        sql`order by v.created_at desc, v.id desc limit ${query.limit + 1}`,
      ),
    ),
  );
  const page = rows.slice(0, query.limit);
  const last = page[page.length - 1];
  const nextCursor =
    rows.length > query.limit && last ? encodeCursor({ n: last.cursor_at, id: last.id }) : null;
  return { items: page.map(toManageVideo), nextCursor };
}

async function readDetail(
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<ManageVideoDetail | null> {
  const [row] = await tx.execute<VideoRow>(
    projection(ctx.tenantId, sql`and v.id = ${id}::uuid`, sql`limit 1`),
  );
  if (!row) return null;
  const links = await tx.execute<{ kind: 'lesson' | 'live' | 'event'; target_id: string }>(sql`
    select target_kind as kind, target_id::text as target_id
      from public.youtube_video_links
     where tenant_id = ${ctx.tenantId}::uuid and video_uuid = ${id}::uuid
     order by created_at, id`);
  return {
    ...toManageVideo(row),
    description: row.description,
    linkRows: links.map((link) => ({ kind: link.kind, targetId: link.target_id })),
  };
}

/** `GET /manage/{id}`: one video with its link rows; a foreign, soft-deleted or unknown id is the bare 404. */
export async function getVideo(ctx: RequestContext, id: string): Promise<ManageVideoDetail> {
  const detail = await withTenantTx(ctx, (tx) => readDetail(tx, ctx, id));
  if (!detail) throw new ApiError(404, 'NOT_FOUND');
  return detail;
}

// ── PATCH ────────────────────────────────────────────────────────────────────────────────────────

/** Locks the live row of the tenant; zero rows (foreign, soft-deleted, unknown or lost the race) is the bare 404. */
async function lockLiveRow(
  tx: Tx,
  ctx: Pick<RequestContext, 'tenantId'>,
  id: string,
): Promise<{ id: string; video_id: string; kind: 'long' | 'short' }> {
  const [row] = await tx.execute<{ id: string; video_id: string; kind: 'long' | 'short' }>(sql`
    select id::text as id, video_id, kind
      from public.youtube_videos
     where id = ${id}::uuid and tenant_id = ${ctx.tenantId}::uuid and deleted_at is null
       for update`);
  if (!row) throw new ApiError(404, 'NOT_FOUND');
  return row;
}

/**
 * `PATCH /manage/{id}`: the title and the description. The kind never changes (the body schema does not name it).
 * A Short is refused: its text is its post's caption, edited through the post's own route.
 *
 * Order: a short read of the row (module check, Short refusal), oEmbed read OUTSIDE any transaction through the
 * tenant's limiter, then ONE transaction that re-checks the module, locks the row, updates and applies the verdict.
 */
export async function patchVideo(
  ctx: RequestContext,
  id: string,
  body: PatchVideoBody,
): Promise<ManageVideoDetail> {
  const current = await withTenantTx(ctx, async (tx) => {
    await requireVideosOn(tx, ctx);
    const [row] = await tx.execute<{ video_id: string; kind: 'long' | 'short' }>(sql`
      select video_id, kind from public.youtube_videos
       where id = ${id}::uuid and tenant_id = ${ctx.tenantId}::uuid and deleted_at is null`);
    return row ?? null;
  });
  if (!current) throw new ApiError(404, 'NOT_FOUND');
  if (current.kind === 'short') {
    throw new ApiError(409, 'CONFLICT', { videos: 'short_uses_post' });
  }

  // Best effort: a refused attempt of the limiter or a `could_not_read` answer saves the text and leaves the flag.
  const outcome: OembedOutcome = youtubeReadLimiter.consume([youtubeReadKey(ctx.tenantId)])
    ? await readOembed(current.video_id)
    : { kind: 'could_not_read' };

  return withTenantTx(ctx, async (tx) => {
    await requireVideosOn(tx, ctx);
    const locked = await lockLiveRow(tx, ctx, id);
    await tx.execute(sql`
      update public.youtube_videos
         set title = coalesce(${body.title ?? null}::text, title),
             description = coalesce(${body.description ?? null}::text, description),
             updated_at = now()
       where id = ${locked.id}::uuid and tenant_id = ${ctx.tenantId}::uuid`);
    await applyAvailabilityInTx(tx, locked.video_id, outcome);
    const detail = await readDetail(tx, ctx, locked.id);
    if (!detail) throw new Error('patchVideo: the edited video is not readable');
    return detail;
  });
}

// ── DELETE and recheck ───────────────────────────────────────────────────────────────────────────

/**
 * `DELETE /manage/{id}`: ONE transaction soft-deletes the row and deletes its links after locking the row, so a
 * lesson, a live or an event returns to its own empty video state and no link outlives its video. `featured` is
 * cleared so the partial unique index never holds a dead row. A Short is refused (its post's own delete removes it).
 */
export async function deleteVideo(ctx: RequestContext, id: string): Promise<DeleteVideoResult> {
  return withTenantTx(ctx, async (tx) => {
    await requireVideosOn(tx, ctx);
    const locked = await lockLiveRow(tx, ctx, id);
    if (locked.kind === 'short') {
      throw new ApiError(409, 'CONFLICT', { videos: 'short_uses_post' });
    }
    await tx.execute(sql`
      delete from public.youtube_video_links
       where tenant_id = ${ctx.tenantId}::uuid and video_uuid = ${locked.id}::uuid`);
    await tx.execute(sql`
      update public.youtube_videos
         set deleted_at = now(), featured = false, updated_at = now()
       where id = ${locked.id}::uuid and tenant_id = ${ctx.tenantId}::uuid`);
    return { deleted: true as const };
  });
}

/** `POST /manage/{id}/recheck`: the administrator's re-check (no cooldown) of the row's own video id. */
export async function recheckVideo(ctx: RequestContext, id: string): Promise<RecheckResult> {
  const row = await withTenantTx(ctx, async (tx) => {
    await requireVideosOn(tx, ctx);
    const [found] = await tx.execute<{ video_id: string }>(sql`
      select video_id from public.youtube_videos
       where id = ${id}::uuid and tenant_id = ${ctx.tenantId}::uuid and deleted_at is null`);
    return found ?? null;
  });
  if (!row) throw new ApiError(404, 'NOT_FOUND');
  return { status: await recheckAsAdmin(ctx, row.video_id) };
}

// ── POST /manage: the import ─────────────────────────────────────────────────────────────────────

/**
 * `POST /manage`: imports ONE LONG video with its destinations (a Short is published by the feed's own route). The
 * order is the contract:
 *
 * 1. oEmbed is read OUTSIDE any transaction, through the tenant's limiter. An `embedding_off` or `not_found` answer
 *    refuses the import (`400`, `details.videos` is that word, D-1000); `could_not_read` (and a refused limiter
 *    attempt) lets it proceed, because a flaky third party must not block an admin's work.
 * 2. ONE transaction: the tenant advisory lock, the live module row, the library insert (`registerYouTubeVideo`, a
 *    second live import of the same id is `409 already_imported` and writes nothing), the targets (an unknown one
 *    is `400 unknown_target` and rolls the row back), the links and the availability stamp.
 *
 * The title and the description are the ones the admin confirmed; nothing is copied from YouTube's answer.
 */
export async function importVideo(
  ctx: RequestContext,
  body: ImportVideoBody,
): Promise<ManageVideoDetail> {
  if (isEmptyDestinationSet(body.destinations)) throw noDestination();

  const outcome: OembedOutcome = youtubeReadLimiter.consume([youtubeReadKey(ctx.tenantId)])
    ? await readOembed(body.videoId)
    : { kind: 'could_not_read' };
  if (outcome.kind === 'embedding_off' || outcome.kind === 'not_found') {
    throw new ApiError(400, 'VALIDATION_FAILED', { videos: outcome.kind });
  }

  return withTenantTx(ctx, async (tx) => {
    await videosLock(tx, ctx.tenantId);
    await requireVideosOn(tx, ctx);
    const created = await registerYouTubeVideo(tx, ctx, {
      videoId: body.videoId,
      kind: 'long',
      title: body.title,
      ...(body.description !== undefined ? { description: body.description } : {}),
      inSection: body.destinations.section,
    });
    const resolved = await resolveTargets(tx, ctx.tenantId, body.destinations);
    await writeLinks(tx, ctx.tenantId, created, resolved);
    await applyAvailabilityInTx(tx, body.videoId, outcome);
    const detail = await readDetail(tx, ctx, created);
    if (!detail) throw new Error('importVideo: the imported video is not readable');
    return detail;
  });
}

// ── Destinations and the picker ──────────────────────────────────────────────────────────────────

/** `PUT /manage/{id}/destinations`: the whole-set replace, under the tenant lock and the live module row. */
export async function setDestinations(
  ctx: RequestContext,
  id: string,
  body: SetDestinationsBody,
): Promise<DestinationsView> {
  return withTenantTx(ctx, async (tx) => {
    await videosLock(tx, ctx.tenantId);
    await requireVideosOn(tx, ctx);
    return applySetDestinations(tx, ctx, id, body);
  });
}

/** `GET /manage/{id}/destinations`: the edit screen's labelled read; a foreign, removed or unknown id is the bare 404. */
export async function getDestinations(ctx: RequestContext, id: string): Promise<DestinationsView> {
  const view = await withTenantTx(ctx, (tx) => readDestinationsView(tx, ctx.tenantId, id));
  if (!view) throw new ApiError(404, 'NOT_FOUND');
  return view;
}

/** `GET /manage/targets`: the picker's live targets of one kind. */
export async function targetOptions(
  ctx: RequestContext,
  query: TargetQuery,
): Promise<TargetOptions> {
  return withTenantTx(ctx, (tx) => listTargets(tx, ctx.tenantId, query));
}
