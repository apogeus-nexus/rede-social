---
phase: 14-login-e-cadastro-com-conta-google-gmail
plan: 08
subsystem: testing
tags: [google-login, e2e, playwright, stand-in-provider, release-notes, manual-proofs, exit-gate, D-1062, D-1065, D-1066, D-1067]

requires:
  - phase: 14-login-e-cadastro-com-conta-google-gmail
    provides: "plan 01 config seam, plan 03 stand-in provider and its process runner, plan 05 buttons, plan 06 API routes, plan 07 web handlers"
provides:
  - "apps/web/e2e/google-env.ts and the Playwright wiring that starts the stand-in and gives the API of the run the Google variables"
  - "apps/web/e2e/google.spec.ts: 14 cases (28 entries over two device projects) driving the whole round trip in a real browser"
  - "apps/web/scripts/google-e2e-env.test.ts: the copied constants equal the fixture, and no workflow names the variables"
  - "a google-login group in the affected map; identityExistsForEmail in e2e/admin.ts"
  - "docs/DEPLOY.md section 'Phase 14 release (login with Google)', docs/deploy/google-login.md (Igor's steps, pt-BR), 14-MANUAL-PROOFS.md (13 rows, all pending)"
  - "a fix: /entrar answered 500 whenever the Google fact was on (googleStartHref moved out of a client module)"
affects: [14-09]

plan_head_before: 703300323170b396cf6e17b86155ebbb6f1cf520
actuals:
  tokens: 17000
  tasks: 3
  commits: 4

tech-stack:
  added: []
  patterns:
    - "the stand-in runs as a Playwright webServer entry and the API gets the Google variables only through that entry's env; nothing else carries them"
    - "evidence of a cookie's attributes taken from the response of a no-redirect request, not from the jar of a trip that may already have spent the cookie"
    - "a unit test reads a sibling package's fixture as text so copied constants cannot drift"

key-files:
  created:
    - apps/web/e2e/google-env.ts
    - apps/web/e2e/google.spec.ts
    - apps/web/scripts/google-e2e-env.test.ts
    - apps/web/app/(auth)/google-start-href.ts
    - apps/web/app/(auth)/google-start-href.test.ts
    - docs/deploy/google-login.md
    - .planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-MANUAL-PROOFS.md
    - .planning/phases/14-login-e-cadastro-com-conta-google-gmail/deferred-items.md
  modified:
    - apps/web/playwright.config.ts
    - apps/web/e2e/affected-map.json
    - apps/web/e2e/admin.ts
    - apps/web/app/(auth)/GoogleButton.tsx
    - apps/web/app/(auth)/GoogleButton.test.tsx
    - apps/web/app/(auth)/entrar/page.tsx
    - apps/web/app/(auth)/cadastro/[slug]/page.tsx
    - docs/DEPLOY.md

key-decisions:
  - "The stand-in address is http://127.0.0.1:8799, not localhost: the fixture binds 127.0.0.1 only and the token issuer the API trusts is that origin (the plan text said localhost)"
  - "The bind cookie's attributes are proved from a separate no-redirect request to /auth/google, because the whole trip finishes faster than a mid-trip jar read and Playwright does not expose Set-Cookie of a followed redirect"
  - "A leftover API outlives a restarted stand-in with the old signing key cached; the ledger row P8 tells the owner to stop both between runs"
  - "docs and ledger never carry the stand-in switch variable (the e2e constants file is the only place it appears besides the API's own code)"

patterns-established:
  - "A browser run finds what unit tests cannot: the server-to-client module boundary"

requirements-completed: [GOOG-13, GOOG-15, GOOG-17, GOOG-19]

