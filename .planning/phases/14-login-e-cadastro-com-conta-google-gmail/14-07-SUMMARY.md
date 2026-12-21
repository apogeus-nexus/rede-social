---
phase: 14-login-e-cadastro-com-conta-google-gmail
plan: 07
subsystem: auth
tags: [google-login, web-route-handlers, bind-cookie, redirects, session, D-1054, D-1055, D-1061, D-1064, D-1067]

requires:
  - phase: 14-login-e-cadastro-com-conta-google-gmail
    provides: "plan 01: the shared contract @rede-social/contracts/google; plan 06: the three public API routes start, callback and redeem and what each answers"
provides:
  - "apps/web/lib/google-bind.ts: GOOGLE_BIND_COOKIE, googleBindCookieOptions, newBind, sha256b64url (pure module)"
  - "GET /auth/google (start), GET /auth/google/callback (inert return on the platform host), GET /auth/google/concluir (redeem and session on the tenant host)"
  - "three rows in the web route-handler inventory, each naming its API route"
  - "proxy test cases that pin the three addresses as public with no session"
affects: [14-08, 14-09]

plan_head_before: 7e182ec3a9f9eee06f78aa38d19d7f82e48c27f0
actuals:
  tokens: 13300
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "a bind cookie (host-only, HttpOnly, path-scoped, ten minutes) whose SHA-256 goes to the API and whose value comes back at redeem"
    - "every way out of a handler spends the bind cookie through one leave() helper"
    - "a redirect from an API answer is followed only after an absolute http(s) check, an exact path allow-list and a verified-tenant-host check"
    - "a handler test that throws if a cookie, client or request-state API is touched, and asserts no console call in afterEach"

key-files:
  created:
    - apps/web/lib/google-bind.ts
    - apps/web/lib/google-bind.test.ts
    - apps/web/app/auth/google/route.ts
    - apps/web/app/auth/google/route.test.ts
    - apps/web/app/auth/google/callback/route.ts
    - apps/web/app/auth/google/callback/route.test.ts
    - apps/web/app/auth/google/concluir/route.ts
    - apps/web/app/auth/google/concluir/route.test.ts
    - apps/web/app/auth/google/chain.test.ts
  modified:
    - apps/web/lib/route-handlers.inventory.ts
    - apps/web/proxy.test.ts

key-decisions:
  - "Any verifyOtp failure that isAllowlistRejection does not recognise (otp_expired included) ends on /<origem>?erro=google; only the allow-list refusal and the API's not_allowed end on ?erro=nao-liberado"
  - "The callback guard also asks the cached public by-host lookup (resolveHostTenant) whether the address's host is a verified tenant host; a path check alone cannot refuse https://evil.example/entrar"
  - "The failure Location is always a fixed relative path built from the validated origem enum; the API origem is accepted only through the contract schema"
  - "The handlers contain no logging call at all; reasons are logged by the API as codes"

patterns-established:
  - "Pre-API refusals (no tenant host, no ticket, no bind, oversized values) end before any API call"

requirements-completed: [GOOG-02, GOOG-03, GOOG-09, GOOG-12, GOOG-14]

coverage:
  - id: D1
    description: "A person starts on a tenant host, returns through the platform host and concludes on the tenant host with a session and a landing page, the bind cookie spent"
    requirement: GOOG-03
    verification:
      - kind: unit
        ref: "apps/web/app/auth/google/chain.test.ts (5 cases against a stand-in of the API contract)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Every failure of the three handlers is one line on the page the person started from; the gate refusal is the existing nao-liberado notice; otp_expired is the generic line"
    requirement: GOOG-09
    verification:
      - kind: unit
        ref: "apps/web/app/auth/google/route.test.ts, callback/route.test.ts, concluir/route.test.ts (13 cases)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The callback is inert and never follows an off-site, javascript:, protocol-relative, relative, credentialed or non-tenant address, or a path outside the three allowed"
    requirement: GOOG-03
    verification:
      - kind: unit
        ref: "apps/web/app/auth/google/callback/route.test.ts#redirect guard and inert"
        status: pass
    human_judgment: false
  - id: D4
    description: "No handler logs, and the token hash appears in no Location, header, cookie value or body"
    requirement: GOOG-12
    verification:
      - kind: unit
        ref: "concluir/route.test.ts#secrecy cases; console spies asserted empty in afterEach of all three files"
        status: pass
    human_judgment: false
  - id: D5
    description: "The three handlers are classified in the web inventory; the addresses are public with no session; proxy.ts, csp.ts and sw-rules.ts are untouched"
    requirement: GOOG-14
    verification:
      - kind: unit
        ref: "apps/web/lib/route-handlers.inventory.test.ts; apps/web/proxy.test.ts cases 35-37; sw-rules.test.ts and csp.test.ts unchanged and green"
        status: pass
    human_judgment: false
  - id: D6
    description: "The real round trip through a real Google account, the real API and a real browser"
    requirement: GOOG-02
    verification: []
    human_judgment: true
    rationale: "These tests run the web against a stand-in of the API contract; the real routes plus a browser are plan 08's Playwright spec and the owner's real Google row"

