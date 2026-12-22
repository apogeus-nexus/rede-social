---
phase: 14-login-e-cadastro-com-conta-google-gmail
verified: 2026-12-22T12:00:00Z
status: human_needed
score: 18/19 requirement truths verified (GOOG-01..GOOG-18); GOOG-19 routed to a human
covered_files:
  - ".env.example"
  - ".github/workflows/deploy-api.yml"
  - ".planning/REQUIREMENTS.md"
  - ".planning/ROADMAP.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-01-PLAN.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-01-SUMMARY.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-02-PLAN.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-02-SUMMARY.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-03-PLAN.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-03-SUMMARY.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-04-PLAN.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-04-SUMMARY.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-05-PLAN.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-05-SUMMARY.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-06-PLAN.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-06-SUMMARY.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-07-PLAN.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-07-SUMMARY.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-08-PLAN.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-08-SUMMARY.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-09-PLAN.md"
  - ".planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-09-SUMMARY.md"
  - "apps/api/package.json"
  - "apps/api/src/app.ts"
  - "apps/api/src/routes/google.ts"
  - "apps/api/src/routes/public.ts"
  - "apps/api/tests/admin-lane-inventory/tenancy.ts"
  - "apps/api/tests/fixtures/google-oidc-stub-server.ts"
  - "apps/api/tests/fixtures/google-oidc-stub.ts"
  - "apps/api/tests/integration/google-identity.test.ts"
  - "apps/api/tests/integration/google.test.ts"
  - "apps/api/tests/integration/hosts.test.ts"
  - "apps/api/tests/integration/join.test.ts"
  - "apps/api/tests/isolation-inventory.ts"
  - "apps/api/tests/unit/google-oidc-stub.test.ts"
  - "apps/api/tests/unit/identity-lane-kept.test.ts"
  - "apps/api/vitest.config.ts"
  - "apps/web/app/(auth)/GoogleButton.test.tsx"
  - "apps/web/app/(auth)/GoogleButton.tsx"
  - "apps/web/app/(auth)/GoogleMark.tsx"
  - "apps/web/app/(auth)/cadastro/[slug]/page.google.test.tsx"
  - "apps/web/app/(auth)/cadastro/[slug]/page.tsx"
  - "apps/web/app/(auth)/entrar/page.google.test.tsx"
  - "apps/web/app/(auth)/entrar/page.tsx"
  - "apps/web/app/(auth)/google-start-href.test.ts"
  - "apps/web/app/(auth)/google-start-href.ts"
  - "apps/web/app/(auth)/participar/page.google.test.tsx"
  - "apps/web/app/(auth)/participar/page.tsx"
  - "apps/web/app/auth/google/callback/route.test.ts"
  - "apps/web/app/auth/google/callback/route.ts"
  - "apps/web/app/auth/google/chain.test.ts"
  - "apps/web/app/auth/google/concluir/route.test.ts"
  - "apps/web/app/auth/google/concluir/route.ts"
  - "apps/web/app/auth/google/route.test.ts"
  - "apps/web/app/auth/google/route.ts"
  - "apps/web/e2e/admin.ts"
  - "apps/web/e2e/affected-map.json"
  - "apps/web/e2e/google-env.ts"
  - "apps/web/e2e/google.spec.ts"
  - "apps/web/i18n/google-messages.test.ts"
  - "apps/web/lib/google-bind.test.ts"
  - "apps/web/lib/google-bind.ts"
  - "apps/web/lib/google-surfaces-kept.test.ts"
  - "apps/web/lib/route-handlers.inventory.ts"
  - "apps/web/messages/pt-BR/google.json"
  - "apps/web/playwright.config.ts"
  - "apps/web/proxy.test.ts"
  - "apps/web/scripts/google-e2e-env.test.ts"
  - "docs/DEPLOY.md"
  - "docs/deploy/google-login.md"
  - "packages/contracts/package.json"
  - "packages/contracts/src/google.ts"
  - "packages/contracts/src/hosts.ts"
  - "packages/contracts/tests/google.test.ts"
  - "packages/contracts/tests/hosts.test.ts"
  - "packages/contracts/tests/join-lane-kept.test.ts"
  - "packages/core/server/auth/google-config.ts"
  - "packages/core/server/auth/google-oidc.ts"
  - "packages/core/server/auth/google-ticket.ts"
  - "packages/core/server/auth/require-identity.ts"
  - "packages/core/server/env.ts"
  - "packages/core/server/tenancy/google-identity.ts"
  - "packages/core/tests/google-env.test.ts"
  - "packages/core/tests/google-oidc.test.ts"
  - "packages/core/tests/google-ticket.test.ts"
  - "packages/core/tests/require-identity.test.ts"
  - "packages/ui/src/styles/tokens.css"
  - "packages/ui/tests/tokens.test.ts"
  - "scripts/check-release-env.sh"
  - "scripts/check-workflows.sh"
  - "scripts/local-env.sh"
