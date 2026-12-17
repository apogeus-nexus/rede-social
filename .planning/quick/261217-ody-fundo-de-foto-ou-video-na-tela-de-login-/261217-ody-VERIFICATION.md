---
phase: quick-261217-ody
verified: 2026-12-17T21:56:45Z
status: human_needed
score: 7/8 must-haves verified
behavior_unverified: 1
overrides_applied: 0
covered_files:
  - ".planning/quick/261217-ody-fundo-de-foto-ou-video-na-tela-de-login-/261217-ody-PLAN.md"
  - ".planning/quick/261217-ody-fundo-de-foto-ou-video-na-tela-de-login-/261217-ody-SUMMARY.md"
  - "apps/api/src/routes/admin/branding.ts"
  - "apps/api/src/routes/public.ts"
  - "apps/api/tests/admin-lane-inventory/platform.ts"
  - "apps/api/tests/integration/isolation.test.ts"
  - "apps/api/tests/integration/login-background.test.ts"
  - "apps/api/tests/integration/move-copy.test.ts"
  - "apps/api/tests/integration/move-helpers.ts"
  - "apps/api/tests/integration/project-bootstrap.test.ts"
  - "apps/api/tests/integration/projects-setup.ts"
  - "apps/api/tests/isolation-inventory.ts"
  - "apps/api/tests/unit/isolation-inventory.test.ts"
  - "apps/web/app/(app)/configuracoes/marca/actions.ts"
  - "apps/web/app/(app)/configuracoes/marca/page.tsx"
  - "apps/web/app/(auth)/AuthBackground.test.tsx"
  - "apps/web/app/(auth)/AuthBackground.tsx"
  - "apps/web/app/(auth)/layout.test.tsx"
  - "apps/web/app/(auth)/layout.tsx"
  - "apps/web/components/admin/LoginBackgroundCard.test.tsx"
  - "apps/web/components/admin/LoginBackgroundCard.tsx"
  - "apps/web/lib/login-background.test.ts"
  - "apps/web/lib/login-background.ts"
  - "apps/web/lib/tenant-host.test.ts"
  - "apps/web/lib/tenant-host.ts"
  - "apps/web/lib/upload.test.ts"
  - "apps/web/lib/upload.ts"
  - "apps/web/messages/pt-BR/admin.loginBackground.json"
  - "apps/web/messages/pt-BR/common.loginBackground.json"
  - "docs/DEPLOY.md"
  - "packages/contracts/src/branding.ts"
  - "packages/contracts/src/login-background.ts"
  - "packages/contracts/tests/login-background.test.ts"
  - "packages/core/server/branding/index.ts"
  - "packages/core/server/branding/login-background.ts"
  - "packages/core/server/platform/branding.ts"
  - "packages/core/server/projects/move/plan.ts"
  - "packages/core/server/projects/move/rewrite.ts"
  - "packages/core/server/projects/precheck.ts"
  - "packages/core/server/projects/steps.ts"
  - "packages/core/tests/login-background-keys.test.ts"
  - "packages/core/tests/move-rewrite.test.ts"
  - "supabase/config.toml"
  - "supabase/migrations/20261217205330_login_background_bucket.sql"
  - "supabase/migrations/meta/20261217205330_snapshot.json"
  - "supabase/migrations/meta/_journal.json"
  - "supabase/tests/249-login-background-bucket.sql"
covered_digest: "v1:sha256:470e5780cb9433f56adfd7c3fb38dfb9246adb27b49bfeabeccdc179387f2168"
behavior_unverified_items:
  - truth: "The saved background shows faded behind every public page; video and YouTube play muted, looping, inline; the form stays readable in light and dark and does not move"
    test: "On a tenant host, save a photo, an MP4 and a YouTube link in turn and open /entrar on desktop, Android and iPhone, in light and dark"
    expected: "Media visible and faded, plays without sound and loops, no controls, form readable and in the same place; still photo only under reduced motion"
    why_human: "Markup and classes are tested; no browser ran, so autoplay, loop, layout and contrast were never observed"
