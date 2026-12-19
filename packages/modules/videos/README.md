# @rede-social/module-videos

The tenant's library of YouTube videos (Phase 12.12, VID-01..): the admin imports videos from the
customer's channel by pasting a link, the Videos list shows them, a long video can be attached to a lesson,
a live or an event, and a Short becomes a Reels post. The module is on for every tenant (D-1001); turning
it off hides the admin's import and leaves what was already published untouched.

**This package holds no tables of its own.** The tables, the reader and the availability rechecks are KERNEL
code (`@rede-social/core/server/youtube/*`), because the feed, the courses and the events read the same
rows. The package owns the staff routes (plan 04), their contracts and the manifest; the member routes
arrive with plan 05 and the UI with plan 14.

## Contracts

The package's `exports` map is the whole public surface; nothing else may be imported.

| Subpath | What it holds |
|---|---|
| `./module` | `videosModule`, the manifest |
| `./contracts` | the permission names `VIDEOS_PERMISSIONS` (`videos.manage`), the machine words `VIDEOS_ISSUE_SET` and the staff DTOs: `youtubeReadBodySchema` (re-exported), `youtubeLinkReadSchema`, `manageVideoQuerySchema`, `manageVideoSchema`, `manageVideoListSchema`, `manageVideoDetailSchema`, `patchVideoBodySchema`, `recheckResultSchema` |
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
`404 MODULE_DISABLED`. Every write re-reads the live `tenant_modules` row in its own transaction.

| Route | Permission | What |
|---|---|---|
| `POST /manage/youtube/read` | `videos.manage` | reads one pasted link (`{ url }`): the id is parsed first, one oEmbed read answers title, channel, suggested kind and certainty, plus `duplicate` when the id is already a live row; `invalid_link`, `not_found` and `embedding_off` are `400` with `details.videos`, a title that could not be read is a normal `200` with `titleUnavailable` |
| `GET /manage` | `videos.manage` | the live library, Shorts included, newest first in keyset pages (`limit` 20, at most 50); each item carries the link counts and, for a Short, `postId` and `captionExcerpt` |
| `GET /manage/{id}` | `videos.manage` | one video with its `description` and `linkRows`; a foreign, removed or unknown id is the bare `404` |
| `PATCH /manage/{id}` | `videos.manage` | title and description only (strict body, the kind is fixed after saving); re-reads availability from the server's own oEmbed answer; a Short is `409 short_uses_post` |
| `DELETE /manage/{id}` | `videos.manage` | soft-deletes the row and deletes its links in one transaction; a second delete is `404`; a Short is `409 short_uses_post` |
| `POST /manage/{id}/recheck` | `videos.manage` | the administrator's re-check, no cooldown: `{ status }` one of `ok`, `still_unavailable`, `could_not_read`, `unchanged` |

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
