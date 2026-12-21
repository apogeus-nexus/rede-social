---
phase: 14-login-e-cadastro-com-conta-google-gmail
plan: 01
subsystem: auth
tags: [google-login, config, contracts, by-host, guard, D-1055, D-1062, D-1063, D-1065, D-1066, D-1067]

requires:
  - phase: 13-aplicativo-nativo
    provides: the additive `app` key on the by-host answer, whose comment style and deploy order this plan follows
provides:
  - "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI and GOOGLE_OIDC_STUB_URL in the kernel env, all-or-none, fail closed"
  - "packages/core/server/auth/google-config.ts: googleConfigured, googleEnabledFor, resolveGoogleOidcConfig, GoogleEnvInput"
  - "hostTenantSchema.googleEnabled and the key on GET /v1/public/tenants/by-host (only as true, only for an active host of a configured API)"
  - "@rede-social/contracts/google: origem, start, callback, redeem schemas, ttl constants, normalizeGoogleName"
  - "the google-stub: guard in scripts/check-workflows.sh and blank Google placeholders in .env.example"
affects: [14-02, 14-03, 14-04, 14-05, 14-06, 14-07, 14-08, 14-09]

plan_head_before: 0558b856f0a461525e8603ad76b6a08091d42139
actuals:
  tokens: 29000
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "one resolved OIDC configuration that every reader asks (the stand-in swaps all four endpoints at once)"
    - "additive strict key sent only when true, so a web that predates it keeps parsing while the feature is off"
    - "repository guard cloned per test-only switch, with a self-test case per scan target"

key-files:
  created:
    - packages/core/server/auth/google-config.ts
    - packages/core/tests/google-env.test.ts
    - packages/contracts/src/google.ts
    - packages/contracts/tests/google.test.ts
  modified:
    - packages/core/server/env.ts
    - packages/contracts/src/hosts.ts
    - packages/contracts/tests/hosts.test.ts
    - packages/contracts/package.json
    - apps/api/src/routes/public.ts
    - apps/api/tests/integration/hosts.test.ts
    - .env.example
    - scripts/local-env.sh
    - scripts/check-workflows.sh

key-decisions:
  - "Google is all-or-none in every environment; one, two or three variables each have a test case, and the refusal lists the missing keys in the fixed order CLIENT_ID, CLIENT_SECRET, REDIRECT_URI"
  - "The stand-in provider is refused three ways: boot (assertProductionEnv), runtime (resolveGoogleOidcConfig throws) and the repository guard (google-stub:)"
  - "normalizeGoogleName measures the maximum and the minimum in code points, and trims once more after the cut so a cut at a space leaves no trailing space"
  - "No migration, no external_google_* key, no change under supabase, packages/core/server/projects or packages/core/server/domains (D-1063 superseded by D-1067, D-1065)"

patterns-established:
  - "Config seam: a pure module takes a structural env type (GoogleEnvInput) so tests pass a plain object"

requirements-completed: [GOOG-01, GOOG-02, GOOG-15, GOOG-16]

coverage:
  - id: D1
    description: "The three Google variables are all-or-none in every environment, blank counts as unset, production needs https and the platform keyring, and the stand-in cannot boot in production"
    requirement: GOOG-16
    verification:
      - kind: unit
        ref: "packages/core/tests/google-env.test.ts (25 cases: none, each single, each pair, all three, order, blank, production shape, stand-in)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The by-host answer says googleEnabled: true only for an active host of a configured API, and the key is absent (never false) otherwise"
    requirement: GOOG-01
    verification:
      - kind: unit
        ref: "packages/core/tests/google-env.test.ts#googleConfigured / googleEnabledFor, packages/contracts/tests/hosts.test.ts#googleEnabled"
        status: pass
      - kind: integration
        ref: "apps/api/tests/integration/hosts.test.ts cases 2, 4, 8, 9 (the local stack has Google off, so only the absent branch ran)"
        status: pass
    human_judgment: false
  - id: D3
    description: "One shared Google sign-in contract and one name normaliser for every later plan"
    requirement: GOOG-02
    verification:
      - kind: unit
        ref: "packages/contracts/tests/google.test.ts (20 cases)"
        status: pass
    human_judgment: false
  - id: D4
    description: "A deploy workflow, example env file or deploy document that names or sets the stand-in switch fails the repository guard"
    requirement: GOOG-15
    verification:
      - kind: other
        ref: "bash scripts/check-workflows.sh --self-test and pnpm guard:workflows (8 google-stub cases fail with google-stub:, a prose mention passes)"
        status: pass
    human_judgment: false

duration: 7min
completed: 2026-12-21
status: complete
---

# Phase 14 Plan 01: Google configuration, by-host fact and shared contract Summary

**Fail-closed Google configuration (three all-or-none API variables, a single resolved OIDC endpoint set with a production-refused stand-in), the `googleEnabled` by-host fact, the `@rede-social/contracts/google` contract with `normalizeGoogleName`, and the `google-stub:` repository guard.**

## Performance

- **Duration:** 7 min
- **Started:** 2026-12-21T17:31:00Z
- **Completed:** 2026-12-21T17:38:05Z
- **Tasks:** 3
- **Files modified:** 13 (4 created, 9 modified)

## Accomplishments
- With none of the three variables set, nothing changes: the API boots as before and the by-host answer has no new key. Any half set (one or two variables) refuses boot naming the missing keys in a fixed order, in every environment.
- `resolveGoogleOidcConfig` is the one place that answers "which provider do we trust": Google's four endpoints, or the stand-in's four at once outside production. The stand-in is refused at boot, refused again at runtime, and fenced out of deploy workflows, `.env.example`, Vercel configs and deploy documents by `google-stub:`.
- `GET /v1/public/tenants/by-host` carries `googleEnabled: true` only for an `active` host of a configured API; the key is absent otherwise, so a web that predates it keeps parsing.
- Plans 03 to 07 now import one contract; a name from Google is cleaned once, the same way, by whoever stores or shows it.