covered_digest: "v1:sha256:c9b69a9d77e1b66e81148d4f459e9d71b62832a1627d1f90648a5a639f686a03"
behavior_unverified: 0
overrides_applied: 0
gaps: []
advisory:
  - finding: "WR-01 (14-REVIEW): a CONFIRMED account, staff included, is entered on e-mail match alone; the stored app_metadata.google_sub is written at creation and never compared afterwards"
    category: security
    reason: "D-1059 accepts the e-mail match, so GOOG-06 holds; but a re-registered Google e-mail would enter the previous owner's (possibly admin_tenant) account. Hardening, not a must-have break. Resolve by refusing a stored sub that differs, and/or requiring sub equality for staff roles."
    evidence_status: "read in packages/core/server/tenancy/google-identity.ts (classifyAccount takes no sub; the confirmed branch mints for the e-mail)"
  - finding: "WR-02 (14-REVIEW): no throttle on POST /v1/public/auth/google/callback; one free sealed state can be replayed for 10 minutes with garbage codes, each call posting the client secret to Google's token endpoint"
    category: availability
    reason: "Accepted assumption A5 (no limiter, like public sign-up) was argued for cheap routes; /callback makes an outbound call billed against one platform client. Could turn a flood into 'Google login down for every tenant'."
    evidence_status: "read in apps/api/src/routes/google.ts: no limiter, no single-use state; exchangeCode is called before any other check of the code"
  - finding: "WR-03 (14-REVIEW): the unconfirmed squatter is classified, then the gate query runs, then deleteUser is called with no re-read; the owner confirming in between loses a confirmed account with its membership"
    category: data-loss
    reason: "Small window, destructive and not undoable (D-1069 already costly). Re-read the Auth user immediately before the delete."
    evidence_status: "read in google-identity.ts: classifyAccount, then gateAllows, then deleteUser, no fresh getUserById"
  - finding: "WR-04 (14-REVIEW): the ticket schema caps name at 120 UTF-16 units while normalizeGoogleName cuts at 120 code points; a name with more than 60 astral characters passes the cut and then fails openGoogleTicket (shape)"
    category: robustness
    reason: "That person can never sign in with Google and /redeem logs nothing (IN-01). Confirmed by reading both files. Very rare."
    evidence_status: "read in packages/core/server/auth/google-ticket.ts:74 and packages/contracts/src/google.ts normalizeGoogleName"
  - finding: "WR-05 (14-REVIEW): in concluir the createClient and verifyOtp calls sit outside any try, so a throw gives a framework 500 and leaves the bind cookie for up to 10 minutes"
    category: robustness
    reason: "Contradicts the route's own header (every way out spends the bind cookie); no exploit found because the ticket stays bound to that browser."
    evidence_status: "read in apps/web/app/auth/google/concluir/route.ts"
