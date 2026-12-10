import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { KERNEL_PERMISSIONS } from '@rede-social/contracts/moderation';
import type { AppEnv } from '@rede-social/core/server/auth/context';
import { requireAuth } from '@rede-social/core/server/auth/require-auth';
import { ApiError } from '@rede-social/core/server/http/api-error';
import { requireModule } from '@rede-social/core/server/modules/require-module';
import { requirePermission } from '@rede-social/core/server/rbac/permissions';
import {
  explorarBannerAdminAnswerSchema,
  explorarBannerMemberAnswerSchema,
  explorarBannerSaveBodySchema,
  explorarBannerSwitchBodySchema,
  followResultSchema,
  followStateBodySchema,
  followStateSchema,
  memberSocialProfileSchema,
  SOCIAL_BANNER_ISSUE_SET,
  SOCIAL_FOLLOW_ISSUE_SET,
  SOCIAL_PERMISSIONS,
  socialListPageSchema,
  socialListQuerySchema,
} from '../contracts/index';
import {
  followMember,
  followState,
  getExplorarBannerAdminView,
  getExplorarBannerForMember,
  getMemberSocial,
  listFollowers,
  listFollowing,
  saveExplorarBanner,
  setExplorarBannerEnabled,
  unfollowMember,
} from './service';

/**
 * The module owns its guard chain: the mount in `apps/api/src/app.ts` is a plain
 * `.route('/v1/social', socialRoutes)` and cannot forget a guard, because they live here.
 *
 * Order is the ROLE-06 order: `requireAuth` (401) -> `requireModule('feed')` and
 * `requireModule('social')` (404 `MODULE_DISABLED`, a missing row included) ->
 * `requirePermission('social.participate')` per route (403, composed for the role `member` ONLY by
 * construction, see `SOCIAL_PERMISSIONS`). BOTH module guards are chained because `requires: ['feed']`
 * is enforced by the permission composition and the bootstrap, NOT by `requireModule`, which asks
 * the flags cache for exactly one key (RESEARCH Pattern 1, Pitfall 12, T-09-02): with only the
 * `social` guard, a tenant with `feed` off and `social` on would still answer these routes.
 *
 * A Zod issue whose `message` is a closed follow code is lifted to `details.follow`, one that is a word of the
 * Explorar banner vocabulary (12.9-03) to `details.banner`; anything else is the generic `details.issues` list (the
 * store and events `defaultHook` precedent). The two vocabularies share no word, so the order of the two checks only
 * decides which one wins when a body trips both.
 */
const social = new OpenAPIHono<AppEnv>({
  defaultHook: (result) => {
    if (!result.success) {
      const issue = result.error.issues
        .map((candidate) => candidate.message)
        .find((message) => SOCIAL_FOLLOW_ISSUE_SET.has(message));
      if (issue) throw new ApiError(400, 'VALIDATION_FAILED', { follow: issue });
      const banner = result.error.issues
        .map((candidate) => candidate.message)
        .find((message) => SOCIAL_BANNER_ISSUE_SET.has(message));
      if (banner) throw new ApiError(400, 'VALIDATION_FAILED', { banner });
      throw new ApiError(400, 'VALIDATION_FAILED', {
        issues: result.error.issues.map((candidate) => ({
          path: candidate.path.map(String).join('.'),
          message: candidate.message,
        })),
      });
    }
  },
});

// 12.9-04 (D-958, BANNER-18): the four banner routes are never cached, and that includes the answers a guard or the
// validator throws (401, 403, 404, 400): the header is set BEFORE the guard chain below runs, and the error envelope
// of `app.onError` keeps it. A stale or shared answer of the banner, an error included, must never be replayed.
social.use('/explorar-banner', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  await next();
});
social.use('/admin/explorar-banner/*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  await next();
});

social.use('*', requireAuth, requireModule('feed'), requireModule('social'));

const membershipParamSchema = z.object({ membershipId: z.uuid() });

const FOLLOW_ERRORS = {
  400: {
    description:
      '`VALIDATION_FAILED`: the id is not a uuid, or (PUT) it is the caller’s own membership (`details.follow = "self_follow"`, D-467)',
  },
  403: {
    description:
      '`FORBIDDEN`: the caller is not a `member` (`admin_tenant` and `support_tenant` are outside the graph, D-467). Answered before the target is looked up',
  },
  404: {
    description:
      '`MODULE_DISABLED` when `social` or `feed` is off for this tenant (D-483). Otherwise the target is unknown, another tenant’s, staff, blocked, invited or removed: ONE bare code with no details (D-23, T-09-03)',
  },
} as const;

