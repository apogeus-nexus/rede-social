import { mediaAssets, tenants, users } from '@rede-social/core/db/schema';
import { SOCIAL_ENABLED } from '@rede-social/core/db/social-gate';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { authenticatedRole } from 'drizzle-orm/supabase';

/**
 * The follow graph (09-02, FOLLOW-01..04, SOCIAL-10; D-467, D-468, D-484): one row per
 * `(tenant, follower, followee)`. Following is one-directional, instant and needs no approval.
 *
 * FOUR THINGS A REVIEWER MUST NOT "FIX":
 *
 * 1. **There is NO `tenantIsolationPolicy` on this table, on purpose (D-468).** A tenant-wide select
 *    would let every member read every follow, and "counts are public, lists are private" would be
 *    true only in the API. The select policy shows a lane only the rows it is a PARTY to (follower
 *    or followee). The counts of OTHER members come from the tenant-pinned definer
 *    `app.social_counts(membership)`, which returns two integers and never a row or a name.
 * 2. **The insert policy re-checks the world in the same statement**: `member` role, `social`
 *    enabled (a SQL read of `tenant_modules` through the kernel seam, never the 30-second flags
 *    cache), follower = the lane's user, and a LIVE member followee of this tenant. The service
 *    refuses first (400 or the bare 404); this is the structural backstop for a request that passed
 *    the guard just before the target was blocked or `social` was turned off (EP-35).
 * 3. **No update policy, and UPDATE and TRUNCATE are revoked from `authenticated`** (in
 *    `*_social_functions.sql`): a follow is inserted or deleted, never edited, and TRUNCATE is not
 *    seen by RLS at all (the `store_orders` precedent).
 * 4. **The two `created_at desc, id desc` indexes are the two list orders** (`Seguidores` newest
 *    first, `Seguindo` newest first), each with `tenant_id` first (pgTAP 040). The unique index is the
 *    `on conflict` arbiter of the idempotent PUT and also serves "who do I follow".
 *
 * A blocked or removed party does not delete anything: the rows stay and every read filters
 * liveness, so unblocking restores the follow rows, followers included (D-484). That is the ADMINISTRATOR's
 * block (`memberships.blocked_at`). A MEMBER block (`member_blocks`, Phase 11 plan 07; D-724) is the opposite: the
 * definer `app.member_block_create` deletes the two follow rows between the pair in the same transaction, unblocking
 * restores nothing, and the insert policy below refuses a new follow across a block from either side.
 *
 * Owned by `packages/modules/social` and picked up by `apps/api/drizzle.config.ts`'s module glob.
 */
export const socialFollows = pgTable(
  'social_follows',
  {
    id: uuid().primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    followerUserId: uuid('follower_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    followeeUserId: uuid('followee_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Idempotency arbiter (`on conflict (tenant_id, follower_user_id, followee_user_id) do nothing`).
    uniqueIndex('social_follows_tenant_pair_uq').on(t.tenantId, t.followerUserId, t.followeeUserId),
    // "Seguidores": a followee's followers, newest first. Also the follower count.
    index('social_follows_tenant_followee_created_idx').on(
      t.tenantId,
      t.followeeUserId,
      t.createdAt.desc().nullsFirst(),
      t.id.desc().nullsFirst(),
    ),
    // "Seguindo": a follower's followees, newest first. Also the following count.
    index('social_follows_tenant_follower_created_idx').on(
      t.tenantId,
      t.followerUserId,
      t.createdAt.desc().nullsFirst(),
      t.id.desc().nullsFirst(),
    ),
    check('social_follows_no_self_chk', sql`${t.followerUserId} <> ${t.followeeUserId}`),
    pgPolicy('social_follows_select_own', {
      for: 'select',
      to: authenticatedRole,
      using: sql`tenant_id = app.tenant_id() and (follower_user_id = app.user_id() or followee_user_id = app.user_id())`,
    }),
    pgPolicy('social_follows_insert_member', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: sql`tenant_id = app.tenant_id()
        and follower_user_id = app.user_id()
        and app.tenant_role() = 'member'
        and ${SOCIAL_ENABLED}
        and exists (
          select 1 from public.memberships m
           where m.tenant_id = social_follows.tenant_id
             and m.user_id = social_follows.followee_user_id
             and m.role = 'member' and m.status = 'active'
             and m.blocked_at is null and m.deleted_at is null)
        and not (select app.members_blocked_between(social_follows.followee_user_id))`,
    }),
    pgPolicy('social_follows_delete_own', {
      for: 'delete',
      to: authenticatedRole,
      using: sql`tenant_id = app.tenant_id() and follower_user_id = app.user_id()`,
    }),
    // No update policy: a follow is inserted or deleted (header, fact 3).
  ],
).enableRLS();

/** This tenant's rows, and only for the `admin_tenant` claim: the write predicate of the banner. */
const BANNER_TENANT_ADMIN = sql`tenant_id = app.tenant_id() and app.tenant_role() = 'admin_tenant'`;

