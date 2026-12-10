import { isCheckoutLink } from '@rede-social/contracts/payments';
import { type Tx, withTenantTx } from '@rede-social/core/db/tenant-tx';
import type { RequestContext } from '@rede-social/core/server/auth/context';
import { emit } from '@rede-social/core/server/events/bus';
import { ApiError } from '@rede-social/core/server/http/api-error';
import { moduleLogger } from '@rede-social/core/server/logging';
import { moduleFlags } from '@rede-social/core/server/modules/flags-cache';
import { decodeCursor, encodeCursor } from '@rede-social/core/server/paging';
import { sql } from 'drizzle-orm';
import {
  EXPLORAR_BANNER_LABEL_MAX,
  EXPLORAR_BANNER_PAGE_KEYS,
  EXPLORAR_BANNER_PAGES,
  EXPLORAR_BANNER_TEXT_MAX,
  type ExplorarBannerAdminAnswer,
  type ExplorarBannerMemberAnswer,
  type ExplorarBannerSaveBody,
  type FollowResult,
  type FollowState,
  type MemberSocialProfile,
  normalizeBannerText,
  type SocialBannerIssue,
  type SocialListPage,
  type SocialListQuery,
} from '../contracts/index';

// A child of the kernel root (WR-12): severity-formatted, LOG_LEVEL-aware, never a bare pino().
const log = moduleLogger('module-social');

type Ctx = Pick<RequestContext, 'userId' | 'tenantId' | 'role' | 'requestId'>;
/** `followMember` queues the `social.followed` event on the request context, so it needs `events` too. */
type EmitCtx = Ctx & Pick<RequestContext, 'events'>;

/**
 * The social module's service (09-02: the follow graph and its reads). Every function is ONE `withTenantTx`, so
 * every read and write runs under the `authenticated` role with the caller's claims: the
 * `social_follows` policies (own rows only, member-only insert, own delete) are the authority, and
 * this file never opens the admin lane.
 *
 * Log lines carry ids and booleans only (`social.follow` / `social.unfollow`), never a display name,
 * and never the other party's identity beyond the membership id the caller already named (D-468,
 * PR-1: nothing about who follows whom leaves the two parties).
 *
 * "A live member" is the one predicate this file repeats (`LIVE_MEMBER`): role `member`, active, not
 * blocked, not removed. It is a FLAT conjunction on purpose, the `listMembers` posture (D-47): D-484
 * ("a blocked or removed member disappears") is one more `and` on this line, not a helper.
 */
const LIVE_MEMBER = sql`m.role = 'member' and m.status = 'active' and m.blocked_at is null and m.deleted_at is null`;

/**
 * The keyset cursor's instant, formatted as the feed formats it: microseconds preserved, so the
 * `(created_at, id)` comparison never rounds a row across a page boundary (a JS `Date` truncates to
 * milliseconds and would skip a row written in the same millisecond).
 */
const ISO_MICROSECONDS = sql.raw(`'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`);

type Counts = { followers: number; following: number };

/** `app.social_counts` through the lane: `null` when the membership is not a live member here. */
async function countsOf(tx: Tx, membershipId: string): Promise<Counts | null> {
  const rows = await tx.execute<{ counts: Counts | null }>(
    sql`select app.social_counts(${membershipId}::uuid) as counts`,
  );
  return rows[0]?.counts ?? null;
}

/**
 * The three profile facts of one target (11-11, D-722), as the screens read them. `canFollow` and `canMessage` are the
 * same social question today (a live `member` who is not the caller and shares no block with them), kept as two names
 * because the web composes the second with the `chat.direct` permission and a later plan may split them.
 * `blockedByViewer` is true ONLY for the blocker. A blocked member's own answer is all false, the words a pair that
 * simply cannot interact gets, so no field says "blocked me" (T-11-03).
 */
type Facts = { canFollow: boolean; canMessage: boolean; blockedByViewer: boolean };

const NO_FACTS: Facts = { canFollow: false, canMessage: false, blockedByViewer: false };

/** Postgres' SQLSTATE walked out of whatever the driver wrapped the error in (communities' shape). */
function pgCode(error: unknown): string | null {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current !== null && current !== undefined && !seen.has(current)) {
    seen.add(current);
    const candidate = current as { code?: unknown; cause?: unknown };
    if (typeof candidate.code === 'string' && /^[0-9A-Z]{5}$/.test(candidate.code)) {
      return candidate.code;
    }
    current = candidate.cause;
  }
  return null;
}

