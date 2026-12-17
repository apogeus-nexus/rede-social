---
phase: quick-261217-ody
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - packages/contracts/src/login-background.ts
  - packages/contracts/src/branding.ts
  - packages/contracts/tests/login-background.test.ts
  - packages/core/server/branding/login-background.ts
  - packages/core/server/branding/index.ts
  - packages/core/server/platform/branding.ts
  - packages/core/server/projects/steps.ts
  - packages/core/server/projects/precheck.ts
  - packages/core/server/projects/move/plan.ts
  - packages/core/server/projects/move/rewrite.ts
  - packages/core/tests/login-background-keys.test.ts
  - packages/core/tests/move-rewrite.test.ts
  - apps/api/src/routes/admin/branding.ts
  - apps/api/src/routes/public.ts
  - apps/api/tests/isolation-inventory.ts
  - apps/api/tests/admin-lane-inventory/platform.ts
  - apps/api/tests/unit/isolation-inventory.test.ts
  - apps/api/tests/integration/login-background.test.ts
  - apps/api/tests/integration/isolation.test.ts
  - apps/api/tests/integration/projects-setup.ts
  - apps/api/tests/integration/move-helpers.ts
  - apps/api/tests/integration/move-copy.test.ts
  - apps/api/tests/integration/project-bootstrap.test.ts
  - supabase/migrations/<timestamp>_login_background_bucket.sql
  - supabase/migrations/meta/_journal.json
  - supabase/migrations/meta/<timestamp>_snapshot.json
  - supabase/config.toml
  - supabase/tests/249-login-background-bucket.sql
  - apps/web/lib/tenant-host.ts
  - apps/web/lib/tenant-host.test.ts
  - apps/web/lib/login-background.ts
  - apps/web/lib/login-background.test.ts
  - apps/web/lib/upload.ts
  - apps/web/lib/upload.test.ts
  - apps/web/app/(auth)/AuthBackground.tsx
  - apps/web/app/(auth)/AuthBackground.test.tsx
  - apps/web/app/(auth)/layout.tsx
  - apps/web/app/(auth)/layout.test.tsx
  - apps/web/app/(app)/configuracoes/marca/page.tsx
  - apps/web/app/(app)/configuracoes/marca/actions.ts
  - apps/web/components/admin/LoginBackgroundCard.tsx
  - apps/web/components/admin/LoginBackgroundCard.test.tsx
  - apps/web/messages/pt-BR/admin.loginBackground.json
  - apps/web/messages/pt-BR/common.loginBackground.json
  - docs/DEPLOY.md
autonomous: true
requirements: [QUICK-261217-ody]
tags: [feat, branding, login, storage, quick]

estimate:
  tokens: 180000
  raw_tokens: 180000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "On Configurações → Marca the tenant admin has a section of its own for the login screen background: Nenhum, Foto, Vídeo or YouTube, with a preview of what is saved and a way to remove it (D-02). The platform panel gets no new UI."
    - "A saved photo (JPEG, PNG or WebP, up to 5 MB), MP4 video (up to 20 MB) or YouTube link shows faded behind every public page of that tenant's host; video and YouTube play muted, looping, inline and without controls; the form stays server-rendered, usable, readable in light and dark and in the same position whether the media loads, is slow or fails (D-03, D-04)."
    - "With nothing set, and on platform and generic hosts, the public pages are what they are today. Under prefers-reduced-motion the video and the YouTube player are not shown; a photo still is (D-04)."
    - "For YouTube only the 11-character video id is stored; watch, youtu.be, shorts and embed links are accepted; the iframe URL is always built by our code on youtube-nocookie.com (D-01)."
    - "Saving the display name, colours, logo, icon, look or phone menu (tenant or platform lane) keeps the background, and saving or removing the background keeps all of those (D-02)."
    - "Files go from the browser straight to a signed Storage URL in the tenant's own project; type and size are enforced by the server per kind, on the stored object; the logo and icon bucket keeps its 2 MiB limit (D-03)."
    - "No completion, repeated or refused, ever deletes the file that is currently saved as the background."
    - "Either side of a web/API deploy being newer never costs a tenant its public brand: the by-host answer carries the new key only when it is set AND the web asks for it (D-05)."
  artifacts:
    - path: "packages/contracts/src/login-background.ts"
      provides: "stored shape, YouTube parser, upload body and id contracts"
      contains: "parseYouTubeVideoId"
    - path: "packages/core/server/platform/branding.ts"
      provides: "the one locked jsonb writer and the upload start/complete services"
      contains: "writeLoginBackground"
    - path: "supabase/migrations/<timestamp>_login_background_bucket.sql"
      provides: "the public login-background bucket (20 MiB, jpeg/png/webp/mp4)"
      contains: "login-background"
    - path: "apps/web/app/(auth)/AuthBackground.tsx"
      provides: "the server-rendered decorative background of the public pages"
      contains: "youtubeBackgroundSrc"
    - path: "apps/web/components/admin/LoginBackgroundCard.tsx"
      provides: "the admin section on Marca"
      contains: "SegmentedControl"
  key_links:
    - from: "apps/web/lib/tenant-host.ts"
      to: "apps/api/src/routes/public.ts"
      via: "the include=loginBackground query parameter on by-host"
      pattern: "include=loginBackground"
    - from: "packages/contracts/src/branding.ts"
      to: "packages/core/server/platform/branding.ts"
      via: "resolveBranding carries loginBackground, so the writers that rebuild the whole jsonb keep it"
      pattern: "loginBackground"
    - from: "apps/web/app/(auth)/layout.tsx"
      to: "apps/web/app/(auth)/AuthBackground.tsx"
      via: "rendered only when the host is a tenant with a saved background"
      pattern: "AuthBackground"
    - from: "packages/core/server/projects/move/plan.ts"
      to: "packages/core/server/projects/steps.ts"
      via: "the new bucket is in every bucket list (required, own, moved, origin rewrite)"
      pattern: "login-background"
