---
phase: 15-menu-do-app-configuravel-pelo-admin-do-tenant
plan: 05
subsystem: ui
tags: [phone-menu, settings-row, e2e, release, D-1082, D-1083, D-1084, D-1085, UI-D-1088, UI-D-1089]

requires:
  - phase: 15-01
    provides: PHONE_TOP_MAX = 3 and the bootstrap carrying branding.phoneMenu to every role
  - phase: 15-02
    provides: phoneTopRow and the five-slot top bar with the 360 px rule
  - phase: 15-03
    provides: the profile menu's "Atalhos do topo" group
  - phase: 15-04
    provides: the editor counting to three, compact at three, with the narrow affordances
provides:
  - the "Menu do app" row of Configuracoes drawn at every width, for exactly the holders of tenant.manage
  - four "(Phase 15)" browser rows in shell.spec.ts, written and listed, never run
  - the "Phase 15 release (phone menu)" section of docs/DEPLOY.md and the corrected stale two-extras sentences
  - 15-MANUAL-PROOFS.md, twelve owner rows, all pending
affects: [phase-15-verification]

plan_head_before: c1fbfb4de0489127abf3299864178b23db0cd89f
plan_base: c1fbfb4de0489127abf3299864178b23db0cd89f
actuals:
  tokens: 10000
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "A settings row's width guard is removed by deleting the wrapper's class only; the wrapper div and its data attribute stay as the test hook"
    - "Browser rows that write the local demo tenant set phoneMenuRestore and restore in their own finally, backed by the describe's afterAll"

key-files:
  created:
    - apps/web/app/(app)/configuracoes/page.menu-row.test.tsx
    - .planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-MANUAL-PROOFS.md
  modified:
    - apps/web/app/(app)/configuracoes/page.tsx
    - apps/web/lib/phone-nav-layout.ts
    - apps/web/e2e/shell.spec.ts
    - docs/DEPLOY.md
    - docs/pendencias-backend.md

key-decisions:
  - "Only the wrapper class changed on the Settings row: place, icon, label, address and the tenant.manage gate are untouched (T-15-19)"
  - "The desktop proof of the row and the column widths lives in the written e2e rows and the owner's ledger, because Vitest loads no Tailwind CSS"
  - "The stale two-extras sentences in DEPLOY.md are annotated in place (two until Phase 15, three since), not rewritten, so each earlier release reads as what was true then"

patterns-established:
  - "Owner ledger rows ship pending and the acceptance greps prove none reads passed"

requirements-completed: [MENU-04, MENU-05, MENU-15, MENU-16, MENU-17]

coverage:
  - id: D1
    description: "The Menu do app row is drawn at every width: no hidden or md:hidden class on its wrapper, same place between Marca and Membros, label and address read exactly, absent without tenant.manage and on the platform host"
    requirement: MENU-04
    verification:
      - kind: unit
        ref: "apps/web/app/(app)/configuracoes/page.menu-row.test.tsx"
        status: pass
    human_judgment: false
  - id: D2
    description: "The screen opens as the same single column on a computer; its two copy lines are pinned unchanged"
    requirement: MENU-05
    verification:
      - kind: unit
        ref: "apps/web/app/(app)/configuracoes/page.menu-row.test.tsx#the screen keeps its two copy lines"
        status: pass
    human_judgment: true
    rationale: "The viewport edge and the 680 px / 340 px boxes need a browser; the e2e row is written and listed but not run, and the owner's walk is ledger row P7"
  - id: D3
    description: "A member's phone shows the saved three extras on the next load, the five-icon bar by width and the profile menu door (four browser rows written and listed)"
    requirement: MENU-15
    verification:
      - kind: e2e
        ref: "playwright test shell.spec.ts --list (4 titles with (Phase 15), listed 8 times for two projects)"
        status: unknown
    human_judgment: true
    rationale: "The rows write the local demo tenant and a phone cannot reach *.localhost; an agent never runs them. Owner rows P8 to P12"
  - id: D4
    description: "The release order, the version windows, the rollbacks, the idempotency note and the smoke checks are written in docs/DEPLOY.md and the stale two-extras sentences are annotated"
    requirement: MENU-16
    verification:
      - kind: other
        ref: "grep -c 'Phase 15 release (phone menu)' docs/DEPLOY.md; grep -c 'until Phase 15' docs/DEPLOY.md (6)"
        status: pass
    human_judgment: true
    rationale: "A release procedure is only proven when the owner runs it (ledger row P12)"
  - id: D5
    description: "The owner's pending decisions A1, A2, A3 and UI-SPEC 1 to 4 are twelve pending rows of 15-MANUAL-PROOFS.md; the exit gates are green"
    requirement: MENU-17
    verification:
      - kind: unit
        ref: "turbo test --filter=@rede-social/web: 586 files, 13385 tests passed"
        status: pass
    human_judgment: true
    rationale: "MENU-17 is read as the phase's exit list (flagged assumption); the rows only the owner can judge stay pending"

duration: 4min
completed: 2026-12-22
status: complete
---

# Phase 15 Plan 05: The row on a computer, the browser rows, the release and the ledger Summary

**The "Menu do app" row of Configuracoes now shows at every width for tenant.manage holders (one class removed, proven by a 10-test file), with four written-and-listed browser rows, the Phase 15 release order and version windows in DEPLOY.md, and twelve pending owner rows.**

