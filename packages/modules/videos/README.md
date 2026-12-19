# @rede-social/module-videos

The tenant's library of YouTube videos (Phase 12.12, VID-01..): the admin imports videos from the
customer's channel by pasting a link, the Videos list shows them, a long video can be attached to a lesson,
a live or an event, and a Short becomes a Reels post. The module is on for every tenant (D-1001); turning
it off hides the admin's import and leaves what was already published untouched.

**This package is a skeleton so far.** It holds the manifest and the permission names. The tables arrive
with plan 02, the kernel reader with plan 03, the admin routes with plan 04 and the UI with plan 14.

## Contracts

The package's `exports` map is the whole public surface; nothing else may be imported.

| Subpath | What it holds |
|---|---|
| `./module` | `videosModule`, the manifest |
| `./contracts` | the permission names `VIDEOS_PERMISSIONS` (`videos.manage`) |

The id rule, the length caps, the closed vocabularies and the cover URL builder live in
`@rede-social/contracts/youtube`, because the kernel, the API and the web all read them.

`videos.manage` is composed for `admin_tenant` only, by construction (D-989); a `support_tenant` and a
`member` never get it.

## Routes

None yet; plan 04 mounts the admin routes under `/v1/videos/manage`.

## Events emitted

None.

## Events consumed

- Manifest subscriptions: none.
- Notification sources: none.
- Notification retractions: none.

## Flag key

`videos` in `tenant_modules`. No `requires`: a long video in a lesson works whatever other module is on.

## Kernel dependencies

- `@rede-social/core/server/modules/manifest`

## Navigation

- None. The module has no shell entry: the Videos list is an existing screen.

## Jobs

- None.

## Reuse

The worked example of mounting a module lives in `packages/reuse-fixture`. A host app must provide the
kernel tables of Phase 12.12 once they exist, a request id and a per-request logger.