---

<objective>
The tenant's admin can set a background on the login screen: a photo (upload), a video file (upload) or a YouTube link. Today there is neither a photo nor a video option.

Owner's words (pt-BR): "aqui e so dar para o admin do tenant a opcao de colocar um video como background (... se nao tiver quero foto tbm)", and on how the video is provided: both (link and upload). Every option plays muted and in a loop.

Decision ids used below: D-01 to D-06 are the orchestrator's design decisions 1 to 6 (storage in `tenants.branding`, editor on Marca, signed uploads and limits, public rendering, deploy skew, CSP).

Purpose: each community's login screen carries its own identity.
Output: contract, admin API, a new public bucket with its provisioning lists, the public background, the Marca section.
</objective>

<execution_context>
@/Users/igorvboas/Library/Developer/TRIA/rede_social/.claude/gsd-core/workflows/execute-plan.md
@/Users/igorvboas/Library/Developer/TRIA/rede_social/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
Read first: `./.claude/CLAUDE.md`, `apps/web/AGENTS.md`, and before writing any web code the Next guides under `apps/web/node_modules/next/dist/docs/01-app/`: `01-getting-started/05-server-and-client-components.md`, `01-getting-started/07-mutating-data.md`, `03-api-reference/01-directives/use-server.md`.

Visual model, read only and git-excluded: `reference/mock-v2/apps/web/app/(auth)/AuthBackgroundVideo.tsx` and the `layout.tsx` beside it. Copy the behaviour (faded, inert, hidden for reduced motion, oversized 16:9 cover, scaled past the edges, the player URL parameters). Never copy its video id or any client content: this repository is PUBLIC. Tests use synthetic ids.

Facts established at planning time (do not re-derive):
- `tenants.branding` is rebuilt whole from `resolveBranding(...)` by `completeBrandingUpload`, `applyBrandColors` and `removeIconOverride` in `packages/core/server/platform/branding.ts`. A key the resolver does not carry is ERASED by those saves (`phoneMenu` is the precedent). Look, phone menu, worker icon writes, mirror and move copy merge or copy the jsonb.
- `hostBrandingSchema` and `hostTenantSchema` are strict and the web parses by-host with them; `adminBrandingSchema.tenant.branding` and `bootstrapSchema` use the non-strict `tenantBrandingSchema`, so an older web strips the new key there.
- Vercel deploys the web on push while the API deploy waits for a manual approval, so "web newer than API" can last a long time, and a web rollback gives the reverse.
- CSP (`apps/web/lib/csp.ts`) already allows the host project's storage origin in `img-src`, `media-src` and `connect-src`, and `https://www.youtube-nocookie.com` in `frame-src`. No change (D-06).
- The service worker rule (c) in `apps/web/app/sw.ts` matches only `/storage/v1/object/public/branding/`. A separate bucket keeps large video out of the worker. No change to `sw.ts`.
- The local Supabase stack was running and every existing migration applied locally.
- CLAUDE.md section 4: a plain signed PUT up to 6 MB, TUS above it (`RESUMABLE_THRESHOLD_BYTES` in `@rede-social/contracts/media`). `uploadResumable` in `apps/web/lib/upload.ts` needs the signed upload token and the object path, and hard-codes the `media` bucket name.

