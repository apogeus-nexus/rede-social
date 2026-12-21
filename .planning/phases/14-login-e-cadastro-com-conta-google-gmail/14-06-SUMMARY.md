---
phase: 14-login-e-cadastro-com-conta-google-gmail
plan: 06
subsystem: auth
tags: [google-login, api-routes, handoff, ticket, bind, tenant-host, D-1061, D-1064, D-1065, D-1066, D-1067]

requires:
  - phase: 14-login-e-cadastro-com-conta-google-gmail
    provides: "plan 01: the config seam, by-host googleEnabled, the shared contract; plan 03: OIDC client, sealed state and ticket, stand-in provider; plan 04: redeemGoogleIdentity decision table"
provides:
  - "apps/api/src/routes/google.ts: googleRoutes with POST /start, /callback and /redeem, mounted at /v1/public/auth/google right after /v1/public"
  - "the three routes listed as public exemptions in the isolation inventory"
  - "apps/api/vitest.config.ts forces the four Google variables empty, so no automated run reaches Google"
  - "apps/api/tests/integration/google.test.ts: 24 cases over the whole chain against the stand-in and the local stack"
affects: [14-07, 14-08, 14-09]

plan_head_before: d94bf21fa738a1c27c235e198feacf3d685f9f99
actuals:
  tokens: 13100
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "a route group whose every answer, errors included, is Cache-Control no-store through one group middleware"
    - "every redirect built by the API as publicWebOrigin(re-resolved verified host) plus a fixed path; no request value forms an address"
    - "an integration file that turns a feature on sets the stand-in env in vi.hoisted before the kernel environment is read, and blanks it again in afterAll"
    - "recorded-answers search: the last case scans every answer of the file for tokens, codes, states and e-mails"

key-files:
  created:
    - apps/api/src/routes/google.ts
    - apps/api/tests/integration/google.test.ts
  modified:
    - apps/api/src/app.ts
    - apps/api/tests/isolation-inventory.ts
    - apps/api/vitest.config.ts

key-decisions:
  - "A refusal before the kernel runs (no host header, unreadable or expired ticket, wrong host, wrong bind, host no longer active, tenant id changed) is the bare {outcome:'refused'}; only the kernel's own refused and not_allowed carry origem, as the contract allows"
  - "The callback never answers 500 for input: an unreadable state or a failed exchange is a typed error mapped to the failure line; only a thing the route cannot cope with (a database outage while resolving the host) still surfaces as the standard 500 envelope"
  - "The failure line needs the state's host to resolve to an ACTIVE verified tenant at that moment; otherwise the answer is redirectTo null, so a suspended tenant never receives a redirect"
  - "The API redeem never calls verifyOtp: the web server does (plan 07). The GoTrue otp_expired finding of plan 04 is therefore mapped on the web side; this plan proves the API half (both redeems answer ok, one account, never a 500)"

patterns-established:
  - "Failure is one function (fail) that every branch of the callback ends in, logging a reason code only"

requirements-completed: [GOOG-02, GOOG-03, GOOG-04, GOOG-05, GOOG-08, GOOG-09, GOOG-12, GOOG-14]

