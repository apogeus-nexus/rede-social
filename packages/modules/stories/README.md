# @rede-social/module-stories

The tenant's 24-hour stories (STORY-01..05) and their highlights. The admin publishes an image or
video story that members see in the Início circle row until `expires_at`; expiry is a predicate, not
a job. Members mark stories seen, like them and comment on them (comments live in the feed's comment
table with a story triple). The author removes their own comment; a moderator with
`moderation.manage` removes anyone's, and that path writes the kernel moderation-log row in the same
transaction. Highlights keep chosen stories past their expiry, placed on Início or on a community.

## Views

A view is one `story_views` row per member and story, written when the viewer shows the story. The
API reads only the caller's own rows (the ring's seen state). Since 08.7-06 the tenant admin's panel
(the dashboard module's nightly build) shows a story's unique views as totals only, with the
viewers' band split merged under the privacy floor of 5: who viewed which story is still never
revealed, by any route, payload, list or log line.

## Contracts

| Subpath | What it holds |
|---|---|
| `./module` | `storiesModule`, the manifest |
| `./contracts` | Zod schemas and constants shared with the web app |
| `./server` | `storiesRoutes` and the main service functions |
| `./ui` | `StoriesStrip`, `StoryCircle`, `StoryMonogram`, `StoryViewer`, `StoryProgressBars`, `StoryHistoryRow`, `useStoryClock`, `HighlightSheet`, `HighlightEditSheet`, `HighlightManageList`, `HighlightMembershipList`, `HighlightStoryThumb`, `HighlightTitleStep` |
| `./db` | Drizzle tables `stories`, `storyViews`, `storyHighlights`, `storyHighlightItems` with their RLS policies |

Main contract names (`./contracts`): `publishStorySchema`, `storyQuerySchema`, `storySummarySchema`,
`storyPageSchema`, `markStoriesSeenSchema`, `storyLikeResultSchema`, `createStoryCommentSchema`,
`storyCommentsQuerySchema`, `storyCommentSchema`, `storyCommentPageSchema`,
`createStoryHighlightSchema`, `updateHighlightSchema`, `reorderHighlightsSchema`,
`highlightListQuerySchema`, `highlightListSchema`, `highlightSummarySchema`,
`highlightDetailSchema`, `highlightMembershipResultSchema`, `highlightCoverSchema`,
`storyHighlightIdsSchema`, the Explorar row's `storyAuthorCircleSchema`, `storyAuthorsPageSchema`,
`storyAuthorsQuerySchema`, `authorStoriesSchema` and `STORY_AUTHORS_PAGE_SIZE` (10-08), the permission names `STORY_PERMISSIONS` (`stories.story.publish`,
`stories.story.manage`), the refusal vocabularies `STORY_ISSUES`, `STORY_COMMENT_ISSUES`,
`STORY_HIGHLIGHT_ISSUES`, and `STORIES_NOTIFICATION_KINDS`.

Main server names (`./server`): `storiesRoutes`, `listActiveStories`, `listOwnStories`, `getStory`,
`publishStory`, `deleteStory`, `listStoryAuthors`, `listAuthorStories` (Explorar's story row: one circle per
author, then one author's live stories, 10-08). Comment, like, view and highlight handlers are reached through the
routes only.

**Phase 10 (member stories, D-705, D-713..D-717).** A story has a `visibility`: `tenant` (the organization's, the
default of every row, read by the whole tenant in the Início strip) or `followers` (a member's story, published only
while `social` is on, read by its author, its live followers and the moderator, and listed in Explorar by the authors
read, never in Início). The authors read (`GET /v1/stories/authors`, `GET /v1/stories/authors/{membershipId}`) is
follow-bound for a member and open to every live member for the moderator; with `social` off both answer
`404 MODULE_DISABLED`. A member saves their own story in a highlight of their OWN community (the highlight owner seam:
`resolveHighlightPlace` answers 404 for a miss, 403 unless the caller is the creator of that member community or may
`stories.story.manage` on an organization place, then the archived refusal), and a story held by a community highlight
stays readable by everyone who reads the community after its 24 hours, with `social` on or off. The story wire never
carries another member's user id: `authorUserId` is null unless the caller is the author, and a member story names its
author as `author { membershipId, displayName, avatarUrl }` (A7; the web deploys first for this one change). The own
history is `GET /v1/stories/mine`; the catalog of places a caller may curate is scoped by caller.

**Phase 12.10 (the redirect button on a story, D-966, D-967, D-974, D-978, D-979, D-982).** A story published by the
organization may carry one optional button: a free label of at most 24 code points and an https link. The rule (the label
cap, the normaliser, the https test and the refusal vocabulary) lives once in the kernel subpath
`@rede-social/contracts/redirect-button`, which this module imports and never copies; a story has no app-page picker,
no kind and no page key.
- **Write.** `publishStorySchema` takes ONE nested optional key `redirect` (the kernel's `{ label, url }` input, whole or
  absent, or `null`). Only an `admin_tenant` may name it at all: any other caller that names it, a button or `null`, is
  refused `400 VALIDATION_FAILED` with `details.story = 'member_no_redirect'` as the first refusal of `publishStory`,
  before any statement runs (the role is the control; no permission was added, and the table's CHECK is the backstop).
  A half-filled or invalid button is `details.redirect` with one word of the kernel vocabulary and nothing is stored.
  `publishStory` writes its row with a hand-written insert, so that statement names `redirect_label` and `redirect_url`.
- **Read.** Every read of a story (the strip, the story page, the admin's history, the author read, a highlight's story
  list and the publish answer) goes through `storyProjection` and `toStory`, which add the two columns and answer
  `redirect: { label, href }` (exactly those two keys). The key is OMITTED, never `null`, when the story has no button, so
  a button-less story is byte-identical to before and either release order of web and API keeps parsing. No statement or
  join was added, and the strip budget is unchanged.
- **Fixed at publish (D-978).** No route edits a published story: a wrong link is fixed by deleting the story and
  publishing again. A story saved into a highlight, at publish or later, keeps its button there (D-979).
- **No tap is counted:** nothing stores, accepts or returns a view, click or tap counter, a schedule or an editor.

## Events emitted

- `story.published`: `tenantId`, `storyId`, `authorUserId`, `mediaKind`, `expiresAt`
- `story.deleted`: `tenantId`, `storyId`, `authorUserId`, `actorUserId`
- `story.liked` and `story.unliked`: `tenantId`, `storyId`, `storyAuthorUserId`, `actorUserId`
- `story.commented`: `tenantId`, `storyId`, `commentId`, `storyAuthorUserId`, `actorUserId`
- `story.comment_deleted`: `tenantId`, `storyId`, `commentId`, `actorUserId`
- `highlight.created`: `tenantId`, `highlightId`, `communityId`, `actorUserId`
- `highlight.updated`: `tenantId`, `highlightId`, `actorUserId`
- `highlight.reordered`: `tenantId`, `communityId`, `actorUserId`
- `highlight.deleted`: `tenantId`, `highlightId`, `communityId`, `actorUserId`
- `story.highlighted` and `story.unhighlighted`: `tenantId`, `storyId`, `highlightId`, `actorUserId`

## Events consumed

- Manifest subscriptions (log the shape only): `story.published`, `story.deleted`, `story.liked`,
  `story.unliked`, `story.commented`, `story.comment_deleted`, `highlight.created`,
  `highlight.updated`, `highlight.reordered`, `highlight.deleted`, `story.highlighted`,
  `story.unhighlighted`.
- Notification sources (handed to the notifications module through the kernel seam):
  `story.published`, `story.commented`.
- Notification retractions: `story.deleted`, `story.comment_deleted`.

## Flag key

`stories` in `tenant_modules`. No `requires`.

## Kernel dependencies

- `@rede-social/contracts/redirect-button` (12.10: the story button's `redirectStoryInputSchema`, `reduceStoryRedirect`
  and `REDIRECT_ISSUE_SET`; a kernel contracts subpath, never a module)
- `@rede-social/core/db/community-gate`
- `@rede-social/core/db/rls`
- `@rede-social/core/db/schema`
- `@rede-social/core/db/social-gate` (10-04: `SOCIAL_ENABLED`, the SQL `app.social_enabled()` term of the story
  insert gate in the schema's policies)
- `@rede-social/core/db/tenant-tx`
- `@rede-social/core/server/auth/context`
- `@rede-social/core/server/auth/require-auth`
- `@rede-social/core/server/events/bus`
- `@rede-social/core/server/http/api-error`
- `@rede-social/core/server/logging`
- `@rede-social/core/server/moderation/log`
- `@rede-social/core/server/modules/flags-cache`
- `@rede-social/core/server/modules/manifest`
- `@rede-social/core/server/modules/require-module`
- `@rede-social/core/server/notifications/source`
- `@rede-social/core/server/paging`
- `@rede-social/core/server/rbac/permissions`
- `@rede-social/core/server/safety/limits` (10-07: `storyPublishLimiter`, the member publish ceiling)
- `@rede-social/core/ui`

## Navigation

- No nav entry: the publish door is the strip's own circle, not a tab.
- Home slot at order 5: the stories circle row at the top of Início (`/inicio`).

## Jobs

- Jobs: none (expiry is the `expires_at` predicate).
- Sweep functions: none.

## Reuse

The worked example lives in `packages/reuse-fixture`. A host app must provide: a request id and a
per-request logger, `flushEventsAfterHandler`, an `onError` rendering `errorEnvelope`,
`setPermissionResolver` with the kernel grants plus `defaultRolePermissions` (`admin_tenant`:
`stories.story.publish`, `stories.story.manage`), the manifest's `events` subscribed on the bus, and
`.route('/v1/stories', storiesRoutes)`. The routes carry their own `requireAuth`,
`requireModule('stories')` and `requirePermission` chain. Story comments are rows of the feed's
comment table and highlights may name a community, so copying stories alone also needs those tables
(or the migrations adjusted).