/**
 * `PUT /v1/social/follows/{membershipId}` (FOLLOW-01, FOLLOW-02, D-467): the caller follows the
 * member behind that membership. Idempotent: a repeat answers the same 200 and leaves one row.
 *
 * Order: (1) resolve the target in the lane, live members only; no row is the bare 404 with NO
 * details, the same answer for an unknown id, another tenant's, staff, blocked, invited and removed
 * (T-09-03: one body, no existence oracle). (2) Refuse the caller's own membership with the closed
 * code `self_follow`, BEFORE any write. (3) Insert with `on conflict (tenant_id, follower_user_id,
 * followee_user_id) do nothing`: the unique index is the arbiter, so ten parallel PUTs leave one row
 * and answer 200 (EP-34). The insert re-selects the target's liveness in the SAME statement and the
 * insert policy re-checks it, so a target blocked between (1) and (3) stores nothing (EP-35).
 * (4) Read the count back through the definer; `null` there means the target stopped being a live
 * member after all, which is the bare 404 again.
 */
export async function followMember(ctx: EmitCtx, membershipId: string): Promise<FollowResult> {
  try {
    const { result, followeeUserId, created } = await withTenantTx(ctx, async (tx) => {
      // D-724: a blocked pair (either direction) is the same miss as an unknown, staff or removed target. The
      // predicate is a plain `and` beside `LIVE_MEMBER`, so there is no new code and no oracle (T-11-03).
      const target = await tx.execute<{ user_id: string }>(sql`
        select m.user_id
          from memberships m
         where m.id = ${membershipId}::uuid and ${LIVE_MEMBER}
           and not app.members_blocked_between(m.user_id)
         limit 1`);
      const row = target[0];
      if (!row) throw new ApiError(404, 'NOT_FOUND');
      if (row.user_id === ctx.userId) {
        throw new ApiError(400, 'VALIDATION_FAILED', { follow: 'self_follow' });
      }

      const inserted = await tx.execute<{ id: string }>(sql`
        insert into social_follows (tenant_id, follower_user_id, followee_user_id)
        select app.tenant_id(), ${ctx.userId}::uuid, m.user_id
          from memberships m
         where m.id = ${membershipId}::uuid and ${LIVE_MEMBER}
           and not app.members_blocked_between(m.user_id)
        on conflict (tenant_id, follower_user_id, followee_user_id) do nothing
        returning id`);

      const counts = await countsOf(tx, membershipId);
      if (!counts) throw new ApiError(404, 'NOT_FOUND');
      return {
        result: { following: true, followerCount: counts.followers } satisfies FollowResult,
        followeeUserId: row.user_id,
        // `returning` answers a row ONLY when this call created the follow: a repeat PUT answers none.
        created: inserted.length > 0,
      };
    });
    // D-727: queued after the transaction resolved, and ONLY when a row was created, so a repeat PUT tells nobody.
    // Ids only; the fan-out reads the rest in the worker.
    if (created) {
      emit(ctx, 'social.followed', {
        tenantId: ctx.tenantId,
        followerUserId: ctx.userId,
        followeeUserId,
      });
    }
    log.info(
      {
        event: 'social.follow',
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        requestId: ctx.requestId,
        membershipId,
        followerCount: result.followerCount,
        created,
      },
      'member followed',
    );
    return result;
  } catch (error) {
    // The insert policy refused a statement the guard had let through: `social` was turned off, or
    // the role changed, between the guard and the write. That is D-483's answer, not a 500. (A block
    // between the lookup and the insert refuses with 42501 too: the lookup above is the answer a blocked
    // caller normally sees, and this is only the backstop of the policy, plan 07.)
    if (pgCode(error) === '42501') throw new ApiError(404, 'MODULE_DISABLED');
    throw error;
  }
}

/**
 * `DELETE /v1/social/follows/{membershipId}` (FOLLOW-01, EP-33): removes the CALLER'S OWN row toward
 * that member and answers `following: false` with the target's follower count. Never a 404 and never
 * a 409: a repeat, an unknown id and a target that was blocked or demoted since all answer 200,
 * because unfollowing is the caller's own row and must stay possible after the target stopped being
 * a live member (the lookup here carries NO liveness predicate, unlike the follow). The count is 0
 * when the target is no longer a live member (the definer answers null).
 */
