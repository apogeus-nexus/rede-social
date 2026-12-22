---
phase: "14"
status: pending
---

# Phase 14 manual proofs (P1 to P14)

This file is the ledger of the proofs only the owner can run: the real Google round trip (a new person, the same person
again, an existing password account with the same e-mail), the time that round trip takes, the installed iPhone app, the
Google app being published, the four admin calls on a hosted project, the round trip on a tenant that has its own
project, Google being off before the secret exists, the spec run on his own machine, the visual check of the button against
Google's own brand rules, the words and decisions the planner took that he may overturn, and the hosted release steps in
the DEPLOY.md order with the first-day checks. Everything an agent could build is built and proved on the local stack
(plans 01 to 08: the configuration, the OIDC client, the sealed state and ticket, the identity decision table, the
button, the three public API routes, the three web handlers, and the browser spec against a stand-in provider); what is
left here cannot be faked, so nothing in this file is ever recorded as done by an agent.

**The rule.** Every row ships `pending`. A row becomes `passed` only when Igor pastes the evidence of its steps and the
date, in the row, himself. An agent never edits a Status line and never writes evidence it did not see. A phase whose
ledger has a `pending` row closes `human_needed`, never green. (Project memory: a blanket UAT pass is checked against
`docs/DEPLOY.md` before it is recorded, and a phone cannot reach `*.localhost`, so a row that needs a phone needs a
homolog or production host.)

**The evidence rule.** Paste shapes, counts, statuses, HTTP codes, exit codes, seconds and the words the screens show.
**Never** a key, a password, a token, a connection string, the client secret, an e-mail address of a person, a project
reference, a signed link, the name of a customer or a screenshot that shows a person's name or photo. Replace a ref by
`<ref>` and a host by `<host>` in what you paste; name a tenant "tenant 1", "tenant 2"; name the accounts "a new person",
"the same person", "a password account".

**The procedures** are in `docs/DEPLOY.md`, "Phase 14 release (login with Google)", and Igor's own steps in Google's
console, in plain Portuguese, are in `docs/deploy/google-login.md`. **The order is the web first (wait for the Vercel build to be live), then the
production approval of the API workflow, which now carries the three settings together (plan 09).** The release is yours: nothing was pushed, deployed or
applied to a hosted project, and nothing was created in Google Cloud.