Hard rules:
- Every Supabase CLI command takes `--local`, through `bash scripts/supabase.sh`. Never `db reset`, `db push` or `config push`; never touch a hosted project.
- UI strings only in `apps/web/messages/pt-BR/`. No client names or content in committed files.
- Never stage `.claude/`, `.planning/sketches/`, `.planning/debug/`, `reference/`, any `referencia/` folder, `*.docx`, `.DS_Store`. Stage by explicit path.
- One commit per task, `feat(quick-261217-ody): ...`, with no Co-Authored-By trailer and no Claude or Anthropic mention in any commit message. No push. PLAN, SUMMARY and STATE are committed by the orchestrator.
- Do not install Playwright browsers.
- For every vitest run check the EXIT CODE and the "Errors" line, not only the passed count.
</context>

<tasks>

<task type="tracer" tdd="true">
  <name>Task 1: YouTube background, end to end (admin save to login screen)</name>
  <files>packages/contracts/src/login-background.ts, packages/contracts/src/branding.ts, packages/contracts/tests/login-background.test.ts, packages/core/server/platform/branding.ts, apps/api/src/routes/admin/branding.ts, apps/api/src/routes/public.ts, apps/api/tests/isolation-inventory.ts, apps/api/tests/admin-lane-inventory/platform.ts, apps/api/tests/integration/isolation.test.ts, apps/api/tests/integration/login-background.test.ts, apps/web/lib/tenant-host.ts, apps/web/lib/tenant-host.test.ts, apps/web/lib/login-background.ts, apps/web/app/(auth)/AuthBackground.tsx, apps/web/app/(auth)/AuthBackground.test.tsx, apps/web/app/(auth)/layout.tsx, apps/web/app/(auth)/layout.test.tsx, apps/web/app/(app)/configuracoes/marca/page.tsx, apps/web/app/(app)/configuracoes/marca/actions.ts, apps/web/components/admin/LoginBackgroundCard.tsx, apps/web/components/admin/LoginBackgroundCard.test.tsx, apps/web/messages/pt-BR/admin.loginBackground.json, apps/web/messages/pt-BR/common.loginBackground.json</files>
  <behavior>
    - parseYouTubeVideoId: watch (with extra parameters), youtu.be (with a query), shorts and embed (youtube.com, www, m, youtube-nocookie) give the 11-char id, with or without the scheme; other hosts (including a look-alike suffix host), userinfo, a port, a non-http scheme, a short or long id and free text give null.
    - resolveBranding keeps a valid loginBackground, omits the key when absent, and reads a corrupt or unknown-type value as absent without failing the rest of the brand.
    - toHostBranding omits the key unless asked AND set; hostBrandingSchema accepts both forms and drops an unknown background type instead of failing.
    - API: PUT youtube then by-host with the include parameter carries only type and videoId; without the parameter, no key; after DELETE, no key.
    - API: with a background saved, saving colours, the phone menu and (platform lane) the look keeps it; removing it keeps them.
    - Web: no background on platform, generic or failed-lookup hosts, and today's main classes when absent.
  </behavior>
  <action>
Write the failing tests above first, then wire ONE path through every layer.

Contracts (D-01). New pure module `login-background.ts`, re-exported from `branding.ts` with `export *` so the existing `./branding` subpath serves it. Export `loginBackgroundSchema`, a discriminated union on `type`: `photo` with `url`, `video` with `url` (both http or https only) and `youtube` with `videoId` matching exactly 11 of letters, digits, underscore or dash; the type `LoginBackground`; `parseYouTubeVideoId(input)` (rules in behavior; same host set as `packages/modules/feed/server/embed-url.ts` plus youtube-nocookie, which contracts cannot import); and `loginBackgroundYoutubeBodySchema`, strict `{ url }`, trimmed, 1 to 500 characters. All three types exist from this task so the stored shape never changes later. In `branding.ts`: add `loginBackground` to `tenantBrandingSchema` and to `hostBrandingSchema` as optional with `.catch(undefined)` (no default, the `phoneMenu` pattern); add it to `ResolvedBranding` and carry it in `resolveBranding` only when present; give `toHostBranding` a second optional argument `{ loginBackground?: boolean }` and copy the key only when that flag is true and a value exists. No backfill, no table.