export async function unfollowMember(ctx: Ctx, membershipId: string): Promise<FollowResult> {
  const result = await withTenantTx(ctx, async (tx) => {
    const target = await tx.execute<{ user_id: string }>(sql`
      select m.user_id from memberships m where m.id = ${membershipId}::uuid limit 1`);
    const row = target[0];
    if (!row) return { following: false, followerCount: 0 } satisfies FollowResult;

    await tx.execute(sql`
      delete from social_follows
       where tenant_id = app.tenant_id()
         and follower_user_id = ${ctx.userId}::uuid
         and followee_user_id = ${row.user_id}::uuid`);

    const counts = await countsOf(tx, membershipId);
    return { following: false, followerCount: counts?.followers ?? 0 } satisfies FollowResult;
  });
  log.info(
    {
      event: 'social.unfollow',
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      requestId: ctx.requestId,
      membershipId,
      followerCount: result.followerCount,
    },
    'member unfollowed',
  );
  return result;
}

type ListRow = {
  membership_id: string;
  display_name: string;
  bio: string | null;
  avatar_asset_id: string | null;
  viewer_follows: boolean;
  created_at: string;
  follow_id: string;
};

/**
 * Both private lists, ONE statement each (D-468, D-484). Which side of the edge is the caller:
 * `followers` reads the rows where the caller is the FOLLOWEE and shows the follower; `following`
 * reads the rows where the caller is the FOLLOWER and shows the followee. The caller's id comes from
 * the SESSION (`ctx.userId`), never from a parameter, and the `social_follows_select_own` policy
 * would hide any other row even if a bug passed another id.
 *
 * Liveness is a join, not a post-filter: the other party must be a live member (role `member`,
 * active, not blocked, not removed) IN the statement, so a page is never short because of a filter
 * applied after the limit (planning decision 4). The order is `(created_at desc, id desc)`, the
 * total order the two indexes are built on: two follows with the identical instant occupy two stable
 * adjacent slots a page boundary can neither duplicate nor skip (EP-38). Over-fetch by one decides
 * `nextCursor`, so the UI never offers a "Carregar mais" that returns nothing.
 */
async function listSide(
  ctx: Ctx,
  side: 'followers' | 'following',
  query: SocialListQuery,
): Promise<SocialListPage> {
  const limit = query.limit;
  const after = decodeCursor(query.cursor);
  const afterAt = after?.n ?? null;
  const afterId = after?.id ?? null;
  // followers: the caller is the followee and the OTHER party is the follower; following: the reverse.
  const mine = side === 'followers' ? sql`f.followee_user_id` : sql`f.follower_user_id`;
  const other = side === 'followers' ? sql`f.follower_user_id` : sql`f.followee_user_id`;

  const rows = await withTenantTx(ctx, (tx) =>
    tx.execute<ListRow>(sql`
      select m.id as membership_id,
             mp.display_name,
             mp.bio,
             mp.avatar_asset_id,
             exists (
               select 1 from social_follows mf
                where mf.tenant_id = f.tenant_id
                  and mf.follower_user_id = ${ctx.userId}::uuid
                  and mf.followee_user_id = ${other}
             ) as viewer_follows,
             to_char(f.created_at at time zone 'utc', ${ISO_MICROSECONDS}) as created_at,
             f.id as follow_id
        from social_follows f
        join memberships m on m.tenant_id = f.tenant_id and m.user_id = ${other}
        join member_profiles mp on mp.membership_id = m.id
       where ${mine} = ${ctx.userId}::uuid
         and ${LIVE_MEMBER}
         and (
           ${afterAt}::timestamptz is null
           or (f.created_at, f.id) < (${afterAt}::timestamptz, ${afterId}::uuid)
         )
       order by f.created_at desc, f.id desc
       limit ${limit + 1}`),
  );

  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor =
    rows.length > limit && last ? encodeCursor({ n: last.created_at, id: last.follow_id }) : null;

  log.info(
    {
      event: `social.list_${side}`,
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      requestId: ctx.requestId,
      limit,
      returned: page.length,
      hasNext: nextCursor !== null,
    },
    `${side} listed`,
  );

  return {
    items: page.map((row) => ({
      membershipId: row.membership_id,
      displayName: row.display_name,
      bio: row.bio,
      avatarAssetId: row.avatar_asset_id,
      viewerFollows: row.viewer_follows,
    })),
    nextCursor,
  };
}

/** `GET /v1/social/me/followers` (FOLLOW-03, D-468): the caller's own followers, newest first. */
export const listFollowers = (ctx: Ctx, query: SocialListQuery): Promise<SocialListPage> =>
  listSide(ctx, 'followers', query);

