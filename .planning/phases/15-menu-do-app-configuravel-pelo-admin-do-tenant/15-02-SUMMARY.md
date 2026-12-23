---
phase: 15-menu-do-app-configuravel-pelo-admin-do-tenant
plan: 02
subsystem: ui
tags: [phone-menu, top-bar, phone-top-row, narrow-phone, D-1085, D-1086, D-1087, UI-D-1092, UI-D-1093, UI-D-1094, UI-D-1096]

requires:
  - phase: 15-01
    provides: PHONE_TOP_MAX = 3, so five icons is the normal full bar and a sixth becomes possible
provides:
  - phoneTopRow, PHONE_TOP_CLUSTER_MAX (5) and PHONE_NARROW_PX (360) in the core ui barrel, the one rule for the cluster, the narrow icon and the overflow
  - the top bar drawn from phoneTopRow, the third non-counter icon hidden below 360 px by a CSS class and a data hook
  - the eased dense gap ladder (0, 4 from 360 px, 8 from 396 px) and the rewritten geometry comment
  - proof that the area menu lists every top item, the one the cap drops included
affects: [15-03, 15-04, 15-05]

plan_head_before: 8d0e6c5f9ef45ae3676e2111ae2299b5999f8969
actuals:
  tokens: 9300
  tasks: 2
  commits: 5

tech-stack:
  added: []
  patterns:
    - "One pure helper decides what the bar draws; the bar, the profile menu data and the editor read it, so they cannot disagree"
    - "A viewport rule is a literal Tailwind class string through cn() (tailwind-merge drops the base inline-flex), proven by class tokens and a data- hook, not by script or width detection"

key-files:
  created:
    - packages/core/tests/phone-top-row.test.ts
  modified:
    - packages/core/ui/nav.ts
    - packages/core/ui/index.ts
    - packages/core/ui/TopBar.tsx
    - packages/core/tests/app-shell.test.tsx
    - packages/core/tests/area-menu.test.tsx

key-decisions:
  - "The hide string goes through the bar's cn() after the base classes, so tailwind-merge drops the base inline-flex; the contract's bare literal does not hide (UI-D-1092 corrected to follow the code)"
  - "A1: the third NON-COUNTER icon leaves below 360 px by position, whatever its origin; the flip-point is the single plain[2] line in phoneTopRow"
  - "The dense ladder drops the 376 px and gap-3 steps: gap-0, min-[360px]:gap-1, min-[396px]:gap-2; five icons leave the home link 48 px at 320 and 52 px or more from 360; the flip-point is one constant string"
  - "TopBar keeps passing the uncapped phoneChrome top to AreaMenu, so the sandwich lists every top item at every width (UI-D-1096)"

patterns-established:
  - "Overflow is returned, never dropped: whatever phoneTopRow withholds from the bar comes back in overflow for the profile menu and the area menu"

requirements-completed: [MENU-07, MENU-08, MENU-09, MENU-10, MENU-12]

coverage:
  - id: D1
    description: "phoneTopRow answers { cluster, search, narrowHidden, overflow }: cluster capped at five, the last non-counter leaves to overflow, the first search item is the pill, the third non-counter is narrowHidden when the cluster is exactly five, empty list answers an empty row, input never mutated, objects returned by reference"
    requirement: MENU-07
    verification:
      - kind: unit
        ref: "packages/core/tests/phone-top-row.test.ts (23 cases: constants, cap, search, narrowHidden, empty, order, phoneChrome unchanged)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Below 360 px the bar draws at most four icons: the third non-counter link stays in the DOM with hidden and min-[360px]:inline-flex (no bare inline-flex) and the data-shell-narrow-hidden hook; counters are never hidden; four and three icon bars have no such link; the breakpoint class is built from PHONE_NARROW_PX"
    requirement: MENU-08
    verification:
      - kind: unit
        ref: "packages/core/tests/app-shell.test.tsx#the third icon leaves below 360px and the cluster stops at five (15-02)"
        status: pass
    human_judgment: true
    rationale: "Vitest loads no Tailwind CSS, so the class tokens prove the rule but not the rendered viewport; the e2e row of plan 05 (written, not run) and the owner's walk at 320 and 359 px are the viewport proof"
  - id: D3
    description: "The cluster never draws more than five icons: with six top slots the unnamed lupa is not drawn and is returned in overflow"
    requirement: MENU-09
    verification:
      - kind: unit
        ref: "packages/core/tests/app-shell.test.tsx#six top slots: the cluster stops at five"
        status: pass
      - kind: unit
        ref: "packages/core/tests/phone-top-row.test.ts#six icons: the cluster keeps five and the last non-counter is the overflow"
        status: pass
    human_judgment: false
  - id: D4
    description: "Dense ladder: the home link is exactly 48, 87, 52, 67, 68, 82, 87, 68, 84, 102 px at 320, 359, 360, 375, 376, 390, 395, 396, 412, 430 px with five icons, 92 px at 320 and 131 px at 359 with four; the four-or-fewer wrapper and cluster classes are byte for byte unchanged"
    requirement: MENU-10
    verification:
      - kind: unit
        ref: "packages/core/tests/app-shell.test.tsx#n = 5: 48px at 320 and 52px or more from 360, the numbers of the table (15-02, UI-D-1094)"
        status: pass
      - kind: unit
        ref: "packages/core/tests/app-shell.test.tsx#four icons below 360px (the third leaves): the home link is 92px at 320 and 131px at 359"
        status: pass
    human_judgment: true
    rationale: "The unit tests prove the arithmetic from the rendered classes; whether a wide wordmark and five icons look right at 360, 375, 390, 396 and 412 px is the owner's visual walk (ledger row), and the ladder easing at 376 and 396 px is for the owner to confirm"
  - id: D5
    description: "Inside an area the menu lists every top item at every width (six, the capped one included, in phoneChrome order), lists only screens and the profile with no top slot, leaves out the area's own slot, and shows the same dot and count with six top items as with three"
    requirement: MENU-12
    verification:
      - kind: unit
        ref: "packages/core/tests/area-menu.test.tsx#the area menu lists every top item (UI-D-1096)"
        status: pass
    human_judgment: false