/**
 * The banner at the top of Explorar (12.9-01, BANNER-01..04; D-946, D-951, D-953, D-956, D-960..D-962):
 * ONE row per tenant, `tenant_id` is the primary key (the shape of the store's `store_front`). The
 * content survives the switch (D-958): turning the banner off sets `enabled` to false and keeps every
 * other column, so turning it on again needs no retyping.
 *
 * SIX THINGS A REVIEWER MUST NOT "FIX":
 *
 * 1. **The select policy is `enabled or admin`, never the bare tenant predicate.** A banner that is
 *    switched off is a draft; no non-admin lane (and no route, and no Data API call) may read it.
 * 2. **There is NO delete policy and no `for all` policy.** No delete action exists (the admin switches
 *    the banner off), and a tenant's removal cascades through the foreign key.
 * 3. **TRUNCATE is revoked from `authenticated` in the second migration**
 *    (`*_social_explorar_banner_truncate.sql`): TRUNCATE is not seen by RLS at all.
 * 4. **The policy predicates are copied here** because the store schema's helper is file-local and
 *    importing the store schema is denied by `pnpm boundaries` (MOD-02).
 * 5. **No column holds a count, a schedule, a dismissal, a per-member state or the editor** (D-960,
 *    D-961, D-962). `updated_at` is set by the service on every write, not by a trigger.
 * 6. **The page key is a character class only.** The closed list of pages is a contract constant, so
 *    adding a page is a contract change and never a migration. The database enforces neither NFC nor
 *    the userinfo rule of the link: the API does, and the CHECKs below are the backstop of its other
 *    rules (lengths, no line break, https shape, the destination pair, `enabled` implies the four
 *    parts).
 *
 * A destination kind with no value is refused by `social_explorar_banner_destination_chk` by design:
 * the API stores a chosen kind with no value as no kind with both value columns null (plan 12.9-03).
 *
 * Owned by `packages/modules/social` and picked up by `apps/api/drizzle.config.ts`'s module glob.
 */
export const socialExplorarBanner = pgTable(
  'social_explorar_banner',
  {
    tenantId: uuid('tenant_id')
      .primaryKey()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    enabled: boolean().notNull().default(false),
    /** A `cover` asset (the cover convention of every module: a plain reference, no `onDelete`). */
    imageAssetId: uuid('image_asset_id').references(() => mediaAssets.id),
    /** 1 to 140 characters, one line (D-951). */
    text: text(),
    /** 1 to 24 characters, one line (D-951). */
    actionLabel: text('action_label'),
    /** `'page' | 'link'` (D-953), or null while no destination is chosen. */
    destinationKind: text('destination_kind'),
    /** A key of the closed list of pages (a contract constant); the database checks the class only. */
    pageKey: text('page_key'),
    /** An `https://` address of at most 2048 characters (the `payment_products_url_chk` shape). */
    linkUrl: text('link_url'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'social_explorar_banner_text_chk',
      sql`${t.text} is null or (char_length(${t.text}) between 1 and 140 and strpos(${t.text}, chr(10)) = 0 and strpos(${t.text}, chr(13)) = 0 and ${t.text} !~ '^[[:space:]]*$')`,
    ),
    check(
      'social_explorar_banner_label_chk',
      sql`${t.actionLabel} is null or (char_length(${t.actionLabel}) between 1 and 24 and strpos(${t.actionLabel}, chr(10)) = 0 and strpos(${t.actionLabel}, chr(13)) = 0)`,
    ),
    check(
      'social_explorar_banner_destination_chk',
      sql`(${t.destinationKind} is null and ${t.pageKey} is null and ${t.linkUrl} is null) or (${t.destinationKind} is not null and ${t.destinationKind} = 'page' and ${t.pageKey} is not null and ${t.linkUrl} is null) or (${t.destinationKind} is not null and ${t.destinationKind} = 'link' and ${t.linkUrl} is not null and ${t.pageKey} is null)`,
    ),
    check(
      'social_explorar_banner_link_chk',
      sql`${t.linkUrl} is null or (${t.linkUrl} ~ '^https://[^[:space:]]+$' and char_length(${t.linkUrl}) <= 2048)`,
    ),
    check(
      'social_explorar_banner_page_key_chk',
      sql`${t.pageKey} is null or ${t.pageKey} ~ '^[a-z]{1,24}$'`,
    ),
    check(
      'social_explorar_banner_enabled_chk',
      sql`not ${t.enabled} or (${t.imageAssetId} is not null and ${t.text} is not null and ${t.actionLabel} is not null and ${t.destinationKind} is not null)`,
    ),
    // Read by the tenant while the banner is ON, by the admin claim always; written by the admin claim only.
    pgPolicy('social_explorar_banner_select', {
      for: 'select',
      to: authenticatedRole,
      using: sql`tenant_id = app.tenant_id() and (enabled or app.tenant_role() = 'admin_tenant')`,
    }),
    pgPolicy('social_explorar_banner_insert_admin', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: BANNER_TENANT_ADMIN,
    }),
    pgPolicy('social_explorar_banner_update_admin', {
      for: 'update',
      to: authenticatedRole,
      using: BANNER_TENANT_ADMIN,
      withCheck: BANNER_TENANT_ADMIN,
    }),
    // No delete policy and no `for all` policy (header, fact 2).
  ],
).enableRLS();
