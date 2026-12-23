---
phase: 15-menu-do-app-configuravel-pelo-admin-do-tenant
plan: 01
subsystem: api
tags: [phone-menu, top-limit, contract, api, D-1082, D-1083, UI-D-1090, UI-D-1099]

requires:
  - phase: 12.3
    provides: validatePhoneMenu, the PUT/DELETE phone-menu routes and the bootstrap phoneMenu key
provides:
  - PHONE_TOP_MAX = 3, the one definition of the phone menu top limit
  - contract and API tests proving three top items are accepted, four refused, saved menus of two stay valid
  - proof that the bootstrap carries a three-top menu to member, support and admin and never to the public host answer
affects: [15-02, 15-03, 15-04, 15-05]

plan_head_before: 0104bf1fc437528605d3f58197c8d6f0c34f93a5
actuals:
  tokens: 3100
  tasks: 2
  commits: 3

tech-stack:
  added: []
  patterns:
    - "One constant read by the contract validator, the PUT route and the kernel writer; no second definition"

key-files:
  created: []
  modified:
    - packages/contracts/src/branding.ts
    - packages/contracts/tests/branding.test.ts
    - apps/api/tests/integration/admin-branding.test.ts
    - apps/api/tests/integration/bootstrap.test.ts

key-decisions:
  - "The whole server change is one constant (2 to 3) plus its doc comment; validatePhoneMenu, the schema, the routes and the kernel writer are untouched (D-1083, UI-D-1099)"
  - "RED evidence for the contract case is a Vitest assertion failure on the planned behavior (expected 2 to be 3, top of 3 answering top_too_large); the TAP-based tdd-red-evidence check was not run because Vitest never emits TAP"

patterns-established:
  - "Phone menu test keys (a, b, k0) stay unknown on purpose: the server keeps unknown keys"

requirements-completed: [MENU-01, MENU-02, MENU-15]

coverage:
  - id: D1
    description: "PHONE_TOP_MAX is 3 and validatePhoneMenu accepts a top of 0 to 3 keys and refuses 4 with top_too_large, with the rule order unchanged"
    requirement: MENU-01
    verification:
      - kind: unit
        ref: "packages/contracts/tests/branding.test.ts#the top holds at most 3: 4 is refused, 0 to 3 are accepted"
        status: pass
      - kind: unit
        ref: "packages/contracts/tests/branding.test.ts#the rules keep their order when two touch"
        status: pass
      - kind: unit
        ref: "packages/contracts/tests/branding.test.ts#the limits are integer constants: top 3, bar 2 to 6"
        status: pass
    human_judgment: false
  - id: D2
    description: "PUT /v1/admin/branding/phone-menu accepts three top keys, refuses four with details.phoneMenu top_too_large, stores the order sent, and two parallel saves leave exactly one body"
    requirement: MENU-01
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/admin-branding.test.ts (phone menu edges and rules; 29 passed)"
        status: pass
    human_judgment: false
  - id: D3
    description: "A saved menu of two top items stays valid and is stored and returned as sent; no migration, schema, route or API source file changed"
    requirement: MENU-02
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/admin-branding.test.ts#phone menu adjacency (two and three accepted)"
        status: pass
      - kind: other
        ref: "git diff --name-only $PLAN_BASE..HEAD lists only the four files_modified"
        status: pass
    human_judgment: false
  - id: D4
    description: "A menu with three top items reaches member, support and admin on GET /v1/me/bootstrap verbatim and in order, stays off the public by-host answer, and a read racing the save never sees a partial menu"
    requirement: MENU-15
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/bootstrap.test.ts#19b and #19c (26 passed)"
        status: pass
    human_judgment: false

duration: 2min
completed: 2026-12-23
status: complete
---

# Phase 15 Plan 01: The phone menu top holds three Summary

**`PHONE_TOP_MAX` raised from 2 to 3 in the contracts package, the single server-side change, proven by contract and API tests: a top of 3 is accepted, 4 is refused with `top_too_large`, menus saved with two stay valid, and the bootstrap carries a three-top menu to every role.**

PLAN_BASE: `0104bf1fc437528605d3f58197c8d6f0c34f93a5`

## Performance