/** `GET /v1/social/me/following` (FOLLOW-03, D-468): who the caller follows, newest first. */
export const listFollowing = (ctx: Ctx, query: SocialListQuery): Promise<SocialListPage> =>
  listSide(ctx, 'following', query);

/**
 * `POST /v1/social/follows/state`: one item per input id, in INPUT order, with `following` read from
 * the caller's OWN rows. An id that is unknown, staff, blocked, removed or of another tenant resolves
 * to no live member and answers `following: false`, the same value an honest "not followed" gives,
 * so the answer carries no existence signal (T-09-03). Duplicate ids answer twice.
 */
export async function followState(ctx: Ctx, membershipIds: string[]): Promise<FollowState> {
  // The ids are Zod-validated uuids; they travel as ONE text parameter cast to `uuid[]` (the
  // communities `unnest` precedent), never spliced into the statement.
  const asked = `{${membershipIds.join(',')}}`;
  const rows = await withTenantTx(ctx, (tx) =>
    tx.execute<{
      membership_id: string;
      following: boolean;
      can_interact: boolean;
      blocked_by_viewer: boolean;
    }>(sql`
      select o.id as membership_id,
             (f.id is not null) as following,
             coalesce(
               m.id is not null
                 and m.user_id <> ${ctx.userId}::uuid
                 and not app.members_blocked_between(m.user_id),
               false) as can_interact,
             coalesce(m.id is not null and app.is_blocked_by_viewer(m.user_id), false)
               as blocked_by_viewer
        from unnest(${asked}::uuid[]) with ordinality as o(id, ord)
        left join memberships m on m.id = o.id and ${LIVE_MEMBER}
        left join social_follows f
               on f.tenant_id = m.tenant_id
              and f.follower_user_id = ${ctx.userId}::uuid
              and f.followee_user_id = m.user_id
       order by o.ord`),
  );
  log.info(
    {
      event: 'social.follow_state',
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      requestId: ctx.requestId,
      asked: membershipIds.length,
      following: rows.filter((row) => row.following).length,
    },
    'follow state read',
  );
  return {
    items: rows.map((row) => ({
      membershipId: row.membership_id,
      following: row.following,
      canFollow: row.can_interact,
      canMessage: row.can_interact,
      blockedByViewer: row.blocked_by_viewer,
    })),
  };
}

/**
 * `GET /v1/social/members/{membershipId}` (FOLLOW-04, D-468): the two public counts of one member and
 * whether the caller follows them. The counts come from `app.social_counts` (two integers, never a
 * row). The caller's OWN id answers `self: true` with `viewerFollows: false`. A target that is not a
 * live member (staff, blocked, invited, removed, unknown, another tenant's) is the bare 404, so the
 * route is no more an existence oracle than the follow.
 */
export async function getMemberSocial(
  ctx: Ctx,
  membershipId: string,
): Promise<MemberSocialProfile> {
  const result = await withTenantTx(ctx, async (tx) => {
    const target = await tx.execute<{ user_id: string }>(sql`
      select m.user_id from memberships m
       where m.id = ${membershipId}::uuid and ${LIVE_MEMBER}
       limit 1`);
    const row = target[0];
    if (!row) throw new ApiError(404, 'NOT_FOUND');
    const counts = await countsOf(tx, membershipId);
    if (!counts) throw new ApiError(404, 'NOT_FOUND');
    const self = row.user_id === ctx.userId;
    let viewerFollows = false;
    let facts: Facts = NO_FACTS;
    if (!self) {
      const mine = await tx.execute<{
        following: boolean;
        blocked_between: boolean;
        blocked_by_viewer: boolean;
      }>(sql`
        select exists (
                 select 1 from social_follows f
                  where f.tenant_id = app.tenant_id()
                    and f.follower_user_id = ${ctx.userId}::uuid
                    and f.followee_user_id = ${row.user_id}::uuid) as following,
               app.members_blocked_between(${row.user_id}::uuid) as blocked_between,
               app.is_blocked_by_viewer(${row.user_id}::uuid) as blocked_by_viewer`);
      viewerFollows = mine[0]?.following ?? false;
      // D-722: the target is a live member (the lookup above) and not the caller, so the only thing left to
      // refuse is a block in either direction. The blocked member reads the all-false words of a pair that cannot
      // interact; only the blocker reads `blockedByViewer`.
      const open = mine[0]?.blocked_between === false;
      facts = {
        canFollow: open,
        canMessage: open,
        blockedByViewer: mine[0]?.blocked_by_viewer === true,
      };
    }
    return {
      membershipId,
      followerCount: counts.followers,
      followingCount: counts.following,
      viewerFollows,
      self,
      ...facts,
    } satisfies MemberSocialProfile;
  });
  log.info(
    {
      event: 'social.member_read',
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      requestId: ctx.requestId,
      membershipId,
      self: result.self,
      viewerFollows: result.viewerFollows,
      followerCount: result.followerCount,
      followingCount: result.followingCount,
    },
    'member social profile read',
  );
  return result;
}

