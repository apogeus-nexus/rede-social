import {
  YOUTUBE_DESCRIPTION_MAX,
  YOUTUBE_DESTINATION_KINDS,
  YOUTUBE_TITLE_MAX,
  YOUTUBE_VIDEO_KINDS,
} from '@rede-social/contracts/youtube';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { authenticatedRole } from 'drizzle-orm/supabase';
import { tenants } from './tenants';
import { users } from './users';

/** The two roles that read the whole library of their tenant (the profile form's staff pair, restated). */
const STAFF = sql`app.tenant_role() in ('admin_tenant','support_tenant')`;

/** This tenant's rows, and only for the `admin_tenant` claim: the write predicate (a support user and a member write nothing). */
const TENANT_ADMIN = sql`tenant_id = app.tenant_id() and app.tenant_role() = 'admin_tenant'`;

const KIND_LIST = sql.raw(YOUTUBE_VIDEO_KINDS.map((k) => `'${k}'`).join(','));
const TARGET_KIND_LIST = sql.raw(YOUTUBE_DESTINATION_KINDS.map((k) => `'${k}'`).join(','));

/**
 * The tenant's library of imported YouTube videos (Phase 12.12, VID-01; D-992, D-998): one row per video the
 * administrator brought in. Kernel code, like the profile form and `media_assets`, because the feed (a Short is a
 * post), the courses (a lesson's video), the events and the videos module all read the same row and no module may
 * import another module's table (MOD-02).
 *
 * - **The platform hosts nothing** (D-998): no duration, no number, no progress, no thumbnail copy, no view count.
 *   The row holds the 11-character id the player is built from, the kind, the title and description the
 *   administrator confirmed, and two flags that say where the video is shown.
 * - **`kind` is fixed after saving** (A-UI-8): converting a Short to a long video would move a row between the
 *   library and the feed. No column or trigger enforces "immutable"; the service never writes it after insert.
 * - **`video_id` is compared case-sensitively** (`youtube_videos_video_id_chk`): two ids that differ only in case
 *   are two videos. A live id is unique per tenant (`youtube_videos_tenant_video_uq`, partial on `deleted_at is
 *   null`), so a soft-deleted video can be imported again.
 * - **The title is counted in code points** (`char_length`), the same count as the shared contract: a long video's
 *   title holds 1 to 100, a Short may hold none.
 * - **Shape rules live in the database** (`short_shape`, `featured`): a Short is never in the Section and never
 *   featured; a featured row is in the Section; at most one live featured row per tenant.
 * - **`unique (tenant_id, id)`** is the target of the composite foreign keys of the links and of `feed_posts`: a
 *   foreign-key check runs without RLS, so a plain `id` reference would let a post or a link name ANOTHER tenant's
 *   video. The composite key makes the tenant part of the reference (T-12.12-07).
 *
 * POLICIES: staff read every row of the tenant; a member reads a live row that is in the Section or a live Short
 * whose post the member can read (the `exists` over `feed_posts` runs under the member's own RLS, so a post locked
 * for the member leaves the library row unreadable too, and a Short with no post is unreadable to a member; the
 * policy is one statement, written in `*_feed_youtube_kind.sql` once the column it reads exists); only `admin_tenant`
 * writes. The availability stamps a member's recheck moves are written through `security definer` functions
 * (`*_youtube_video_functions.sql`), never through a member write policy.
 */