Kernel. In `platform/branding.ts` (the only file of this capability allowed to use the admin lane) append, AFTER `removeIconOverride`, one private `writeLoginBackground(tenantId, next or null)`: a single `withAdminTx` site that locks the row `for update`, reads the stored `loginBackground`, then either merges `jsonb_build_object('loginBackground', ...)` into `branding` with the JSON bound as a parameter, or removes the one key; writes nothing when removing an absent key; returns the previous value. Exported on top of it: `setLoginBackgroundYoutube(tenantId, url, actor)` (parse, else ApiError 400 `VALIDATION_FAILED` with details `{ loginBackground: 'invalid_youtube_url' }`) and `clearLoginBackground(tenantId, actor)`. Both check `tenantExists`, and after a real write call `pushToCentral(tenantId, ['branding'])` then `invalidateAllTenantHosts`, logging ids and type only, never the link. Add one row `writeLoginBackground` at the END of the `platform/branding.ts` group in the admin-lane inventory (class T, plan 7, status migrated).

API. In `admin/branding.ts` add `PUT /login-background/youtube` and `DELETE /login-background`, `manage` permission, tenant from `ctx.tenantId` only, answering `brandOf` with `no-store`. No platform route. In `public.ts` add the optional query field `include` (string, max 64) to by-host and pass `toHostBranding(resolved.branding, { loginBackground: include === 'loginBackground' })` (D-05). Classify both new routes in `isolation-inventory.ts` under a new case id `quick sweep: login background`, and add the `it` in `isolation.test.ts` whose title starts with that id (model it on the phone menu sweep): demo admin on the lab host refused with TENANT_HOST_MISMATCH, demo member and support 403, the demo admin's own save as positive control, the lab row unchanged.

The new integration file follows the setup of `admin-branding.test.ts`: seeded tenants, snapshot both `branding` rows and restore them in `afterAll`.

Web public. `tenant-host.ts` appends `&include=loginBackground` to the by-host URL (an older API strips the unknown parameter); update the exact-URL assertion in its test. New `lib/login-background.ts` with `youtubeBackgroundSrc(videoId)`: null unless the id matches the pattern, else the youtube-nocookie embed URL with autoplay, mute, loop, playlist equal to the same id, controls 0, playsinline, rel 0, disablekb, as the mock builds it. Nothing from stored or typed text other than the validated id may reach the URL (D-01). New server component `AuthBackground` with props `background` and `title`: a `fixed inset-0 -z-10 overflow-hidden pointer-events-none opacity-20` wrapper with `aria-hidden`. Photo: a plain `img` with empty `alt`, `object-cover`, low fetch priority (biome-ignore comment as the logo uses). Video: `video` with muted, autoPlay, loop, playsInline, disablePictureInPicture, `tabIndex` -1, `object-cover`, no controls; assert in the test that the server markup carries the `muted` attribute. YouTube: the mock's oversized iframe with `title`, `tabIndex` -1, `allow="autoplay; encrypted-media"` and `referrerPolicy="strict-origin-when-cross-origin"` (the player refuses to start without a referrer). `motion-reduce:hidden` on video and YouTube only (D-04). In `(auth)/layout.tsx` take the background only when `brand.tenant` is set; add `relative isolate` to `main` and render `AuthBackground` only then, so a host with none renders exactly today's markup; update the layout docblock. The title comes from `common.backgroundVideo` in `common.loginBackground.json`.