/* ── The Explorar banner (12.9-03: BANNER-05..10, D-946, D-951, D-953, D-954, D-958, D-959) ─────────────── */

/** The columns of the tenant's ONE banner row, as the service reads them (the id as text, `uuid` is not a JS type). */
type BannerRow = {
  enabled: boolean;
  image_asset_id: string | null;
  text: string | null;
  action_label: string | null;
  destination_kind: 'page' | 'link' | null;
  page_key: string | null;
  link_url: string | null;
};

/** The six saved parts, in the body's names: what the completeness predicate and the view read. */
type BannerContent = {
  imageAssetId: string | null;
  text: string | null;
  label: string | null;
  destinationKind: 'page' | 'link' | null;
  pageKey: string | null;
  linkUrl: string | null;
};

const BANNER_COLUMNS = sql`enabled, image_asset_id::text as image_asset_id, text, action_label,
  destination_kind, page_key, link_url`;

const BANNER_PAGE_KEY_SET: ReadonlySet<string> = new Set(EXPLORAR_BANNER_PAGE_KEYS);

const bannerRefusal = (word: SocialBannerIssue): ApiError =>
  new ApiError(400, 'VALIDATION_FAILED', { banner: word });

function contentOf(row: BannerRow): BannerContent {
  return {
    imageAssetId: row.image_asset_id,
    text: row.text,
    label: row.action_label,
    destinationKind: row.destination_kind,
    pageKey: row.page_key,
    linkUrl: row.link_url,
  };
}

/**
 * THE completeness predicate, shared by a save into a banner that is ON and by the switch-on, so the two cannot
 * drift (D-946, D-958): the FIRST failing part in the order image, text, label, destination, as a word of the closed
 * vocabulary, or `null` when every part is present and valid. A destination kind of `null` is `incomplete`, a chosen
 * kind with no value is `page_required` or `link_required`; only the CHOSEN kind's value is looked at (the other one
 * is dropped on write).
 */
function missingBannerPart(content: BannerContent): SocialBannerIssue | null {
  if (!content.imageAssetId) return 'image_required';
  if (!content.text) return 'text_required';
  if (!content.label) return 'label_required';
  if (content.destinationKind === 'page') {
    if (!content.pageKey) return 'page_required';
    return BANNER_PAGE_KEY_SET.has(content.pageKey) ? null : 'page_invalid';
  }
  if (content.destinationKind === 'link') {
    if (!content.linkUrl) return 'link_required';
    return isCheckoutLink(content.linkUrl) ? null : 'link_invalid';
  }
  return 'incomplete';
}

/**
 * The admin answer (the shape of `explorarBannerAdminAnswerSchema`), built from the row and the module set read BEFORE
 * the transaction. `pages` is the closed list with `available` from the module set; `showing` is true only while the
 * banner is ON, complete and (a link, or a page whose module is effective); `reason` is `page_off` only while it is ON,
 * complete, a page destination and that module is off (D-954). A tenant with no row reads the empty OFF view. Nothing
 * here carries a count, a timestamp or an editor (D-960, D-962).
 */
export function toExplorarBannerAdminView(
  row: BannerRow | null,
  enabledKeys: ReadonlySet<string>,
): ExplorarBannerAdminAnswer {
  const content: BannerContent = row
    ? contentOf(row)
    : {
        imageAssetId: null,
        text: null,
        label: null,
        destinationKind: null,
        pageKey: null,
        linkUrl: null,
      };
  const enabled = row?.enabled ?? false;
  const complete = missingBannerPart(content) === null;
  const page =
    content.destinationKind === 'page'
      ? EXPLORAR_BANNER_PAGES.find((candidate) => candidate.key === content.pageKey)
      : undefined;
  const pageOn = page ? enabledKeys.has(page.module) : false;
  const showing = enabled && complete && (content.destinationKind === 'link' || pageOn);
  return {
    enabled,
    showing,
    reason:
      enabled && complete && content.destinationKind === 'page' && !pageOn ? 'page_off' : null,
    pages: EXPLORAR_BANNER_PAGES.map((candidate) => ({
      key: candidate.key,
      available: enabledKeys.has(candidate.module),
    })),
    content,
  };
}

