---
phase: 14-login-e-cadastro-com-conta-google-gmail
plan: 05
subsystem: ui
tags: [google-login, ui, entrar, cadastro, participar, google-button, tokens, D-1053, D-1054, D-1055, D-1056, D-1060, D-1061]

requires:
  - phase: 14-login-e-cadastro-com-conta-google-gmail
    provides: plan 01 (the optional by-host fact googleEnabled and @rede-social/contracts/google with normalizeGoogleName), plan 02 (the Participar door and its screen kept by the amended 09.2-27)
provides:
  - "the fixed Google token group in tokens.css (light and dark, derived hover and pressed) with nine utility aliases"
  - "the google catalog namespace (login, signup, starting, caption, failed)"
  - "GoogleMark and GoogleButton (a plain link with a starting state cleared on pageshow) and googleStartHref(origem)"
  - "/entrar, /cadastro and the ja-tem-conta state draw the button only on a tenant host whose googleEnabled is exactly true"
  - "?erro=google renders one failure line on /entrar and /cadastro"
  - "/participar prefills the name from Google for a session whose app_metadata.google_sub is a string"
affects: [14-06, 14-07, 14-08, 14-09, 09.2-27]

plan_head_before: de1eccf45806b2f1ad8d51d37fb7f3c2e600c33f
actuals:
  tokens: 19200
  tasks: 3
  commits: 6

tech-stack:
  added: []
  patterns:
    - "a fixed third-party token group declared in both theme blocks and aliased in @theme inline, the --color-like precedent"
    - "a page reads a by-host fact from the parsed record on the server and renders the control only when it is exactly true (absent, never disabled)"
    - "a describe of its own for the part of a page that a later plan retires, so that plan deletes it alone"

key-files:
  created:
    - apps/web/app/(auth)/GoogleMark.tsx
    - apps/web/app/(auth)/GoogleButton.tsx
    - apps/web/app/(auth)/GoogleButton.test.tsx
    - apps/web/messages/pt-BR/google.json
    - apps/web/i18n/google-messages.test.ts
    - apps/web/app/(auth)/entrar/page.google.test.tsx
    - apps/web/app/(auth)/cadastro/[slug]/page.google.test.tsx
    - apps/web/app/(auth)/participar/page.google.test.tsx
  modified:
    - packages/ui/src/styles/tokens.css
    - packages/ui/tests/tokens.test.ts
    - apps/web/app/(auth)/entrar/page.tsx
    - apps/web/app/(auth)/cadastro/[slug]/page.tsx
    - apps/web/app/(auth)/participar/page.tsx

key-decisions:
  - "The button is a client component rendering a plain a element (no framework link, no prefetch) whose only parameter is the closed origem word; the label never says whether the person has an account"
  - "The ja-tem-conta Google group lives entirely inside the draft branch of the cadastro page, and its cases sit in one describe named for the retirement, so plan 09.2-27 deletes it alone"
  - "The failure line on /cadastro also renders with Google off (a stale link to a refused start must say something) but never in the held-out card"
  - "The marker for the Participar prefill is app_metadata.google_sub (server-set, not editable by the person); provider is not used because GoTrue rewrites it"

patterns-established:
  - "Never-trapped cases live in their own describes (entrar and cadastro page.google tests) with no join-draft involved, so they survive the retirement of the 08.1 state"

requirements-completed: [GOOG-01, GOOG-09, GOOG-10, GOOG-11, UI-04]

coverage:
  - id: D1
    description: "The fixed Google token group exists in both theme blocks with derived hover and pressed fills and nine theme aliases, and never takes a brand variable"
    requirement: GOOG-01
    verification:
      - kind: unit
        ref: "packages/ui/tests/tokens.test.ts (the Google token group describe, 25 cases)"
        status: pass
    human_judgment: false
  - id: D2
    description: "GoogleButton is a link with the Google look, a starting state that ignores a second click, and a pageshow reset; no hex, no framework link"
    requirement: GOOG-01
    verification:
      - kind: unit
        ref: "apps/web/app/(auth)/GoogleButton.test.tsx (13 cases)"
        status: pass
    human_judgment: false
  - id: D3
    description: "/entrar shows the button inside the shipped ou group only on a tenant host with googleEnabled true; the page is unchanged on every other host or fact; ?erro=google shows one failure line; Google button and Esqueceu a senha stay together"
    requirement: GOOG-01
    verification:
      - kind: unit
        ref: "apps/web/app/(auth)/entrar/page.google.test.tsx (23 cases, including the never trapped describe)"
        status: pass
    human_judgment: false
  - id: D4
    description: "/cadastro shows the button, caption and one divider above the form, the failure line, the group in the ja-tem-conta state, and the button on the plain form whatever ?erro= token it carries"
    requirement: GOOG-11
    verification:
      - kind: unit
        ref: "apps/web/app/(auth)/cadastro/[slug]/page.google.test.tsx (25 cases, including the never trapped describe and the retired-state describe)"
        status: pass
      - kind: unit
        ref: "apps/web/i18n/google-messages.test.ts (8 cases: copy, no Gmail, no cause, no method)"
        status: pass
    human_judgment: false
  - id: D5
    description: "/participar prefills the Google name (cleaned on the server, editable) only for a session with a string google_sub; empty, NFC, 300-character and markup names behave as specified"
    requirement: GOOG-10
    verification:
      - kind: unit
        ref: "apps/web/app/(auth)/participar/page.google.test.tsx (19 cases)"
        status: pass
    human_judgment: false
  - id: D6
    description: "How the button, caption, failure line and Participar prefill look on a real tenant host at 320px and on desktop, in light and dark, and that the G is Google's published asset"
    requirement: UI-04
    verification: []
    human_judgment: true
    rationale: "No sketch exists and none was approved (O-1 waived); the owner's real tenant-host walk is the visual check, and the G geometry was copied from memory of Google's published four-path asset because the branding page was not reachable from this session"

