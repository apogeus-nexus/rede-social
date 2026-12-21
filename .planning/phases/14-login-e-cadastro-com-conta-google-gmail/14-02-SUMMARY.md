---
phase: 14-login-e-cadastro-com-conta-google-gmail
plan: 02
subsystem: auth
tags: [google-login, identity-lane, participar, plan-09.2-26, plan-09.2-27, plan-09.2-28, D-1056, D-1060, D-1068, D-533, D-23, D-305]

requires:
  - phase: 14-login-e-cadastro-com-conta-google-gmail
    provides: plan 01 (Google config, by-host fact, shared contract)
provides:
  - "requireIdentity verifies the bearer against the project the host selects (verificationProjectOf), so a tenant-project session reaches GET /v1/join/state and POST /v1/join"
  - "plan 09.2-26 amended: the identity lane (routes/join.ts, tenancy/join.ts, require-identity.ts, IdentityContext, the /v1/join mount, the two inventory entries) stays; only the picker, choice header, invite-context route, existing-identity mail and SQL twins stay retired"
  - "plan 09.2-27 amended: /participar, its TENANT_HOST_MISMATCH mapping, the rest of the join catalog, apiFetch, AccessNotice and the join contract with its ./join subpath stay; the never-trapped guarantee of D-1060 is carried without the 08.1 state"
  - "plan 09.2-28 exit gate names the three Phase 14 standing tests"
  - "three standing tests (API, web, contracts) that fail with the reason if the lane, the screen or the contract is removed"
affects: [14-03, 14-04, 14-05, 14-06, 14-07, 14-08, 14-09, 09.2-26, 09.2-27, 09.2-28]

plan_head_before: 5fbc01f1f9c65c5e63150987f360998f6d6fbf91
actuals:
  tokens: 43000
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "an identity-lane middleware chooses its verification project from the verified host, the same function the tenant lane uses"
    - "a standing no-database test per removal-plan amendment, whose messages name the phase, the decision ids and the plan file"
    - "amending a not-yet-executed plan with scoped one-anchor edits, each assert-checked unique"

key-files:
  created:
    - packages/core/tests/require-identity.test.ts
    - apps/api/tests/unit/identity-lane-kept.test.ts
    - apps/web/lib/google-surfaces-kept.test.ts
    - packages/contracts/tests/join-lane-kept.test.ts
  modified:
    - packages/core/server/auth/require-identity.ts
    - apps/api/tests/integration/join.test.ts
    - apps/api/tests/admin-lane-inventory/tenancy.ts
    - .planning/phases/09.2-banco-por-tenant-projeto-supabase-dedicado-por-tenant/09.2-26-PLAN.md
    - .planning/phases/09.2-banco-por-tenant-projeto-supabase-dedicado-por-tenant/09.2-27-PLAN.md
    - .planning/phases/09.2-banco-por-tenant-projeto-supabase-dedicado-por-tenant/09.2-28-PLAN.md

key-decisions:
  - "requireIdentity copies the three held-host 503 switch cases of requireAuth instead of sharing a helper, so the two lanes' refusal codes stay uncoupled and requireAuth is untouched"
  - "A suspended tenant passes the lane on purpose: joinState answers it as a fact and joinTenant answers 403 TENANT_SUSPENDED with the name"
  - "The signup.existing.* state and the join draft cookie are NOT kept alive: the Participar path imports neither (grep), so D-533 retires them as planned"
  - "Once the 08.1 state is retired, a Google-only person is never trapped because of the Google button on /entrar, the Google button on the plain /cadastro form and the detail-less 409 duplicate answer"

patterns-established:
  - "Standing test names the decision ids and the plan file in every failure message"

requirements-completed: [GOOG-10, GOOG-11, GOOG-14, GOOG-18]