export const youtubeVideos = pgTable(
  'youtube_videos',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    /** The 11-character YouTube id. The only thing a player, a cover or a link is ever built from. */
    videoId: text('video_id').notNull(),
    /** 'long' | 'short' (D-990), fixed after saving. */
    kind: text().notNull(),
    title: text().notNull().default(''),
    description: text().notNull().default(''),
    /** Shown in the members' Vídeos section (long videos only). */
    inSection: boolean('in_section').notNull().default(false),
    /** The one video the section's hero shows (long videos in the section only). */
    featured: boolean().notNull().default(false),
    /** Set from the server's own oEmbed answer, never from a client verdict (D-1000). */
    unavailableAt: timestamp('unavailable_at', { withTimezone: true }),
    /** The cooldown clock of the member recheck (`app.youtube_recheck_claim`). */
    availabilityCheckedAt: timestamp('availability_checked_at', { withTimezone: true }),
    createdByUserId: uuid('created_by_user_id')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    /** Soft state (SCHEMA-CONVENTIONS (d)2): a removed video leaves every list, the row stays for history. */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    // The target of the composite foreign keys of `youtube_video_links` and `feed_posts`.
    unique('youtube_videos_tenant_id_id_uq').on(t.tenantId, t.id),
    check('youtube_videos_video_id_chk', sql`${t.videoId} ~ '^[A-Za-z0-9_-]{11}$'`),
    check('youtube_videos_kind_chk', sql`${t.kind} in (${KIND_LIST})`),
    // A long video needs a title; a Short may hold none. Both are capped at the shared contract's length.
    check(
      'youtube_videos_title_chk',
      sql`(${t.kind} = 'long' and char_length(${t.title}) between 1 and ${sql.raw(String(YOUTUBE_TITLE_MAX))}) or (${t.kind} = 'short' and char_length(${t.title}) <= ${sql.raw(String(YOUTUBE_TITLE_MAX))})`,
    ),
    check(
      'youtube_videos_description_chk',
      sql`char_length(${t.description}) <= ${sql.raw(String(YOUTUBE_DESCRIPTION_MAX))}`,
    ),
    // A Short lives in the feed and in Reels, never in the section and never as its hero.
    check(
      'youtube_videos_short_shape_chk',
      sql`${t.kind} = 'long' or (${t.inSection} = false and ${t.featured} = false)`,
    ),
    check('youtube_videos_featured_chk', sql`${t.featured} = false or ${t.inSection}`),
    // At most one LIVE row per (tenant, video id): the arbiter of two simultaneous imports, and what lets a
    // soft-deleted video be imported again.
    uniqueIndex('youtube_videos_tenant_video_uq')
      .on(t.tenantId, t.videoId)
      .where(sql`deleted_at is null`),
    // At most one live featured row per tenant.
    uniqueIndex('youtube_videos_featured_uq')
      .on(t.tenantId)
      .where(sql`featured and deleted_at is null`),
    // The section list, newest first, in the repo's keyset idiom (`.desc().nullsFirst()` on both key columns).
    index('youtube_videos_tenant_section_idx')
      .on(t.tenantId, t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst())
      .where(sql`in_section and deleted_at is null`),
    pgPolicy('youtube_videos_select', {
      for: 'select',
      to: authenticatedRole,
      using: sql`tenant_id = app.tenant_id() and (${STAFF} or (app.tenant_role() = 'member' and deleted_at is null and (in_section or (kind = 'short' and exists (select 1 from public.feed_posts p where p.youtube_video_id = youtube_videos.id and p.deleted_at is null)))))`,
    }),
    pgPolicy('youtube_videos_insert', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: TENANT_ADMIN,
    }),
    pgPolicy('youtube_videos_update', {
      for: 'update',
      to: authenticatedRole,
      using: TENANT_ADMIN,
      withCheck: TENANT_ADMIN,
    }),
    pgPolicy('youtube_videos_delete', {
      for: 'delete',
      to: authenticatedRole,
      using: TENANT_ADMIN,
    }),
  ],
).enableRLS();

/**
 * Which lesson, live or event a library video serves (Phase 12.12, VID-02; D-992): a destination holds at most
 * one video (`youtube_video_links_target_uq`), a video serves any number of destinations.
 *
 * **`target_id` has NO foreign key, on purpose.** The kernel never names a module table (a lesson belongs to
 * courses, a live to the store, an event to events), so a read joins the target table itself, an orphan link is
 * inert, and the destinations write deletes the links whose target is gone. Adding keys later needs a cleanup pass
 * of orphan links, which is why this is a recorded one-way decision (12.12-02, task 1).
 *
 * The video reference IS a composite foreign key `(tenant_id, video_uuid)` onto `youtube_videos (tenant_id, id)`:
 * a link can only name a video of its own tenant, whatever the service does (T-12.12-07).
 *
 * POLICIES: staff read the links; only `admin_tenant` writes. A member never reads this table: the card a member
 * sees leaves the database through the gate functions of `*_youtube_video_functions.sql`, each of which re-applies
 * the destination's own access rule (D-994).
 */
export const youtubeVideoLinks = pgTable(
  'youtube_video_links',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    videoUuid: uuid('video_uuid').notNull(),
    /** 'lesson' | 'live' | 'event'. */
    targetKind: text('target_kind').notNull(),
    /** The destination's id. No foreign key (see the header). */
    targetId: uuid('target_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('youtube_video_links_kind_chk', sql`${t.targetKind} in (${TARGET_KIND_LIST})`),
    foreignKey({
      columns: [t.tenantId, t.videoUuid],
      foreignColumns: [youtubeVideos.tenantId, youtubeVideos.id],
      name: 'youtube_video_links_video_fk',
    }).onDelete('cascade'),
    // A destination has at most one video; a video serves any number of destinations.
    unique('youtube_video_links_target_uq').on(t.tenantId, t.targetKind, t.targetId),
    index('youtube_video_links_video_idx').on(t.tenantId, t.videoUuid),
    pgPolicy('youtube_video_links_select', {
      for: 'select',
      to: authenticatedRole,
      using: sql`tenant_id = app.tenant_id() and ${STAFF}`,
    }),
    pgPolicy('youtube_video_links_insert', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: TENANT_ADMIN,
    }),
    pgPolicy('youtube_video_links_update', {
      for: 'update',
      to: authenticatedRole,
      using: TENANT_ADMIN,
      withCheck: TENANT_ADMIN,
    }),
    pgPolicy('youtube_video_links_delete', {
      for: 'delete',
      to: authenticatedRole,
      using: TENANT_ADMIN,
    }),
  ],
).enableRLS();
