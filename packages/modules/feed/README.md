# @rede-social/module-feed

The tenant's feed (FEED-01..08): posts with text, images, video and attachments, link previews
unfurled by a job, likes, two-level comments and comment likes, keyset paging for the home feed and
for a community's feed. Who may post is a module switch (the `social` module, D-482), not a route rule. A
comment can be removed by its author or, with `moderation.manage`, by a moderator; the moderator
path writes its kernel moderation-log row inside the same transaction as the removal.

## Contracts

| Subpath | What it holds |
|---|---|
| `./module` | `feedModule`, the manifest |
| `./contracts` | Zod schemas and constants shared with the web app |
| `./server` | `feedRoutes`, the service functions, `feedUnfurlJob`, `feedNotificationSources` |
| `./ui` | `PostCard`, `FeedList`, `PostHeader`, `PostMedia`, `PostCaption`, `PostActions`, `PostMenu`, `LinkPreviewCard`, `LikeButton`, `CommentSheet`, `CommentsList`, `CommentItem`, `CommentInput`, `ComposeFab` and their skeletons |
| `./db` | Drizzle tables `feedPosts`, `feedPostMedia`, `feedComments`, `feedLikes`, `feedLinkPreviews` with their RLS policies |

Main contract names (`./contracts`): `feedQuerySchema`, `feedPostSchema`, `feedPageSchema`,
`createPostSchema`, `updatePostSchema`, `postMediaSchema`, `postCommunitySchema`,
`linkPreviewSchema`, `postLinkPreviewPatchSchema`, `videoCommunitiesSchema`, `feedSettingsSchema`,
`commentsQuerySchema`, `repliesQuerySchema`, `createCommentSchema`, `commentSchema`,
`commentPageSchema`, `commentThreadSchema`, `likeResultSchema`, the permission names
`FEED_PERMISSIONS` (`feed.post.create`, `feed.post.manage`), `FEED_POSTING_POLICIES`,
`FEED_UNFURL_QUEUE` and `FEED_NOTIFICATION_KINDS`.

Main server names (`./server`): `feedRoutes`, `listFeed`, `listCommunityFeed`, `getPost`,
`createPost`, `updatePost`, `softDeletePost`, `setPostLinkPreview`, `likePost`, `unlikePost`,
`listComments`, `listReplies`, `createComment`, `deleteComment`, `likeComment`, `unlikeComment`,
`feedUnfurlJob`, `feedNotificationSources`.

**Phase 10 (the `'community'` audience, D-701, D-702, D-709).** A post has one of three audiences (`FEED_AUDIENCES`):
`tenant` (the organization's voice, read by the whole tenant), `followers` (a member's own post, read by the author's
live followers in Explorar) and `community` (a post in a MEMBER community, written only by that community's creator). The
`community` audience is read by whoever reads the community, with no follow test and no `social` term (D-718: turning
`social` off never hides it), and it is in NO merged read: Início names `tenant` only, Explorar names `followers` only,
and the Reels "Todos" lane names both `tenant` and `followers` and never `community`, so a member-community post surfaces
only on its community's own page (`listCommunityFeed`) and in the Reels lane of that community. The audience is stamped
from the route, never from the body: `createPost` resolves the destination through the community owner seam
(`resolveCommunityTarget`: 404 for a miss, 403 unless the caller owns the target, `archived` for an archived one) and
the RLS insert gate repeats the rule. A member's update of their own post is an allow-list in the database
(`caption`, `media_kind`, `link_preview_id` and `edited_at`, plus the counters; the soft delete only as the author's own
transition), so a forged update cannot move a post between audiences or resurrect a removed one.

## Events emitted

- `post.published`: `tenantId`, `postId`, `authorUserId`, `communityId`, `hasMedia`, `occurredAt`
- `post.edited`: `tenantId`, `postId`, `authorUserId`, `actorUserId`, `occurredAt`
- `post.deleted`: `tenantId`, `postId`, `authorUserId`, `actorUserId`, `occurredAt`
- `post.liked` and `post.unliked`: `tenantId`, `postId`, `postAuthorUserId`, `actorUserId`
- `comment.created`: `tenantId`, `postId`, `commentId`, `parentCommentId`, `postAuthorUserId`,
  `parentAuthorUserId`, `actorUserId`
- `comment.deleted`: `tenantId`, `commentId`, `actorUserId`
- `comment.liked` and `comment.unliked`: `tenantId`, `commentId`, `commentAuthorUserId`,
  `actorUserId`

## Events consumed

- Manifest subscriptions (log the shape only): `post.published`, `post.edited`, `post.deleted`,
  `post.liked`, `post.unliked`, `comment.created`, `comment.deleted`, `comment.liked`,
  `comment.unliked`.
- Notification sources (handed to the notifications module through the kernel seam):
  `post.published`, `comment.created`, `comment.liked`.
- Notification retractions: `post.deleted`, `comment.deleted`.

## Flag key

`feed` in `tenant_modules`. No `requires`. Members become authors (`feed.post.create`,
`feed.post.manage`) only while the `social` module is on for the tenant: the app-tier registry
composes both for role `member` (D-482). The stamped audience of the post (`visibility`, below) and
the `social` module REPLACED the former `postingPolicy` setting as the authoring switch: the flag no
longer grants or withholds anything. Its schema `feedSettingsSchema` and `FEED_POSTING_POLICIES` stay
exported only because stored blobs may still carry the key.

A member's post is stamped `visibility = 'followers'` (the service derives it from the author's role,
never from the request; `feed_posts_social_insert_gate` backs it) and is read only by its author, the
author's live followers and the moderator: `feed_posts_social_gate` (restrictive) at the database and
`memberPostVisible` in the service. `GET /v1/feed` without `authorId` never lists a member post;
`?scope=explorar` lists them, chronologically and following-only (09-03). With `authorId` (12.6,
D-898) it lists that author's posts for exactly the viewers the post page admits: the author, a live
follower and a holder of `moderation.manage`; a stranger gets the closed `follow_required` lock
(D-902), never a number, and a locked community's posts and another person's unfinished video stay
off the grid (D-903, D-907).