Web admin (D-02). `page.tsx` reads `brand.tenant.branding.loginBackground ?? null` and renders `LoginBackgroundCard` after the brand form; do not add it to `BrandingView` or `BrandingForm`. In `actions.ts` add `saveLoginYoutubeAction(url)` and `removeLoginBackgroundAction()` (no tenant id argument), with the file's refusal mapping (`refusalPath`, `leave`, `revalidateShell`), typed results, and the returned background parsed from `adminBrandingSchema`; the 400 invalid-link detail maps to its own code. The card takes `initial` and `actions` as props (the `DisplayNameCard` pattern), has a title, a short helper (the background is faded so the text stays readable; a change can take up to 1 minute on the login screen), a preview of the saved value, a `SegmentedControl` with `wrap` (in this task the options Nenhum and YouTube; task 3 adds Foto and Vídeo), a labelled link input with "Salvar link", and, whenever something is saved, a "Remover fundo" button behind a `ConfirmDialog`. Selecting a segment writes nothing. All copy in `admin.loginBackground.json` under `admin.loginBackground`, in pt-BR with full accents.
  </action>
  <verify>
    <automated>rc=0; run() { "$@" || { echo "GATE FAILED: $*"; rc=1; }; }; run pnpm --filter @rede-social/contracts test; run pnpm --filter @rede-social/web exec vitest run lib/tenant-host.test.ts "app/(auth)" components/admin/LoginBackgroundCard.test.tsx; run pnpm --filter @rede-social/api exec vitest run tests/unit/isolation-inventory.test.ts tests/unit/admin-lane-inventory.test.ts; run env TURBO_CACHE=local:r pnpm turbo typecheck --concurrency=4; run pnpm --filter @rede-social/api exec vitest run tests/integration/login-background.test.ts; run pnpm --filter @rede-social/api exec vitest run tests/integration/isolation.test.ts -t "login background"; test $rc -eq 0</automated>
  </verify>
  <done>An admin saves a YouTube link on Marca and the public pages of that host render the player behind the form; removing it restores today's screen; other brand saves keep it; the listed tests pass and the task is committed.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Photo and video files (bucket, provisioning lists, signed-upload API)</name>
  <files>supabase/migrations/&lt;timestamp&gt;_login_background_bucket.sql, supabase/migrations/meta/_journal.json, supabase/migrations/meta/&lt;timestamp&gt;_snapshot.json, supabase/config.toml, supabase/tests/249-login-background-bucket.sql, packages/contracts/src/login-background.ts, packages/contracts/src/branding.ts, packages/contracts/tests/login-background.test.ts, packages/core/server/branding/login-background.ts, packages/core/server/branding/index.ts, packages/core/server/platform/branding.ts, packages/core/server/projects/steps.ts, packages/core/server/projects/precheck.ts, packages/core/server/projects/move/plan.ts, packages/core/server/projects/move/rewrite.ts, packages/core/tests/login-background-keys.test.ts, packages/core/tests/move-rewrite.test.ts, apps/api/src/routes/admin/branding.ts, apps/api/tests/isolation-inventory.ts, apps/api/tests/unit/isolation-inventory.test.ts, apps/api/tests/integration/isolation.test.ts, apps/api/tests/integration/login-background.test.ts, apps/api/tests/integration/projects-setup.ts, apps/api/tests/integration/move-helpers.ts, apps/api/tests/integration/move-copy.test.ts, apps/api/tests/integration/project-bootstrap.test.ts, docs/DEPLOY.md</files>
  <behavior>
    - Upload start: jpeg, png, webp as `photo` up to 5 MiB and mp4 as `video` up to 20 MiB are accepted; a mime of the wrong kind, svg or quicktime is 400; one byte over is 413 with maxBytes.
    - Complete: a real image and an mp4 are recorded and served by by-host as photo or video; bytes that do not match the declared type are 400 and the object is removed; a missing or another tenant's upload id is 404 object_missing.
    - Replacing or removing a photo or video (also by switching to YouTube) removes the previous object.
    - Completing the same uploadId a second time answers success like the first; the object still exists and the URL by-host returns still serves it (HTTP 200).
    - Complete judges the STORED object by the kind in the id, whatever start was told: an id whose extension is not of its kind (`photo-<uuid>.mp4`, `video-<uuid>.jpg`) is 400 and nothing is recorded; a photo declared small but stored above 5 MiB is 400 `too_large`, the object is removed and the saved background is unchanged.
    - A tenant move rewrites the origin of a login-background URL exactly as it does a branding URL.
  </behavior>
  <action>
Bucket (D-03). A SECOND public bucket `login-background`, not a widened `branding`: the logo and icon bucket keeps its 2 MiB cap and mime list at the Storage layer too. Run `pnpm db:generate --custom --name=login_background_bucket` (one SQL file, one journal entry, one snapshot), then write the SQL in the style of `20260917021738_branding_bucket.sql`: header comment, `to_regclass` guard, an idempotent `insert into storage.buckets (...) values (...) on conflict (id) do update`, public true, limit 20971520, mimes image/jpeg, image/png, image/webp, video/mp4; no `storage.objects` policy. A following `pnpm db:generate` must report no schema changes. Add the matching `[storage.buckets.login-background]` block to `config.toml` (20MiB). Apply locally with `bash scripts/supabase.sh migration up --local` (it applies only the pending file, no reset). The new pgTAP file pins: exists, public, the size limit, and the allow-list as an exact set.