duration: 8min
completed: 2026-12-21
status: complete
---

# Phase 14 Plan 05: The Google button on the three screens Summary

**One Google button (a plain link with fixed Google tokens and a starting state) on /entrar, /cadastro and the ja-tem-conta state, drawn only on a tenant host whose googleEnabled fact is exactly true, with a single failure line for ?erro=google and the Google name prefilled on Participar.**

## Performance

- **Duration:** 8 min
- **Started:** 2026-12-21T18:10:44Z
- **Completed:** 2026-12-21T18:18:44Z
- **Tasks:** 3
- **Files modified:** 13 (8 created, 5 modified)

## Accomplishments

- With the fact absent or false, every page is the page of today: no link, no divider, no caption, no gap. The platform host, a generic host (even with a record that says true), a held-out host and an unreadable record never show the button.
- `/entrar`: the button sits inside the shipped "ou" group under the form, between the divider and "Criar nova conta", one divider for both. `/cadastro`: the button, its caption and one divider sit above the form and the button is first in focus order. The ja-tem-conta state gets one group under its submit (divider, "Entrar com Google").
- `?erro=google` renders exactly one `role=alert` line with the fixed sentence that names no cause; any other token renders nothing. A person whose account is Google-only is never trapped: `/entrar` holds the button and `Esqueceu a senha?` together, and `/cadastro` keeps the button before the form whatever `?erro=` token it carries (including `email-existente`), with no join state involved.
- `/participar` fills the name field with `normalizeGoogleName(user_metadata.name)` when `app_metadata.google_sub` is a string; the field stays editable, the consents never travel, and a name that is empty or markup behaves as plain text.

## Task Commits

1. **Task 1 (tracer): the button on /entrar** - RED `76cdfcf3` (test), GREEN `06a2c04c` (feat)
2. **Task 2: the button on /cadastro, the ja-tem-conta group and the catalog test** - RED `cf286805` (test), GREEN `2d370a89` (feat)
3. **Task 3: Participar with the name from Google** - RED `32154a1f` (test), GREEN `4039750e` (feat)

**Plan metadata:** the docs commit that carries this SUMMARY, STATE.md and ROADMAP.md.

## Files Created/Modified

- `packages/ui/src/styles/tokens.css` - the fixed Google group in both theme blocks and nine aliases in `@theme inline`
- `packages/ui/tests/tokens.test.ts` - one describe, one assertion per value and per alias
- `apps/web/messages/pt-BR/google.json` - the five strings
- `apps/web/app/(auth)/GoogleMark.tsx`, `GoogleButton.tsx` - the mark and the button with `googleStartHref`
- `apps/web/app/(auth)/entrar/page.tsx`, `cadastro/[slug]/page.tsx`, `participar/page.tsx` - the three pages
- `GoogleButton.test.tsx`, `google-messages.test.ts`, and one `page.google.test.tsx` per page - the tests (the three existing page tests are untouched)

## Decisions Made

- The client component takes `href` from the page and builds nothing from the URL, so the link carries only `origem`.
- The shared "ou" divider is one element per page, defined once and used by both the shipped fragment and the Google group, so the Google-off markup is byte-for-byte today's.
- The failure line is rendered outside `googleOn`, so a stale link to a start the API refused still gets one sentence.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Own test asserted escaped markup that happy-dom does not produce**
- **Found during:** Task 3 GREEN
- **Issue:** the markup-name case expected `&lt;b&gt;` in `innerHTML`; happy-dom serialises attribute values unescaped.
- **Fix:** the case now reads the `value` attribute and asserts no `b` element and no children under the input.
- **Files modified:** `apps/web/app/(auth)/participar/page.google.test.tsx`
- **Verification:** 19 of 19 pass; `next typegen && tsc` green
- **Committed in:** `4039750e`

**2. [Rule 1 - Bug] Own test used `String.prototype.isWellFormed`, which the web TS lib does not have**
- **Found during:** Task 3 gate (`next build` type check)
- **Fix:** the lone-surrogate check is `/\p{Surrogate}/u`, which matches only unpaired surrogates.
- **Files modified:** `apps/web/app/(auth)/participar/page.google.test.tsx`
- **Committed in:** `4039750e`