/**
 * The member answer's banner (12.9-04: D-947, D-952, D-953, D-954; the shape of `explorarBannerMemberAnswerSchema`), built
 * from the row and the module set read BEFORE the transaction: the whole banner or `null`, never a part of one. A banner
 * is answered only when, in this order, the row is ON, the four parts are present and valid (the SAME predicate the save
 * and the switch use, which re-checks the link with `isCheckoutLink` and the page key against the closed list: a row
 * written outside the API must not reach a member unvalidated) and, for a page, that page's module is effective for the
 * tenant right now. Any failure is the same `null`, so a member learns neither the module state nor that a banner is
 * stored behind a page that is off (T-12.9-46).
 *
 * The page's path is the closed list's (never the row's) and is internal; a link is the stored https address and is
 * external. The answer carries no page key, no stored kind, no `enabled` and no timestamp (D-961).
 */
export function toMemberExplorarBanner(
  row: BannerRow | null,
  enabledKeys: ReadonlySet<string>,
): ExplorarBannerMemberAnswer['banner'] {
  if (!row?.enabled) return null;
  const content = contentOf(row);
  if (missingBannerPart(content) !== null) return null;
  const { imageAssetId, text, label } = content;
  if (!imageAssetId || !text || !label) return null;
  if (content.destinationKind === 'link' && content.linkUrl) {
    return { imageAssetId, text, label, href: content.linkUrl, external: true };
  }
  const page = EXPLORAR_BANNER_PAGES.find((candidate) => candidate.key === content.pageKey);
  if (content.destinationKind !== 'page' || !page || !enabledKeys.has(page.module)) return null;
  return { imageAssetId, text, label, href: page.href, external: false };
}

/**
 * `GET /v1/social/explorar-banner` (BANNER-13..17, D-946, D-947): the module set is read FIRST, before the transaction
 * opens (the flags cache opens its own lane on a miss, and the pool is small), then ONE tenant-lane transaction runs ONE
 * statement on `social_explorar_banner`: the six columns of the tenant's own row where it is ON, no join (a removed image
 * falls back to the brand area on the web, D-963) and no feed table, so the Explorar load pays one statement for the
 * banner and the feed's own budget and cursor are untouched. Nothing is written and nothing is cached here: the answer is
 * built from the current row on every call (D-958).
 */
export async function getExplorarBannerForMember(
  ctx: Ctx,
): Promise<ExplorarBannerMemberAnswer['banner']> {
  const enabledKeys = await moduleFlags.enabledKeys(ctx);
  const rows = await withTenantTx(ctx, async (tx) =>
    tx.execute<BannerRow>(sql`
      select ${BANNER_COLUMNS}
        from social_explorar_banner
       where tenant_id = ${ctx.tenantId}::uuid
         and enabled`),
  );
  return toMemberExplorarBanner(rows[0] ?? null, enabledKeys);
}

/**
 * `GET /v1/social/admin/explorar-banner` (BANNER-12, D-956): the admin view of the tenant's banner, for a tenant with no
 * row too (the empty OFF view and the full page list). The module set is read first, then ONE statement without a lock
 * and without an insert: reading never creates the shell row (that is the write's job, `lockBanner`).
 */
export async function getExplorarBannerAdminView(ctx: Ctx): Promise<ExplorarBannerAdminAnswer> {
  const enabledKeys = await moduleFlags.enabledKeys(ctx);
  const rows = await withTenantTx(ctx, async (tx) =>
    tx.execute<BannerRow>(sql`
      select ${BANNER_COLUMNS}
        from social_explorar_banner
       where tenant_id = ${ctx.tenantId}::uuid`),
  );
  return toExplorarBannerAdminView(rows[0] ?? null, enabledKeys);
}

/**
 * Makes sure the tenant's ONE banner row exists (a shell of nulls, `enabled` false) and takes its row lock, held to the
 * end of the transaction, then returns the row as it is NOW. Two saves, or a save and a switch, serialise here, so the
 * stored row is always exactly one whole body and the two first writes of a tenant with no row leave one row (the
 * `lockFront` precedent). Written in the tenant lane under the `admin_tenant` policies; a refusal later in the same
 * transaction rolls the shell back with everything else.
 */
