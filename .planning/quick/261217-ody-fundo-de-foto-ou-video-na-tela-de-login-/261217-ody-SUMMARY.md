---
phase: quick-261217-ody
plan: 01
subsystem: ui
tags: [branding, login, storage, supabase, tus, youtube, quick]

requires:
  - phase: quick
    provides: the tenant Marca screen and the signed branding uploads
provides:
  - a login-screen background per tenant (photo, MP4 video or YouTube link), set on Marca
  - the public login-background bucket (20 MiB; jpeg, png, webp, mp4), in every provisioning and move list
  - by-host carries the background only when set and asked for (include=loginBackground)
affects: [public auth pages, tenant projects provisioning, tenant moves]

actuals:
  tokens: 39698   # chars/4 over the diff, generated drizzle snapshot excluded (150442 with it)
  tasks: 3
  commits: 3      # git rev-list --count plan_head_before..HEAD
plan_head_before: 5a8373077cd68fe6a7ad44ca06b7f102643917dd

tech-stack:
  added: []
  patterns:
    - "uploadResumable takes an optional bucket and resume flag; resume off when start mints a new key each time"

key-files:
  created:
    - packages/contracts/src/login-background.ts
    - packages/core/server/branding/login-background.ts
    - apps/web/lib/login-background.ts
    - apps/web/app/(auth)/AuthBackground.tsx
    - apps/web/components/admin/LoginBackgroundCard.tsx
    - apps/web/messages/pt-BR/admin.loginBackground.json
    - apps/web/messages/pt-BR/common.loginBackground.json
    - supabase/migrations/20261217205330_login_background_bucket.sql
    - supabase/tests/249-login-background-bucket.sql
  modified:
    - packages/core/server/platform/branding.ts
    - apps/api/src/routes/admin/branding.ts
    - apps/api/src/routes/public.ts
    - apps/web/lib/upload.ts
    - apps/web/app/(auth)/layout.tsx
    - apps/web/app/(app)/configuracoes/marca/actions.ts
    - apps/web/app/(app)/configuracoes/marca/page.tsx

key-decisions:
  - "The bucket name lives in contracts; the kernel re-exports it, so web and server share one constant"
  - "The background TUS upload never resumes a stored upload and stores no fingerprint"

requirements-completed: [QUICK-261217-ody]

duration: 55min
completed: 2026-12-17
status: complete
---

# Quick 261217-ody: login screen background Summary

**A tenant admin can set a photo, an MP4 video or a YouTube link on Configurações, Marca, and it shows faded, muted and looping behind that tenant's public pages.**

## Task Commits

1. Task 1, YouTube background end to end: `9948f0a5`
2. Task 2, photo and video files (bucket, lists, signed-upload API): `ef466454`
3. Task 3, upload from Marca: `e77504b7`

No commit carries an attribution trailer. Nothing was pushed.

## Gates (task 3, in order, each run on its own)

| # | Gate | Exit |
|---|------|------|
| 1 | web vitest (login-background, upload, card, `app/(auth)`) | 0 |
| 2 | `turbo typecheck test` (41/41 tasks; web 12285 passed, core 1917, contracts 707, api unit 158) | 0 |
| 3 | `pnpm lint` | 0 |
| 4 | `pnpm boundaries` | 0 |
| 5 | `check-ui-literals.sh` | 0 |
| 6 | `pnpm guard:lanes` | 0 |
| 7 | web build | 0 |
| 8 | `check:static-routes` | 0 |
| 9 | pgTAP, all files (`--local`) | **1** |
| 10 | `pnpm test:integration` (3735 passed, 35 failed; 17 of 182 files) | **1** |

The card test was edited after gate 2 and re-run alone (13 passed, exit 0; Biome and web `tsc` 0).

### Why gates 9 and 10 are red

The causes were read from the failures and the local database. The base commit was **not** re-run to compare.

pgTAP, 34 assertions in 9 files (060, 070 and 249, the bucket files, pass):