coverage:
  - id: D1
    description: "The whole Google round trip in a real browser against the stand-in: an existing member, a new person to Participar and the join, every failure line, the access gate, the replay, the platform host, the policy and the unchanged password login"
    requirement: GOOG-15
    verification:
      - kind: e2e
        ref: "apps/web/e2e/google.spec.ts (28 of 28 on mobile-chromium and desktop-chromium, ran with an installed Chromium build that is not the one Playwright expects)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The copied stand-in constants equal the fixture's, the API environment holds exactly the four variables, and no workflow names them; the spec is registered in the affected map"
    requirement: GOOG-15
    verification:
      - kind: unit
        ref: "apps/web/scripts/google-e2e-env.test.ts, apps/web/scripts/e2e-affected.test.ts (49 tests)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Password sign-up, sign-in, recovery and confirmation are unchanged; GoTrue sign-up stays closed; no file under supabase changed"
    requirement: GOOG-13
    verification:
      - kind: integration
        ref: "signup 15, auth-middleware 21, gotrue-signup-disabled 1, join 23, hosts 9 (api integration files by name)"
        status: pass
      - kind: e2e
        ref: "login.spec.ts 12 of 12 and signup.spec.ts 21 of 24 (the 3 failures also fail with Google off, see Deviations)"
        status: unknown
    human_judgment: false
  - id: D4
    description: "The release notes give the order (web, then API with Google off, then the three settings), the off switch, the old-web window, the rollback and the first-day checks; Igor's Google Cloud steps are in plain pt-BR"
    requirement: GOOG-19
    verification: []
    human_judgment: true
    rationale: "Documents for an operator; a human has to read them against Google's console and the real deploy"
  - id: D5
    description: "The real Google round trip, its measured time, the installed iPhone app, the published Google app, the four admin calls on a hosted project and a tenant with its own project"
    requirement: GOOG-17
    verification: []
    human_judgment: true
    rationale: "Google, a real phone and a hosted project cannot be driven by an agent or CI (D-1066); the thirteen ledger rows ship pending"

duration: 21min
completed: 2026-12-21
status: complete
---

# Phase 14 Plan 08: Browser proof of the Google round trip, release notes and the exit gate Summary

**The whole "Entrar com Google" round trip now runs in a real browser against the stand-in provider (28 of 28 on two device projects), the first browser run caught a real 500 on `/entrar` and fixed it, and the release notes, Igor's pt-BR steps and a 13-row pending ledger are written.**

## Performance

- **Duration:** 21 min
- **Started:** 2026-12-21T18:47:03Z
- **Completed:** 2026-12-21T19:08:00Z
- **Tasks:** 3 (one tracer, two auto)
- **Files modified:** 16 (8 created, 8 modified, plus this summary)

## Accomplishments
- **The browser chain is proved against the stand-in.** An existing member goes from the Google link to `/inicio` with HttpOnly session cookies, the `google_bind` cookie spent and no ticket or token in any committed address. A new person lands on Participar with the Google name filled in, has no membership and no consent until the join, then joins with both consents and reaches `/inicio`. `cancelled`, `wrong-nonce` and `unverified-email` each return to the page the link was tapped on (from `/entrar` and from `/cadastro`) with one failure line and no account. The access gate refuses an address with no active access and lets one with access in. The concluir address is useless a second time in a fresh browser and in the same one. The platform host shows no Google link, the tenant sign-up shows it above the form, the round trip raises no CSP violation, and the password login still works beside the link.
- **A real bug found and fixed.** The first browser run showed `/entrar` answering 500 whenever the Google fact was on: the server page called `googleStartHref`, exported from the client button module, which Next refuses at render time. No unit test can see that boundary. The helper now lives in `google-start-href.ts` with a test that pins it (commit `f78c0a39`).
- **The harness fails loudly, not quietly.** The spec first asks the API for the by-host answer and, if Google is off (a leftover API started without the settings), stops with a plain instruction instead of skipping.
- **The release is written down.** `docs/DEPLOY.md` has the Phase 14 section (no migration, the three API settings and where each lives, Google off until all three exist, the order, the old-web window, rollback, first-day checks, owner checks); `docs/deploy/google-login.md` is Igor's ten steps in short pt-BR; `14-MANUAL-PROOFS.md` has 13 rows, every one pending.

## Task Commits

1. **Bug fix found by the first browser run: `googleStartHref` out of the client module** - `f78c0a39` (fix)
2. **Task 1 (tracer): the stand-in wiring, the constants test and one existing member by browser** - `f49a70df` (test)
3. **Task 2: the other browser cases** - `cd4a173d` (test)
4. **Task 3: release notes, Igor's steps, the ledger** - `b484d5f9` (docs)

**Plan metadata:** the docs commit that carries this SUMMARY, `deferred-items.md`, STATE.md, ROADMAP.md and REQUIREMENTS.md.