## Performance

- **Duration:** 4 min
- **Started:** 2026-12-23T01:03:49Z
- **Completed:** 2026-12-23T01:08:00Z
- **Tasks:** 3
- **Files modified:** 7 (2 created)
- **PLAN_BASE:** `c1fbfb4de0489127abf3299864178b23db0cd89f`

## Accomplishments

- The Settings row drops `md:hidden` (wrapper `div` and `data-settings-row="menu"` stay), gate, place, icon, label and address unchanged; the comment now says it shows on a computer too and that no desktop file reads the menu (D-1085).
- `page.menu-row.test.tsx` (10 tests) pins presence, no `hidden`/`md:hidden` token, absence for member, support and an administrator without `tenant.manage`, absence on the platform host, the order Marca, Menu do app, Membros, the exact label and address, and the screen's two copy lines.
- Four `(Phase 15)` rows in `shell.spec.ts` (five-icon bar by width, the profile menu door at 359 and 360 px, the desktop row and screen, the editor at 320 px); each tenant write restores the menu in its own `finally`; listed and typechecked, not run.
- `docs/DEPLOY.md` "Phase 15 release (phone menu)": no migration, API and worker first and the web second, the pipeline's non-guarantee, five windows, idempotency and concurrency, smoke checks, owner checks; six stale "two" sentences annotated; `docs/pendencias-backend.md` now says up to 3.
- `15-MANUAL-PROOFS.md`: P1 to P12, all `pending`, with the measured exit gate.

## Task Commits

1. **Task 1 (tracer, TDD) RED:** `3bc606ac` (test) the failing row test, red on the `md:hidden` token
2. **Task 1 GREEN:** `1a572b2a` (feat) the row at every width and the corrected comment
3. **Task 2:** `244c9e01` (test) the four browser rows
4. **Task 3:** `bd0fb7c5` (docs) the release section, the corrected sentences and the ledger

**Plan metadata:** the docs(15-05) commit that carries this file, STATE.md and ROADMAP.md.

## Files Created/Modified

- `apps/web/app/(app)/configuracoes/page.tsx` - the row without its width class
- `apps/web/app/(app)/configuracoes/page.menu-row.test.tsx` - the row's cases and the screen's copy lines
- `apps/web/lib/phone-nav-layout.ts` - comment only: three extras since Phase 15
- `apps/web/e2e/shell.spec.ts` - `THREE_EXTRAS` and four rows; catalog imports for `admin` and `profile`
- `docs/DEPLOY.md`, `docs/pendencias-backend.md` - the release and the corrected limit
- `.planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-MANUAL-PROOFS.md` - the owner's ledger

## Decisions Made

- Only the wrapper class changed on the row (T-15-19): the `canManageBrand` condition and the screen's own `notFound()` stay.
- The width behaviour and the box sizes are proven by the written e2e rows and the ledger, not Vitest (no Tailwind CSS there).
- Stale limit sentences are annotated, not rewritten, so each older release stays readable as what was true then.

## Deviations from Plan

None - plan executed exactly as written. Notes that are not deviations:

- The e2e listing prints each `(Phase 15)` title twice (the mobile and the desktop project), 8 lines for 4 rows; `grep -c "(Phase 15)" apps/web/e2e/shell.spec.ts` is 4 as the acceptance says.
- `apps/web/e2e/branding-admin.ts` (outside `files_modified`, left untouched) still says in a doc comment that the top holds at most two; the comment is stale since Phase 15 and is worth a one-line fix by whoever next touches that file.

**Total deviations:** 0.

## Issues Encountered

None. The whole web suite passed on the first run (no `BannerForm` flake), so no rerun was needed.

## Verification Run

- `turbo test --filter=@rede-social/web --concurrency=4`: 586 files, 13385 tests passed.
- `check-ui-literals.sh` OK; `pnpm boundaries` no issues in 3084 files; `pnpm guard:lanes` OK; `pnpm lint` no error (3 pre-existing infos in files outside this phase).
- `turbo typecheck --filter=@rede-social/web`: green; `.next/cache` and `.next/dev` deleted afterwards.
- `git diff --stat c1fbfb4d..HEAD -- supabase packages/db apps/api packages`: empty. Files touched: the seven listed above.
- No tracked test was skipped; the four e2e rows were listed, never run.

## TDD Gate Compliance

RED `3bc606ac` (target test failed on the `md:hidden` assertion, 1 failed and 9 passed), GREEN `1a572b2a`. No REFACTOR commit. The throwaway TAP normalizer for `check tdd-red-evidence` was not produced (plan type is `execute`, not `tdd`), so the RED rests on the vitest output above.

## Known Stubs

None.

## Threat Flags

None - no new surface; the row adds no route or read.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Last plan of Phase 15: ready for phase verification. Expect `human_needed`: ledger rows P1 to P12 and the unrun `(Phase 15)` e2e rows are the owner's. MENU-17 is read as the phase's exit list (flagged assumption). Nothing was pushed or deployed.

## Self-Check: PASSED

- Created files exist (test file, ledger, this summary); commits `3bc606ac`, `1a572b2a`, `244c9e01`, `bd0fb7c5` present in `git log`; ledger has 12 `pending` Status lines and 0 `passed`.

---
*Phase: 15-menu-do-app-configuravel-pelo-admin-do-tenant*
*Completed: 2026-12-22*