const followRoute = createRoute({
  method: 'put',
  path: '/follows/{membershipId}',
  middleware: [requirePermission('social.participate')] as const,
  request: { params: membershipParamSchema },
  responses: {
    200: {
      description:
        'The caller now follows that member. Idempotent: a repeat answers the same 200 and leaves one row. `followerCount` is the target’s live follower count (blocked and removed followers are not counted, D-484)',
      content: { 'application/json': { schema: followResultSchema } },
    },
    ...FOLLOW_ERRORS,
  },
});

const unfollowRoute = createRoute({
  method: 'delete',
  path: '/follows/{membershipId}',
  middleware: [requirePermission('social.participate')] as const,
  request: { params: membershipParamSchema },
  responses: {
    200: {
      description:
        'The caller’s own follow row toward that member is gone. NEVER 404 or 409: a repeat, an unknown id, and a target that was blocked or demoted since all answer 200 `following: false` (the row is the caller’s own and must stay removable). `followerCount` is the target’s live count, 0 when the target is no longer a live member',
      content: { 'application/json': { schema: followResultSchema } },
    },
    ...FOLLOW_ERRORS,
  },
});

const READ_ERRORS = {
  403: FOLLOW_ERRORS[403],
  404: FOLLOW_ERRORS[404],
} as const;

const followersRoute = createRoute({
  method: 'get',
  path: '/me/followers',
  middleware: [requirePermission('social.participate')] as const,
  request: { query: socialListQuerySchema },
  responses: {
    200: {
      description:
        'The CALLER’S OWN followers, newest follow first on `(created_at desc, id desc)` (a total order: ties occupy stable adjacent slots). One keyset page of 25 (`limit` 1..50). Blocked and removed people are absent (D-484). `viewerFollows` says whether the caller follows that person back. An empty list is 200 `{ items: [], nextCursor: null }`, never 404. THERE IS DELIBERATELY NO ROUTE THAT TAKES A MEMBER ID FOR A LIST (D-468): counts are public, lists are private, and the user comes from the session',
      content: { 'application/json': { schema: socialListPageSchema } },
    },
    400: {
      description:
        '`VALIDATION_FAILED`: a `limit` outside 1..50 or an unknown query key. A tampered `cursor` is NOT an error: it answers the first page',
    },
    ...READ_ERRORS,
  },
});

const followingRoute = createRoute({
  method: 'get',
  path: '/me/following',
  middleware: [requirePermission('social.participate')] as const,
  request: { query: socialListQuerySchema },
  responses: {
    200: {
      description:
        'The people the CALLER follows, newest follow first, same shape, paging and privacy as `/me/followers` (`viewerFollows` is always true). The owner unfollows from here (D-468). Blocked and removed people are absent while they are, and return when restored (D-484)',
      content: { 'application/json': { schema: socialListPageSchema } },
    },
    400: {
      description:
        '`VALIDATION_FAILED`: a `limit` outside 1..50 or an unknown query key. A tampered `cursor` is NOT an error: it answers the first page',
    },
    ...READ_ERRORS,
  },
});

const stateRoute = createRoute({
  method: 'post',
  path: '/follows/state',
  middleware: [requirePermission('social.participate')] as const,
  request: {
    body: { content: { 'application/json': { schema: followStateBodySchema } }, required: true },
  },
  responses: {
    200: {
      description:
        'One item per input id, in INPUT order, with `following` from the CALLER’S OWN rows. An id that is unknown, staff, blocked, removed or of another tenant answers `following: false` (no existence signal)',
      content: { 'application/json': { schema: followStateSchema } },
    },
    400: {
      description: '`VALIDATION_FAILED`: 0 or more than 50 ids, a non-uuid, or an unknown key',
    },
    ...READ_ERRORS,
  },
});