coverage:
  - id: D1
    description: "A session minted by the host's own project reaches the identity lane; a registered tenant host verifies against that tenant's apiUrl, and the platform host, an unknown host and a missing x-tenant-host verify against the central project"
    requirement: GOOG-10
    verification:
      - kind: unit
        ref: "packages/core/tests/require-identity.test.ts#1, #2 (11 cases in the file)"
        status: pass
      - kind: integration
        ref: "apps/api/tests/integration/join.test.ts and auth-middleware.test.ts (44 cases; the seeded tenant hosts still verify)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Order and failure codes: no header is 401 UNAUTHENTICATED with no host or key lookup; a wrong-key token is 401 INVALID_TOKEN on both join routes and writes nothing; preparing, unavailable and updating answer the three 503 codes before any key lookup; suspended passes"
    requirement: GOOG-10
    verification:
      - kind: unit
        ref: "packages/core/tests/require-identity.test.ts#3, #4, #5, #6"
        status: pass
      - kind: integration
        ref: "apps/api/tests/integration/join.test.ts#l2 (forged ES256 key, both routes, memberships/profiles/consents counted before and after)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The lane stays an identity lane: it sets identity only, never ctx, opens no tenant-lane transaction; the inventory keeps the two join entries"
    requirement: GOOG-14
    verification:
      - kind: unit
        ref: "packages/core/tests/require-identity.test.ts#7, apps/api/tests/unit/admin-lane-inventory.test.ts, apps/api/tests/unit/isolation-inventory.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "Plans 09.2-26, 09.2-27 and 09.2-28 amended before they run, with three standing tests guarding the identity lane, the Participar screen with its redirect and catalog keys, and the join contract with its subpath"
    requirement: GOOG-18
    verification:
      - kind: unit
        ref: "apps/api/tests/unit/identity-lane-kept.test.ts (6 cases), apps/web/lib/google-surfaces-kept.test.ts (37 cases), packages/contracts/tests/join-lane-kept.test.ts (3 cases)"
        status: pass
      - kind: other
        ref: "the plan's greps over 09.2-26/27/28 (counts, front matter, anchors) run and recorded below"
        status: pass
    human_judgment: false
  - id: D5
    description: "A Google-only person is never trapped once plan 09.2-27 retires the ja-tem-conta state"
    requirement: GOOG-11
    verification: []
    human_judgment: true
    rationale: "The guarantee is written into the amended 09.2-27 (Google buttons on /entrar and /cadastro plus the detail-less duplicate answer, with a new case named for it); it is proved only when plans 14-05 and 09.2-27 run, and whether the copy reads right to a real person is the owner's call"

duration: 9min
completed: 2026-12-21
status: complete
---

# Phase 14 Plan 02: Identity lane per project and the Participar door kept Summary

**The identity lane now verifies the bearer against the host's own Supabase project (so a Google or tenant-project session reaches "Participar"), and plans 09.2-26/27/28 are amended before they ever run so the lane, the Participar screen with its redirect and the join contract survive, with three standing tests that fail with the reason if anyone removes them.**

## Performance

- **Duration:** 9 min
- **Started:** 2026-12-21T17:39:00Z
- **Completed:** 2026-12-21T17:48:00Z
- **Tasks:** 3
- **Files modified:** 10 (4 created, 6 modified)