**3. [Rule 1 - Bug] Component comment tripped its own "no next/link" test**
- **Found during:** Task 1 GREEN
- **Fix:** the comment now says "the framework link component"; the test stays strict.
- **Committed in:** `06a2c04c`

---

**Total deviations:** 3 auto-fixed (all in my own tests or comments)
**Impact on plan:** none on scope or behaviour.

## TDD Gate Compliance

- Task 1: RED `76cdfcf3` (tokens 25 failed of 78, button 9 failed of 13, entrar 9 failed of 23; the two component files shipped as deliberately inert, self-documented stubs), GREEN `06a2c04c`. No refactor commit.
- Task 2: RED `cf286805` (cadastro 13 failed of 25). `google-messages.test.ts` passed on its first run (8 of 8) because Task 1's commit had already shipped the catalog; recorded here as the plan asked. GREEN `2d370a89`.
- Task 3: RED `32154a1f` (7 failed of 19; the other 12 pin what must not change and passed first run by design), GREEN `4039750e`.
- `gsd-tools check tdd-red-evidence` was not run: it expects `node --test` TAP output, which Vitest never emits, and no throwaway normaliser was built. The failing counts above are from real Vitest runs; no count is fabricated.

## Issues Encountered

- The Google branding page could not be reached from this session, so the four G paths were written from the standard published 48 by 48 asset and checked only against the start strings the plan names (all four match). The owner's brand-asset check is listed below.
- `turbo ... test` triggered a `next build`; `apps/web/.next/cache` (395 MB) was deleted afterwards.

## Gates Run

- `TURBO_CACHE=local:r pnpm turbo typecheck test --filter=@rede-social/web --filter=@rede-social/ui --concurrency=4`: 6 of 6 tasks; web 576 files and 13269 tests passed, ui 19 files and 352 tests passed (load average 3.7 to 4.1, no flake)
- `TURBO_CACHE=local:r pnpm turbo typecheck lint --filter=@rede-social/web --filter=@rede-social/ui`: green (it caught the `isWellFormed` type error, fixed in `4039750e`)
- `pnpm boundaries`: no issues; `bash scripts/check-ui-literals.sh`: OK; `pnpm guard:lanes`: OK; `biome check` on the touched files: clean
- Acceptance greps: 0 hex literals in both components, 0 `gmail` in `google.json`, `Abrindo o Google` present, 0 `ja-tem-conta-google`, `googleEnabled` present in the entrar and cadastro pages, `normalizeGoogleName` and `google_sub` present in participar, `never trapped` present in the entrar and cadastro test files, and the cadastro never-trapped describe holds no join-draft reference; `git diff --stat` on the three existing page tests and on `participar/actions.ts` is empty
- Not run (no code path touched): `pnpm check:static-routes`, pgTAP, integration suites, `db reset` and seed; no migration, no API file

## Known Stubs

None. The two RED-commit stubs (`GoogleButton.tsx`, `GoogleMark.tsx`) were replaced in full in `06a2c04c`.

## Threat Flags

None. The new surface is a link to `/auth/google` (plan 07 builds the route); this plan reads no destination from the URL.

## User Setup Required

None for this plan. The button stays invisible until the API sends `googleEnabled: true`, which needs the owner's Google app and the three variables (plan 09); the web must be deployed before the API that sends it (strict by-host schema).

## Open items for the owner

- A walk on a real tenant host with the fact on: the button on `/entrar` and `/cadastro` at 320px and on desktop, light and dark, the starting state, coming back with the back button, and the failure line. No sketch exists and none was approved (O-1 waived); nothing here writes `approved: true`.
- The Google brand-asset check: compare `GoogleMark.tsx` with the "G" on Google's branding guidelines page, and confirm the labels "Entrar com Google" and "Criar conta com Google" are acceptable as Google's rules read.
- The real-device phone proof of the installed PWA leaving the app for Google and returning (browser behaviour, plan 08 ledger).
- Plan 09.2-27, when it runs, deletes the describe `ja-tem-conta state, retired by plan 09.2-27` and the `draft` branch group; the `never trapped` describes must keep passing.

## Next Phase Readiness

- Plan 06 and 07 can link to the start route `/auth/google?origem=entrar|cadastro` (the button already points there) and return failures as `?erro=google` to `/entrar` or `/cadastro/<slug>`.
- Nothing in this plan is deployable alone for effect: with the fact absent every screen is unchanged.

## Self-Check: PASSED

- Created files exist: `GoogleMark.tsx`, `GoogleButton.tsx`, `GoogleButton.test.tsx`, `google.json`, `google-messages.test.ts` and the three `page.google.test.tsx` (all FOUND).
- Commits `76cdfcf3`, `06a2c04c`, `cf286805`, `2d370a89`, `32154a1f`, `4039750e` exist on `master`.
- `commits: 6` measured from the ledger base `de1eccf4` (`git rev-list --count`).

---
*Phase: 14-login-e-cadastro-com-conta-google-gmail*
*Completed: 2026-12-21*