const memberRoute = createRoute({
  method: 'get',
  path: '/members/{membershipId}',
  middleware: [requirePermission('social.participate')] as const,
  request: { params: membershipParamSchema },
  responses: {
    200: {
      description:
        'The social variant of one member’s profile: the public follower and following counts, whether the caller follows them (`viewerFollows`) and `self` (the caller’s own id; then `viewerFollows` is false). The base profile read (`GET /v1/members/{id}`) is untouched and stays D-45',
      content: { 'application/json': { schema: memberSocialProfileSchema } },
    },
    400: { description: '`VALIDATION_FAILED`: the id is not a uuid' },
    ...READ_ERRORS,
  },
});

const BANNER_ERRORS = {
  403: {
    description:
      '`FORBIDDEN`: the caller does not hold `social.banner.manage` (composed for `admin_tenant` only: a member or `support_tenant` is refused), or `TENANT_HOST_MISMATCH` for a session of another tenant on this host',
  },
  404: {
    description:
      '`MODULE_DISABLED` when `social` or `feed` is off for this tenant (D-947). On the save also the bare `NOT_FOUND` with no details for an image id that is unknown, another tenant’s or removed (one body for all three, T-12.9-12)',
  },
} as const;

const getExplorarBannerRoute = createRoute({
  method: 'get',
  path: '/explorar-banner',
  // The rule the web's `showsInicioTabs` applies to the Explorar tab: a member, a moderator and the tenant admin read it
  // (the admin in their own Explorar); `support_tenant` holds neither permission and is refused.
  middleware: [
    requirePermission(SOCIAL_PERMISSIONS.participate, KERNEL_PERMISSIONS.moderationManage),
  ] as const,
  responses: {
    200: {
      description:
        'The Explorar banner as the card draws it: `{ banner: null }` when there is nothing to show, otherwise `{ banner: { imageAssetId, text, label, href, external } }` and nothing else, whole or nothing, never a part of one. For an app page `href` is the closed list’s path (`cursos` is `/area-membros`) and `external` is false; for a link `href` is the stored https address and `external` is true. NOTHING TO SHOW IS A 200 with `banner: null` (404 means `MODULE_DISABLED` here): no row, a banner that is off, an incomplete or invalid one, and a banner whose page’s module is off for the tenant right now (it returns on its own when the module returns, the stored row untouched). The answer never carries the page key, the stored kind, `enabled`, a count or a timestamp. One statement on the banner table, no feed table, no cache: `Cache-Control: no-store`.',
      content: { 'application/json': { schema: explorarBannerMemberAnswerSchema } },
    },
    403: {
      description:
        '`FORBIDDEN`: the caller holds neither `social.participate` nor `moderation.manage` (`support_tenant`), or `TENANT_HOST_MISMATCH` for a session of another tenant on this host',
    },
    404: {
      description:
        '`MODULE_DISABLED` when `social` or `feed` is off for this tenant (D-947). The same 404 whichever of the two is off',
    },
  },
});

const getExplorarBannerAdminRoute = createRoute({
  method: 'get',
  path: '/admin/explorar-banner',
  middleware: [requirePermission(SOCIAL_PERMISSIONS.bannerManage)] as const,
  responses: {
    200: {
      description:
        'The admin view of the tenant’s banner: the saved content, `enabled`, `showing` (true only while it is on, complete and, for a page, that page’s module is effective), `reason` (`page_off` while it is on and complete but its page’s module is off, else null) and `pages`, the closed list in list order with `available` from the tenant’s modules. A tenant with no saved banner reads the empty view (content all null, `enabled` false, `showing` false). Reading never creates a row. No timestamp, count or editor. `Cache-Control: no-store`.',
      content: { 'application/json': { schema: explorarBannerAdminAnswerSchema } },
    },
    403: BANNER_ERRORS[403],
    404: {
      description: '`MODULE_DISABLED` when `social` or `feed` is off for this tenant (D-947)',
    },
  },
});