Bucket lists for tenant projects (Phases 09.2 and 09.4). Add `login-background` to `REQUIRED_BUCKETS` (`steps.ts`), `OWN_BUCKETS` (`precheck.ts`, or a customer project that has it is refused as not empty) and `MOVE_BUCKETS` (`move/plan.ts`, which drives copy, central clean and source delete). In `move/rewrite.ts` make `rewriteStorageOrigins` cover the public path of both buckets, otherwise a move fails with `origin_leftover`. Update the fake bucket lists in the four integration fixtures, the expected set in `unit/isolation-inventory.test.ts`, and add the bucket to `STORAGE_BUCKET_INVENTORY` with case `quick sweep: login background` and the new pgTAP file. No hard-coded migration count exists (the required schema derives from the files).

Contracts. Add `LOGIN_BACKGROUND_PHOTO_MIMES`, `LOGIN_BACKGROUND_VIDEO_MIMES`, `LOGIN_BACKGROUND_MAX_BYTES` (photo 5 MiB, video 20 MiB), an upload body schema discriminated on `kind` (`photo` or `video`, mime restricted per kind, positive integer size, strict), an upload id of the form kind-uuid.extension, with the extension bound to the kind by the regex itself (`photo-` takes jpg, png or webp; `video-` takes mp4; no path separators), and its params schema. For the 201 answer define `loginBackgroundUploadSchema` in `branding.ts` (not in the new file, which would import in a cycle) as `brandingUploadSchema` extended with `token`, the signed upload token `createSignedUploadUrl` returns, needed for TUS. Reuse the `BRANDING_UPLOAD_ISSUES` vocabulary for refusals.

Kernel. New pure `branding/login-background.ts` (barrel re-export): bucket name; key `<tenant_id>/login-background/<uuid>.<ext>`; an assert like `assertTenantKey` for that prefix, called before EVERY Storage call; build and parse of the upload id; key-from-public-URL for this bucket and the tenant's own origin only; `isMp4(buf)` true when bytes 4 to 8 are `ftyp` and the major brand is not the QuickTime one. In `platform/branding.ts`: `startLoginBackgroundUpload` (tenant 404, then per-kind size 413, signed URL in the tenant's own project) and `completeLoginBackgroundUpload`. Complete takes the kind from the parsed id and enforces it on the stored object, trusting nothing sent at start: size (object info, then the downloaded length) at most `LOGIN_BACKGROUND_MAX_BYTES` of THAT kind, never just the bucket's 20 MiB (`too_large`); stored content type equal to the mime of the id's extension (`format_mismatch`); then the bytes, photo with `inspectBrandingImage`, video with `isMp4`. On refusal remove the object and answer 400 `{ upload: reason }`; on success write `{ type, url }` through `writeLoginBackground`. After any successful write, including the task 1 YouTube save and clear, remove the replaced photo or video object best-effort, after commit, never throwing.

Never delete the saved file: every removal in this capability first compares keys. The replaced object is removed ONLY when its key differs from the key now saved (two completes of one uploadId give previous equal to new, and nothing is removed). A `complete` whose key is already the saved one answers success at once, before the checks, so no refusal path can remove it either. That read goes through the same `writeLoginBackground` site: called with no next value it locks, returns the saved one and writes nothing, so there is still one `withAdminTx` site and one inventory row.

API. `POST /login-background/uploads` (201) and `POST /login-background/uploads/{uploadId}/complete` in `admin/branding.ts`, `manage`, session tenant only. Classify both in the isolation inventory and extend the sweep `it`: the lab admin's upload id completed by the demo admin is 404 `object_missing`, with the lab's own complete as positive control; clean the new bucket's objects in `finally`. Extend the integration file with the upload cases (a tiny real PNG; for video a few bytes with a valid `ftyp` header, Storage and the server check signature only), including these three: (a) complete the same uploadId twice and then fetch the saved public URL, expecting 200; (b) start a video, then call complete with the same uuid as `photo-<uuid>.mp4`, expecting 400 and an unchanged row; (c) start a photo declaring a few bytes, PUT more than 5 MiB (under the bucket's 20 MiB, PNG signature first) to the signed URL, complete, expecting 400 `too_large`, the object gone and the row unchanged.

Docs. In `docs/DEPLOY.md` under "Storage buckets" add a short paragraph: the new public bucket, its limits, shipped by the migration to every project through the existing pipeline (before the API), no dashboard step, no transcoding (MP4 H.264 expected).