**The design record.** No sketch was made for the Google button and none was approved (the look follows the shipped outline
button with Google's published colours). This phase wrote no `approved:` line and touched nothing under
`.planning/sketches/`.

## What the exit gate measured (plan 08, local stack, 2026-12-21)

Real numbers, from the runs of plan 08, in the project's order (pgTAP first). A red outside the phase was looked for in
every run.

- **pgTAP, the whole suite (`supabase test db --local`):** 83 files, 6992 tests; **4 files red, 6 assertions**:
  `090-feed` (test 39), `141-event-attendances` (test 21), `154-moderation-log` (test 65) and `232-feed-community-audience`
  (tests 55 and 56). Five of the six are `EXPLAIN` checks that name an index (the local planner picked another one for the
  rows now in this database) and one is a data-state check of the moderation log. **None of this is Phase 14:** the phase
  added no migration (`git diff` of `supabase/` and `packages/core/db` from before plan 01 to now is empty, and
  `git status --porcelain -- supabase` is empty). Not run against the commit before the phase, so "baseline" is argued,
  not proved. Row P13 asks for a clean reseed.
- **API integration, by name (one `vitest run` per file):** `google` 24 of 24, `google-identity` 29 of 29, `join` 23 of
  23, `hosts` 9 of 9, `auth-middleware` 21 of 21, `gotrue-signup-disabled` 1 of 1, `signup` 15 of 15; all exit 0. No
  `db reset` and no seed were run.
- **Unit and component suites (`TURBO_CACHE=local:r pnpm turbo typecheck test --continue --concurrency=4`):** 43 of 43
  tasks successful, exit 0. `@rede-social/web` 583 files, 13309 tests (it includes the `next build` of the typecheck
  task); `@rede-social/contracts` 26 files, 768; `@rede-social/core` 125 files, 2108; `@rede-social/ui` 19 files, 352;
  `@rede-social/api` unit folder 17 files, 185 (it holds `module-readmes`); the modules: `chat` 332, `communities` 95,
  `courses` 383, `dashboard` 506, `events` 236, `feed` 752, `notifications` 214, `payments` 122, `profile-form` 3,
  `reels` 178, `social` 147, `store` 181, `stories` 283, `videos` 24; `reuse-fixture` 3.
- **Static gates:** `pnpm db:generate` prints "No schema changes, nothing to migrate"; `pnpm boundaries` (3077 files, 21
  packages, no issues); `pnpm guard:lanes` OK; `pnpm guard:workflows` ok (it includes the `google-stub` scan and its
  self-test cases); `bash scripts/check-ui-literals.sh` OK; `pnpm lint` exit 0; `pnpm --filter @rede-social/web build`
  exit 0 followed by `pnpm check:static-routes`: 124 guarded routes, 0 offenders. The build caches were removed
  afterwards.
- **The two web files the new code touches for the map and the constants:** `scripts/e2e-affected.test.ts` and
  `scripts/google-e2e-env.test.ts` pass (49 tests together). `playwright test --list` lists the three specs: 64 entries
  (`google` 28, `login` and `signup` the rest) over the two device projects.
- **Playwright, a trial run with a browser that is not the matching one:** `@playwright/test` 1.63.0 expects Chromium
  revision 1243 and this machine holds 1223 (a download of the right one needs your word, so no browser was installed). A
  throwaway config that points at the installed build (never committed) ran the spec **once, with the real web, the real
  API and the local stack, against the stand-in provider: `google.spec.ts` 28 of 28 passed on the two device projects**
  (`mobile-chromium` and `desktop-chromium`). `login.spec.ts` and `signup.spec.ts` ran in the same session: 33 passed
  and 3 failed (`signup` case 1 on the phone project and `signup` case 6 on both). **The same two cases fail with Google
  OFF** (an API started without the Google settings, `signup.spec.ts` alone on the phone project: 10 passed, the same 2
  failed), so they are not caused by this phase's configuration: case 1 reads a name in the desktop-only top bar on a phone
  width, and case 6 expects the confirmation mail of a generic-host sign-up to come back to the generic host while the mail
  now comes back to the tenant host. They are listed in `deferred-items.md` and were not changed.
- **Found by that run and fixed in this plan:** `/entrar` answered 500 whenever the Google fact was on, because the server
  page called a helper exported from a client module (no unit test can see that boundary). The helper now lives in a plain
  module and a test pins it (commit `f78c0a39`).

## What was NOT run (read this before any row)

- **No real Google was ever reached.** Every case ran against the stand-in provider; Google's own screen, the real consent,
  PKCE at the real token endpoint (assumption A6), `email_verified` of a real account and the real redirect-address check
  were never exercised.
- **No real phone and no installed app.** A phone cannot reach `*.localhost`, so the installed iPhone app (assumption A1)
  was never tried.
- **No hosted project.** The four admin calls (create a confirmed account without a password, generate a one-time link,
  trade it for a session, delete an unconfirmed account) ran on the local auth service only (assumption A3).
- **The matching browser was not installed**, so the owner's own run of the spec is a row (P8).
- **Nothing was applied to a hosted project, pushed or deployed**, and nothing was created in Google Cloud, Secret Manager
  or Vercel.

## The rows

| Row | Proof | How to run it | Requirement | Evidence | Status |
|-----|-------|---------------|-------------|----------|--------|
| P1 | The real Google round trip for a **new person**, with the measured time (GOOG-17 precision): from the tap on the button to the signed-in page, and the time spent on Google's own screen. A person who takes longer than the 10-minute state window or the 90-second ticket window is a recorded number, not a guess | On a hosted tenant with Google on, open the sign-in screen on a phone, start a stopwatch at the tap on "Entrar com Google", pick a Google account that is not yet a member, accept the consent, note the seconds on Google's screen, then accept both consents on Participar and reach the Início. Paste: the total seconds, the seconds on Google's screen, and the words the screens showed | GOOG-02, GOOG-03, GOOG-17 | | Status: pending |
| P2 | The **same person again** (an existing member who first came by Google) signs in with one tap and reaches the Início with no Participar step | The same Google account as P1, on the same tenant; paste the seconds from the tap to the Início | GOOG-05, GOOG-17 | | Status: pending |
| P3 | An **existing password account** with the same e-mail: signing in with Google ends on the same account (one account, same name, same posts, not two), and the password still works afterwards | A member who joined with e-mail and password, then "Entrar com Google" with a Google account of the same address; paste what the profile shows (the name, the number of posts) and that the password login still works | GOOG-06, GOOG-13 | | Status: pending |
| P4 | The **installed iPhone app** keeps the session after the round trip (assumption A1): the host-only `SameSite=Lax` bind cookie must survive the cross-site return inside the home-screen app | On a real iPhone with the tenant app installed to the home screen, tap "Entrar com Google" inside the app, finish on Google, and note whether you land signed in inside the app or in a browser sheet with no session. Repeat on an Android phone with the installed app | GOOG-17 | | Status: pending |
| P5 | The **Google app is published** (GOOG-17 boundary): the console reads "Em produção", not "Em teste". A test-mode app caps the sign-in at 100 listed people and expires every grant after 7 days, so the limit would show up as a silent failure after the launch | In Google Cloud, open the consent screen and read the publishing status. Paste the status text you saw and the date | GOOG-17, GOOG-19 | | Status: pending |
| P6 | **Hosted GoTrue behaves like the local one** for the four admin calls (assumption A3): create a confirmed account with no password, generate a one-time link, trade it for a session, delete an unconfirmed account | After the API is deployed with Google on, sign in with a new Google account on a hosted tenant and then with an existing one; read the API log for the event names `google.callback_ok` and `google.redeem` with outcome `ok` (event names and codes only), and on a throwaway unconfirmed sign-up with the same address check that the Google path replaced it. Paste the HTTP statuses and the event names | GOOG-05, GOOG-07 | | Status: pending |
| P7 | The **real round trip on a tenant that has its own project**: the bearer is verified against that project, not against the central one | Repeat P1 on a tenant that has its own project (tenant 2), as a new person and as an existing one; paste that both end signed in, and that a tenant on the shared project (tenant 1) still works | GOOG-05, GOOG-17 | | Status: pending |
| P8 | The **spec run on your machine**: `playwright install chromium` on your word (the matching build), then `google.spec.ts`, `login.spec.ts` and `signup.spec.ts`, local stack only | Stop any API process that is already running on port 8787 first (a leftover API keeps its own settings and the first check of the spec tells you so), then `SEED_PASSWORD=<seed> pnpm --filter @rede-social/web exec playwright test e2e/google.spec.ts e2e/login.spec.ts e2e/signup.spec.ts` and paste the counts. Expected: `google.spec.ts` 28 passed; `signup.spec.ts` case 1 (phone) and case 6 fail for the reasons in the exit-gate block, whatever the phase. If you run it twice, stop the API and the stand-in between runs (the API keeps the stand-in's signing key for a while) | GOOG-15 | | Status: pending |
| P9 | **Google is off by default before the secret exists**: with the three settings absent there is no Google button on any tenant host and the API starts | On the first deploy of the API (Google still off) open the sign-in and sign-up screens of two tenant hosts and the platform host; read the by-host answer of a tenant host. Paste: "no button", "no googleEnabled key" | GOOG-01, GOOG-16, GOOG-19 | | Status: pending |
| P10 | **Google's brand rules.** The four-colour "G" (`GoogleMark.tsx`) was drawn from memory of Google's published asset and the labels were not checked against Google's branding page. Check the mark and the words ("Entrar com Google", "Criar conta com Google") against Google's current sign-in branding guidelines; and walk the button, the caption, the failure line and the Participar name at **320 px, light and dark**, on the sign-in screen, the sign-up screen and the "já tem conta" state | Read Google's branding page; on a phone at 320 px wide open the three screens in light and dark. Paste "mark ok / mark changed" and one line per screen | GOOG-01, UI-04 | | Status: pending |
| P11 | **The words and the sketch that was not made**: the pt-BR the planner wrote (`google.login`, `google.signup`, `google.starting`, `google.caption`, `google.failed`), and the decision that no sketch was drawn for the button | Read the five strings in `apps/web/messages/pt-BR/google.json` and the look of the button on a real tenant host; keep or ask for a change | GOOG-09, GOOG-10, UI-04 | | Status: pending |
| P12 | **The release in the DEPLOY.md order**, each step an observation: read-only checks A and B; the web first; the API with Google still off; the secret `google-client-secret-prod` created in Secret Manager; the three settings together; the first-day checks (the by-host key, the buttons, a new person, the same person, a cancelled screen, a refused access, the "Em produção" status, a log with names and codes only) | The steps of the section "Phase 14 release (login with Google)" and `docs/deploy/google-login.md` | GOOG-19 | | Status: pending |
| P13 | **A clean pgTAP and the touched integration files** on a freshly reset and seeded local database: the four pgTAP files red in the exit-gate block (`090`, `141`, `154`, `232`) are not this phase (no migration) and should pass on a clean database | Reset and seed on your word, then pgTAP first, then the integration files by name | GOOG-15 | | Status: pending |
| P14 | **The production API serves Google after the push** (plan 09, GOOG-16, GOOG-19). The three settings sit on the `api` service in `deploy-api.yml` (committed locally, not pushed) and the `Release preflight` passes `--with-google`. In Igor's words he created the secret `google-client-secret-prod` and sent the client id; he **thinks** ("acho") the rest is also done (the app reads "Em produção", the return address `https://<platform host>/auth/google/callback` is registered in the client, and the API's runtime account can read the secret) but he did not confirm it and no agent could see it: those three points are **unconfirmed**, proven only by the preflight (the secret exists with an enabled version) and by the real tap (`redirect_uri_mismatch` or `access_denied` would show the first two; a revision that does not start would show the third) | The DEPLOY order: push, wait for the Vercel production build to be live, then give the `production` approval; read the preflight line of the run; then the by-host check of a tenant host (`googleEnabled: true`, the button on the tenant host and none on the platform host); then one real tap (P1). Paste: the preflight message, the by-host key present or absent, the button seen or not, and the first tap's outcome (words only) | GOOG-16, GOOG-19 | | Status: pending |

## Known gaps carried out of the phase

- **Two simultaneous sign-ins of one brand-new e-mail.** The auth service keeps one one-time token per account, so two tabs
  that finish a Google sign-in for the same new e-mail within a second of each other can leave one tab on the generic
  failure line. Trying again works. It is written down, not a bug of this phase.
- **The return page on the platform host asks the cached public by-host lookup.** The callback handler follows the API's
  address only when the lookup says the host is a verified tenant host; it holds no session, no cookie and no authority.
  It is not 100 percent client-free (a documented deviation of plan 07).
- **Accepted assumption A5:** no rate limiter on the three public routes, like the public sign-up.
- **Deferred by decision:** Google One Tap, linking or unlinking Google from the profile, refresh tokens, the Google photo
  as the avatar, other providers, a per-tenant switch, a button on the platform host.
- **Two `signup.spec.ts` cases fail on this machine with or without Google** (see the exit-gate block); they are outside
  this phase and are not changed here.