const putExplorarBannerRoute = createRoute({
  method: 'put',
  path: '/admin/explorar-banner',
  // The literal permission is greppable here: what guards the banner's writes is `social.banner.manage`.
  middleware: [requirePermission(SOCIAL_PERMISSIONS.bannerManage)] as const,
  request: {
    body: {
      content: { 'application/json': { schema: explorarBannerSaveBodySchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description:
        'The banner after the save (`enabled`, `showing`, `reason`, `pages`, `content`). The body is the WHOLE content, never a patch; the same body twice leaves one row and the same answer. A text or label is normalised to one paragraph first and an empty one is stored as null. `enabled` is untouched. A partly filled draft is stored while the banner is off; a chosen destination kind with no value is stored as no kind (`content.destinationKind` null). The answer carries no timestamp, count or editor.',
      content: { 'application/json': { schema: explorarBannerAdminAnswerSchema } },
    },
    400: {
      description:
        '`VALIDATION_FAILED` with `details.banner`: `text_too_long`, `label_too_long`, `link_invalid`, `page_invalid`, `image_invalid` (an asset of this tenant that is not a ready cover image) or `page_unavailable` (a newly chosen page whose module is off); while the banner is ON also the first missing part in the order image, text, label, destination (`image_required`, `text_required`, `label_required`, `incomplete`, `page_required`, `link_required`). Nothing is written.',
    },
    ...BANNER_ERRORS,
  },
});

const putExplorarBannerEnabledRoute = createRoute({
  method: 'put',
  path: '/admin/explorar-banner/enabled',
  middleware: [requirePermission(SOCIAL_PERMISSIONS.bannerManage)] as const,
  request: {
    body: {
      content: { 'application/json': { schema: explorarBannerSwitchBodySchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description:
        'The banner after the switch, taking effect at once with no draft step. `{ enabled: false }` always works and keeps every saved part; `{ enabled: true }` works only while the four saved parts are present and valid. Both are idempotent: a repeat answers the same 200. Turning on a banner whose page is off is accepted (it is on but not showing: `showing` false, `reason` `page_off`, D-954).',
      content: { 'application/json': { schema: explorarBannerAdminAnswerSchema } },
    },
    400: {
      description:
        '`VALIDATION_FAILED` with `details.banner = incomplete` when `enabled: true` is asked while any part is missing or invalid, whichever it is (a tenant with no saved banner included). Nothing changes. A body that is not exactly `{ enabled: boolean }` is a generic `details.issues` list.',
    },
    ...BANNER_ERRORS,
  },
});

export const socialRoutes = social
  .openapi(followRoute, async (c) => {
    const result = await followMember(c.get('ctx'), c.req.valid('param').membershipId);
    c.header('Cache-Control', 'no-store');
    return c.json(result, 200);
  })
  .openapi(unfollowRoute, async (c) => {
    const result = await unfollowMember(c.get('ctx'), c.req.valid('param').membershipId);
    c.header('Cache-Control', 'no-store');
    return c.json(result, 200);
  })
  .openapi(followersRoute, async (c) => {
    const page = await listFollowers(c.get('ctx'), c.req.valid('query'));
    c.header('Cache-Control', 'no-store');
    return c.json(page, 200);
  })
  .openapi(followingRoute, async (c) => {
    const page = await listFollowing(c.get('ctx'), c.req.valid('query'));
    c.header('Cache-Control', 'no-store');
    return c.json(page, 200);
  })
  .openapi(stateRoute, async (c) => {
    const state = await followState(c.get('ctx'), c.req.valid('json').membershipIds);
    c.header('Cache-Control', 'no-store');
    return c.json(state, 200);
  })
  .openapi(memberRoute, async (c) => {
    const profile = await getMemberSocial(c.get('ctx'), c.req.valid('param').membershipId);
    c.header('Cache-Control', 'no-store');
    return c.json(profile, 200);
  })
  .openapi(getExplorarBannerRoute, async (c) => {
    const banner = await getExplorarBannerForMember(c.get('ctx'));
    c.header('Cache-Control', 'no-store');
    return c.json({ banner }, 200);
  })
  .openapi(getExplorarBannerAdminRoute, async (c) => {
    const view = await getExplorarBannerAdminView(c.get('ctx'));
    c.header('Cache-Control', 'no-store');
    return c.json(view, 200);
  })
  .openapi(putExplorarBannerRoute, async (c) => {
    const view = await saveExplorarBanner(c.get('ctx'), c.req.valid('json'));
    c.header('Cache-Control', 'no-store');
    return c.json(view, 200);
  })
  .openapi(putExplorarBannerEnabledRoute, async (c) => {
    const view = await setExplorarBannerEnabled(c.get('ctx'), c.req.valid('json').enabled);
    c.header('Cache-Control', 'no-store');
    return c.json(view, 200);
  });