The move and bootstrap suites recreate only the secondary local database `rede_tenant_b` through their own script; that is expected and is not a reset of the main one.
  </action>
  <verify>
    <automated>rc=0; run() { "$@" || { echo "GATE FAILED: $*"; rc=1; }; }; run pnpm --filter @rede-social/contracts test; run pnpm --filter @rede-social/core test; run pnpm --filter @rede-social/api test; run bash scripts/supabase.sh test db --local supabase/tests/249-login-background-bucket.sql supabase/tests/060-branding-bucket.sql; run pnpm --filter @rede-social/api exec vitest run tests/integration/login-background.test.ts tests/integration/project-bootstrap.test.ts tests/integration/move-copy.test.ts tests/integration/platform-projects.test.ts; run pnpm --filter @rede-social/api exec vitest run tests/integration/isolation.test.ts -t "login background"; test $rc -eq 0</automated>
  </verify>
  <done>Photo and MP4 uploads work through the API with per-kind limits, refused bytes are removed, the bucket is in every provisioning and move list, the listed suites pass (any pre-existing failure is proven pre-existing and recorded) and the task is committed.</done>
</task>

<task type="auto" tdd="true">
  <name>Task 3: Upload photo and video from Marca, then run every gate</name>
  <files>apps/web/lib/login-background.ts, apps/web/lib/login-background.test.ts, apps/web/lib/upload.ts, apps/web/lib/upload.test.ts, apps/web/app/(app)/configuracoes/marca/actions.ts, apps/web/components/admin/LoginBackgroundCard.tsx, apps/web/components/admin/LoginBackgroundCard.test.tsx, apps/web/messages/pt-BR/admin.loginBackground.json</files>
  <behavior>
    - Picking Foto or Vídeo shows a drop zone with its format and size hint; Vídeo says it must be a short MP4 (H.264) that is not converted.
    - A non-MP4 or over-20-MB video is refused in the browser with no request; a large or other-format photo is re-encoded to JPEG under the cap, and one the browser cannot decode shows the type error.
    - start, then the transfer (plain PUT up to 6 MiB, TUS into the login-background bucket above it), then complete; success updates the preview and toasts; each failure returns the zone to idle with a pt-BR message and keeps the saved background.
    - Retrying the same video file after a failed transfer uploads to the new object key: the TUS call does not resume a stored upload and stores no fingerprint. Existing media uploads still resume.
  </behavior>
  <action>
Actions: `startLoginBackgroundUploadAction({ kind, mime, size })` and `completeLoginBackgroundUploadAction(uploadId)`, validated with the contract schemas before any request, same refusal mapping as the other actions, typed codes (`type`, `size`, the upload issues, `generic`). Only metadata crosses the server action, never file bytes.

`lib/login-background.ts`: a `runLoginBackgroundUpload` in the shape of `runBrandingUpload` (`lib/branding-upload.ts`): check and prepare the file, start, transfer with progress, complete. Transfer (D-03, CLAUDE.md section 4): up to `RESUMABLE_THRESHOLD_BYTES` the plain `uploadToSignedUrl`, as the brand uploads do; above it `uploadResumable` with the token and path of the start answer. Give `uploadResumable` two optional settings whose defaults leave existing callers unchanged: the bucket name (default `media`) and `resume` (default true). The login background passes `resume: false`, which skips `findPreviousUploads` and sets `storeFingerprintForResuming: false`: tus 4.3.1 fingerprints by file and endpoint, not by object path, so a retry would otherwise resume the previous object key and `complete` would answer object_missing. Cover both settings in `lib/upload.test.ts`. Photo preparation uses `normaliseImage` from `lib/upload.ts` with the photo cap, max side 2560 and the three photo mimes (the server refuses a side above 4096). Video: mime must be video/mp4 and size within the cap. Test it with injected actions and a stubbed transfer.

Card (D-02): add the Foto and Vídeo segments (order Nenhum, Foto, Vídeo, YouTube), a `FileDropZone` per file kind with progress and processing captions, `screen={false}` for the photo zone so re-encoding is reached, one upload in flight at a time, unexpected throws caught and shown as the generic message (the `useSignedUpload` behaviour). The preview shows the saved photo, a muted looping video or the YouTube player in an `aspect-video` box. Hints: photo "JPG, PNG ou WebP de até 5 MB"; video "Vídeo curto em MP4 (H.264) de até 20 MB" plus that it plays without sound, in a loop, is not converted, and that people who ask their device for less motion do not see it.

