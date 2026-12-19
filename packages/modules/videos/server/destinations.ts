import type { YoutubeDestinationKind } from '@rede-social/contracts/youtube';
import type { Tx } from '@rede-social/core/db/tenant-tx';
import type { RequestContext } from '@rede-social/core/server/auth/context';
import { ApiError } from '@rede-social/core/server/http/api-error';
import { type SQL, sql } from 'drizzle-orm';
import type {
  Destination,
  DestinationsBody,
  DestinationsView,
  SetDestinationsBody,
  TargetOptions,
  TargetQuery,
} from '../contracts/index';

/**
 * Where a long video appears: the engine (Phase 12.12 plan 05, VID-17, VID-18; D-992, D-994, D-997; T-12.12-26,
 * T-12.12-27). `service.ts` owns the transaction, the tenant advisory lock and the live module check around every
 * function here that writes; this file takes a transaction that is already locked and checked.
 *
 * **Posture: SQL-level read coupling, no TypeScript import.** A destination is a lesson (courses), a live (courses),
 * an event (events); the gate facts read the store and payment tables. This module imports none of those packages
 * and none of their Drizzle schemas (MOD-02): every cross-module read is RAW, READ-ONLY SQL in this file, the same
 * posture as the feed's join on `communities`. The tables this file WRITES are the kernel's own:
 * `youtube_video_links`, and `youtube_videos` for the Section and featured flags.
 *
 * - **Every target id is checked in the kind's own table, pinned to the caller's tenant, live and unremoved.** A
 *   lesson id sent under `lives`, a live id under `events`, another tenant's id and an unknown id all fail the same
 *   way (`400 unknown_target`), so the route is no oracle for another tenant's content.
 * - **The write replaces the video's link set as a WHOLE**: the video's links are deleted and the resolved set
 *   inserted, so a link whose target is gone is dropped by construction. A target that already served ANOTHER
 *   library video is moved to this one (upsert on the unique `(tenant_id, target_kind, target_id)`); the other
 *   video keeps its other links.
 * - **`gated` and `hasVideo` are facts for the admin's notice, never a block** (D-994): a lesson is gated when its
 *   course is linked to a store product and the lesson is not free, a live when a store product links it, an event
 *   when a payment product of kind `event` names it. The destination keeps its own gate; there is no per-video
 *   access rule. Each fact is computed in the same statement that labels the targets of a kind (three statements
 *   for a whole view, none per target).
 * - **Nothing here logs** a title, a description or a link (T-12.12-15).
 */

export type ResolvedTargets = { lesson: string[]; live: string[]; event: string[] };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A Postgres `uuid[]` literal from ids that passed the contract's `z.uuid()` (re-checked below, defence in depth). */
const uuidArray = (ids: readonly string[]) => `{${ids.join(',')}}`;

/** The kinds in the order every answer lists them. */
export const KIND_ORDER: readonly YoutubeDestinationKind[] = ['lesson', 'live', 'event'];

/** Repeated ids collapse to one (case-folded, first sent first). The answer's order comes from the read, not from this. */
export function collapseIds(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => id.toLowerCase()))];
}

/** The three lists of a destination body, collapsed. A pure function so its rules are unit-testable without a stack. */
export function requestedTargets(
  body: Pick<DestinationsBody, 'lessons' | 'lives' | 'events'>,
): ResolvedTargets {
  return {
    lesson: collapseIds(body.lessons),
    live: collapseIds(body.lives),
    event: collapseIds(body.events),
  };
}

/** A set with no place at all: no Section, no lesson, no live, no event. */
export function isEmptyDestinationSet(
  body: Pick<DestinationsBody, 'section' | 'lessons' | 'lives' | 'events'>,
): boolean {
  return !body.section && !body.lessons.length && !body.lives.length && !body.events.length;
}

/** The order of a view: kind (`lesson`, `live`, `event`), then title, then id, so two reads answer identically. */
export function orderDestinations<
  T extends { kind: YoutubeDestinationKind; title: string; id: string },
