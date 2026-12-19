import { createRoute, OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@rede-social/core/server/auth/context';
import { requireAuth } from '@rede-social/core/server/auth/require-auth';
import { ApiError } from '@rede-social/core/server/http/api-error';
import { requireModule } from '@rede-social/core/server/modules/require-module';
import { requirePermission } from '@rede-social/core/server/rbac/permissions';
import {
  deleteVideoResultSchema,
  destinationsViewSchema,
  importVideoBodySchema,
  manageVideoDetailSchema,
  manageVideoListSchema,
  manageVideoQuerySchema,
  memberRecheckBodySchema,
  memberVideoListSchema,
  memberVideoParamSchema,
  memberVideoQuerySchema,
  memberVideoSchema,
  patchVideoBodySchema,
  recheckResultSchema,
  setDestinationsBodySchema,
  targetOptionsSchema,
  targetQuerySchema,
  VIDEOS_ISSUE_SET,
  videoParamSchema,
  videosHomeSchema,
  youtubeLinkReadSchema,
  youtubeReadBodySchema,
} from '../contracts/index';
import { getSectionVideo, homeFacts, listSectionVideos, memberRecheck } from './member';
import {
  deleteVideo,
  getDestinations,
  getVideo,
  importVideo,
  listVideos,
  patchVideo,
  readLink,
  recheckVideo,
  setDestinations,
  targetOptions,
} from './service';

/**
 * The module owns its guard chain: the mount in `apps/api/src/app.ts` is a plain
 * `.route('/v1/videos', videosRoutes)` and cannot forget a guard, because they live here.
 *
 * Order is the ROLE-06 order on EVERY route: `requireAuth` (401), `requireModule('videos')` (404 `MODULE_DISABLED`
 * when the tenant does not have the module, a missing row included), `requirePermission('videos.manage')` (403;
 * composed for `admin_tenant` only, see `module.ts`), and only then the body validation, so a member who sends an
 * invalid body still gets 403 and an unauthenticated call to a tenant with the module off gets 401, not 404. The
 * literal permission string stays in each route definition: it is the one thing a reviewer greps for when asking
 * "what guards this route?".
 *
 * Staff routes live under `/v1/videos/manage/*` (D-989); the member routes live under `/v1/videos/*` and carry
 * `requireAuth` and `requireModule('videos')` and NO permission (any authenticated member of the tenant). The
 * `manage` routes are registered first, `/manage/targets` before `/manage/{id}`, `/home` and `/recheck` before
 * `/{id}`, and both id parameters are uuids, so `manage`, `targets`, `home` and `recheck` can never be taken for
 * an id.
 *
 * The routes are thin: the service takes the tenant ONLY from `ctx.tenantId` and re-checks the live module row in
 * its own transaction on every write (the 30-second flags cache is never the authority of a write).
 */

/**
 * A Zod issue whose `message` is one of the videos machine words is lifted to `details.videos` (the profile
 * form's `defaultHook` precedent); anything else is the generic `details.issues` list.
 */
const videos = new OpenAPIHono<AppEnv>({
  defaultHook: (result) => {
    if (!result.success) {
      const issue = result.error.issues
        .map((candidate) => candidate.message)
        .find((message) => VIDEOS_ISSUE_SET.has(message));
      if (issue) throw new ApiError(400, 'VALIDATION_FAILED', { videos: issue });
      throw new ApiError(400, 'VALIDATION_FAILED', {
        issues: result.error.issues.map((candidate) => ({
          path: candidate.path.map(String).join('.'),
          message: candidate.message,
        })),
      });
    }
  },
});

const readRoute = createRoute({
  method: 'post',
  path: '/manage/youtube/read',
  middleware: [requireAuth, requireModule('videos'), requirePermission('videos.manage')] as const,
  request: {
    body: { content: { 'application/json': { schema: youtubeReadBodySchema } }, required: true },
  },
  responses: {
    200: {
      description:
        'Reads one pasted YouTube link (`{ url }`, strict). The link is parsed into an 11-character id first and the text is never passed on; ONE oEmbed read on the constant host answers `videoId`, `coverId` (the same id), `title` and `channelName` when readable, `suggestedKind` (`long` or `short`) with its `certainty` (`url`, `probe` or `none`) and, when the id is already a live library row of the tenant, `duplicate: { id, kind, postId? }`. A title that could not be read is `titleUnavailable: true` and no `title`: a normal answer, never a refusal. The oEmbed `html` field is never returned. Writes nothing.',
      content: { 'application/json': { schema: youtubeLinkReadSchema } },
    },
    400: {
      description:
        '`VALIDATION_FAILED`: a missing or empty `url`, or `details.videos` one of `invalid_link` (not a YouTube link), `not_found` (private, deleted or unknown) or `embedding_off` (the owner switched embedding off).',
    },
    401: { description: 'No session' },
    403: { description: 'The caller does not hold `videos.manage` in this tenant' },
    404: { description: '`MODULE_DISABLED` when the module is off for this tenant' },
    429: { description: '`RATE_LIMITED`: the tenant read its outbound YouTube budget' },
  },
});

const listRoute = createRoute({
  method: 'get',
  path: '/manage',
  middleware: [requireAuth, requireModule('videos'), requirePermission('videos.manage')] as const,
  request: { query: manageVideoQuerySchema },
  responses: {
    200: {
      description:
        'The tenant’s LIVE library, long videos and Shorts, newest first (`created_at desc, id desc`), in keyset pages (`limit` default 20, clamped to 1..50; opaque `cursor`). Each item: `id`, `videoId`, `kind`, `title`, `inSection`, `featured`, `unavailable?` (only the literal `true`), `links` (how many lessons, lives and events it serves) and, for a Short only, `postId` and `captionExcerpt` (the post’s caption cut to its first 120 characters, absent when empty). A tenant with no video answers `{ items: [], nextCursor: null }`. Never a soft-deleted or foreign row.',
      content: { 'application/json': { schema: manageVideoListSchema } },
    },
    401: { description: 'No session' },
    403: { description: 'The caller does not hold `videos.manage` in this tenant' },
    404: { description: '`MODULE_DISABLED` when the module is off for this tenant' },
  },
});

const targetsRoute = createRoute({
  method: 'get',
  path: '/manage/targets',
  middleware: [requireAuth, requireModule('videos'), requirePermission('videos.manage')] as const,
  request: { query: targetQuerySchema },
  responses: {
    200: {
      description:
        'The destination picker: the tenant’s live lessons, lives or events (`kind`, strict query), optionally filtered by `q` (a case-insensitive substring of the title, at most 80 characters) and capped by `limit` (clamped to 1..30). Lessons newest first, lives and events by start, latest first, `id desc` as the tiebreaker. Each item: `id`, `title`, `context?` (the course of a lesson), `startsAt?`, `gated` (the destination has its own access rule, advice only) and `hasVideo?` (only the literal `true`: it already holds a video). Never another tenant’s target.',
      content: { 'application/json': { schema: targetOptionsSchema } },
    },
    400: { description: '`VALIDATION_FAILED`: a missing or unknown `kind`, an unknown query key.' },
    401: { description: 'No session' },
    403: { description: 'The caller does not hold `videos.manage` in this tenant' },
    404: { description: '`MODULE_DISABLED` when the module is off for this tenant' },
  },
});

const importRoute = createRoute({
  method: 'post',
  path: '/manage',
  middleware: [requireAuth, requireModule('videos'), requirePermission('videos.manage')] as const,
  request: {
    body: { content: { 'application/json': { schema: importVideoBodySchema } }, required: true },
  },
  responses: {
    201: {
      description:
        'Imports ONE LONG video (`{ videoId, title, description?, destinations }`, strict; a Short is published by the feed’s own route). `destinations` is `{ section, lessons, lives, events }` (all four required): at least one place must be named. oEmbed is read OUTSIDE any transaction first; ONE transaction then takes the tenant lock, re-checks the live module row, inserts the row, resolves and writes the links and stamps the availability, so a failure leaves nothing behind. Answers the video like `GET /manage/{id}`.',
      content: { 'application/json': { schema: manageVideoDetailSchema } },
    },
    400: {
      description:
        '`VALIDATION_FAILED`: a body naming any other key, a title of 0 or more than 100 or a description of more than 1000 characters (`details.videos = too_long`), no place at all (`no_destination`), an id that is not a lesson, live or event of this tenant (`unknown_target`, one word for a foreign and an unknown id), or `details.videos` `not_found` or `embedding_off` when YouTube says so.',
    },
    401: { description: 'No session' },
    403: { description: 'The caller does not hold `videos.manage` in this tenant' },
    404: { description: '`MODULE_DISABLED` when the module is off for this tenant' },
    409: {
      description:
        '`CONFLICT` with `details.videos = already_imported`: the video is already a live row of the tenant; nothing is written.',
    },
  },
});

const getDestinationsRoute = createRoute({
  method: 'get',
  path: '/manage/{id}/destinations',
  middleware: [requireAuth, requireModule('videos'), requirePermission('videos.manage')] as const,
  request: { params: videoParamSchema },
  responses: {
    200: {
      description:
        'Where the video appears, for the edit screen: `{ section, featured, items }` with the labelled destinations (`kind`, `id`, `title`, `context?`, `startsAt?`, `gated`, `hasVideo?`) in a fixed order: kind (lesson, live, event), title, id. A link whose target is gone is left out.',
      content: { 'application/json': { schema: destinationsViewSchema } },
    },
    401: { description: 'No session' },
    403: { description: 'The caller does not hold `videos.manage` in this tenant' },
    404: {
      description:
        '`MODULE_DISABLED` when the module is off; otherwise the video is unknown, removed or another tenant’s (one bare `NOT_FOUND`).',
    },
  },
});

const putDestinationsRoute = createRoute({
  method: 'put',
  path: '/manage/{id}/destinations',
  middleware: [requireAuth, requireModule('videos'), requirePermission('videos.manage')] as const,
  request: {
    params: videoParamSchema,
    body: {
      content: { 'application/json': { schema: setDestinationsBodySchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description:
        'Replaces the video’s link set and its Section flag as a WHOLE (`{ section, lessons, lives, events, featured }`, strict, all required) in one transaction under the tenant lock and a row lock. A target that served another library video is moved here. `featured` is allowed only while `section` is true; featuring one video clears the tenant’s previous featured row in the same transaction, turning the Section off clears it too. Answers the labelled view like the GET.',
      content: { 'application/json': { schema: destinationsViewSchema } },
    },
    400: {
      description:
        '`VALIDATION_FAILED`: `details.videos` is `no_destination` (nothing named: the way to remove a video is DELETE), `featured_needs_section`, or `unknown_target` (one word for a foreign and an unknown id; nothing is written).',
    },
    401: { description: 'No session' },
    403: { description: 'The caller does not hold `videos.manage` in this tenant' },
    404: {
      description:
        '`MODULE_DISABLED` when the module is off; otherwise the video is unknown, removed or another tenant’s (one bare `NOT_FOUND`).',
    },
    409: {
      description:
        '`CONFLICT` with `details.videos = short_uses_post`: a Short has no destinations.',
    },
  },
});

const memberHomeRoute = createRoute({
  method: 'get',
  path: '/home',
  middleware: [requireAuth, requireModule('videos')] as const,
  responses: {
    200: {
      description:
        'The facts the home needs, every key OPTIONAL and ABSENT when it does not apply (never false, never null): `hasVisible: true` only when the viewer sees at least one Section video, `featured` (`{ id, videoId, title, description?, unavailable? }`) only when the featured row is live and in the Section. A tenant with no videos answers `{}`.',
      content: { 'application/json': { schema: videosHomeSchema } },
    },
    401: { description: 'No session' },
    404: { description: '`MODULE_DISABLED` when the module is off for this tenant' },
  },
});

const memberRecheckRoute = createRoute({
  method: 'post',
  path: '/recheck',
  middleware: [requireAuth, requireModule('videos')] as const,
  request: {
    body: { content: { 'application/json': { schema: memberRecheckBodySchema } }, required: true },
  },
  responses: {
    200: {
      description:
        'A member asks to look at a video’s availability again: `{ videoId }` (the 11-character id, strict), no verdict and no flag. The server claims a 300-second cooldown atomically, reads oEmbed itself and answers `{ status }`: `ok`, `still_unavailable`, `could_not_read` or `unchanged` (cooled down, not imported by this tenant, or the tenant’s outbound budget is spent: no request is made).',
      content: { 'application/json': { schema: recheckResultSchema } },
    },
    400: {
      description: '`VALIDATION_FAILED`: an id that is not 11 valid characters, or any other key.',
    },
    401: { description: 'No session' },
    404: { description: '`MODULE_DISABLED` when the module is off for this tenant' },
  },
});

const memberListRoute = createRoute({
  method: 'get',
  path: '/',
  middleware: [requireAuth, requireModule('videos')] as const,
  request: { query: memberVideoQuerySchema },
  responses: {
    200: {
      description:
        'The Vídeos section: the tenant’s live LONG videos that are in the Section, newest first (`created_at desc, id desc`) in keyset pages (`limit` default 20, clamped to 1..50; opaque `cursor`). Each item: `id`, `videoId`, `title`, `description?` (absent when empty), `unavailable?` (only the literal `true`). Never a destination-only video, a Short, a removed row or another tenant’s row. An empty Section answers `{ items: [], nextCursor: null }`.',
      content: { 'application/json': { schema: memberVideoListSchema } },
    },
    401: { description: 'No session' },
    404: { description: '`MODULE_DISABLED` when the module is off for this tenant' },
  },
});

const memberGetRoute = createRoute({
  method: 'get',
  path: '/{id}',
  middleware: [requireAuth, requireModule('videos')] as const,
  request: { params: memberVideoParamSchema },
  responses: {
    200: {
      description:
        'One Section video with its full description. A video that is not a live Section row of the tenant (a destination-only video, a Short, a removed row, another tenant’s row, an unknown id) is the one bare `NOT_FOUND`, whatever the caller’s role: staff read a video through the manage route.',
      content: { 'application/json': { schema: memberVideoSchema } },
    },
    401: { description: 'No session' },
    404: {
      description: '`MODULE_DISABLED` when the module is off; otherwise the bare `NOT_FOUND`.',
    },
  },
});

const getRoute = createRoute({
  method: 'get',
  path: '/manage/{id}',
  middleware: [requireAuth, requireModule('videos'), requirePermission('videos.manage')] as const,
  request: { params: videoParamSchema },
  responses: {
    200: {
      description:
        'One library video: the list item plus `description` and `linkRows` (`kind`, `targetId` of each lesson, live or event it serves).',
      content: { 'application/json': { schema: manageVideoDetailSchema } },
    },
    401: { description: 'No session' },
    403: { description: 'The caller does not hold `videos.manage` in this tenant' },
    404: {
      description:
        '`MODULE_DISABLED` when the module is off; otherwise the video is unknown, soft-deleted or another tenant’s (one bare `NOT_FOUND`).',
    },
  },
});

const patchRoute = createRoute({
  method: 'patch',
  path: '/manage/{id}',
  middleware: [requireAuth, requireModule('videos'), requirePermission('videos.manage')] as const,
  request: {
    params: videoParamSchema,
    body: { content: { 'application/json': { schema: patchVideoBodySchema } }, required: true },
  },
  responses: {
    200: {
      description:
        'Edits the title and the description, and nothing else (`.strict()`: any other key, `kind` and `inSection` included, is 400, so the kind is fixed after saving). Title 1 to 100 and description at most 1000 characters (code points), trimmed; an empty description is stored empty. oEmbed is read OUTSIDE the transaction and the availability flag is rewritten only from that server read; a read that could not be made saves the text and leaves the flag. Answers the refreshed video.',
      content: { 'application/json': { schema: manageVideoDetailSchema } },
    },
    400: {
      description:
        '`VALIDATION_FAILED`: a body naming any other key, a body with neither key (`details.videos = nothing_to_change`), an empty title, or `details.videos = too_long`.',
    },
    401: { description: 'No session' },
    403: { description: 'The caller does not hold `videos.manage` in this tenant' },
    404: {
      description:
        '`MODULE_DISABLED` when the module is off; otherwise the video is unknown, soft-deleted or another tenant’s (one bare `NOT_FOUND`).',
    },
    409: {
      description:
        '`CONFLICT` with `details.videos = short_uses_post`: a Short is edited through its post.',
    },
  },
});

const deleteRoute = createRoute({
  method: 'delete',
  path: '/manage/{id}',
  middleware: [requireAuth, requireModule('videos'), requirePermission('videos.manage')] as const,
  request: { params: videoParamSchema },
  responses: {
    200: {
      description:
        'Removes the video: ONE transaction deletes its links (a lesson, a live or an event returns to its own empty video state) and soft-deletes the row, clearing `featured`. A second call is the bare 404; importing the same id again makes a NEW row.',
      content: { 'application/json': { schema: deleteVideoResultSchema } },
    },
    401: { description: 'No session' },
    403: { description: 'The caller does not hold `videos.manage` in this tenant' },
    404: {
      description:
        '`MODULE_DISABLED` when the module is off; otherwise the video is unknown, already removed or another tenant’s (one bare `NOT_FOUND`).',
    },
    409: {
      description:
        '`CONFLICT` with `details.videos = short_uses_post`: a Short is removed by deleting its post.',
    },
  },
});

const recheckRoute = createRoute({
  method: 'post',
  path: '/manage/{id}/recheck',
  middleware: [requireAuth, requireModule('videos'), requirePermission('videos.manage')] as const,
  request: { params: videoParamSchema },
  responses: {
    200: {
      description:
        'Re-reads the video’s availability from YouTube’s own oEmbed answer (no body, no client verdict) and answers `{ status }`: `ok` (available, flag cleared), `still_unavailable` (flag set), `could_not_read` (nothing learned, nothing changed) or `unchanged` (nothing done). No member cooldown applies; the tenant’s outbound budget does.',
      content: { 'application/json': { schema: recheckResultSchema } },
    },
    401: { description: 'No session' },
    403: { description: 'The caller does not hold `videos.manage` in this tenant' },
    404: {
      description:
        '`MODULE_DISABLED` when the module is off; otherwise the video is unknown, removed or another tenant’s (one bare `NOT_FOUND`).',
    },
  },
});

export const videosRoutes = videos
  .openapi(readRoute, async (c) =>
    c.json(await readLink(c.get('ctx'), c.req.valid('json').url), 200),
  )
  .openapi(listRoute, async (c) =>
    c.json(await listVideos(c.get('ctx'), c.req.valid('query')), 200),
  )
  .openapi(targetsRoute, async (c) =>
    c.json(await targetOptions(c.get('ctx'), c.req.valid('query')), 200),
  )
  .openapi(importRoute, async (c) =>
    c.json(await importVideo(c.get('ctx'), c.req.valid('json')), 201),
  )
  .openapi(getRoute, async (c) =>
    c.json(await getVideo(c.get('ctx'), c.req.valid('param').id), 200),
  )
  .openapi(patchRoute, async (c) =>
    c.json(await patchVideo(c.get('ctx'), c.req.valid('param').id, c.req.valid('json')), 200),
  )
  .openapi(deleteRoute, async (c) =>
    c.json(await deleteVideo(c.get('ctx'), c.req.valid('param').id), 200),
  )
  .openapi(recheckRoute, async (c) =>
    c.json(await recheckVideo(c.get('ctx'), c.req.valid('param').id), 200),
  )
  .openapi(getDestinationsRoute, async (c) =>
    c.json(await getDestinations(c.get('ctx'), c.req.valid('param').id), 200),
  )
  .openapi(putDestinationsRoute, async (c) =>
    c.json(await setDestinations(c.get('ctx'), c.req.valid('param').id, c.req.valid('json')), 200),
  )
  // The member routes: registered AFTER every `manage` route, `home` and `recheck` before `/{id}`.
  .openapi(memberHomeRoute, async (c) => c.json(await homeFacts(c.get('ctx')), 200))
  .openapi(memberRecheckRoute, async (c) =>
    c.json(await memberRecheck(c.get('ctx'), c.req.valid('json')), 200),
  )
  .openapi(memberListRoute, async (c) =>
    c.json(await listSectionVideos(c.get('ctx'), c.req.valid('query')), 200),
  )
  .openapi(memberGetRoute, async (c) =>
    c.json(await getSectionVideo(c.get('ctx'), c.req.valid('param').id), 200),
  );