human_verification:
  - test: "P1 - the real Google round trip for a NEW person on a real tenant host (phone), with the seconds measured"
    expected: "Tap 'Entrar com Google', choose a Google account that is not a member, accept Google's consent, land on Participar with the name filled and editable, accept both consents, reach Inicio. No 'redirect_uri_mismatch', no 'access_denied', total and on-Google seconds recorded."
    why_human: "No real Google was ever reached: every case ran against the in-process stand-in. PKCE at the real token endpoint (A6), the real email_verified claim and Google's redirect-address check are untested."
  - test: "P2 - the same person again, then P3 - an existing password account with the same e-mail"
    expected: "P2: one tap, straight to Inicio, no Participar. P3: the Google sign-in ends on the SAME account (same name, same posts, not two) and the password login still works afterwards."
    why_human: "Real Google plus a real tenant project; the stand-in cannot prove Google's account-chooser or the same-address behaviour."
  - test: "P4 - the installed iPhone and Android app after the round trip"
    expected: "Tapping the button inside the home-screen app finishes on Google and lands signed in inside the app, not in a browser sheet with no session (the host-only SameSite=Lax google_bind cookie must survive the cross-site return)."
    why_human: "Assumption A1; a phone cannot reach *.localhost and nothing is deployed."
  - test: "P5 - the Google app is published ('Em producao'), not in test mode"
    expected: "The console consent screen reads 'Em producao'; a test-mode app caps sign-in at 100 listed people and expires grants after 7 days."
    why_human: "The owner's console steps were done in his words only; no agent saw the console. GOOG-19 stays pending until this is read."
  - test: "P6 and P7 - hosted GoTrue behaves like local for the four admin calls, on a tenant of the shared project and on a tenant with its own project"
    expected: "API log shows google.callback_ok and google.redeem outcome ok (event names and codes only); a throwaway unconfirmed sign-up with the same address is replaced by the Google path; both project kinds end signed in."
    why_human: "Assumption A3: createUser without password, generateLink, verifyOtp and deleteUser ran only on the local auth service."
  - test: "P8 - the browser specs on the owner's machine (playwright install chromium on his word, then google.spec.ts, login.spec.ts, signup.spec.ts)"
    expected: "google.spec.ts 28 passed; login.spec.ts 12 passed; signup.spec.ts 21 of 24 with case 1 (phone) and case 6 failing for reasons that predate the phase."
    why_human: "The matching Chromium revision is not installed here, so the executors ran a throwaway config on a different build; I did not reproduce 28/28, and the baseline of the 3 signup failures with Google off is argued, not proven against the pre-phase commit."
  - test: "P9 - Google is OFF before the secret exists"
    expected: "With the three settings absent: no button on two tenant hosts or the platform host, no googleEnabled key in the by-host answer, the API boots."
    why_human: "Needs a deployed environment; local unit tests prove the logic only."
  - test: "P10 and P11 - Google's brand rules and the planner's words, at 320 px light and dark"
    expected: "The four-colour G (drawn from memory) and the labels 'Entrar com Google' / 'Criar conta com Google' match Google's current guidelines; the five catalog strings are kept or changed by Igor; no sketch was drawn for the button (UI-04 gate, never auto-approved)."
    why_human: "Visual and brand compliance; the mark was not checked against Google's branding page."
  - test: "P12 and P14 - the production release and the FIRST REAL TAP (GOOG-19)"
    expected: "Order: push, wait for the Vercel production build, give the production approval; the 'Release preflight' line with --with-google passes (secret google-client-secret-prod has an enabled version); the by-host answer of a tenant host carries googleEnabled: true and the button shows there, not on the platform host; the first tap succeeds. Igor's three unconfirmed points (client published, return address https://<platform host>/auth/google/callback registered in the client, the API runtime account can read the secret) are proven by the preflight and the tap."
    why_human: "Nothing is pushed or deployed; the secret, the console steps and the 'Em producao' status were seen by no agent. REQUIREMENTS.md keeps GOOG-19 pending on purpose."
  - test: "P13 - a clean pgTAP and the touched integration files on a freshly reset and seeded local database"
    expected: "090-feed, 141-event-attendances, 154-moderation-log and 232-feed-community-audience pass on a clean database."
    why_human: "Reset and seed need the owner's word. Phase 14 added no migration (git diff of supabase/ over the phase range is empty), so these four red files cannot come from phase code, but the red state itself was never compared with the pre-phase database."
