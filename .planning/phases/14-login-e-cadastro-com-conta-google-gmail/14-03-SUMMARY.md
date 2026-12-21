---
phase: 14-login-e-cadastro-com-conta-google-gmail
plan: 03
subsystem: auth
tags: [google-login, oidc, pkce, sealed-state, ticket, stub-provider, D-1061, D-1064, D-1066, D-1067]

requires:
  - phase: 14-login-e-cadastro-com-conta-google-gmail
    provides: "resolveGoogleOidcConfig (one endpoint set), the @rede-social/contracts/google constants and origem schema, the google-stub: repository guard"
provides:
  - "packages/core/server/auth/google-oidc.ts: newPkce, newNonce, buildAuthorizeUrl, exchangeCode, verifyGoogleIdToken, GoogleAuthError and its ten reasons"
  - "packages/core/server/auth/google-ticket.ts: sealed 10-minute state and 90-second ticket (two AAD labels), bindHashOf and bindMatches, GoogleTicketError"
  - "apps/api/tests/fixtures/google-oidc-stub.ts: an in-process stand-in OIDC provider (authorize, token, jwks, six scenarios) on a real port"
  - "apps/api/tests/fixtures/google-oidc-stub-server.ts and the google:stub script: the same stand-in as a process, with /__next and /__reset control routes and a --check self-check"
affects: [14-04, 14-05, 14-06, 14-07, 14-08, 14-09]

plan_head_before: bb0c1d5185186328abd3384ed805273661d66793
actuals:
  tokens: 16400
  tasks: 3
  commits: 5

tech-stack:
  added: []
  patterns:
    - "a security-critical verifier takes an injectable key resolver, so the refusal matrix runs without a network"
    - "clock injected as a parameter (default Date.now()) instead of fake timers, so expiry is tested at the exact millisecond"
    - "stand-in provider with a pre-handler hook: control routes live in the process runner, not in the in-process fixture"

key-files:
  created:
    - packages/core/server/auth/google-oidc.ts
    - packages/core/server/auth/google-ticket.ts
    - packages/core/tests/google-oidc.test.ts
    - packages/core/tests/google-ticket.test.ts
    - apps/api/tests/fixtures/google-oidc-stub.ts
    - apps/api/tests/fixtures/google-oidc-stub-server.ts
    - apps/api/tests/unit/google-oidc-stub.test.ts
  modified:
    - apps/api/package.json

key-decisions:
  - "A missing or empty e-mail claim is refused with reason malformed, not email_unverified: the plan lists the ten reasons without a dedicated one, and a missing claim is a shape problem, not an unconfirmed address"
  - "verifyGoogleIdToken adds requiredClaims: ['exp'] so a token with no expiry is refused as expired instead of living forever"
  - "The stand-in takes an optional onRequest pre-handler in its options; the process runner uses it for /__next and /__reset, so the in-process stand-in used by integration tests has no control routes (as the plan requires)"
  - "openGoogleState and openGoogleTicket return the payload without exp; the expiry is checked inside and never exposed to the caller"
  - "Order of refusal in openPayload is seal (unreadable), JSON and schema (shape), then expiry: a payload whose exp is a fraction, a string or missing is a shape refusal even when the seal is valid"

patterns-established:
  - "Typed, content-free errors: GoogleAuthError and GoogleTicketError have a fixed message built from the reason alone; tests assert no input, secret or token appears in a message"

requirements-completed: [GOOG-02, GOOG-03, GOOG-04, GOOG-12, GOOG-15]

coverage:
  - id: D1
    description: "The authorization address carries exactly openid email profile, select_account, S256 PKCE, state and nonce and no offline-access parameter; the code exchange is a server-side POST with a 10-second timeout and every failure is one 'exchange' error with no provider text"
    requirement: GOOG-04
    verification:
      - kind: unit
        ref: "packages/core/tests/google-oidc.test.ts (buildAuthorizeUrl, newPkce, newNonce, exchangeCode cases)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The ID token is the only identity evidence: RS256 only, issuer, audience, 60-second expiry tolerance, nonce, email_verified === true, sub, e-mail normalised; one test per refusal reason"
    requirement: GOOG-04
    verification:
      - kind: unit
        ref: "packages/core/tests/google-oidc.test.ts (verifyGoogleIdToken accepted and refusal matrix, 17 cases)"
        status: pass
    human_judgment: false
  - id: D3
    description: "An authorization code is single-use against the stand-in: two parallel exchanges of one code give one token and one refusal"
    requirement: GOOG-04
    verification:
      - kind: unit
        ref: "apps/api/tests/unit/google-oidc-stub.test.ts#two parallel exchanges of one code"
        status: pass
    human_judgment: false
  - id: D4
    description: "State and ticket are sealed under two AAD labels, refuse tamper, truncation and wrong purpose with a typed error, expire at now >= exp in integer milliseconds, and refuse a bad payload shape even under a valid seal"
    requirement: GOOG-03
    verification:
      - kind: unit
        ref: "packages/core/tests/google-ticket.test.ts (37 cases: round trip, purpose, tamper per part, expiry at -1000, -1, 0, +1000, shape)"
        status: pass
    human_judgment: false
  - id: D5
    description: "bindMatches compares the SHA-256 of the cookie value in constant time, false for any mismatch, length difference, empty or non-string, and never throws; sealed values hold none of the plaintext"
    requirement: GOOG-12
    verification:
      - kind: unit
        ref: "packages/core/tests/google-ticket.test.ts#bindHashOf / bindMatches and #nothing leaks"
        status: pass
    human_judgment: false
  - id: D6
    description: "A stand-in provider checks client id, redirect address, response type, S256 challenge, PKCE verifier, client secret and code single use, signs RS256 tokens served at /jwks, and plays six scenarios; the process runner refuses to start under NODE_ENV=production"
    requirement: GOOG-15
    verification:
      - kind: unit
        ref: "apps/api/tests/unit/google-oidc-stub.test.ts (16 cases over real HTTP)"
        status: pass
      - kind: other
        ref: "pnpm --filter @rede-social/api run google:stub --check prints google-stub: ok; the same under NODE_ENV=production exits 1"
        status: pass
    human_judgment: false