- **Duration:** 2 min
- **Started:** 2026-12-23T00:31:45Z
- **Completed:** 2026-12-23T00:33:50Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- The constant is 3 in `packages/contracts/src/branding.ts`, the only definition in the repository (`grep` finds one line); `validatePhoneMenu`, `phoneMenuSchema`, the PUT route and the kernel writer read it unchanged.
- Contract tests cover the boundary (0 to 3 valid, 4 refused), the adjacency order (repeat, bar small, bar large, top, home), the empty top, the six orders of three keys and the integer limits.
- API tests: four top keys are a 400 with `{ phoneMenu: 'top_too_large' }` and write nothing; two and three are accepted and stored verbatim; the order sent is kept; two parallel saves leave exactly one of the two bodies.
- Bootstrap tests 19b and 19c: member, support and admin read the three-top menu in the saved order, the public by-host answer has no `phoneMenu`, and a read racing the save sees no key or the whole menu.

## Task Commits

TDD tracer task, then the bootstrap proof:

1. **Task 1 RED: failing tests for a top of three** - `2c72ea7c` (test)
2. **Task 1 GREEN: raise the top limit to three** - `15bb1bff` (feat)
3. **Task 2: three-top menu on the bootstrap for every role** - `d4a91d8c` (test)

No REFACTOR commit (nothing to clean up).

**Plan metadata:** the docs commit that carries this SUMMARY, STATE.md and ROADMAP.md.

## TDD Gate Compliance

RED (`2c72ea7c`) precedes GREEN (`15bb1bff`). At RED, the contract file ran 71 tests with 3 failing, each on an assertion for the planned behavior (`expected 2 to be 3`, a top of three answering `top_too_large`), and the API file had 3 of 29 failing (three-top save refused, order case, parallel case). The `gsd check tdd-red-evidence` verb expects TAP output and Vitest does not emit it, so it was not run; no counts were fabricated. At GREEN the contract file passes 71/71 and the API file 29/29.

## Files Created/Modified
- `packages/contracts/src/branding.ts` - `PHONE_TOP_MAX = 3` and its doc comment (counter slots Notificações and Mensagens stay apart and do not count)
- `packages/contracts/tests/branding.test.ts` - boundary, adjacency, empty, ordering and precision cases of the new limit
- `apps/api/tests/integration/admin-branding.test.ts` - REFUSED row now four top keys; adjacency case accepts 2 and 3, refuses 4; verbatim-order and parallel-save cases
- `apps/api/tests/integration/bootstrap.test.ts` - `MENU3`, cases 19b and 19c; cases 18b and 19 untouched (0 lines removed)

## Decisions Made
None beyond the plan: followed D-1083 as written. Reversibility is `costly` (lowering the constant later makes a saved three-top menu fail `top_too_large` on the next save) and was already decided by the owner, so no checkpoint.

## Deviations from Plan

None - plan executed exactly as written. One note: the task's single `<files>` list was committed as RED (tests) then GREEN (constant) per the TDD flow, so Task 1 produced two commits.

## Issues Encountered
None. Biome flagged one over-long line in my new `MENU3` constant in `bootstrap.test.ts`; fixed with `biome check --write` on that file before committing. Verification run: contracts suite 772/772, `admin-branding.test.ts` 29/29, `bootstrap.test.ts` 26/26 (per-file, `VIDEO_PROVIDER=fake`), turbo typecheck for contracts and api green, Biome lint green on both packages (2 pre-existing infos in contracts). An empty `.turbo/cache` directory created by the turbo run was removed.

## Known Stubs
None.

## Threat Flags
None. T-15-01 to T-15-03 mitigations are proven by the tests above and no `apps/api/src` file changed (T-15-02 guard untouched); T-15-04 accepted as planned.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- The server accepts and carries a top of three; plans 02 to 05 (web editor, bar, sheet, Settings row) can read `PHONE_TOP_MAX` from the contract with no further server work.
- Nothing pushed, nothing deployed.

## Self-Check: PASSED

- `packages/contracts/src/branding.ts`, both test files and `bootstrap.test.ts` exist; commits `2c72ea7c`, `15bb1bff`, `d4a91d8c` found; `git diff --name-only $PLAN_BASE..HEAD` lists only the four `files_modified`; one `PHONE_TOP_MAX = 3` definition; `grep -c top_too_large` in the contract test is 3, `toContainEqual` in the API file is 1, `MENU3` in the bootstrap file is 5.

---
*Phase: 15-menu-do-app-configuravel-pelo-admin-do-tenant*
*Completed: 2026-12-23*