re_verification: false
---

# Phase 14: Login e cadastro com conta Google (Gmail) Verification Report

**Phase Goal:** A person can sign in and sign up with a Google account (Gmail) beside e-mail and password, on the tenant's own host. The Google account lands in the same membership model as any other account: the host still selects the tenant, a session whose membership does not belong to the host's tenant is still refused (`TENANT_HOST_MISMATCH`), and the e-mail and password flow works exactly as before.
**Verified:** 2026-12-22
**Status:** human_needed
**Re-verification:** No, initial verification

## Verdict in one paragraph

The code does what the goal says, on the local stack and against the in-process stand-in provider. I found no failed truth, no stub, no unwired artifact and no debt marker, and I reproduced the load-bearing suites myself. What nobody has done, and what no agent can do, is talk to the real Google, to a hosted project and to a phone. The ledger rows P1..P14 are therefore the human items, `GOOG-19` is pending on purpose, and the status is `human_needed`, not `passed`. Five code-review warnings are carried as advisories; none breaks a must-have.

## What I reproduced myself (not taken from a SUMMARY)

| Check | Result |
|-------|--------|
| `packages/contracts` google, hosts, join-lane-kept tests | 3 files, 38 passed |
| `packages/core` google-env, google-oidc, google-ticket, require-identity tests | 4 files, 105 passed |
| `apps/api` unit: google-oidc-stub, identity-lane-kept | 2 files, 23 passed |
| `apps/web` unit: auth/google handlers, `(auth)` pages and button, google-bind, google-surfaces-kept, google-messages, google-e2e-env, proxy | 30 files, 369 passed |
| API integration (local stack already up, one file per run, no reset, no seed): `google` | 24/24 (log shows the new person getting 403 on bootstrap, `GET /v1/join/state` 200, `POST /v1/join` 200, then bootstrap 200) |
| API integration: `google-identity` | 29/29 |
| API integration: `join` 23/23, `hosts` 9/9, `auth-middleware` 21/21, `signup` 15/15, `gotrue-signup-disabled` 1/1 | all passed |
| `bash scripts/check-workflows.sh` and its `--self-test`; `bash scripts/check-release-env.sh --self-test` | ok (the self-tests cover the google-stub scan and `--with-google`) |
| `git diff --stat 4c66107e~1..HEAD -- supabase` | empty: no database change (D-1065) |
| Debt-marker scan (TBD, FIXME, XXX, TODO, HACK, PLACEHOLDER) over every non-planning file changed by the phase | none |
| Committed secret scan | no Google client secret anywhere; the only `GOCSPX-` literal is an 18-character dummy in `packages/core/tests/google-oidc.test.ts` (review IN-05) |

Not reproduced by me: Playwright `google.spec.ts` 28/28 and `login.spec.ts` 12/12 (the matching Chromium is not installed), the whole-repo `pnpm turbo typecheck test`, `pnpm lint`, `pnpm db:generate`, `pnpm boundaries`, pgTAP. Those are executor claims.

## Goal Achievement