coverage:
  - id: D1
    description: "An existing person signs in through start, stand-in, callback, redeem and verifyOtp and ends with a session of the same user that requireAuth accepts, with no new account"
    requirement: GOOG-05
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/google.test.ts#an existing person signs in with Google (tracer) cases 1-3"
        status: pass
    human_judgment: false
  - id: D2
    description: "Start answers one authorization address only for a verified active tenant host of a configured API; a suspended, unverified, unknown, generic or platform host is the same 404 with no detail"
    requirement: GOOG-02
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/google.test.ts#the ticket, the bind and the host case 5"
        status: pass
    human_judgment: false
  - id: D3
    description: "Every callback failure (unverified e-mail, wrong nonce, cancel, tampered, expired or wrong-purpose state, a host that stops resolving, a reused code) is one line on the page the person started from, or null; nothing is created, nothing is echoed, and malformed or oversized input is never a 500"
    requirement: GOOG-09
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/google.test.ts#every failure is the same line cases 1, 2, 3a, 3b, 4, 4b, 5"
        status: pass
    human_judgment: false
  - id: D4
    description: "The ticket redeems once per browser, on its own host, for 90 seconds: a wrong, short, empty or swapped bind, another host, a held-out tenant and the 90 and 91 second marks are refused; the state opens at 599 seconds and not at 600"
    requirement: GOOG-03
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/google.test.ts#the ticket, the bind and the host cases 1-5"
        status: pass
    human_judgment: false
  - id: D5
    description: "The access gate holds through the route: no active access is not_allowed with no account; an active access ends in a session"
    requirement: GOOG-08
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/google.test.ts#the gate and a new person case 6"
        status: pass
    human_judgment: false
  - id: D6
    description: "A new person ends with a session and no membership, gets TENANT_HOST_MISMATCH with no detail, is joinable, and joins with both consents (Participar is reachable)"
    requirement: GOOG-14
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/google.test.ts#the gate and a new person case 7"
        status: pass
    human_judgment: false
  - id: D7
    description: "The token hash appears only in redeem bodies; no redirect or failure holds an e-mail, a code, a state or a token; no log line holds any of them"
    requirement: GOOG-12
    verification:
      - kind: integration
        ref: "apps/api/tests/integration/google.test.ts#the gate and a new person case 8"
        status: pass
      - kind: other
        ref: "a full run's output searched for gg-, @rede-demo, stub-sub, ticket=, tokenHash: 0 matches in 104 event lines"
        status: pass
    human_judgment: false
  - id: D8
    description: "No automated run can reach Google or turn the feature on by accident, and no migration was written"
    requirement: GOOG-14
    verification:
      - kind: other
        ref: "apps/api/vitest.config.ts (four GOOGLE_ keys forced empty last); pnpm db:generate: No schema changes; git status --porcelain -- supabase packages/core/db/schema empty"
        status: pass
    human_judgment: false

duration: 9min
completed: 2026-12-21
status: complete
---

# Phase 14 Plan 06: The Google sign-in routes Summary

**Three public API routes (start, callback, redeem) run the whole Google round trip: a sealed 10-minute state, a code exchange and ID-token check, a 90-second host-and-browser-bound ticket, and the identity decision table, with every failure as one line on the page the person started from.**

## Performance

- **Duration:** 9 min
- **Started:** 2026-12-21T18:23:28Z
- **Completed:** 2026-12-21T18:32:00Z
- **Tasks:** 3 (one tracer, two auto, all TDD)
- **Files modified:** 5 (2 created, 3 modified)

## Accomplishments
- An existing person signs in end to end: start answers a stand-in address, the callback answers a ticket on the tenant's own origin, the redeem answers a one-time token hash, `verifyOtp` gives a session of the same user, and `GET /v1/me/bootstrap` accepts it. No new account.
- Start answers only for a verified, active tenant host of a configured API. A suspended, unverified, unknown, generic or platform host is the same 404 with no detail.
- Every callback failure is the same line: `/<origem>?erro=google` on the state's own verified host, or `null` when the state cannot be opened or its host no longer answers as active. Google's error text, the code, the state and the e-mail are never in an answer or a log. Empty, half, markup, control-character, percent and oversized bodies are never a 500.
- The ticket redeems only with the starting browser's bind (constant-time hash compare), on the host it was sealed for, for a tenant that still answers as active, and only until 90 seconds (89 ok, 90 and 91 refused). A state opens at 599 seconds and is refused at 600. Two starts from one browser: the earlier ticket dies with the later bind.
- The access gate holds through the route (no access is `not_allowed`, nothing created). A new person ends with a session, no membership, `TENANT_HOST_MISMATCH` on bootstrap, `joinable` on the join state, and joins with both consents.
- A code used twice, and the same code used by two callbacks with `Promise.all`, give exactly one ticket and one account.

## Task Commits

1. **Task 1 (tracer): an existing person signs in with Google**
   - RED: `48f82c9c` (test) with an inert placeholder route group, the mount, the inventory rows and the hermetic Google-off default
   - GREEN: `f3f51153` (feat) the three routes