async function lockBanner(tx: Tx, ctx: Ctx): Promise<BannerRow> {
  await tx.execute(sql`
    insert into social_explorar_banner (tenant_id) values (${ctx.tenantId}::uuid)
    on conflict (tenant_id) do nothing`);
  const rows = await tx.execute<BannerRow>(sql`
    select ${BANNER_COLUMNS}
      from social_explorar_banner
     where tenant_id = ${ctx.tenantId}::uuid
       for update`);
  const row = rows[0];
  if (!row) throw new ApiError(404, 'MODULE_DISABLED');
  return row;
}

type CoverAssetRow = { kind: string; purpose: string; status: string };

/**
 * The banner image, resolved INSIDE the writing transaction (the store product-image rule): no row of THIS tenant
 * (unknown, another tenant's, removed) is ONE bare 404 with no code and no details, so the three cannot be told apart
 * (T-12.9-12); a row of this tenant that is not a ready `cover` image (wrong purpose, wrong kind, still processing) is
 * `image_invalid`. The file never passes through the API: only its row is read (D-959).
 */
async function resolveBannerImage(tx: Tx, ctx: Ctx, imageAssetId: string): Promise<void> {
  const rows = await tx.execute<CoverAssetRow>(sql`
    select kind, purpose, status
      from media_assets
     where id = ${imageAssetId}::uuid
       and tenant_id = ${ctx.tenantId}::uuid
       and deleted_at is null
     limit 1`);
  const asset = rows[0];
  if (!asset) throw new ApiError(404, 'NOT_FOUND');
  if (!(asset.purpose === 'cover' && asset.kind === 'image' && asset.status === 'ready')) {
    throw bannerRefusal('image_invalid');
  }
}

const DATABASE_ONLY_SPACES = /[\u0085\u180e]/gu;

/** A text or label: normalised to one paragraph, the empty result is `null`, over the cap in code points is refused. */
function cappedBannerField(
  value: string | null,
  max: number,
  tooLong: 'text_too_long' | 'label_too_long',
): string | null {
  if (value === null) return null;
  // U+0085 (NEL) and U+180E are `[[:space:]]` to Postgres but not `\s` to JavaScript, so the shared normaliser leaves a
  // lone NEL as a "non-blank" value that the table's own blank-text CHECK then refuses with SQLSTATE 23514 (a 500).
  // Folding them here first makes "blank" mean the same thing on both sides (found by the storability matrix, 12.9-03).
  const normalised = normalizeBannerText(value.replace(DATABASE_ONLY_SPACES, ' '));
  if ([...normalised].length > max) throw bannerRefusal(tooLong);
  return normalised === '' ? null : normalised;
}

/**
 * `PUT /v1/social/admin/explorar-banner` (BANNER-05..09, D-946, D-951, D-953, D-954, D-959): saves the WHOLE content on
 * the tenant's one row and answers the admin view. Idempotent. The module set is read FIRST, before the transaction
 * opens (the pool is small and the flags cache opens its own lane on a miss), so inside it there are the lock
 * statements, at most one `media_assets` read and one update.
 *
 * The row that gets written always satisfies the table's CHECKs, so a save into an OFF banner can never reach SQLSTATE
 * 23514. The STORED SHAPE of a destination, stated once: the value of the unchosen kind is dropped, a null kind drops
 * both values, and a chosen kind whose own value is empty (a `page` with no key, a `link` with no address) is stored as
 * `destination_kind` null with `page_key` and `link_url` both null. Into a banner that is ON the same body is refused
 * before any write with the first failing word in the order image, text, label, destination.
 *
 * Order inside the lock: the image (bare 404 or `image_invalid`, only when the id differs from the stored one), then the
 * ON-state completeness, then the page's availability (`page_unavailable`, only for a key that is NEW or CHANGED against
 * the stored row, so the admin can still edit the text of a banner whose page was turned off). `enabled` is never
 * touched here.
 */