### Observable Truths (one per requirement, plus the roadmap goal clauses)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| GOOG-01 | Buttons only on a tenant host, not held out, whose by-host answer says `googleEnabled`; absent (never disabled) elsewhere | VERIFIED | `entrar/page.tsx` sets `googleEnabled` from `brand.tenant?.googleEnabled === true` and `heldOf(...) === null`, false for platform and generic; `cadastro/[slug]/page.tsx` `googleOn = brand.mode === 'tenant' && ... === true`. API sends the key only as `true` for an `active` tenant of a configured API (`public.ts`, `googleEnabledFor`). `GoogleButton` is a single `<a>`; page tests and `hosts` integration pass. Looks (4-colour mark, Google tokens) are P10, human |
| GOOG-02 | Plain GET start link; API builds the address and seals host, origem, PKCE verifier, nonce, bind hash and expiry | VERIFIED | `googleStartHref` = `/auth/google?origem=`, `apps/web/app/auth/google/route.ts` GET, API `/start` `sealGoogleState`, `buildAuthorizeUrl` with S256 and no offline access. google-oidc and google-ticket unit tests green |
| GOOG-03 | One return address on the platform host; 90 s ticket bound to a cookie of the starting browser; handoff host rebuilt by the API | VERIFIED | Callback handler forwards `code/state/error` only; API builds `publicWebOrigin(state.host)/auth/google/concluir?ticket=` from the re-resolved verified active host; redeem checks `ticket.host === request host`, `bindMatches` (constant time) and tenant id. Deviation of 14-07 judged below |
| GOOG-04 | ID token verified (signature RS256, issuer, audience, expiry, nonce, `email_verified === true`, `sub`) before anything is created | VERIFIED | `verifyGoogleIdToken` read in full; 105 core tests incl. the refusal table |
| GOOG-05 | New person created confirmed, no password, through the tenant project's admin API, no membership or consent written | VERIFIED | `redeemGoogleIdentity` `createUser({email_confirm:true})`, no membership write anywhere in the module; `google-identity` 29/29 and `google` 24/24 reproduced, including bootstrap 403 then Participar 200 |
| GOOG-06 | Same e-mail as a confirmed account is one account and one member | VERIFIED (advisory WR-01) | confirmed branch mints for the existing user and writes nothing; integration green. The stored `google_sub` is never compared (WR-01) |
| GOOG-07 | Unconfirmed squatter deleted and replaced; unconfirmed invitee, signed-in, staff or other-tenant account refused | VERIFIED (advisory WR-03) | `classifyAccount` refuses on `invited_at`, `last_sign_in_at`, other-tenant membership, non-plain-member membership; gate asked before delete. Race between classification and delete is WR-03 |
| GOOG-08 | Newcomer with no access on a gated tenant creates nothing; existing member judged by the existing gate | VERIFIED | `gateAllows` before any delete or create; `not_allowed` outcome becomes `?erro=nao-liberado` in `concluir`; integration cases pass |
| GOOG-09 | Every failure returns to the page of origin with `?erro=google` and the one pt-BR line | VERIFIED (advisory WR-05, IN-04) | API `fail()` builds `/<origem>?erro=google` on the state's verified host or `null`; web failure paths fixed strings; line text in `messages/pt-BR/google.json` matches the requirement word for word. A throw in `concluir` bypasses it (WR-05) and a web-side redeem failure always lands on `/entrar` (IN-04) |
| GOOG-10 | Identity lane verifies the host's project; Participar reaches a Google person; name prefilled, trimmed, collapsed, cut, editable, empty when absent | VERIFIED | `require-identity.ts` uses `verificationProjectOf(hostTenant)`; `join` 23/23 and the `google` chain reproduced; `participar/page.tsx` prefills only when `app_metadata.google_sub` is a string, through `normalizeGoogleName` |
| GOOG-11 | One "ja tem conta" state with the Google button, and never-trapped guarantee that holds without it | VERIFIED | button group under the existing state in `cadastro/[slug]/page.tsx`; `page.google.test.tsx` has the never-trapped cases; 09.2-27 amended to keep Participar and state the fallback |
| GOOG-12 | HttpOnly cookies, no token in `localStorage` or a URL except the one-shot ticket, state and ticket sealed under different purposes, bind cookie host-only and spent | VERIFIED (advisory WR-05) | `sessionCookieOptions` httpOnly; bind cookie `path: /auth/google`, no `Domain`; AAD labels `google_state` vs `google_ticket`; no storage use in the handlers; token hash goes only to `verifyOtp`. Ticket is not single-use on the API (IN-02) |
| GOOG-13 | E-mail and password flows unchanged; GoTrue signup stays closed; no tenant project config change | VERIFIED (e2e unproven, see P8) | the three auth action files are not in the phase diff; page diffs only add; `supabase/` untouched; `signup`, `auth-middleware`, `gotrue-signup-disabled` integration reproduced green. The three failing `signup.spec.ts` cases and their Google-off baseline are executor claims |
| GOOG-14 | `TENANT_HOST_MISMATCH` still holds for a Google session; three API routes in the isolation inventory, three web handlers in the route-handler inventory | VERIFIED | the new person's bootstrap 403 in the `google` run; inventory entries read in `isolation-inventory.ts` and `route-handlers.inventory.ts` |
| GOOG-15 | Whole chain runs against an in-process stand-in; stand-in refused in production at boot and at runtime; repo guard | VERIFIED (browser run unreproduced) | `assertProductionEnv`, `resolveGoogleOidcConfig` runtime throw, `check-workflows.sh` google-stub scan and its 8 mutation cases reproduced; browser spec 28/28 is an executor claim (P8) |
| GOOG-16 | Three settings all-or-none, API only, blank counts as unset, half set refuses boot, secret only in Secret Manager | VERIFIED | `env.ts` and `google-env.test.ts` (reproduced); `.env.example` and `local-env.sh` blank; `deploy-api.yml` carries ID and URI as literals and the secret from `google-client-secret-prod:latest`, API step only; `--with-google` preflight and its self-test reproduced |
| GOOG-17 | Proofs no agent can run are recorded rows, every one pending | VERIFIED | `14-MANUAL-PROOFS.md` P1..P14, all `Status: pending`, no evidence pasted by an agent |
| GOOG-18 | Plan 09.2-26 and 09.2-27 amended, 09.2-28 names the standing tests, one standing test per layer | VERIFIED | amendments read in the three plans; `identity-lane-kept` (API), `google-surfaces-kept` (web), `join-lane-kept` (contracts) all pass in my runs |
| GOOG-19 | Release notes state the order, that Google ships off until the secret exists, Igor's steps, no step per tenant, and the rollback | UNCERTAIN, routed to human | `docs/DEPLOY.md` "Phase 14 release (login with Google)" and `docs/deploy/google-login.md` exist and state web first then API, the all-or-none off switch, the preflight. The requirement text says the workflow lines are added only after the secret exists; plan 14-09 added them locally on the owner's word that the secret exists (the preflight guards a missing one). REQUIREMENTS.md leaves it Pending on purpose. Cannot be closed until the console steps and the first real tap are proven (P5, P12, P14) |
| Goal | Session whose membership is not the host's tenant is refused; password flow unchanged; additive, no database change | VERIFIED | see GOOG-13, GOOG-14, and the empty `supabase/` diff |