## Files Created/Modified
- `apps/web/e2e/google-env.ts` - copies of the stand-in constants and the four API variables
- `apps/web/e2e/google.spec.ts` - 14 cases over two device projects
- `apps/web/scripts/google-e2e-env.test.ts` - the constants-equality and no-workflow tests
- `apps/web/playwright.config.ts` - a stand-in `webServer` entry and the API server's Google environment
- `apps/web/e2e/affected-map.json` - the `google-login` group
- `apps/web/e2e/admin.ts` - `identityExistsForEmail` (a failed sign-in must leave no account)
- `apps/web/app/(auth)/google-start-href.ts` (+ test), `GoogleButton.tsx`, `GoogleButton.test.tsx`, `entrar/page.tsx`, `cadastro/[slug]/page.tsx` - the bug fix
- `docs/DEPLOY.md`, `docs/deploy/google-login.md`, `14-MANUAL-PROOFS.md`, `deferred-items.md`

## Decisions Made
See `key-decisions`. The one later plans must know: the stand-in address is `127.0.0.1`, not `localhost`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] `/entrar` answered 500 with Google on**
- **Found during:** Task 1 (the first browser run)
- **Issue:** `entrar/page.tsx` and `cadastro/[slug]/page.tsx` (server components) called `googleStartHref`, exported from the `'use client'` file `GoogleButton.tsx`. Next throws "Attempted to call googleStartHref() from the server". Plan 05's unit tests could not see it.
- **Fix:** the helper moved to `app/(auth)/google-start-href.ts` (no client directive); the button file no longer exports it; a test pins the boundary and the two imports.
- **Files modified:** the five files above plus the new module and its test
- **Verification:** `app/(auth)` unit tests (22 files, 292 passed), then the spec ran green; whole web suite 583 files, 13309 tests passed
- **Committed in:** `f78c0a39`

**2. [Rule 3 - Blocking] The stand-in address is `127.0.0.1`, not `localhost`**
- **Found during:** Task 1 (reading the fixture)
- **Issue:** the plan text says `http://localhost:8799`; the fixture binds `127.0.0.1` only and the token issuer the API trusts is that origin.
- **Fix:** `GOOGLE_STUB_URL` is `http://127.0.0.1:8799`; the constants test asserts it against the fixture's bind address and port.
- **Committed in:** `f49a70df`