duration: 7min
completed: 2026-12-21
status: complete
---

# Phase 14 Plan 03: Google OIDC client, sealed state and ticket, stand-in provider Summary

**An API-owned Google OIDC client (PKCE S256, nonce, RS256-only ID-token verification, single reason-coded error), a sealed 10-minute state and 90-second browser-bound ticket under two AAD labels, and a test-only stand-in provider that runs in-process and as a process.**

## Performance

- **Duration:** 7 min
- **Started:** 2026-12-21T17:52:00Z
- **Completed:** 2026-12-21T17:59:00Z
- **Tasks:** 3
- **Files modified:** 8 (7 created, 1 modified)

## Accomplishments
- `verifyGoogleIdToken` turns "Google said so" into `{ sub, email, name }` or a typed refusal. Every forged variant has its own test: another key, HS256, unsigned `none`, wrong issuer, wrong audience, expired beyond 60 s (and accepted at 30 s), wrong or missing nonce, `email_verified` false, absent and the string `"true"`, missing e-mail, empty or missing `sub`, a garbage string, an unreachable key set.
- `buildAuthorizeUrl` has exactly nine parameters and no offline-access one; `exchangeCode` is a server-side form POST with the verifier and the secret and a 10-second abort, and all of its failures are one `exchange` error whose message holds no code, secret, verifier or provider text.
- State and ticket are sealed with the existing `seal` and `open` under `google_state` and `google_ticket`. A tampered part (all five), a truncated, empty, non-string or wrong-version value, or a value opened for the wrong purpose is a `GoogleTicketError`, never a raw error. Expiry is `now >= exp` on an integer millisecond, tested at 1000 ms and 1 ms before, at, and 1000 ms after.
- `bindMatches` hashes the cookie value and compares in constant time over equal-length buffers; it is false for a different length, empty, non-ASCII and non-string values and never throws.
- The stand-in provider is a real HTTP server (`/authorize`, `/token`, `/jwks`) that checks what Google checks and plays `new`, `existing`, `unconfirmed`, `unverified-email`, `wrong-nonce` and `cancelled`. Two parallel exchanges of one code give exactly one token. As a process (`pnpm --filter @rede-social/api run google:stub`) it adds `/__next` and `/__reset` for the browser run and refuses to start under `NODE_ENV=production`.

## Task Commits

1. **Task 1 (tracer): the OIDC round trip against a stand-in**
   - RED: `102aebe1` (test) with the stand-in fixture and an inert client placeholder
   - GREEN: `6ca2bfa0` (feat)
2. **Task 2: sealed state and 90-second ticket**
   - RED: `9dee6343` (test) with an inert placeholder module
   - GREEN: `aa585620` (feat)
3. **Task 3: the stand-in as a process** - `7168ed2a` (feat)

**Plan metadata:** the docs commit that carries this SUMMARY, STATE.md, ROADMAP.md and REQUIREMENTS.md.

## Files Created/Modified
- `packages/core/server/auth/google-oidc.ts` - PKCE and nonce helpers, authorization address, code exchange, ID-token verification, `GoogleAuthError`
- `packages/core/server/auth/google-ticket.ts` - sealed state and ticket, bind hash and constant-time check, `GoogleTicketError`
- `packages/core/tests/google-oidc.test.ts` - 32 cases: refusal matrix, authorize address, exchange with injected `fetch`
- `packages/core/tests/google-ticket.test.ts` - 37 cases: round trip, purpose, tamper, expiry boundary, shape, bind, nothing leaks
- `apps/api/tests/fixtures/google-oidc-stub.ts` - the in-process stand-in provider, scenario table, `STUB_*` constants and `STUB_ENV`
- `apps/api/tests/fixtures/google-oidc-stub-server.ts` - the process runner, `/__next`, `/__reset`, `--check`
- `apps/api/tests/unit/google-oidc-stub.test.ts` - 16 cases over real HTTP against the stand-in
- `apps/api/package.json` - the `google:stub` script (no dependency change, lockfile untouched)