**Score:** 18/19 truths verified, 0 failed, 1 uncertain (GOOG-19). `behavior_unverified: 0` because every state-transition invariant in the code (bind spent, ticket expiry, squatter replacement, gate before delete) has a passing named integration or unit case that I ran; the real-provider behaviour is carried as human items instead.

### Required Artifacts

| Artifact | Status | Details |
|----------|--------|---------|
| `apps/api/src/routes/google.ts` (3 routes, mounted at `/v1/public/auth/google`, no auth middleware, `no-store`) | VERIFIED | substantive, wired in `app.ts`, data flows to the kernel |
| `packages/core/server/auth/google-oidc.ts`, `google-ticket.ts`, `google-config.ts` | VERIFIED | read in full |
| `packages/core/server/tenancy/google-identity.ts` | VERIFIED (WR-01, WR-03) | decision table complete |
| `packages/core/server/auth/require-identity.ts` | VERIFIED | per-project verification, 503 codes before key lookup, suspended passes on purpose |
| `apps/web/app/auth/google/{route,callback/route,concluir/route}.ts`, `lib/google-bind.ts` | VERIFIED | wired, inventoried |
| `GoogleButton.tsx`, `GoogleMark.tsx`, `google-start-href.ts`, `messages/pt-BR/google.json`, tokens | VERIFIED | used by the three pages |
| Stand-in provider (`apps/api/tests/fixtures/google-oidc-stub*.ts`) | VERIFIED | test-only, refused in production |
| `docs/DEPLOY.md` section, `docs/deploy/google-login.md`, `14-MANUAL-PROOFS.md` | VERIFIED as documents | their claims about the outside world are the human items |