- 25 in 150, 152, 235, 238: no `realtime.messages` partition covers today. The newest is `messages_2026_11_28`; the Realtime container has been up for weeks and was not restarted (not started by this task).
- 8 in 090, 130, 141, 232: query-plan assertions (index chosen by name).
- 1 in 154: log rows not matching two memberships (leftover local rows).

Integration, 35 tests:

- 11: `admin@rede-demo.local` has a `platform_admins` row (created 2026-12-01), so "tenant admin gets 403" answers 200/201/409 (modules, platform-apps, platform-projects, platform-reviewer, project-credentials, project-token).
- 18: the local seed is from 2026-11-12. No demo story is live and no event ends in the future (stories, stories-author-photo, events, events-rsvp, feed-query-budget, four isolation cases).
- 2: `rede-lab` holds 14 leftover store products (store paging).
- 1: 1538 moderation log rows exceed the test's 500-page walk.
- 1: move-copy `account_missing`, from rows referencing users with no membership (dated 2026-10-26 and 2026-11-20).
- 1: move-rollback central residue. Printed with a temporary log line (reverted): `residualRows` 0, `objects` 0, `foreignAccounts` 13; the database had 13 accounts with no membership, 12 created before today.
- 1: realtime join `CHANNEL_ERROR` (same missing partitions).

The login-background integration file and the `quick sweep: login background` isolation case passed.

## Extra check

A temporary integration case (not committed, file restored) sent a 7 MiB MP4 through TUS with the signed token to local Storage: complete answered 200, the public URL served 7340056 bytes as `video/mp4`, and removal deleted the object. It ran `tus-js-client` in Node, so browser CORS was not exercised.

## Local database

- Migration `20261217205330_login_background_bucket.sql` applied with `bash scripts/supabase.sh migration up --local`. No reset, push or hosted project.
- No object is left in `login-background`; neither seed tenant has a saved background.
- The integration runs leave their usual rows, and the move suites recreate `rede_tenant_b`.

## Deviations from Plan

1. `LOGIN_BACKGROUND_BUCKET` moved to `packages/contracts/src/login-background.ts` (the web needs it for TUS); the kernel re-exports it. Two files outside task 3's list, in `e77504b7`.
2. `marca/page.tsx` edited in task 3 to pass the two new actions (in the plan's `files_modified`, not in the task's list).
3. [Rule 1] The card test made happy-dom request the YouTube player over the network. Iframe loading is disabled for that file.
4. TDD: the first contracts test of task 1 was written together with its code (no RED seen), and the pgTAP file was not seen red. API, web, core and later contracts tests were seen red first.

## Not verified

- No real browser run (no Playwright): the Marca card, the look of the faded background in light and dark, and autoplay on a device.
- Nothing against a hosted or customer-owned Supabase project (provisioning, precheck and move with the new bucket were tested locally only).

## For the owner

1. Nothing was pushed. The release needs the migration applied by the deploy pipeline (to every tenant project) and both web and API live.
2. If the web goes live before the API deploy is approved, the new section shows an error on save and nothing else changes.
3. Video is not converted and the codec is not checked, only the MP4 container, so an HEVC file saved as MP4 may not play on some phones.
4. An API rollback would drop a saved background on the next brand save.
5. Real-device autoplay is yours to check (iOS Low Power Mode blocks it).
6. The layout is shared by everything under `apps/web/app/(auth)/`, so on a tenant host the background is not only on the login: entrar, cadastro/[slug], participar, esqueci-senha, redefinir-senha, verifique-seu-email, auth/continuar, aceitar-convite, convite-expirado, completar-perfil, escolher-comunidade, sem-comunidade, acesso-suspenso, assinatura-pendente, comunidade-em-atualizacao, comunidade-em-preparacao, comunidade-indisponivel, endereco-invalido, termos and privacidade.

## Known Stubs

None.

## Self-Check: PASSED

The 9 created files listed above and commits 9948f0a5, ef466454 and e77504b7 exist. No tracked change is left uncommitted and nothing is staged.
