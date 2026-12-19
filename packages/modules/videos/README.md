# @rede-social/module-videos

The tenant's library of YouTube videos (Phase 12.12, VID-01..): the admin imports videos from the
customer's channel by pasting a link, the Videos list shows them, a long video can be attached to a lesson,
a live or an event, and a Short becomes a Reels post. The module is on for every tenant (D-1001); turning
it off hides the admin's import and leaves what was already published untouched.

**This package holds no tables of its own.** The tables, the reader and the availability rechecks are KERNEL
code (`@rede-social/core/server/youtube/*`), because the feed, the courses and the events read the same
rows. The package owns the staff routes (plans 04 and 05: the import, the destinations and the picker), the
member routes (plan 05: the Vídeos section, one video, the home facts and the re-check), their contracts and
the manifest; the UI arrives with plan 14.

The destinations engine (`server/destinations.ts`) reads the lessons, lives and events of a tenant and the store
and payment link tables with RAW, READ-ONLY SQL and imports no other module's package or schema (MOD-02, the
feed's join on `communities` is the precedent); the only tables it writes are the kernel's own.

## Contracts

The package's `exports` map is the whole public surface; nothing else may be imported.

| Subpath | What it holds |
|---|---|
| `./module` | `videosModule`, the manifest |
| `./contracts` | the permission names `VIDEOS_PERMISSIONS` (`videos.manage`), the machine words `VIDEOS_ISSUE_SET` and the DTOs. Staff: `youtubeReadBodySchema` (re-exported), `youtubeLinkReadSchema`, `manageVideoQuerySchema`, `manageVideoSchema`, `manageVideoListSchema`, `manageVideoDetailSchema`, `patchVideoBodySchema`, `recheckResultSchema`, `importVideoBodySchema`, `destinationsBodySchema`, `setDestinationsBodySchema`, `destinationSchema`, `destinationsViewSchema`, `targetQuerySchema`, `targetOptionsSchema`. Member: `memberVideoSchema`, `memberVideoListSchema`, `memberVideoQuerySchema`, `memberVideoParamSchema`, `videosHomeSchema`, `memberRecheckBodySchema` |
| `./server` | `videosRoutes` |

The id rule, the length caps, the closed vocabularies and the cover URL builder live in
`@rede-social/contracts/youtube`, because the kernel, the API and the web all read them.

`videos.manage` is composed for `admin_tenant` only, by construction (D-989); a `support_tenant` and a
`member` never get it.

## Routes

Mounted at `/v1/videos`. Every staff route lives under `/v1/videos/manage/*` and sits behind `requireAuth`,
`requireModule('videos')` and `requirePermission('videos.manage')`, in that order (the guard answers before
the body is validated). `videos.manage` is composed for `admin_tenant` only, so a support user and a member
get `403` on every route even with `social` effective; with the module off every authenticated caller gets
`404 MODULE_DISABLED`. Every write re-reads the live `tenant_modules` row in its own transaction, and every
import and destinations write first takes the tenant advisory lock `videos:{tenantId}`, so two admins never
interleave (two imports of one id end with one `201` and one `409 already_imported`, two featuring calls end
with exactly one featured video).

The member routes (`GET /`, `GET /home`, `GET /{id}`, `POST /recheck`) sit behind `requireAuth` and
`requireModule('videos')` and carry NO permission: any authenticated member of the tenant, whatever the role.
They are registered after every `manage` route, `/home` and `/recheck` before `/{id}`, and the id parameter is a
uuid, so `manage`, `targets`, `home` and `recheck` are never taken for an id.