### Key Link Verification

| From | To | Status | Details |
|------|----|--------|---------|
| Button `<a href="/auth/google?origem=...">` | web start handler | WIRED | `googleStartHref` imported by both pages |
| web start | API `/start` | WIRED | `fetch(.../v1/public/auth/google/start)`, cookie written only after a good answer |
| Google | web callback (platform host) | WIRED (not exercised against real Google) | one address registered in the workflow as `https://<PLATFORM_HOST>/auth/google/callback` |
| web callback | API `/callback` | WIRED | forwards three query keys |
| API `/callback` | tenant host `/auth/google/concluir?ticket=` | WIRED | built from the verified host |
| concluir | API `/redeem` then `verifyOtp` | WIRED | token hash only into `verifyOtp` |
| Google session | `requireAuth` TENANT_HOST_MISMATCH then `/participar` then `POST /v1/join` | WIRED | reproduced in the `google` integration run |

### Data-Flow Trace (Level 4)

The sign-in is not a rendering chain, but the one value that renders is the Participar name: Google `name` claim, then ticket, then `createUser` `user_metadata.name`, then the JWT claim, then `normalizeGoogleName`, then `defaultValue`. It flows from a real verified token; it is empty when Google sent none. FLOWING.

### Behavioral Spot-Checks and Probe Execution

The suites in the reproduction table are the spot-checks. No documented probe scripts exist for this phase (`find scripts -path '*/tests/probe-*.sh'` is not part of the plan set); Step 7c: no probes declared.

### Requirements Coverage

Every requirement id is claimed by at least one plan frontmatter and every one has a row in REQUIREMENTS.md; none is orphaned.

| Plan | requirements |
|------|--------------|
| 14-01 | GOOG-01, 02, 15, 16 |
| 14-02 | GOOG-10, 11, 14, 18 |
| 14-03 | GOOG-02, 03, 04, 12, 15 |
| 14-04 | GOOG-05, 06, 07, 08 |
| 14-05 | GOOG-01, 09, 10, 11, UI-04 (gate reference only, stays owned by Phase 2) |
| 14-06 | GOOG-02, 03, 04, 05, 08, 09, 12, 14 |
| 14-07 | GOOG-02, 03, 09, 12, 14 |
| 14-08 | GOOG-13, 15, 17, 19 |
| 14-09 | GOOG-16, 19 |

Union: GOOG-01..GOOG-19, all accounted for. REQUIREMENTS.md marks GOOG-01..18 complete and GOOG-19 pending; this verification agrees with that split.

### Decisions D-1053..D-1069

All honored: D-1053 two buttons and nothing more (copy says "Google"); D-1055 tenant hosts only; D-1056 Participar with the prefilled name; D-1057 created confirmed; D-1058 no membership written by the sign-in (verified in the kernel module); D-1059/D-1069 same-account and squatter rule; D-1060 one "ja tem conta" state; D-1061 one failure line; D-1062 one Google app, secret only in Secret Manager and only on the API; D-1064/D-1067 one return address, bind cookie, 90 s ticket, Supabase only mints; D-1065 no migration (empty `supabase/` diff); D-1066 stand-in; D-1068 identity lane kept and per-project.