**3. [Rule 3 - Blocking] `e2e/admin.ts` gained one helper (not in the plan's file list)**
- **Found during:** Task 2
- **Issue:** "no account was created" needs a read of `auth.users`; no existing helper did it.
- **Fix:** `identityExistsForEmail`, six lines, same style as its neighbours.
- **Committed in:** `cd4a173d`

**4. [Spec design] The bind cookie is proved from a no-redirect request, not from the trip**
- **Found during:** Task 1
- **Issue:** the trip finishes (and spends the cookie) faster than a jar read after the click, and Playwright does not give the `Set-Cookie` header of a followed redirect.
- **Fix:** one separate case asks `/auth/google?origem=entrar` with no redirect following and asserts 303, the stand-in `Location`, and `HttpOnly`, `Path=/auth/google`, `SameSite=Lax`, no `Domain`. The tracer asserts the cookie is gone at the end.

---

**Total deviations:** 4 (1 bug, 2 blocking, 1 spec design). **Impact on plan:** the bug was a real defect of plan 05 that would have broken every tenant sign-in screen the day Google was turned on; the rest are small.

## Issues Encountered
- **The matching browser is not installed** (`@playwright/test` 1.63.0 wants Chromium 1243, the machine holds 1223) and a download needs the owner's word. A throwaway config (never committed, deleted) pointed at the installed 1223 build ran the specs. This is a trial run, not the owner's run (ledger P8).
- **Three password-flow failures that are not Google's.** `signup.spec.ts` case 1 (phone project only: reads a name in a top-bar span that is `hidden` below `lg`) and case 6 (both projects: expects the generic-host confirmation mail to link back to `localhost:3000`; it now links to the tenant host). With the API started WITHOUT the Google settings the same two cases fail the same way (10 passed, 2 failed on the phone project), so they do not come from this phase. They are in `deferred-items.md` and unchanged. Not run against the commit before Phase 14, so "pre-existing" is argued, not proved.
- **A leftover API keeps a restarted stand-in's old signing key cached**, giving `id_signature` on the next run. Playwright starts both fresh, so a normal run is unaffected; the ledger row P8 says to stop both between runs.
- **pgTAP is red on this local database in four files** (`090`, `141`, `154`, `232`; six assertions: five `EXPLAIN` index names and one data check). Phase 14 added no migration. Argued baseline, not proved; ledger row P13.
- The machine load was 3 to 12 during the work; no timeout or flake appeared.

## What was already running
Nothing: `pgrep -fl 'next|tsx|node.*api'` at the start printed no process; only the local Docker stack (Supabase) was up. Every process I started (a stand-in, an API and a web dev server, and Playwright's own) was stopped by pid and none is left. Deleted afterwards: `apps/web/.next/dev`, `apps/web/.next/cache`, `test-results`, `playwright-report` (the web build output in `.next` stays, as it was a gitignored build).

## Gates Run (real results)
- pgTAP `pnpm supabase test db --local`: 83 files, 6992 tests, **4 files red, 6 assertions** (see Issues; not this phase)
- API integration, one file per call: `google` 24/24, `google-identity` 29/29, `join` 23/23, `hosts` 9/9, `auth-middleware` 21/21, `gotrue-signup-disabled` 1/1, `signup` 15/15
- `TURBO_CACHE=local:r pnpm turbo typecheck test --continue --concurrency=4`: 43 of 43 successful; web 583 files 13309 tests; contracts 768; core 2108; ui 352; api unit 185 (includes `module-readmes`); modules all green
- `pnpm db:generate`: "No schema changes"; `git status --porcelain -- supabase`: empty
- `pnpm boundaries`: 3077 files, no issues; `pnpm guard:lanes`: OK; `pnpm guard:workflows`: ok (google-stub scan included); `bash scripts/check-ui-literals.sh`: OK; `pnpm lint`: exit 0
- `pnpm --filter @rede-social/web build` exit 0, then `pnpm check:static-routes`: 124 guarded routes, 0 offenders
- `scripts/e2e-affected.test.ts` and `scripts/google-e2e-env.test.ts`: 49 passed
- `playwright test --list` of the three specs: 64 entries
- Playwright trial run (installed Chromium 1223): `google.spec.ts` 28 of 28; `login.spec.ts` 12 of 12; `signup.spec.ts` 21 of 24
- Acceptance greps: stand-in switch variable in `docs`, `.github`, `.env.example`: none; `git diff --stat -- .github apps/api/src` empty; ledger has 13 `Status: pending` rows and no `status:...passed`; `google-login.md` holds `google-client-secret-prod` and "Em produção"

## TDD Gate Compliance
`workflow.tdd_mode` is false. Task 1: the constants test was written before `google-e2e-env.ts` and failed on the missing import (an import failure, not a RED against behaviour), then passed once the module existed. A Playwright spec has no RED against missing code here, because the code under test was built by plans 01 to 07; the useful failure was real (the 500 above) and was fixed. `gsd-tools check tdd-red-evidence` was not run (it expects `node --test` TAP; Vitest and Playwright do not emit it); no counts were invented.

## Known Stubs
None. The stand-in provider is a deliberate test-only server.

## Threat Flags
None. The stand-in listens on `127.0.0.1`, exists only as a Playwright `webServer` entry, is refused by the API in production and by the workflow guard, and no new endpoint was added by this plan.

## User Setup Required
Yes, all of it Igor's, none of it done: the Google Cloud steps in `docs/deploy/google-login.md` (consent screen, publish to "Em produção", the OAuth client with both return addresses, the secret `google-client-secret-prod` in Secret Manager). Plan 09 mounts the secret only after he says it exists.

## Proof only the owner can give
All thirteen ledger rows (P1 to P13), pending: the real Google round trip and its measured seconds, the same person again, an existing password account, the installed iPhone app (SameSite=Lax cookie across the cross-site return), the app reading "Em produção", the four admin calls on a hosted project, a tenant with its own project, Google off before the secret exists, the spec run on his own machine with the matching browser, Google's brand rules for the "G" and the labels and a 320 px light and dark walk, the words and the missing sketch, the release steps and first-day checks, and a clean pgTAP.

## Next Phase Readiness
- Plan 09 (deploy workflow and the human-action checkpoint for the secret) can start; the documents it must agree with (settings, secret name, order) are written.
- Open: the three pre-existing-looking red cases and four pgTAP files above; none blocks plan 09.

## Self-Check: PASSED

- Created files exist: `google-env.ts`, `google.spec.ts`, `google-e2e-env.test.ts`, `google-start-href.ts`, `google-start-href.test.ts`, `google-login.md`, `14-MANUAL-PROOFS.md`, `deferred-items.md` (all FOUND).
- Commits `f78c0a39`, `f49a70df`, `cd4a173d`, `b484d5f9` exist on `master`.
- `commits: 4` measured from the ledger base `70330032` (`git rev-list --count`).

---
*Phase: 14-login-e-cadastro-com-conta-google-gmail*
*Completed: 2026-12-21*