2. **Task 2: every failure is the same line** - `32a82128` (test; passed on first run, see TDD Gate Compliance)
3. **Task 3: ticket, bind, host, held-out, gate, Participar** - `dd88f18f` (test; passed on first run)

**Plan metadata:** the docs commit that carries this SUMMARY, STATE.md and ROADMAP.md.

## Files Created/Modified
- `apps/api/src/routes/google.ts` - `googleRoutes`: start, callback, redeem; one `fail` function; group middleware sets no-store
- `apps/api/src/app.ts` - the mount right after `/v1/public`, before every auth middleware
- `apps/api/tests/isolation-inventory.ts` - three public exemptions, each naming what it trusts and the proving file
- `apps/api/vitest.config.ts` - the four Google variables forced to empty after every other source
- `apps/api/tests/integration/google.test.ts` - 24 cases on throwaway `gg-` identities and three throwaway communities, all removed in `afterAll`

## Decisions Made
See `key-decisions`. The one later plans must know: the API redeem hands the web a token hash and never calls `verifyOtp`; any `verifyOtp` failure (an `otp_expired` from two simultaneous sign-ins of one new e-mail, or the access hook refusing) is for plan 07's concluir handler to turn into the single generic Google line.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Group middleware typing**
- **Found during:** Task 1
- **Issue:** `createOpenApiApp().use(...)` returns a plain `Hono`, which has no `.openapi`, so the route chain did not type-check.
- **Fix:** the group is built, the `no-store` middleware is added to it in a statement, and the three `.openapi` calls chain from the same variable.
- **Files modified:** `apps/api/src/routes/google.ts`
- **Committed in:** `f3f51153`

### Plan items resolved differently than written

**2. The carried-forward `verifyOtp otp_expired` rule lives on the web side.** The brief asked this plan's redeem path to treat a `verifyOtp` failure as the generic Google failure. The plan's own truths put `verifyOtp` in the web server (plan 07 already maps any `verifyOtp` error other than the allow-list one to `?erro=google`). What this plan proves is the API half: two simultaneous redeems of one new e-mail answer `ok` twice with one account and never a 500, and every failing `verifyOtp` of the two tokens is `otp_expired`, never anything else (case 3c). Nothing was added to the API for it.

**3. The route-level proof of the held-out states `preparing`, `unavailable` and `updating` is by the status comparison, not by a case each.** Start requires `googleEnabledFor(status)` and redeem and callback require `status === 'active'`, so any value but `active` is refused; the suspended and unverified cases are driven through the routes, and the three project-driven statuses would need a registered project per case. They are not exercised on the route here.

**Total deviations:** 1 auto-fixed (blocking typing), 2 resolutions recorded above.
**Impact on plan:** none on scope.

## TDD Gate Compliance

- **Task 1:** RED commit `48f82c9c` ships a deliberately inert, self-documented placeholder route group beside the tracer. Real Vitest output: 1 of 3 failed on an assertion (`expected 404 to be 200` at the start step). Cases 2 and 3 passed against the placeholder: case 2 (by-host `googleEnabled`) is the plan-01 behaviour under the new environment, and case 3 (one auth user) holds trivially before any account is touched. They are control cases. The placeholder is fully replaced in GREEN `f3f51153`. Evidence: `/private/tmp/claude-501/s/012336723201/scratchpad/red-14-06-t1.json`.
- **Tasks 2 and 3:** no RED commit. The GREEN of Task 1 already built the whole route (`fail`, the typed-error mapping, the ticket, bind, host and tenant checks), because the threat model requires them and a half-written redeem would have been worse than none. So the new specs of both tasks passed on first run. Recorded here instead of inventing a failing run. To prove the specs bite, the bind check was disabled once on a scratch copy: cases 1 and 3 of Task 3 failed (2 of 24), then the file was restored byte for byte. Removing the host-equality line alone changed nothing, because the tenant-id check refuses the same cases; both are kept as defense in depth.
- `gsd-tools check tdd-red-evidence` was not run: `workflow.tdd_mode` is false and the checker expects `node --test` TAP output, which Vitest never emits. No counts were invented.