Contract keys the audience added (`./contracts`): the `scope` query key of `feedQuerySchema`
(`FEED_SCOPES`, only `explorar`; refused with `media` or `communityId`), `audience` on a post
(`'followers'` for a member post, absent for the organization's), `removal` on a post (`'moderation'`
when a holder of `moderation.manage` would remove it rather than delete it) and `followsAnyone` on
the page (only on an empty first Explorar page of a non-moderator). The locked answer for a member
who does not follow the author (`follow_required`, with `postLockedAuthorSchema`) is one of
`ACCESS_REFUSALS`; likes, comments, replies and threads share one interaction guard.

Contract keys the profile post grid added (12.6): the `authorId` query key of `feedQuerySchema` (a
filter, never an authorisation; refused with `communityId`, `media` or `scope` as `author_conflict`),
the constant `FEED_GRID_PAGE_SIZE` (24, the grid's page size, a multiple of three and under
`FEED_MAX_PAGE_SIZE`) and the sibling read `GET /v1/feed/authors/{membershipId}/count`
(`feedAuthorParamsSchema`, `feedAuthorCountSchema`, `{ count }`): a LIVE exact `count(*)` over the same
predicate as the grid, so it equals the tiles a full walk returns for that viewer; it takes no query key,
answers the list's refusals byte for byte and is never a key of `feedPageSchema` or a stored counter. The
author read adds no kernel import beyond those listed below.

Contract keys the pinned posts added (12.7): `FEED_MAX_PINNED_POSTS` (3, the server's constant; the web
reads the number from the refusal and never hard-codes it), `FEED_PIN_LIMIT_REACHED` (`limit_reached`),
`feedPinResultSchema` (`{ pinned }`, strict) and the optional `pinned` and `canPin` keys of a post, each
emitted only as `true` and absent otherwise (never `false`, never `null`, never required, because the
deployed web parses a post strictly). `canPin` is the server's own predicate, never `canManage`, and the
stored pin moment never leaves the server. The routes are `PUT` and `DELETE /v1/feed/posts/{postId}/pin`,
both behind `feed.post.manage` (a member holds it only while `social` is effective), with the AUTHORSHIP
as a predicate in the statement (`author_user_id` and `deleted_at is null`), so a second admin or a
moderator cannot pin a post that is not theirs. The service takes a transaction-scoped advisory lock keyed
on tenant and author, then reads the locked target, then counts, then writes: asking for the state the
post already has answers 200 and writes nothing, a new pin over the limit answers 400 `VALIDATION_FAILED`
with `details` exactly `{ pin: 'limit_reached', limit: 3 }`, and every other miss, a post that cannot be
pinned included, is one bare 404. The count lists only what the author's own grid lists, so a deleted post
frees its slot with no job; a pinned post in a community that later locks for its author is not
pinnable, holds no slot and may still be unpinned (A-UI-14). Pinning writes its own column only: it never
sets the edit marker, emits no event, writes no moderation row and imports nothing new from the kernel.
The post page carries the datum (12.7-05, D-912): `GET /v1/feed/posts/{postId}` adds `canPin: true` (and `pinned: true` while pinned) for the post's AUTHOR only, computed in the post's own statement from `pinnableAsAuthor`, the very fragment the pin write builds its `pinnable` column from, so a post that carries `canPin` accepts the write and one that does not answers the bare 404; it stays true for a pinned post (unpinning is always offered), is the literal false for a `member` whose `social` module is off, and rides no other viewer's read.
The order rule (D-918, D-921): page 1 of `GET /v1/feed?authorId=` lists the author's pinned posts first, the most recently pinned first, then the rest newest first, in one `union all` statement under the same viewer predicate in both branches (a pinned post the viewer cannot open leaves no gap and no sign), with `pinned: true` on the pinned items only; the cursor envelope is unchanged and later pages continue it over the rest, and the pinned branch is capped at the page cap rather than at 3.