>(items: readonly T[]): T[] {
  const rank = (kind: YoutubeDestinationKind) => KIND_ORDER.indexOf(kind);
  return [...items].sort(
    (a, b) =>
      rank(a.kind) - rank(b.kind) ||
      (a.title < b.title ? -1 : a.title > b.title ? 1 : 0) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

export const noDestination = () =>
  new ApiError(400, 'VALIDATION_FAILED', { videos: 'no_destination' });
const unknownTarget = () => new ApiError(400, 'VALIDATION_FAILED', { videos: 'unknown_target' });

/** The table and the "live and unremoved" predicate of each kind, in the kind's own module. Constants, never input. */
const TARGET_TABLE: Record<YoutubeDestinationKind, { table: SQL; live: SQL }> = {
  lesson: { table: sql.raw('public.course_lessons'), live: sql.raw('deleted_at is null') },
  live: { table: sql.raw('public.course_lives'), live: sql.raw('true') },
  event: { table: sql.raw('public.events'), live: sql.raw('deleted_at is null') },
};

/**
 * One statement per kind that selects the requested ids that exist, live and unremoved, in the tenant's own table of
 * that kind. Any requested id missing from the answer fails the whole request with the one `unknown_target` word.
 * Answers the collapsed, validated lists.
 */
export async function resolveTargets(
  tx: Tx,
  tenantId: string,
  body: Pick<DestinationsBody, 'lessons' | 'lives' | 'events'>,
): Promise<ResolvedTargets> {
  const wanted = requestedTargets(body);
  for (const kind of KIND_ORDER) {
    const ids = wanted[kind];
    if (ids.some((id) => !UUID_RE.test(id))) throw unknownTarget();
    if (ids.length === 0) continue;
    const { table, live } = TARGET_TABLE[kind];
    const rows = await tx.execute<{ id: string }>(sql`
      select id::text as id from ${table}
       where tenant_id = ${tenantId}::uuid and ${live} and id = any (${uuidArray(ids)}::uuid[])`);
    if (new Set(rows.map((row) => row.id)).size !== ids.length) throw unknownTarget();
  }
  return wanted;
}

/**
 * The WHOLE-SET replace of one video's links: delete what it had, insert the resolved set. A target that served
 * another library video is moved here by the upsert on the unique `(tenant_id, target_kind, target_id)`.
 */
export async function writeLinks(
  tx: Tx,
  tenantId: string,
  videoUuid: string,
  resolved: ResolvedTargets,
): Promise<void> {
  await tx.execute(sql`
    delete from public.youtube_video_links
     where tenant_id = ${tenantId}::uuid and video_uuid = ${videoUuid}::uuid`);
  const rows = KIND_ORDER.flatMap((kind) =>
    resolved[kind].map(
      (id) => sql`(${tenantId}::uuid, ${videoUuid}::uuid, ${kind}::text, ${id}::uuid)`,
    ),
  );
  if (rows.length === 0) return;
  await tx.execute(sql`
    insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
    values ${sql.join(rows, sql`, `)}
    on conflict (tenant_id, target_kind, target_id) do update set video_uuid = excluded.video_uuid`);
}

// ── Labels and facts ─────────────────────────────────────────────────────────────────────────────

type TargetRow = {
  id: string;
  title: string;
  context: string | null;
  starts_at: string | null;
  gated: boolean;
  has_video: boolean;
};

const ISO_MILLIS = sql.raw(`'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`);

/** "Another library video serves this destination": a link of the target to any video but `self` (or any, with no self). */
const otherVideo = (kind: YoutubeDestinationKind, alias: string, self: string | null) =>
  sql`exists (
        select 1 from public.youtube_video_links o
         where o.tenant_id = ${sql.raw(alias)}.tenant_id and o.target_kind = ${kind}::text
           and o.target_id = ${sql.raw(alias)}.id and o.video_uuid is distinct from ${self}::uuid)`;

/** The kind's labelled select with its facts, ending in a `where` that is already pinned to the tenant. */
function labelled(kind: YoutubeDestinationKind, tenantId: string, self: string | null): SQL {
  if (kind === 'lesson') {
    return sql`
      select l.id::text as id, l.title, c.title as context, null::text as starts_at,
             (not l.is_free and exists (
                select 1 from public.store_product_courses p
                 where p.tenant_id = l.tenant_id and p.course_id = l.course_id)) as gated,
             (l.video_asset_id is not null or ${otherVideo('lesson', 'l', self)}) as has_video
        from public.course_lessons l
        join public.courses c on c.tenant_id = l.tenant_id and c.id = l.course_id
       where l.tenant_id = ${tenantId}::uuid and l.deleted_at is null`;
  }
  if (kind === 'live') {
    return sql`
      select l.id::text as id, l.title, null::text as context,
             to_char(l.starts_at at time zone 'utc', ${ISO_MILLIS}) as starts_at,
             exists (
                select 1 from public.store_product_lives p
                 where p.tenant_id = l.tenant_id and p.live_id = l.id) as gated,
             ${otherVideo('live', 'l', self)} as has_video
        from public.course_lives l
       where l.tenant_id = ${tenantId}::uuid`;
  }
  return sql`
    select e.id::text as id, e.title, null::text as context,
           to_char(e.starts_at at time zone 'utc', ${ISO_MILLIS}) as starts_at,
           exists (
              select 1 from public.payment_products p
               where p.tenant_id = e.tenant_id and p.kind = 'event' and p.event_id = e.id) as gated,
           ${otherVideo('event', 'e', self)} as has_video
      from public.events e
     where e.tenant_id = ${tenantId}::uuid and e.deleted_at is null`;
}

const aliasOf = (kind: YoutubeDestinationKind) => (kind === 'event' ? 'e' : 'l');

function toDestination(kind: YoutubeDestinationKind, row: TargetRow): Destination {
  return {
    kind,
    id: row.id,
    title: row.title,
    ...(row.context ? { context: row.context } : {}),
    ...(row.starts_at ? { startsAt: row.starts_at } : {}),
    gated: row.gated === true,
    ...(row.has_video === true ? { hasVideo: true as const } : {}),
  };
}

/**
 * The labelled destinations of one video, in the deterministic order (kind, title, id). A link whose target is gone
 * (deleted lesson, removed event) joins nothing and is left out. ONE statement per kind.
 */
export async function readDestinations(
  tx: Tx,
  tenantId: string,
  videoUuid: string,
): Promise<Destination[]> {
  const all: Destination[] = [];
  for (const kind of KIND_ORDER) {
    const alias = sql.raw(aliasOf(kind));
    const rows = await tx.execute<TargetRow>(sql`
      ${labelled(kind, tenantId, videoUuid)}
        and ${alias}.id in (
          select k.target_id from public.youtube_video_links k
           where k.tenant_id = ${tenantId}::uuid and k.video_uuid = ${videoUuid}::uuid
             and k.target_kind = ${kind}::text)`);
    for (const row of rows) all.push(toDestination(kind, row));
  }
  return orderDestinations(all);
}

/** The edit screen's read: the Section flag, the featured flag and the labelled places of a LIVE video; `null` for any other id. */
export async function readDestinationsView(
  tx: Tx,
  tenantId: string,
  videoUuid: string,
): Promise<DestinationsView | null> {
  const [video] = await tx.execute<{ in_section: boolean; featured: boolean }>(sql`
    select in_section, featured from public.youtube_videos
     where id = ${videoUuid}::uuid and tenant_id = ${tenantId}::uuid and deleted_at is null`);
  if (!video) return null;
  return {
    section: video.in_section,
    featured: video.featured,
    items: await readDestinations(tx, tenantId, videoUuid),
  };
}

/**
 * The picker: the tenant's live targets of ONE kind, labelled, filtered by a case-insensitive substring of the
 * title, capped. Lessons newest first (`created_at desc, id desc`); lives and events by start, latest first
 * (`starts_at desc, id desc`), so a recording or a teaser of recent content is near the top.
 */
export async function listTargets(
  tx: Tx,
  tenantId: string,
  query: TargetQuery,
): Promise<TargetOptions> {
  const kind = query.kind;
  const alias = sql.raw(aliasOf(kind));
  const text = query.q
    ? sql`and position(lower(${query.q}::text) in lower(${alias}.title)) > 0`
    : sql``;
  const order =
    kind === 'lesson'
      ? sql`order by ${alias}.created_at desc, ${alias}.id desc`
      : sql`order by ${alias}.starts_at desc, ${alias}.id desc`;
  const rows = await tx.execute<TargetRow>(sql`
    ${labelled(kind, tenantId, null)} ${text} ${order} limit ${query.limit}`);
  return {
    items: rows.map((row) => {
      const { kind: _kind, ...item } = toDestination(kind, row);
      return item;
    }),
  };
}

// ── The whole-set write ──────────────────────────────────────────────────────────────────────────

/**
 * The write of `PUT /manage/{id}/destinations`, inside a transaction that already holds the tenant advisory lock and
 * has re-read the live module row. Locks the video's row, refuses a Short and an empty set, resolves the targets,
 * replaces the links, applies the featured rule and answers the labelled view.
 *
 * The featured rule, in this order: when the video is to be featured (`featured` and the Section on), the tenant's
 * previous featured row is cleared FIRST (the partial unique index checks per statement), then this row is written
 * with `featured` only while it is in the Section. A Short is never featured (the CHECK is the third wall).
 */
export async function applySetDestinations(
  tx: Tx,
  ctx: Pick<RequestContext, 'tenantId'>,
  id: string,
  body: SetDestinationsBody,
): Promise<DestinationsView> {
  const [row] = await tx.execute<{ id: string; kind: 'long' | 'short' }>(sql`
    select id::text as id, kind from public.youtube_videos
     where id = ${id}::uuid and tenant_id = ${ctx.tenantId}::uuid and deleted_at is null
       for update`);
  if (!row) throw new ApiError(404, 'NOT_FOUND');
  if (row.kind === 'short') throw new ApiError(409, 'CONFLICT', { videos: 'short_uses_post' });
  if (isEmptyDestinationSet(body)) throw noDestination();
  if (body.featured && !body.section) {
    throw new ApiError(400, 'VALIDATION_FAILED', { videos: 'featured_needs_section' });
  }

  const resolved = await resolveTargets(tx, ctx.tenantId, body);
  await writeLinks(tx, ctx.tenantId, row.id, resolved);

  const featured = body.section && body.featured;
  if (featured) {
    await tx.execute(sql`
      update public.youtube_videos
         set featured = false, updated_at = now()
       where tenant_id = ${ctx.tenantId}::uuid and featured and id <> ${row.id}::uuid
         and deleted_at is null`);
  }
  await tx.execute(sql`
    update public.youtube_videos
       set in_section = ${body.section}, featured = ${featured}, updated_at = now()
     where id = ${row.id}::uuid and tenant_id = ${ctx.tenantId}::uuid`);

  const view = await readDestinationsView(tx, ctx.tenantId, row.id);
  if (!view) throw new Error('applySetDestinations: the written video is not readable');
  return view;
}