## Accomplishments
- `requireIdentity` order is now bearer present, host, host status, verification, identity. The key set comes from `verificationProjectOf(hostTenant)` (a registered tenant host uses its own `apiUrl`; the platform host, an unknown host and a missing header use the central project). `preparing`, `unavailable` and `updating` answer the same three 503 codes as `requireAuth` before any key lookup; `suspended` still reaches `joinState`/`joinTenant`, which answer it themselves. `requireAuth` and everything under `supabase` are untouched.
- A DB-free unit file (11 cases) pins the project chosen per host, the order, the failure codes and that `ctx` is never set; one integration case (`l2`) proves a bearer from a key that is not the project's is 401 `INVALID_TOKEN` on both join routes and writes nothing.
- Plan `09.2-26-PLAN.md` keeps `routes/join.ts`, `tenancy/join.ts`, `auth/require-identity.ts`, `IdentityContext`, the `/v1/join` mount and the two inventory entries; its guard, 404 assertion, Task 1 files, acceptance and the contracts note are rewritten for that split. The unfinished "do not run this plan" promise is replaced by a finished `Amended by Phase 14 (D-1068, applied by 14-02 Task 2 ...)` paragraph.
- Plan `09.2-27-PLAN.md` keeps `/participar`, `TENANT_HOST_MISMATCH` mapped to `/participar`, the join catalog without its picker block, `apiFetch`, `AccessNotice`, `join.ts` with `./join`, and the two Participar browser describes; it adds the new never-trapped truth and the new Task 2 case (restored duplicate line and the Google button on one page). Plan `09.2-28-PLAN.md` got two clauses naming the three standing tests.
- Three standing tests: API (lane files, two mounted routes, `verificationProjectOf`, no password probe), web (Participar files, page/action calls, the `TENANT_HOST_MISMATCH` mapping, `apiFetch`, 26 catalog keys read below the `join` and `signup` roots) and contracts (`join.ts`, the `./join` export, the five schema behaviours).

## Task Commits

1. **Task 1: identity lane verifies against the host's project (tracer)** - `e3c78b81` (feat)
2. **Task 2: amend 09.2-26, identity-lane-kept test, inventory notes** - `52b725e3` (docs)
3. **Task 3: amend 09.2-27 and 09.2-28, web and contracts standing tests** - `e092842d` (docs)

**Plan metadata:** the docs commit that carries this SUMMARY, STATE.md and ROADMAP.md.

## Files Created/Modified
- `packages/core/server/auth/require-identity.ts` - per-project verification, held-host refusals, rewritten header comment
- `packages/core/tests/require-identity.test.ts` - mocked-boundary proof (11 cases)
- `apps/api/tests/integration/join.test.ts` - case `l2` (forged key), `jose` import
- `apps/api/tests/unit/identity-lane-kept.test.ts` - standing API test
- `apps/api/tests/admin-lane-inventory/tenancy.ts` - the two join rows' note now reads `kept by Phase 14 (D-1068)` (class, status, plan, order untouched)
- `apps/web/lib/google-surfaces-kept.test.ts`, `packages/contracts/tests/join-lane-kept.test.ts` - standing web and contracts tests
- `09.2-26-PLAN.md`, `09.2-27-PLAN.md`, `09.2-28-PLAN.md` - amended plans

## Decisions Made
- The three-case 503 switch is duplicated in the lane, not shared with `requireAuth` (plan instruction), so `requireAuth` stays the hot, untouched path.
- Nothing keeps the `signup.existing.*` state or the draft cookie alive: the Participar page and actions import neither (checked by grep when this plan was revised and again while amending).
- Two unplanned small additions inside the amended plan texts, both to avoid contradicting the amendment: the first success criterion of 09.2-27 now opens "Apart from the Participar door kept by D-1056 and D-1068", and Task 1 of 09.2-26 reads its `join.test.ts` line as "its picker cases are what is deleted".

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Own unit test read a response body twice**
- **Found during:** Task 1
- **Issue:** case 4 called `res.clone()` after the body was consumed.
- **Fix:** read the body once and assert the error code and the absence of `identity` from it.
- **Files modified:** `packages/core/tests/require-identity.test.ts`
- **Verification:** 11 of 11 pass
- **Committed in:** `e3c78b81`

### Plan-text mismatches handled (not code deviations)

- Plan item 15 said to append to a `Tests.` paragraph of 09.2-27 Task 2; that task has a `Catalog tests.` paragraph instead, so the text was appended to it.
- Plan item 2 for 09.2-26 listed the removed items of the tracer truth; the original truth did not name "the two non-new identity kinds" there, so the new list names them in the retired side and says the lane is not retired.
- `git grep` re-run of the reader list for 09.2-27 (Task 3 read_first) matched the lists in the plan; no difference to report.
- The plan's `grep -n "host-mismatch"` re-run over `09.2-27-PLAN.md` after the edits: every remaining mention is where `/participar` itself sends a platform account (truth on `bootstrapRedirectPath`), the kept `host-mismatch.spec.ts` (front matter, e2e truth, Task 3 e2e paragraph and verify command) or the UI-D-543 read_first note; none describes a mapping of `bootstrap.ts` to the host-mismatch screen.