Then run every gate, in this order, from the repository root, each one on its own with its exit code recorded (a failure never skips the gates after it, so no `&&` between them), and fix what this task broke: full `pnpm turbo typecheck test` with `--continue --concurrency=4` and `TURBO_CACHE=local:r`; `pnpm lint`; `pnpm boundaries`; `bash scripts/check-ui-literals.sh`; `pnpm guard:lanes`; `pnpm --filter @rede-social/web build` followed by `pnpm check:static-routes`; with the local stack up (check `docker ps`), `bash scripts/supabase.sh test db --local` and THEN `pnpm test:integration`. If the stack is off, record the database gates as not run. Never reset the database; a failure outside this change is reported with evidence that it predates it, not fixed here.
  </action>
  <verify>
    <automated>rc=0; run() { "$@" || { echo "GATE FAILED: $*"; rc=1; }; }; run pnpm --filter @rede-social/web exec vitest run lib/login-background.test.ts lib/upload.test.ts components/admin/LoginBackgroundCard.test.tsx "app/(auth)"; run env TURBO_CACHE=local:r pnpm turbo typecheck test --continue --concurrency=4; run pnpm lint; run pnpm boundaries; run bash scripts/check-ui-literals.sh; run pnpm guard:lanes; run pnpm --filter @rede-social/web build; run pnpm check:static-routes; run bash scripts/supabase.sh test db --local; run pnpm test:integration; test $rc -eq 0</automated>
  </verify>
  <done>The admin chooses none, photo, video or YouTube on Marca, previews and removes it; every gate passes or has its pre-existing failure recorded in the SUMMARY; the task is committed and nothing excluded is staged.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| admin browser to API | link text, mime, size and upload id are untrusted |
| admin browser to Storage | file bytes bypass the API through a signed URL |
| public visitor to by-host and the public pages | unauthenticated; only brand facts may leave |
| login page to YouTube | a third-party frame on a public page |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-ody-01 | Tampering | iframe source | high | mitigate | store only the 11-char id from a strict host allow-list; validate on write and read; URL built by `youtubeBackgroundSrc` |
| T-ody-02 | Elevation of privilege | background routes | high | mitigate | `requireAuth` plus `tenant.manage`, tenant from the session only; isolation sweep |
| T-ody-03 | Tampering | upload id and object keys | high | mitigate | id regex without separators, server-built key under the tenant prefix, assert before every Storage call |
| T-ody-04 | Denial of service | oversize or wrong-type file | medium | mitigate | bucket limit and mime list, size check at start; at complete the kind bound to the id's extension, that kind's cap on the stored size, content type and byte signature; rejected object removed, the saved one never |
| T-ody-05 | Spoofing / XSS | stored media URL | medium | mitigate | written only from `getPublicUrl`; schema accepts http and https only; CSP limits img and media to the host's storage origin |
| T-ody-06 | Information disclosure | public bucket | low | accept | brand asset, public by design; unguessable keys, no list policy |
| T-ody-07 | Information disclosure | visitor contacts YouTube | low | accept | the admin's explicit choice; youtube-nocookie domain |
| T-ody-08 | Denial of service | deploy skew against a strict parser | high | mitigate | key omitted unless set and requested; `.catch(undefined)` on read |

No package is installed by this plan.
</threat_model>

<verification>
- Every gate of task 3, with exit codes and the vitest "Errors" line checked.
- `git status` shows no excluded path staged; `git log` of the three commits carries no attribution trailer.
- Coverage: D-01 tasks 1; D-02 tasks 1 and 3; D-03 tasks 2 and 3; D-04 task 1; D-05 task 1; D-06 no change needed (context facts).
- The SUMMARY records for the owner: (1) nothing was pushed; the release needs the migration applied by the deploy pipeline and both web and API live; (2) if the web goes live before the API is approved, the new section shows an error on save and nothing else changes; (3) video is not converted and the codec is not checked, only the MP4 container, so an HEVC file saved as MP4 may not play on some phones; (4) an API rollback would drop a saved background on the next brand save; (5) real-device autoplay (iOS Low Power Mode blocks it) is his to check; (6) which screens show the background: the layout is shared by everything under `apps/web/app/(auth)/`, so on a tenant host it is not only the login. At planning time that was entrar, cadastro/[slug], participar, esqueci-senha, redefinir-senha, verifique-seu-email, auth/continuar, aceitar-convite, convite-expirado, completar-perfil, escolher-comunidade, sem-comunidade, acesso-suspenso, assinatura-pendente, comunidade-em-atualizacao, comunidade-em-preparacao, comunidade-indisponivel, endereco-invalido, termos and privacidade.
</verification>

<success_criteria>
A tenant admin sets a photo, an MP4 or a YouTube link on Marca and it shows, faded, muted and looping, behind that tenant's public pages only; removing it restores today's screen; no other brand setting is lost either way; all gates pass.
</success_criteria>

<output>
Create `.planning/quick/261217-ody-fundo-de-foto-ou-video-na-tela-de-login-/261217-ody-SUMMARY.md` when done.
</output>