human_verification:
  - test: "Login screen with each of the three background types, light and dark, on desktop and real phones"
    expected: "Faded background, muted and looping, form readable and unmoved; iOS Low Power Mode may block autoplay"
    why_human: "Visual appearance and device autoplay"
  - test: "Configurações, Marca, section 'Fundo da tela de login' in a real browser: upload a photo, a video above 6 MB (TUS), paste a link, remove"
    expected: "Progress, preview and toast for each; removal restores today's login screen"
    why_human: "The browser transfer (CORS, TUS above 6 MiB) is only stubbed in committed tests"
---

# Quick 261217-ody: login screen background, verification report

**Goal:** the tenant's admin can set a background on the login screen: a photo (upload), a video file (upload) or a YouTube link, muted and looping.

**Status:** human_needed. The code delivers the goal and no blocker was found. What remains is visual and on-device.

**Range:** `5a837307..HEAD` (9948f0a5, ef466454, e77504b7). Initial verification.

## Observable truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Marca has its own section with Nenhum, Foto, Vídeo, YouTube, preview and removal; no platform UI | VERIFIED | `LoginBackgroundCard.tsx` rendered by `marca/page.tsx` with four real server actions; card tests pass; no platform route added |
| 2 | Saved media shows faded behind public pages, plays muted and looping, form stays readable and unmoved | PRESENT, BEHAVIOR UNVERIFIED | `AuthBackground.tsx` (fixed, -z-10, opacity-20, muted/loop/playsInline) wired in `(auth)/layout.tsx`; not observed in a browser |
| 3 | Nothing set, platform and generic hosts unchanged; reduced motion hides video and YouTube, keeps photo | VERIFIED | `background` only when `brand.tenant`; `relative isolate` added only then; `motion-reduce:hidden` on video and iframe only; layout tests pass |
| 4 | Only the 11-char id is stored; watch, youtu.be, shorts, embed accepted; URL built by our code on youtube-nocookie | VERIFIED | `parseYouTubeVideoId`, schema regex on read and write, `youtubeBackgroundSrc` re-checks the id |
| 5 | Other brand saves keep the background and vice versa | VERIFIED | Integration case (colours, phone menu, platform look) passed in my run; logo and icon writers rebuild from `resolveBranding`, which carries the key. See warning W1 for concurrency |
| 6 | Files go straight to a signed URL in the tenant's project; type and size enforced per kind on the stored object; logo bucket keeps 2 MiB | VERIFIED | `completeLoginBackgroundUpload`; integration cases for mismatch, over 5 MiB and kind/extension passed; pgTAP 060 and 249 pass |
| 7 | No completion deletes the saved file | VERIFIED | Early return on the saved key plus `removeLoginObjectUnlessSaved`; "twice" and "bad bytes keep saved" cases passed. See I1 |
| 8 | Deploy skew never costs the public brand | VERIFIED | Key emitted only when set and `include=loginBackground`; `.catch(undefined)` on read; integration asserts both forms |

**Score:** 7/8 (1 present, behavior unverified).

## Artifacts and wiring

All plan artifacts exist, are substantive and are wired: contract, the single locked writer `writeLoginBackground`, five admin routes, the migration, `AuthBackground`, `LoginBackgroundCard`. All four key links hold (`include=loginBackground`, `resolveBranding` carry, layout to `AuthBackground`, bucket in `REQUIRED_BUCKETS`, `OWN_BUCKETS`, `MOVE_BUCKETS` and the origin rewrite). Message files are picked up by the directory loader in `apps/web/i18n/messages.ts`. The service worker caches only the `branding` bucket, so the new media stays out of it. CSP already allows the host project's storage origin for images, media and connections, and youtube-nocookie for frames.

## Security