## Task Commits

1. **Task 1: Google config seam, env refusals, by-host fact (tracer)** - `4e6aa37c` (feat)
2. **Task 2: shared Google contract and name normaliser** - `6f91fbad` (feat)
3. **Task 3: blank placeholders and the google-stub guard** - `42548ead` (chore)

**Plan metadata:** the docs commit that carries this SUMMARY, STATE.md and ROADMAP.md.

## Files Created/Modified
- `packages/core/server/env.ts` - the four variables and the all-or-none, stand-in, https and keyring refusals in `assertProductionEnv`
- `packages/core/server/auth/google-config.ts` - `googleConfigured`, `googleEnabledFor`, `resolveGoogleOidcConfig`, the Google endpoint constants
- `packages/core/tests/google-env.test.ts` - adjacency matrix, order, blank (loads `env.ts`), production shape, stand-in, config resolution
- `packages/contracts/src/hosts.ts` - `googleEnabled` on the strict by-host schema
- `packages/contracts/src/google.ts`, `packages/contracts/package.json` - the contract and its `./google` export
- `apps/api/src/routes/public.ts` - the by-host answer spreads `googleEnabled` through `googleEnabledFor`
- `apps/api/tests/integration/hosts.test.ts`, `packages/contracts/tests/hosts.test.ts`, `packages/contracts/tests/google.test.ts` - tests
- `.env.example`, `scripts/local-env.sh` - three blank Google lines and a comment note, no values
- `scripts/check-workflows.sh` - `check_google_stub_flag` and eight self-test cases plus a prose case

## Decisions Made
- Name length is counted in code points for both the cut and the minimum. `signupBodySchema.shape.name` counts UTF-16 units, so a Google name of 120 code points that is mostly emoji could exceed its max if it were ever run through that schema. Plan 04 stores it directly; whoever validates it again should use `normalizeGoogleName`, not the signup schema.
- A trim after the cut was added to `normalizeGoogleName` (not in the plan) so a cut that lands on a space leaves no trailing space.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Existing by-host integration case 2 pinned the exact key set**
- **Found during:** Task 1
- **Issue:** `hosts.test.ts` case 2 asserts the exact keys of the by-host answer. With Google configured in a developer's local environment, `googleEnabled` would appear and the case would fail.
- **Fix:** The expected key list adds `googleEnabled` only when `googleConfigured()` is true (same switch the route reads), so the test never depends on a local env file.
- **Files modified:** `apps/api/tests/integration/hosts.test.ts`
- **Verification:** 9 of 9 integration cases pass with Google off.
- **Committed in:** `4e6aa37c`

---

**Total deviations:** 1 auto-fixed (1 bug in an existing test)
**Impact on plan:** None on scope; the case now follows the configuration instead of assuming it.

## Issues Encountered
- The integration run happened on the local stack, where the three variables are blank, so the "present when configured" branch of the by-host answer is proven by the unit tests (`googleEnabledFor`, the contract) and by the integration test's conditional expectation, not by a live run with Google on. Plan 08's end-to-end run with the stand-in covers it end to end.
- A first `git commit` with a path that git did not yet know failed cleanly (nothing landed); the two new files were added by path and the commit repeated.

## Gates Run
- `pnpm --filter @rede-social/core exec vitest run tests/google-env.test.ts`: 25 passed
- `pnpm --filter @rede-social/contracts exec vitest run tests/hosts.test.ts tests/google.test.ts`: 15 and 20 passed
- `pnpm --filter @rede-social/api exec vitest run tests/integration/hosts.test.ts`: 9 passed
- `TURBO_CACHE=local:r pnpm turbo typecheck test --continue --concurrency=4` for core, contracts and api: 6 of 6 tasks successful (api unit 162 passed); `turbo typecheck --filter=@rede-social/web` passed
- `pnpm boundaries`, `bash scripts/check-ui-literals.sh`, `pnpm guard:lanes`, `module-readmes.test.ts` (20 passed): all clean
- `bash scripts/check-workflows.sh --self-test`, `bash scripts/check-workflows.sh`, `pnpm guard:workflows`: ok
- Acceptance greps: `GOOGLE_` count in `env.ts` is 15; zero files under `apps/web` read `GOOGLE_CLIENT`; `GOOGLE_OIDC_STUB_URL` count in `.env.example` is 0; the three Google lines in `.env.example` are blank; `git diff --stat -- supabase packages/core/server/projects packages/core/server/domains` is empty
- No `withAdminTx(` site was added or moved, so the admin-lane inventory tests were not needed beyond the api unit run (150 sites, 0 pending)

## Known Stubs

None.

## User Setup Required

None for this plan. Google stays off until the owner creates the Google app and sets the three variables on the API (plan 09 covers the Secret Manager mount); that is a later step, not a blocker here.

## Next Phase Readiness
- Plans 02 to 09 can import `@rede-social/contracts/google` and `@rede-social/core/server/auth/google-config`.
- The web must be deployed before the API can send `googleEnabled` (strict schema); while Google is off the API never sends it.

## Self-Check: PASSED

- Created files exist: `google-config.ts`, `google-env.test.ts`, `google.ts`, `google.test.ts` (all FOUND).
- Commits `4e6aa37c`, `6f91fbad`, `42548ead` exist on `master`.
- `commits: 3` measured from the ledger base `0558b856` (`git rev-list --count`).

---
*Phase: 14-login-e-cadastro-com-conta-google-gmail*
*Completed: 2026-12-21*