| Route | Permission | What |
|---|---|---|
| `POST /manage/youtube/read` | `videos.manage` | reads one pasted link (`{ url }`): the id is parsed first, one oEmbed read answers title, channel, suggested kind and certainty, plus `duplicate` when the id is already a live row; `invalid_link`, `not_found` and `embedding_off` are `400` with `details.videos`, a title that could not be read is a normal `200` with `titleUnavailable` |
| `GET /manage` | `videos.manage` | the live library, Shorts included, newest first in keyset pages (`limit` 20, at most 50); each item carries the link counts and, for a Short, `postId` and `captionExcerpt` |
| `GET /manage/{id}` | `videos.manage` | one video with its `description` and `linkRows`; a foreign, removed or unknown id is the bare `404` |
| `PATCH /manage/{id}` | `videos.manage` | title and description only (strict body, the kind is fixed after saving); re-reads availability from the server's own oEmbed answer; a Short is `409 short_uses_post` |
| `DELETE /manage/{id}` | `videos.manage` | soft-deletes the row and deletes its links in one transaction; a second delete is `404`; a Short is `409 short_uses_post` |
| `POST /manage/{id}/recheck` | `videos.manage` | the administrator's re-check, no cooldown: `{ status }` one of `ok`, `still_unavailable`, `could_not_read`, `unchanged` |
| `POST /manage` | `videos.manage` | imports ONE long video: `{ videoId, title, description?, destinations: { section, lessons, lives, events } }` (strict, at least one place, a Short is published by the feed); oEmbed is read first and `not_found` or `embedding_off` refuse it, then one transaction inserts the row, the links and the availability stamp; `201`, a second live import of the id is `409 already_imported` |
| `GET /manage/targets` | `videos.manage` | the destination picker: `kind` (`lesson`, `live`, `event`), `q` (at most 80 characters, substring of the title), `limit` (at most 30); `{ items }` with `id`, `title`, `context?`, `startsAt?`, `gated`, `hasVideo?`, the tenant's live targets only |
| `GET /manage/{id}/destinations` | `videos.manage` | where the video appears: `{ section, featured, items }` with the labelled places in a fixed order (kind, title, id) |
| `PUT /manage/{id}/destinations` | `videos.manage` | replaces the link set and the Section flag as a whole: `{ section, lessons, lives, events, featured }`; `unknown_target` for any id that is not a live target of the tenant (one word for a foreign and an unknown id), `no_destination` for an empty set, `featured_needs_section`, `short_uses_post`; featuring one video clears the tenant's previous one |
| `GET /` | member | the Vídeos section: live long videos in the Section, newest first, keyset (`limit` 20, at most 50); `{ items: [{ id, videoId, title, description?, unavailable? }], nextCursor }` |
| `GET /home` | member | `{ hasVisible?: true, featured? }`, every key absent when it does not apply |
| `GET /{id}` | member | one Section video with its description; anything else (a destination-only video, a Short, a removed or another tenant's row) is the bare `404`, whatever the caller's role |
| `POST /recheck` | member | `{ videoId }` and nothing else: the server claims a 300-second cooldown, reads oEmbed itself and answers `{ status }`; an id the tenant never imported answers `unchanged` |

## Events emitted

None.

## Events consumed

- Manifest subscriptions: none.
- Notification sources: none.
- Notification retractions: none.

## Flag key

`videos` in `tenant_modules`. No `requires`: a long video in a lesson works whatever other module is on.

## Kernel dependencies

- `@rede-social/core/db/tenant-tx`
- `@rede-social/core/server/auth/context`
- `@rede-social/core/server/auth/require-auth`
- `@rede-social/core/server/http/api-error`
- `@rede-social/core/server/modules/manifest`
- `@rede-social/core/server/modules/require-module`
- `@rede-social/core/server/paging`
- `@rede-social/core/server/rbac/permissions`
- `@rede-social/core/server/youtube/availability`
- `@rede-social/core/server/youtube/limits`
- `@rede-social/core/server/youtube/oembed`
- `@rede-social/core/server/youtube/reader`
- `@rede-social/core/server/youtube/register`

## Navigation

- None. The module has no shell entry: the Videos list is an existing screen.

## Jobs

- None.

## Reuse

The worked example of mounting a module lives in `packages/reuse-fixture`. A host app must provide the
kernel tables of Phase 12.12 once they exist, a request id and a per-request logger.