Contract keys the search added (12.8): the optional `q` query key of `feedQuerySchema`, `FEED_SEARCH_MIN_CHARS` (3) and `FEED_SEARCH_MAX_CHARS` (80), the pure `normaliseSearchTerm`, `foldedLength` and `searchTermIssue`, which the web imports instead of repeating literals. `GET /v1/feed?q=` returns the posts whose LEGEND (`feed_posts.caption`, and nothing else: never the link preview, the comments or the author's name) contains the term ignoring case and accents, newest first on the feed's own `(created_at, id)` keyset and opaque cursor, in the unchanged `feedPageSchema` (no total, no score, no match position, never a `pinned` key). A term of 3 to 80 characters after trimming is accepted (the minimum counts code points after the accents are folded away, the maximum UTF-16 units); a shorter or longer one is a 400 `VALIDATION_FAILED` with the issue `{ path: 'q', message: 'q_too_short' | 'q_too_long' }`, and `q` together with `communityId`, `media`, `scope` or `authorId` is a 400 `search_conflict`, both decided before any feed table is read. The term is a filter, never an authorisation: `searchPredicate` is composed only of the fragments the post page already uses (`NOT_LOCKED` while `communities` is on, `p.community_id is null` while it is off, `memberPostVisible(canModerate, true)`, the ready-video rule with the author's own unfinished video staying findable by its author, a non-empty legend) over the shared page base, so a viewer never finds what `GET /v1/feed/posts/{postId}` refuses them. Every role that sees the feed can search (no `social.participate`). The read is ONE statement in the ids-first shape (a `with page as materialized` CTE of ids and keys, then the projection joined to those ids), the fold is `app.imm_unaccent(lower(x))` on both sides in SQL with the percent sign, underscore and backslash of the term made literal by `likeEscape` and one bound parameter, and the transaction opens with `set local statement_timeout = '5s'`. There is NO index, NO column, NO function and NO migration behind it (D-930, amended). The revisit trigger is a rare term above about 500 ms p95 on a hosted project (about 250,000 posts in one tenant), which opens its own phase with a security review. The service logs the shape only (event `feed.search`), never the term, the folded term or a caption.

**Phase 12.10 (the redirect button on a post, D-965..D-982).** A post may carry one optional button the organization
chose: a label of at most 24 code points and a destination, either an app page from the kernel's closed list or an https
link. The destination rule (the page table, the label cap, the normaliser, the https test and the refusal vocabulary)
lives once in the kernel subpath `@rede-social/contracts/redirect-button`, which this module imports and never copies.
- **Write.** `createPostSchema` and `updatePostSchema` take ONE nested optional key `redirect` (the kernel's whole or
  absent input, or `null`). On update an absent key leaves the stored button unchanged, `null` removes it and nothing
  else (caption, media, counts and comments stay), an object replaces it, and any button write sets `editedAt`. Only an
  `admin_tenant` may name the key: any other caller (a member, a support user) that names it at all, a button or `null`,
  is refused `400 VALIDATION_FAILED` with `details.member = 'member_no_redirect'` before any statement runs. The role is
  the control; no permission was added. A half-filled or invalid button is `details.redirect` with one word of the kernel
  vocabulary, and `page_unavailable` is a page whose module is off for the tenant (on update, only when the patch
  changes the saved page; re-saving the stored page passes). The audience is never read from the body.
- **Read.** Every read of a post reaches the wire through `postProjection` and `toPost`, which add the four `redirect_*`
  columns and answer `redirect: { label, href, external }` (exactly those three keys, no page key, kind, editor or
  timestamp). The key is OMITTED, never `null`, when the post has no button or its page is off for the tenant (the module
  set is read before the transaction from the flags cache), so a button-less post is byte-identical to before and either
  release order of web and API keeps parsing. A link button is never dropped by a module flag.
- **The admin's reads (12.10-05).** `GET /v1/feed/redirect-pages` answers `{ pages: [{ key, available }] }`, the closed
  page list in list order (`loja`, `eventos`, `cursos`, `comunidades`, `reels`) with whether each page's module is on for
  the tenant, for the composer's picker; it lives here (not in the social banner's routes) so the composer works while
  `social` is off. It is admin only (the `feed.post.manage` route guard plus an `admin_tenant` role check, so a member and
  a support user are 403 `FORBIDDEN`), reads the module set from the flags cache and no table (no statement), and carries
  `Cache-Control: no-store`; the page labels are web copy keyed by `key`. The OPTIONAL `redirectDraft` key of the
  single-post read `GET /v1/feed/posts/{postId}`, `{ label, destinationKind, pageKey, linkUrl, pageAvailable }`, is the
  edit screen's pre-fill: it is emitted ONLY to the `admin_tenant` who wrote the post, ONLY when the post has a button, and
  is omitted otherwise (never null); `pageAvailable` is false only for a saved page whose module is off (the web's note).
  No list, search, Explorar, create or update answer ever carries it, and a member never receives the kind, the page key or
  the raw address as a field of their own.
- **No tap is counted:** nothing stores, accepts or returns a view, click or tap counter, a schedule or an editor.

**Phase 12.12 (a YouTube Short as a post, D-989, D-999, VID-14, VID-25, VID-26).** `POST /v1/feed/posts/youtube` lets an
administrator publish a Short as a feed post. The guards are three literals, in this order: `requirePermission('feed.post.create')`,
`requireModule('videos')` (404 `MODULE_DISABLED` while the module is off) and `requirePermission('videos.manage')` (`admin_tenant`
only: a support user and a member, even with `social` on, are 403). The body is `.strict()` `{ videoId, caption?, communityId? }`
(`createYoutubePostSchema`), never a media key. The service reads oEmbed OUTSIDE the transaction through the kernel limiter
(a refused attempt is 429 `RATE_LIMITED`; `embedding_off` and `not_found` refuse with `details.videos`; `could_not_read` publishes),
then in ONE transaction validates the community first (`resolveCommunityTarget`, exactly the plain create's answers), registers the
library row (kind `short`, empty title, never in the Section) and inserts the `feed_posts` row with `media_kind = 'youtube'` and
`youtube_video_id`, no `feed_post_media` row. A second live publish of the same id, a Short or a long library video, is 409
`CONFLICT` with `details.videos = 'already_imported'`. `postProjection` carries the Short with ONE tenant-pinned left join (no
added statement), `toPost` emits `mediaKind: 'youtube'`, `media: []` and `youtube: { videoId, unavailable?: true }` (never the library
row's uuid), the Reels fragment is `media_kind in ('video','youtube')` with the Mux readiness applied to the `'video'` branch only
(literals, so `feed_posts_tenant_reel_created_idx` serves it), `PATCH` of a Short refuses every media key
(`details.media = 'youtube_not_replaceable'`), `DELETE` soft-deletes the library row in the same locked transaction, and a Short
notifies as the existing `feed.reel` kind.

## Kernel dependencies

- `@rede-social/contracts/redirect-button` (12.10: the destination rule of the post button, `redirectPostInputSchema`,
  `reducePostRedirect`, `redirectDraftOf`, `redirectPageList`, `resolveRedirectHref` and `REDIRECT_ISSUE_SET`; a kernel
  contracts subpath, never a module)
- `@rede-social/core/db/community-gate` (08.2: `LOCKED_COMMUNITY_IDS`, the kernel gate seam behind
  the restrictive `feed_posts_community_gate` policy and the community page's sample-only read;
  11.1-08: `deniedCommunityIds`, the communities where a buyer's product grants lack `like` or
  `comment`, asked by the interaction guard so the service and the restrictive like and comment
  gates read one definition)
- `@rede-social/core/db/rls`
- `@rede-social/core/db/schema`
- `@rede-social/core/db/social-gate` (09-03: `SOCIAL_VISIBLE_AUTHOR_IDS`, `SOCIAL_ENABLED`,
  `SOCIAL_STAFF_EXEMPT`, the kernel seam behind the restrictive `feed_posts_social_gate` policy and
  the `memberPostVisible` predicate; the feed never imports the social module)
- `@rede-social/core/db/tenant-tx`
- `@rede-social/core/server/auth/context`
- `@rede-social/core/server/auth/require-auth`
- `@rede-social/core/server/communities/action-gate` (10-05: `communityActionAllowed`, the Escopo
  branch of the post owner decision; live since 11.1-02, true for a member whose active product
  entitlements grant `post` in an organization community)
- `@rede-social/core/server/events/bus`
- `@rede-social/core/server/http/api-error`
- `@rede-social/core/server/jobs/boss`
- `@rede-social/core/server/logging`
- `@rede-social/core/server/media/member-policy` (09-06: `memberMediaPolicyFor`, the kernel seam the
  member authoring rules read; the feed never imports the social module)
- `@rede-social/core/server/moderation/log`
- `@rede-social/core/server/modules/flags-cache`
- `@rede-social/core/server/modules/manifest`
- `@rede-social/core/server/modules/require-module`
- `@rede-social/core/server/notifications/source`
- `@rede-social/core/server/paging`
- `@rede-social/core/server/profiles/search` (12.8: `likeEscape`, the literal wildcard characters of the search term)
- `@rede-social/core/server/rbac/permissions`
- `@rede-social/core/server/safety/limits` (11.1-08: `memberCommunityPostLimiter` and `safetyLimiterKey`,
  the 30 per hour ceiling on a buyer's post into an organization community)
- `@rede-social/core/server/youtube/availability` (12.12-06: `applyAvailabilityInTx`, the one write of the availability
  flag, from the server's own oEmbed answer through the tenant-pinned definer function)
- `@rede-social/core/server/youtube/limits` (12.12-06: `youtubeReadLimiter` and `youtubeReadKey`, the 30 per 10 minutes
  ceiling on the tenant's outbound YouTube reads)
- `@rede-social/core/server/youtube/oembed` (12.12-06: `readOembed` and `OembedOutcome`, the one constant-host oEmbed read)
- `@rede-social/core/server/youtube/register` (12.12-06: `registerYouTubeVideo`, the one insert of a library row)
- `@rede-social/core/ui`

The feed names no `videos` package (MOD-01, MOD-02): a Short's library row is reached only through the kernel files above and
the shared `@rede-social/contracts/youtube` rule (the one video id parser, imported, never copied).

## Navigation

- One TOPBAR slot, the lupa (D-939, SRCH-19): href `/busca`, label Buscar, icon `search`, order 8, no
  badge. It sits between Loja (5) and Notificações (10), is not a fixed top slot (the administrator's
  phone layout may move or hide it), and is a slot, never a tab, so no BottomNav or rail budget is
  spent. It is listed only while the feed is enabled for the tenant, so with the feed off, or in the
  platform shell, there is no lupa.
- No tab entry: the feed itself is the Início page (href `/inicio`).
- Home slot at order 10: the feed list, after the stories row (5) and the next-event card (7).

## Jobs

- `feed.unfurl-link` (`feedUnfurlJob`): runs in the worker, fetches the link-preview metadata with
  the SSRF-guarded client and fills the `feed_link_previews` row `createPost` created.
- Sweep functions: none.

## Reuse

The worked example lives in `packages/reuse-fixture`. A host app must provide: a request id and a
per-request logger, `flushEventsAfterHandler`, an `onError` rendering `errorEnvelope`,
`setPermissionResolver` with the kernel grants plus `defaultRolePermissions` (`admin_tenant`:
`feed.post.create`, `feed.post.manage`) and, to make members authors, the `social` branch that adds
both to role `member`, the manifest's `events`
subscribed on the bus, its job names registered with `registerJobQueues`, and
`.route('/v1/feed', feedRoutes)`. The routes carry their own `requireAuth`, `requireModule('feed')`
and `requirePermission` chain. Unlike events, the feed's tables have hand-written foreign keys into
the communities and stories tables, so copying it alone also needs those tables (or the migrations
adjusted).