export async function saveExplorarBanner(
  ctx: Ctx,
  body: ExplorarBannerSaveBody,
): Promise<ExplorarBannerAdminAnswer> {
  // The schema already normalised and capped these; the service repeats it so the invariant holds for any caller.
  const text = cappedBannerField(body.text, EXPLORAR_BANNER_TEXT_MAX, 'text_too_long');
  const label = cappedBannerField(body.label, EXPLORAR_BANNER_LABEL_MAX, 'label_too_long');
  const linkUrl = body.linkUrl === null ? null : body.linkUrl.trim() || null;
  if (linkUrl !== null && !isCheckoutLink(linkUrl)) throw bannerRefusal('link_invalid');
  if (body.pageKey !== null && !BANNER_PAGE_KEY_SET.has(body.pageKey)) {
    throw bannerRefusal('page_invalid');
  }
  const enabledKeys = await moduleFlags.enabledKeys(ctx);

  const row = await withTenantTx(ctx, async (tx) => {
    const stored = await lockBanner(tx, ctx);
    if (body.imageAssetId !== null && body.imageAssetId !== stored.image_asset_id) {
      await resolveBannerImage(tx, ctx, body.imageAssetId);
    }
    if (stored.enabled) {
      const missing = missingBannerPart({
        imageAssetId: body.imageAssetId,
        text,
        label,
        destinationKind: body.destinationKind,
        pageKey: body.pageKey,
        linkUrl,
      });
      if (missing) throw bannerRefusal(missing);
    }
    // The stored shape of the destination (see above): never a row the destination CHECK refuses.
    const destination =
      body.destinationKind === 'page' && body.pageKey !== null
        ? { kind: 'page' as const, pageKey: body.pageKey, linkUrl: null }
        : body.destinationKind === 'link' && linkUrl !== null
          ? { kind: 'link' as const, pageKey: null, linkUrl }
          : { kind: null, pageKey: null, linkUrl: null };
    if (destination.kind === 'page') {
      const isNew = stored.destination_kind !== 'page' || stored.page_key !== destination.pageKey;
      const page = EXPLORAR_BANNER_PAGES.find((candidate) => candidate.key === destination.pageKey);
      if (isNew && !(page && enabledKeys.has(page.module))) throw bannerRefusal('page_unavailable');
    }
    const updated = await tx.execute<BannerRow>(sql`
      update social_explorar_banner
         set image_asset_id = ${body.imageAssetId}::uuid,
             text = ${text},
             action_label = ${label},
             destination_kind = ${destination.kind},
             page_key = ${destination.pageKey},
             link_url = ${destination.linkUrl},
             updated_at = now()
       where tenant_id = ${ctx.tenantId}::uuid
   returning ${BANNER_COLUMNS}`);
    const result = updated[0];
    if (!result) throw new ApiError(404, 'MODULE_DISABLED');
    return result;
  });
  log.info(
    {
      event: 'social.explorar_banner.save',
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      requestId: ctx.requestId,
      enabled: row.enabled,
    },
    'explorar banner saved',
  );
  return toExplorarBannerAdminView(row, enabledKeys);
}

/**
 * `PUT /v1/social/admin/explorar-banner/enabled` (BANNER-10, D-946, D-954, D-958): the switch. Turning ON needs the four
 * saved parts present and valid by the SAME predicate a save into an ON banner uses; otherwise the single word
 * `incomplete` and nothing changes, whichever part is missing (a tenant with no row included). Turning OFF always
 * works and keeps every saved part. Both take effect at once and are idempotent. Turning on a banner whose page is off
 * is accepted: it is on but not showing, and the view says so. Only `enabled` and `updated_at` are written.
 */
export async function setExplorarBannerEnabled(
  ctx: Ctx,
  enabled: boolean,
): Promise<ExplorarBannerAdminAnswer> {
  const enabledKeys = await moduleFlags.enabledKeys(ctx);
  const row = await withTenantTx(ctx, async (tx) => {
    const stored = await lockBanner(tx, ctx);
    if (enabled && missingBannerPart(contentOf(stored)) !== null) throw bannerRefusal('incomplete');
    if (stored.enabled === enabled) return stored;
    const updated = await tx.execute<BannerRow>(sql`
      update social_explorar_banner
         set enabled = ${enabled}, updated_at = now()
       where tenant_id = ${ctx.tenantId}::uuid
   returning ${BANNER_COLUMNS}`);
    const result = updated[0];
    if (!result) throw new ApiError(404, 'MODULE_DISABLED');
    return result;
  });
  log.info(
    {
      event: 'social.explorar_banner.switch',
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      requestId: ctx.requestId,
      enabled,
    },
    'explorar banner switched',
  );
  return toExplorarBannerAdminView(row, enabledKeys);
}