---

**Total deviations:** 1 auto-fixed (1 bug in my own new test)
**Impact on plan:** none.

## Issues Encountered

None blocking. `pnpm turbo test` for web triggered a `next build`; `apps/web/.next/cache` (345 MB) was deleted afterwards.

## Gates Run

- `pnpm --filter @rede-social/core exec vitest run tests/require-identity.test.ts`: 11 passed; `tests/require-auth-cut.test.ts tests/require-auth-form.test.ts`: 22 passed
- `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/join.test.ts tests/integration/auth-middleware.test.ts`: 44 passed (load average about 2.5 to 3.9, no flake)
- `identity-lane-kept`, `mounts`, `isolation-inventory`, `admin-lane-inventory` unit files: 44 passed; `module-readmes.test.ts`: 20 passed
- `pnpm --filter @rede-social/web exec vitest run lib/google-surfaces-kept.test.ts`: 37 passed; contracts `tests/join-lane-kept.test.ts tests/join.test.ts`: 12 passed
- `TURBO_CACHE=local:r pnpm turbo typecheck test` for core, api, contracts, web: contracts 768 tests (26 files), core 2039 (123 files), api unit 169 (16 files), whole web suite 13181 tests (571 files), all passed; typecheck green on all four
- `pnpm boundaries`, `bash scripts/check-ui-literals.sh`, `pnpm guard:lanes`: clean
- Acceptance greps: no `env.SUPABASE_URL` in `require-identity.ts`; `git diff --stat -- packages/core/server/auth/require-auth.ts supabase` empty; 09.2-26 has 13 `D-1068`, `applied by 14-02`, `and the join contract stays`, 0 `do not run this plan`, front matter without `require-identity.ts`; 09.2-27 has 14 `D-1056`, 15 `D-1068`, 4 `never trapped`, 0 `participar.*No such file`, 0 `contains: "/auth/host-mismatch"`, `TENANT_HOST_MISMATCH still mapped to /participar`, `contains: "/participar"`, front matter without `participar/`; 09.2-28 names `google-surfaces-kept`; the catalog `node -e` check exits 0; both amended front matters still parse as YAML
- No `withAdminTx(` site added or moved; no migration; `db reset` and seed not run

## Known Stubs

None.

## User Setup Required

None.

## Open items for the owner

- Plans 09.2-26/27/28 are amended but not executed (contract gate still closed); their amended text is judged only when they run.
- The new 09.2-27 case ("never trapped: the restored duplicate line and the Google button share the page") and the plan 14-05 "never trapped" cases are proofs that exist only once those plans run; whether that guarantee is enough for a real Google-only person needs a phone or browser walk by the owner.
- Case `l2` and the unit file prove the refusal side with the local project's key; a real tenant-project session (own Supabase project, Google on) reaching `/participar` is not proved here and needs plan 14-08's run or a hosted check.

## Next Phase Readiness
- Plan 14-03 and later can rely on a tenant-project session reaching the join routes; plan 14-05 edits `/participar`-adjacent pages knowing the screen, mapping and catalogs are pinned.

## Self-Check: PASSED

- Created files exist: `require-identity.test.ts`, `identity-lane-kept.test.ts`, `google-surfaces-kept.test.ts`, `join-lane-kept.test.ts` (all FOUND).
- Commits `e3c78b81`, `52b725e3`, `e092842d` exist on `master`.
- `commits: 3` measured from the ledger base `5fbc01f1` (`git rev-list --count`).

---
*Phase: 14-login-e-cadastro-com-conta-google-gmail*
*Completed: 2026-12-21*