## Decisions Made
See `key-decisions` above. The two that later plans must know: a missing e-mail is `malformed`, and the open functions never return `exp`.

## Deviations from Plan

None - plan executed exactly as written. (Two small additions inside the plan's intent are recorded as decisions: `requiredClaims: ['exp']` on the verification, and the `onRequest` hook that lets the runner hold the control routes without putting them in the in-process stand-in.)

## TDD Gate Compliance

Tasks 1 and 2 followed RED then GREEN with separate commits (`102aebe1` then `6ca2bfa0`; `9dee6343` then `aa585620`). Each RED commit ships a deliberately inert, self-documented placeholder module next to the failing tests (an import failure is not a RED), fully replaced in GREEN.

- Task 1 RED, run against the placeholder: core 30 of 32 failed, API stand-in test 15 of 16 failed, every failure on an assertion for the planned behavior. Evidence in `/private/tmp/claude-501/s/012336723201/scratchpad/red-core.json`.
- Task 2 RED: 34 of 37 failed, all on assertions. Evidence in `/private/tmp/claude-501/s/012336723201/scratchpad/red-ticket.json`.
- A few cases passed against the placeholder because an empty return already satisfies them (for example "a sealed value holds none of the plaintext"). They are control cases, not the proof of the behavior.
- `gsd-tools check tdd-red-evidence` was not run: `workflow.tdd_mode` is false and the checker expects `node --test` TAP output that Vitest does not emit. No counts were invented.
- Task 3 is not TDD (a runner); its proof is the `--check` self-check and the production refusal.

## Issues Encountered
- zsh does not word-split an unquoted variable, so a first commit with paths in `$F` failed cleanly (nothing landed) and was repeated with explicit paths. New files also needed `git add` by path before a path-scoped commit, as plan 01 noted.
- A lint rule (`noVoidTypeReturn`) flagged a `return text(...)` in a void helper of the stand-in; fixed before the RED commit.

## Gates Run
- `pnpm --filter @rede-social/core exec vitest run tests/google-oidc.test.ts tests/google-ticket.test.ts`: 69 passed (32 and 37)
- `pnpm --filter @rede-social/api exec vitest run tests/unit/google-oidc-stub.test.ts`: 16 passed
- `pnpm --filter @rede-social/api run google:stub --check`: `google-stub: ok`, exit 0, no process left; with `NODE_ENV=production`: `google-stub: refused, NODE_ENV is production`, exit 1
- `TURBO_CACHE=local:r pnpm turbo typecheck test --continue --concurrency=4` for core, contracts and api: 6 of 6 tasks successful (api unit 185 passed)
- `pnpm boundaries`, `bash scripts/check-ui-literals.sh`, `pnpm guard:lanes`, `bash scripts/check-workflows.sh`, `module-readmes.test.ts` (20 passed), `biome check` on core, api tests and `package.json`: all clean
- Acceptance greps: `RS256` and `clockTolerance` present; zero `console.`, `logger` or `log.` in either module; zero imports of `google-oidc-stub` under `apps/api/src` or `packages/core/server`; `git diff --stat -- .env.example docs .github supabase` empty
- No `withAdminTx(` site added or moved, so the admin-lane inventory tests were not needed beyond the api unit run
- The load average was 14 at the start and 1.8 at the end; no timeout occurred and no rerun was needed

## Known Stubs

None. The `google-oidc-stub*` files are a deliberate test-only provider, not a stub of production behavior.

## Threat Flags

None. The only new network listener is the stand-in, which binds `127.0.0.1`, lives under `tests/`, is imported by no `src/` file, and is refused in production by the runner, by `resolveGoogleOidcConfig` and by the `google-stub:` guard (T-14-11).

## User Setup Required

None for this plan. Nothing here reaches Google; the real round trip is a recorded owner row in a later plan (GOOG-17).

## Proof only the owner can give
- None in this plan. The behavior against the real Google (including that Google accepts PKCE for a confidential client, assumption A6 of the research) is checked in the real-Google UAT row.

## Next Phase Readiness
- Plans 04 to 09 can import `@rede-social/core/server/auth/google-oidc` and `google-ticket`, and drive any flow against `startGoogleOidcStub()` (in-process, with `STUB_ENV` for the fixed port) or `pnpm --filter @rede-social/api run google:stub` (browser run, port `GOOGLE_STUB_PORT` or 8799).
- The route-level consequence of the single-use code (the loser lands on the failure notice, no second account) is proven in plan 06, as the plan says.

## Self-Check: PASSED

- Created files exist: `google-oidc.ts`, `google-ticket.ts`, `google-oidc.test.ts`, `google-ticket.test.ts`, `google-oidc-stub.ts`, `google-oidc-stub-server.ts`, `google-oidc-stub.test.ts` (all FOUND).
- Commits `102aebe1`, `6ca2bfa0`, `9dee6343`, `aa585620`, `7168ed2a` exist on `master`.
- `commits: 5` measured from the ledger base `bb0c1d51` (`git rev-list --count`).

---
*Phase: 14-login-e-cadastro-com-conta-google-gmail*
*Completed: 2026-12-21*