duration: 6min
completed: 2026-12-21
status: complete
---

# Phase 14 Plan 07: The Google web handlers Summary

**Three web route handlers (start, inert callback, concluir) and a host-only HttpOnly bind cookie carry the Google round trip: start sends only the bind's SHA-256, concluir sends the bind back and turns the API's one-time token hash into a session with `verifyOtp`, and every failure is one `erro=google` line.**

## Performance

- **Duration:** 6 min
- **Started:** 2026-12-21T18:36:46Z
- **Completed:** 2026-12-21T18:42:30Z
- **Tasks:** 3 (one tracer, two auto, all TDD)
- **Files modified:** 11 (9 created, 2 modified)

## Accomplishments
- `/auth/google?origem=entrar|cadastro` on a tenant host writes the `google_bind` cookie only after the API answered, sends `{ host, origem, bindHash }` and answers a 303 to the address the API built. A failed start leaves no cookie.
- `/auth/google/callback` (platform host) forwards `code`, `state` and `error` when present and follows the API's `redirectTo` only when it is an absolute http(s) address on `/auth/google/concluir`, `/entrar` or `/cadastro` of a verified tenant host; anything else is `/entrar?erro=google`. It creates no client, touches no cookie, logs nothing and never echoes Google's error.
- `/auth/google/concluir` sends `{ ticket, bind }` with `x-tenant-host`, calls `verifyOtp({ type: 'magiclink' })` only on `ok`, lands on the remembered deep link (spent) or `/inicio`, and spends the bind cookie on every outcome. `not_allowed` and the allow-list `verifyOtp` refusal end on `?erro=nao-liberado`; any other error, `otp_expired` included, ends on `?erro=google`.
- The web inventory has the three rows, and the proxy tests pin the three addresses as public with no session on a tenant, platform and generic host without changing `proxy.ts`.

## Task Commits

1. **Task 1 (tracer): start, return, conclude**
   - RED: `440a6557` (test), with an inert self-documented placeholder module and handlers and the inventory rows
   - GREEN: `0a1ea653` (feat)
2. **Task 2: every failure is one line, the callback is inert, the redirect is never ours** - `d98baba0` (test, with a hardening of the callback guard in the same commit)
3. **Task 3: reachable with no session, policy untouched** - `21850c16` (test)

**Plan metadata:** the docs commit that carries this SUMMARY, STATE.md and ROADMAP.md.

## Files Created/Modified
- `apps/web/lib/google-bind.ts` - the bind cookie name, options, generator and hash
- `apps/web/app/auth/google/route.ts` - the start handler
- `apps/web/app/auth/google/callback/route.ts` - the inert return handler and the redirect guard
- `apps/web/app/auth/google/concluir/route.ts` - the redeem and session handler
- `apps/web/app/auth/google/chain.test.ts` - the three handlers in order against a contract stand-in
- `apps/web/app/auth/google/{route,callback/route,concluir/route}.test.ts`, `apps/web/lib/google-bind.test.ts` - the unit cases
- `apps/web/lib/route-handlers.inventory.ts` - three rows naming the API routes
- `apps/web/proxy.test.ts` - cases 35 to 37

## Decisions Made
See `key-decisions`. Later plans must know: the concluir handler is the only place that maps a `verifyOtp` failure. Plan 08's spec should assert the visible `erro=google` page, not a cause.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical] The redirect guard needed a host check**
- **Found during:** Task 2 (the planned guard case `https://evil.example/entrar` followed the address, because the guard only checked scheme and path)
- **Issue:** the truth says an off-site address is replaced and an address on the tenant's own host is followed, but the callback runs on the platform host and cannot know the tenant. A path check alone leaves an open redirect (T-14-03).
- **Fix:** after the scheme, credentials and exact-path checks the callback asks `resolveHostTenant(host)` (the cached public by-host lookup the proxy already uses) and follows only a `tenant` answer. The platform host, a generic host and an unknown host are refused. The handler still creates no client and touches no cookie; the lookup is a read of a public fact.
- **Files modified:** `apps/web/app/auth/google/callback/route.ts`, its test, and the chain test's `@/lib/tenant-host` mock
- **Verification:** callback guard cases (11 refused shapes, plus the platform, unknown and off-site hosts) and 3 followed shapes pass
- **Committed in:** `d98baba0`