duration: 6min
completed: 2026-12-23
status: complete
---

# Phase 15 Plan 02: The phone top bar draws three items plus the counters Summary

**`phoneTopRow` is now the one rule for the phone's top bar: five icons at most, the third non-counter icon hidden below 360 px by a `cn()`-merged CSS class with a `data-shell-narrow-hidden` hook, the dense gap ladder eased to 0, 4 and 8 px so the logo keeps 52 px or more from 360 px, and the area menu proven to list every top item.**

PLAN_BASE: `8d0e6c5f9ef45ae3676e2111ae2299b5999f8969`

## Performance

- **Duration:** 6 min
- **Started:** 2026-12-23T00:35:00Z (approximate; the start time was not captured by clock)
- **Completed:** 2026-12-23T00:41:21Z
- **Tasks:** 2
- **Files modified:** 6 (one created)

## Accomplishments
- `phoneTopRow<T>` in `packages/core/ui/nav.ts` (60 lines added, 0 removed), with `PHONE_TOP_CLUSTER_MAX = 5`, `PHONE_NARROW_PX = 360` and the types `PhoneTopRowItem` and `PhoneTopRow<T>`, all exported from `@rede-social/core/ui`. `phoneChrome`, `isFixedTopSlot` and every other function are untouched.
- `TopBar.tsx` reads `phoneTopRow(barSlots)` for its search pill, cluster and narrow icon; the third non-counter link is `hidden min-[360px]:inline-flex` through `cn()` after the base classes (the contract's bare literal would not hide) and carries `data-shell-narrow-hidden`. The area branch still receives the uncapped `phoneChrome(...).top`.
- Dense ladder is `flex shrink-0 items-center gap-0 min-[360px]:gap-1 min-[396px]:gap-2`: five icons leave the home link 48 px at 320, 87 at 359, 52 at 360, 67 at 375, 68 at 376, 82 at 390, 87 at 395, 68 at 396, 84 at 412 and 102 at 430; four icons below 360 px leave 92 px at 320 and 131 px at 359. The geometry comment is rewritten (three extras, cap of five, four icons below 360 px).
- Tests: a new 23-case helper file, bar cases (narrow link, cap, no narrow link for four and three icons, counters never hidden, breakpoint tied to the constant), the rewritten `DENSE_CLUSTER` and n = 5 table, and four area-menu cases (six top items listed in order with the capped one, none, the area's own slot left out, same dot and count with six as with three).

## Task Commits

TDD tracer (Task 1) then expansion (Task 2):

1. **Task 1 RED: failing tests for the helper and the narrow-hidden icon** - `311a956c` (test)
2. **Task 1 GREEN: the bar draws its cluster from phoneTopRow** - `37f198e3` (feat)
3. **Task 2 RED: pin the five-icon ladder, prove the area menu** - `13bad096` (test)
4. **Task 2 GREEN: ease the ladder and rewrite the geometry comment** - `8008048e` (feat)
5. **Type fix of the area menu proof's made-up keys** - `13589c11` (fix)

No REFACTOR commit. **Plan metadata:** the docs commit that carries this SUMMARY, STATE.md, ROADMAP.md and REQUIREMENTS.md.

## TDD Gate Compliance

Both TDD tasks have a RED commit before the GREEN commit. Task 1 RED: the bar cases failed on assertions for the planned behavior (`expected null not to be null` for the narrow link, the cluster holding six icons instead of five); the helper cases failed with `phoneTopRow is not a function` because the function did not exist yet (a missing export, not an assertion on behavior, stated honestly). Task 2 RED: `DENSE_CLUSTER` and the n = 5 table failed (`376px: expected 48 to be 68`); the area-menu cases passed at once because they are proofs of an already-true behavior (the bar keeps passing the uncapped list), as the plan intends. The `gsd check tdd-red-evidence` verb expects TAP and Vitest does not emit it, so it was not run and no counts were fabricated.

## Files Created/Modified
- `packages/core/ui/nav.ts` - `PHONE_TOP_CLUSTER_MAX`, `PHONE_NARROW_PX`, `PhoneTopRowItem`, `PhoneTopRow`, `phoneTopRow` (additions only)
- `packages/core/ui/index.ts` - the five new exports
- `packages/core/ui/TopBar.tsx` - cluster from `phoneTopRow`, `NARROW_HIDDEN_CLASSES`, the data hook, the new dense ladder and the rewritten geometry comment
- `packages/core/tests/phone-top-row.test.ts` - new, the helper's cases
- `packages/core/tests/app-shell.test.tsx` - bar cases, new `DENSE_CLUSTER`, new n = 5 table, four-icon arithmetic, updated describe comment
- `packages/core/tests/area-menu.test.tsx` - the "area menu lists every top item (UI-D-1096)" describe

## Decisions Made
- Followed the plan's corrections: the hide class goes through `cn()` after the base (checked against the plan's own finding that Tailwind emits `.hidden` before `.inline-flex`), and the pinned tests were `app-shell.test.tsx`, not `phone-menu.test.ts`.
- To confirm at UAT (each one line to flip): A1 (third non-counter by position, the `plain[2]` line in `phoneTopRow`), UI-SPEC decision 1 (the 360 px rule), UI-SPEC decision 3 (the ladder easing at 376 and 396 px, one constant string).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Type error in my own area-menu proof**
- **Found during:** Task 2 verification (`tsc --noEmit` after the earlier Task 1 typecheck had passed)
- **Issue:** the test helper typed made-up module keys (`help`, `faq`, `extra`) as `string`, but `NavModule['key']` is the registry's union
- **Fix:** cast the key in the helper with a comment
- **Files modified:** `packages/core/tests/area-menu.test.tsx`
- **Verification:** `tsc --noEmit`, core typecheck, Biome lint and the file's 37 tests pass
- **Committed in:** `13589c11`

---

**Total deviations:** 1 auto-fixed (1 bug in a test file of the plan)
**Impact on plan:** none on scope; the fix is inside the plan's `files_modified`.

## Issues Encountered

Whole-suite checks required by the repo rules:
- `@rede-social/core` whole suite: 127 files, 2149 tests, all passed. Core typecheck, `pnpm --filter @rede-social/core run lint`, `pnpm boundaries`, `bash scripts/check-ui-literals.sh` and `pnpm guard:lanes` are all green.
- `@rede-social/web` whole suite: 583 files, 13310 tests; 7 failed on the first run, none caused by this plan.
  - **6 failures in `apps/web/components/admin/PhoneMenuEditor.test.tsx`** are already red at `PLAN_BASE`: they assert "2 de 2 itens extras" and a top of at most two, and plan 01 raised `PHONE_TOP_MAX` to 3 (the editor now reads "2 de 3"). The file imports only the contract constant and `iconFor` / `TenantLogo` from core ui, nothing this plan changed. Not fixed, as instructed; the editor is plan 04's work and will rewrite those cases.
  - **1 failure in `ProfileNudgeOnArrival.test.tsx`** was a load flake (load average 12 on the shared machine); the file passes alone (8/8) and did not fail on the second whole-suite run.
- An empty `.turbo/cache` directory created by turbo runs was removed; no `.next` caches were created.

## Known Stubs
None.

## Threat Flags
None. T-15-05 and T-15-06 are mitigated as planned (`phoneTopRow` only filters the items it is given and adds, rewrites or reorders none; `phoneChrome` untouched), T-15-07 by the cap of five plus the CSS hide, T-15-08 accepted (rail and header files untouched: `git diff --stat $PLAN_BASE..HEAD` on `AreaMenu.tsx`, `DesktopRail.tsx` and `DesktopHeader.tsx` is empty).

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Plan 03 (profile menu) can read `phoneTopRow(...).overflow` and `.narrowHidden` for the "Atalhos do topo" group; plan 04 (editor) can read the same helper so the three agree.
- The viewport proof (hidden icon at 320 and 359 px, logo at least 52 px from 360 px) is the e2e row of plan 05 (written, not run) and the owner's walk. Nothing pushed, nothing deployed.

## Self-Check: PASSED

- Created and modified files exist: `phone-top-row.test.ts`, `nav.ts`, `index.ts`, `TopBar.tsx`, both edited test files.
- Commits `311a956c`, `37f198e3`, `13bad096`, `8008048e`, `13589c11` found on `master`; `git rev-list --count $PLAN_BASE..HEAD` is 5; `git diff --name-only $PLAN_BASE..HEAD` lists only the six `files_modified`.
- Acceptance greps: `export function phoneTopRow` count 1, `NARROW_HIDDEN_CLASSES` used inside `cn(` after `slotLinkClasses`, `data-shell-narrow-hidden` present, `nav.ts` removed-lines count 0, no `min-[376px]` in the bar or its test, `min-[396px]:gap-2` present and `gap-3` step gone from the dense cluster.

---
*Phase: 15-menu-do-app-configuravel-pelo-admin-do-tenant*
*Completed: 2026-12-23*