## Issues Encountered
- Machine load was 15.9 at the start and below 3 afterwards; no timeout occurred and no rerun was needed. The new file passed 5 runs in a row after the last change.
- A path-scoped commit needs `git add` of a new file by path first (as plans 01 and 03 noted).

## Gates Run
- `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/google.test.ts`: 24 passed, three runs in a row alone
- the same file with `gotrue-signup-disabled.test.ts`, `hosts.test.ts` and `google-identity.test.ts`: 63 passed in one run; `join.test.ts` with `auth-middleware.test.ts`: 44 passed
- `tests/unit/isolation-inventory.test.ts`, `mounts.test.ts`, `admin-lane-inventory.test.ts`, `module-readmes.test.ts`: 57 passed
- `TURBO_CACHE=local:r pnpm turbo typecheck test lint --filter=@rede-social/api --filter=@rede-social/core --filter=@rede-social/contracts --concurrency=4`: 9 of 9 tasks successful (api unit 185 passed)
- `pnpm boundaries`: no issues in 3063 files; `bash scripts/check-ui-literals.sh`: OK; `pnpm guard:lanes`: OK; `bash scripts/check-workflows.sh` and `pnpm guard:workflows`: ok
- `pnpm db:generate`: "No schema changes, nothing to migrate"; `git status --porcelain -- supabase packages/core/db/schema`: empty; `git diff --stat d94bf21f..HEAD -- supabase packages/core/server/projects packages/core/server/domains`: empty
- Acceptance greps: the mount line (76) sits after `publicRoutes` (72) and before `meRoutes` (87); `GOOGLE_` count in `vitest.config.ts` is 4; on code lines `withAdminTx` and `access_denied` are 0 in the routes file; `erro=google` appears 3 times in it
- Log finding (the acceptance review of `grep -n "log" apps/api/src/routes/google.ts`): the route logs only `event`, `reason` (a code such as `state_expired`, `id_nonce`, `provider_error`), `tenantId` and `outcome`; no e-mail, name, `sub`, token, code, ticket, state or Google text. A full run's output (104 event lines) was searched for the throwaway e-mail prefix, the stand-in `sub`, `ticket=` and `tokenHash`: 0 matches
- DB residue after the runs: 0 `gg-` auth users, 0 `gg-` access grants, 0 `gg-` tenants, 0 `@stub.test` users. No process was left running (the stand-in is in-process and closed in `afterAll`); no `.turbo/cache` written (`TURBO_CACHE=local:r`)

## Known Stubs

None. The RED placeholder no longer exists.

## Threat Flags

None. The three routes are the surface the plan's threat register names. The only trust-boundary additions are the ones listed there.

## User Setup Required

None for this plan.

## Proof only the owner can give
- The real Google round trip (real consent screen, a real account, Google accepting PKCE for this confidential client) is the later real-Google row; everything here ran against the stand-in.
- The four GoTrue admin calls of plan 04 were proved only on the local GoTrue; they still need one run on a hosted tenant project before the real Google row.
- The `preparing`, `unavailable` and `updating` held-out statuses are covered by the status comparison, not by a route case each.

## Next Phase Readiness
- Plan 07 can call the three routes as written: start with `{ host, origem, bindHash }`, callback with `{ code?, state?, error? }` (answers `redirectTo` string or `null`), redeem with `{ ticket, bind }` and the header `x-tenant-host`. Pre-kernel refusals carry no `origem`; kernel `refused` and `not_allowed` do, `ok` too.
- The web must map any `verifyOtp` failure other than the allow-list one to `?erro=google`, including `otp_expired` from two simultaneous sign-ins of one new e-mail.

## Self-Check: PASSED

- Created files exist: `apps/api/src/routes/google.ts`, `apps/api/tests/integration/google.test.ts` (both FOUND).
- Commits `48f82c9c`, `f3f51153`, `32a82128`, `dd88f18f` exist on `master`.
- `commits: 4` measured from the ledger base `d94bf21f` (`git rev-list --count`).

---
*Phase: 14-login-e-cadastro-com-conta-google-gmail*
*Completed: 2026-12-21*