| Check | Result |
|-------|--------|
| Tenant prefix isolation | Key is built server-side from the session tenant; `assertLoginBackgroundKey` runs before Storage calls; the upload id regex admits no separator. The isolation case (foreign upload id is 404, host mismatch refused) passed |
| Admin only | All five routes carry `manage`; member and support get 403 (isolation case) |
| Type and size on the stored object | Kind comes from the id; stored size, content type and bytes are checked at complete |
| Overwrite after verification | Not possible: the local storage server takes `upsert` from the signed token (false) for both PUT and TUS |
| Storage policies | `storage.objects` has no policy at all, so no anonymous or member listing or writing |
| Iframe and media URL | Iframe URL built from a validated id; media URL written only from `getPublicUrl`; no route accepts a media URL |
| by-host | Adds only the background itself, only when asked; its URL carries the tenant uuid, as branding URLs already do |

## The red pgTAP and integration gates

**Conclusion: I found nothing in them caused by this change.**

Re-run by me on the current local database: pgTAP 9 failed assertions in 5 files; the 17 integration files the executor's failures come from, 34 failed and 502 passed. The executor's realtime-partition failures (25 pgTAP, 1 integration) no longer occur, which fits his diagnosis.

| Failures | Cause, checked with read-only queries |
|----------|----------------------------------------|
| 11 admin "403" tests | `admin@rede-demo.local` has a `platform_admins` row (2026-12-01) |
| 18 stories, events, feed budget, isolation | No future event (latest ends 2026-11-18) and one leftover live story |
| 2 store | Leftover `rede-lab` products |
| 1 moderation log | 1563 rows against a 500-page walk |
| 1 move-copy | `account_missing` from a `member_blocks` row dated 2026-11-20 |
| 1 move-rollback | Accounts with no membership in the local database (14 now); `login-background` holds 0 objects |
| pgTAP 090, 130, 141, 232 | Query plans choosing an index by name; the migration adds no table or index |
| pgTAP 154 | Leftover log rows |

Base comparison, which the executor did not do: the production commit `75cea0db` passed Deploy API, including the fresh-seed database job, on 2026-12-17 (apogeus-nexus). Between it and the task base `5a837307` nothing changed under `apps/api` or `supabase` (only `packages/core` UI and its tests).

Limits of this conclusion:
- The move-copy and move-rollback cases abort locally before their later assertions, so those are proven only by CI.
- The `e2e-pwa` job also gates the deploy and was not run (no Playwright browser). With no background saved the login markup is unchanged.

## Other checks run

| Check | Result |
|-------|--------|
| `login-background.test.ts` (integration) | 10/10 passed |
| Isolation case "quick sweep: login background" | passed |
| contracts tests, core key and rewrite tests, web auth/card/upload/messages tests, API inventories | 707, 18, 1856, 30 passed |
| lint, boundaries (and negative), guard lanes, hooks, workflows, UI literals, typecheck | all exit 0 |
| Debt markers, commit attribution trailers | none |

The web build and `check:static-routes` were not repeated.

## Findings (none blocking)

| Id | Severity | Finding |
|----|----------|---------|
| W1 | Warning | `completeBrandingUpload`, `applyBrandColors` and `removeIconOverride` in `platform/branding.ts` read `branding` without a row lock and write the whole object back. A background save landing in between is reverted, possibly to a file already deleted. Narrow window; the pattern predates this task (`phoneMenu`) |
| I1 | Info | `removeLoginObjectUnlessSaved` releases the row lock before removing the object. Only concurrent completes of the same id could hit it |
| I2 | Info | An upload never completed, or a signed token reused after a rejection (2 h), leaves an unverified object of up to 20 MiB in the admin's own public prefix. Same pattern as the logo uploads |
| I3 | Info | `isMp4` accepts any `ftyp` brand except QuickTime, so HEIC, AVIF or M4A labelled `video/mp4` would be saved and not play. HEVC likewise (disclosed in SUMMARY) |
| I4 | Info | No test moves a tenant that holds a real login-background object; bucket lists and URL rewrite are covered separately |

## Release notes for the owner

The migration must reach every tenant project before the API, and both web and API must be live. Nothing was pushed. An API rollback would drop a saved background on the next brand save.

---

_Verifier: Claude (gsd-verifier). Not committed. The integration runs wrote their usual rows to the local database; no saved background and no `login-background` object remains._