### Anti-Patterns Found

| File | Pattern | Severity | Impact |
|------|---------|----------|--------|
| (none) | debt markers, stubs, hollow props, console-only handlers | none | the scans found nothing |
| `packages/core/server/env.ts:170` | doc comment for `GOOGLE_REDIRECT_URI` gives `https://api.exemplo.com.br/...` as the example, but the real value is the platform WEB host's `/auth/google/callback` | Info | misleading to a future reader; the workflow and docs have the right value |

### Judgements asked of me

1. **14-07's callback consults `resolveHostTenant` and follows only a `tenant` answer (the plan wanted it fully inert).** Acceptable and slightly safer: the API already builds the address from a verified host, and the web adds a second check that the host is a verified tenant, plus scheme, no userinfo and an exact path allow-list. It creates no client and touches no cookie, so the "inert" intent (no session, no cookie, no authority) holds. The cost is a new failure mode (review IN-03): on a transient by-host lookup failure with no last-good value the valid sign-in is discarded and the person lands on the platform host's `/entrar?erro=google`. Not a must-have break; recorded.
2. **14-09's narrowing of `apps/web/scripts/google-e2e-env.test.ts`.** Justified: the plan mounts the three real names on the API deploy step by design, and the test now scans only the stand-in switch and values. The stand-in guard itself is intact: `check-workflows.sh` (`google-stub:`) and its eight mutation cases pass in my run.
3. **Unproven baselines.** pgTAP (4 red files, 6 assertions) and `signup.spec.ts` 21/24 are argued, not proven against the pre-phase commit. For pgTAP the argument is strong (no `supabase/` change over the whole phase range, which I re-ran), for `signup.spec.ts` the file was last touched before the phase and the executors' Google-off run reproduced the same failures, but neither was compared to a pre-phase checkout. Reported as unproven, not as pass.
4. **Review warnings WR-01..05.** None breaks a must-have or a requirement as written. WR-01 and WR-03 are the two I would fix before the first real tenant uses it (staff takeover by e-mail recycling, and an irreversible delete after a stale read); WR-02 is a production availability risk to schedule with the first deploy; WR-04 and WR-05 are small robustness fixes. All five are in the `advisory` list, none is a gap, and none was converted to a blocker because each is a hardening beyond the stated acceptance wording (D-1059 explicitly accepts e-mail matching; A5 explicitly accepts no limiter).

### Deployment state worth knowing before the tap

`deploy-api.yml` now carries the real client id and `GOOGLE_REDIRECT_URI=https://rede-social-apogeu-93yz.vercel.app/auth/google/callback` (the same host as the file's own `PLATFORM_HOST`) and mounts `GOOGLE_CLIENT_SECRET=google-client-secret-prod:latest`, with `--with-google` in the preflight permanently (review IN-05). Consequence: if `google-client-secret-prod` has no enabled version at push time, **every** API release fails at the preflight, hotfixes and rollbacks included, until it exists. That is the intended safety, but it makes the owner's secret a hard prerequisite of the next push. Nothing is pushed or deployed.

### Gaps Summary

No gaps. The phase delivered what its plans promised and the code matches the goal on everything an agent can reach. What remains is the proof against the real world: Google's actual screens and token endpoint, hosted GoTrue, a real phone and the installed app, the console's "Em producao" status, and the first production tap. Those are ledger rows P1..P14 and the pending GOOG-19, so the phase closes `human_needed`.

---

_Verified: 2026-12-22_
_Verifier: Claude (gsd-verifier)_
_Note: `covered_digest` covers REQUIREMENTS.md and ROADMAP.md as they stood at verification time; any later edit to either makes this report stale and the fingerprint must be recomputed with `verification.fingerprint` and the phase directory argument._