**2. [Rule 1 - Bug] RED placeholders in the same commit as the inventory rows**
- **Found during:** Task 1
- **Issue:** the web inventory test fails if a handler exists without a row, so the rows had to land with the placeholders, not in GREEN.
- **Fix:** rows added in the RED commit.
- **Committed in:** `440a6557`

---

**Total deviations:** 2 (1 missing critical, 1 ordering). 
**Impact on plan:** the first is a real security fix inside the plan's own threat register; no scope creep.

## TDD Gate Compliance

- **Task 1:** RED `440a6557` ships deliberately inert, self-documented placeholders (module and three handlers answering 501). Real Vitest JSON output: 8 of 12 failed on assertions (`expected '' to match`, `expected 501 to be 303`); the 4 passes were the inventory cases the placeholders satisfy. GREEN `0a1ea653` replaces them fully (12 of 12). Evidence: `/private/tmp/claude-501/s/012336723201/scratchpad/red-14-07-t1.json`. `gsd-tools check tdd-red-evidence` was not run (it expects `node --test` TAP; `workflow.tdd_mode` is false); no counts were invented.
- **Task 2:** the callback guard case for `https://evil.example/entrar` failed on its first run (a real RED for the host check), and was fixed in the same commit as its test. The start, concluir and the other callback cases passed first run, because Task 1's GREEN already built the failure handling the threat model requires. No separate RED commit exists.
- **Task 3:** the new proxy cases passed first run by design: they pin existing behaviour of an unchanged `proxy.ts`.

## Issues Encountered
- Machine load was 12 at the start and 3 afterwards; no timeout and no rerun. No flaky file appeared in the whole-suite run.
- A first Biome pass reformatted the chain test after the RED commit; the next GREEN commit carried the formatted file's later edit (no content change).

## Gates Run
- `pnpm --filter @rede-social/web exec vitest run lib/google-bind.test.ts app/auth proxy.test.ts lib/sw-rules.test.ts lib/csp.test.ts lib/route-handlers.inventory.test.ts`: 118 passed (9 files)
- `TURBO_CACHE=local:r pnpm turbo typecheck test lint --filter=@rede-social/web --concurrency=4`: 5 of 5 tasks successful; the whole web suite 581 files, 13300 tests passed; `next build` and `tsc --noEmit` green (the build ran inside the typecheck task)
- `pnpm boundaries`: no issues in 3072 files; `bash scripts/check-ui-literals.sh`: OK; `pnpm guard:lanes`: OK; `bash scripts/check-workflows.sh`: ok
- `biome check` on every touched file: no fixes needed
- Acceptance greps: the three handler files exist; `auth/google` count in the inventory is 3; `git status --porcelain -- apps/web/proxy.ts apps/web/lib/csp.ts apps/web/lib/sw-rules.ts supabase` is empty; no handler imports `@/lib/api'`; code lines of the three handlers have 0 matches for `console.` and `logger`; the callback has 0 code-line matches for `createClient` and `cookies`; `erro=google` count is 2, 1 and 5
- Cleanup: `apps/web/.next/cache` (368 MB) and the empty `.turbo/cache` removed; no process was started and none is left

## Known Stubs

None. The RED placeholders no longer exist.

## Threat Flags

None beyond the register. The callback now reads the public by-host lookup (already called by the proxy for every request); it adds no new endpoint.

## User Setup Required

None for this plan.

## Proof only the owner can give
- The real round trip with a real Google account, the real API and a browser (cookie accepted by iOS Safari and an installed PWA with `SameSite=Lax` on the cross-site return) is plan 08's spec and the owner's real-Google row. Everything here ran against a stand-in of the API contract.
- The Google app's registered return address must be the platform host's `/auth/google/callback` (D-1064); that is the owner's step in plan 09.

## Next Phase Readiness
- Plan 08 can drive `/auth/google?origem=...` in a browser against the stand-in provider and the local API.
- The production deploy order stays web before API; nothing here is deployed.

## Self-Check: PASSED

- Created files exist: `google-bind.ts`, the three route files and their tests, `chain.test.ts` (all FOUND).
- Commits `440a6557`, `0a1ea653`, `d98baba0`, `21850c16` exist on `master`.
- `commits: 4` measured from the ledger base `7e182ec3` (`git rev-list --count`).

---
*Phase: 14-login-e-cadastro-com-conta-google-gmail*
*Completed: 2026-12-21*
