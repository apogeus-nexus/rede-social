---
phase: "14"
slug: "login-e-cadastro-com-conta-google-gmail"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-21"
---

# Phase 14 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Seeded from `14-RESEARCH.md` § Validation Architecture; the task ids below were filled in by the planner (`14-NN-TT` = plan NN, task TT) and name the real test files of the nine plans.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 5 (units in `apps/api/tests/unit`, `packages/core/tests`, `packages/contracts/tests`, `packages/ui/tests`, colocated `apps/web/**/*.test.ts(x)`), API integration against the local Supabase stack (`apps/api/tests/integration`), Playwright 1.63 e2e (`apps/web/e2e`, CSP `enforce`); pgTAP only if a migration is added (none, D-1065) |
| **Config file** | `apps/api/vitest.config.ts`, `apps/web/vitest.config.ts`, `apps/web/playwright.config.ts` |
| **Quick run command** | `pnpm --filter @rede-social/core exec vitest run tests/<file>` (kernel), `pnpm --filter @rede-social/web exec vitest run <file>` (web) |
| **Integration, one file** | `pnpm --filter @rede-social/api exec vitest run tests/integration/<file>.test.ts` (`pnpm test:integration -- <file>` does NOT filter) |
| **Full suite command** | `pnpm turbo typecheck test`, then the integration files by name (after `pnpm db:reset && pnpm db:seed`), then the three Google-related specs listed with `playwright test --list` |
| **Estimated runtime** | ~60 s units, ~5 min integration, ~10 min e2e (the e2e run is the owner's, a ledger row) |

---

## Sampling Rate

- **After every task commit:** the touched unit file(s) only.
- **After every plan wave:** `pnpm turbo typecheck test` for the touched packages plus the new `google-identity.test.ts`, `google.test.ts`, `join.test.ts` and `auth-middleware.test.ts` integration files, one file per call. The three standing tests (`identity-lane-kept`, `google-surfaces-kept`, `join-lane-kept`) run in the same pass so a removal plan that deletes a surface Phase 14 needs fails at once.
- **Before `/gsd-verify-work`:** units, the integration files by name, and the e2e specs listed; the real run of `google.spec.ts`, `login.spec.ts` and `signup.spec.ts` is a ledger row (`14-MANUAL-PROOFS.md`) unless it was run on this machine. Run pgTAP before the integration files if a migration was ever added (none is planned).
- **Max feedback latency:** 120 seconds for a task-level check.

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 14-01-01 | 01 | 1 | GOOG-16, GOOG-01, GOOG-15 | T-14-11, T-14-14 | Google config is all-or-none in every environment; stand-in refused in production; production redirect https; production needs the master key; by-host `googleEnabled` present only when configured and active, never false | core unit + contracts unit + API integration | `pnpm --filter @rede-social/core exec vitest run tests/google-env.test.ts`; `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/hosts.test.ts` | ❌ W0 (`google-env.test.ts`) / extend existing (`hosts`) | ⬜ pending |
| 14-01-02 | 01 | 1 | GOOG-02, GOOG-10 | T-14-19 | Shared start, callback and redeem schemas with caps; the Google name is trimmed, collapsed, NFC-normalised and cut by code points | contracts unit | `pnpm --filter @rede-social/contracts exec vitest run tests/google.test.ts` | ❌ W0 | ⬜ pending |
| 14-01-03 | 01 | 1 | GOOG-15, GOOG-16 | T-14-11, T-14-14 | Blank placeholders only; the stand-in switch is refused in every workflow, DEPLOY and example file | script guard | `pnpm guard:workflows` | extend existing | ⬜ pending |
| 14-02-01 | 02 | 1 | GOOG-10, GOOG-14 | T-14-13 | `GET /v1/join/state` and `POST /v1/join` accept a bearer of the HOST's project (central and own-project tenant) and refuse another project's; a held host answers its own 503 code | core unit + API integration | `pnpm --filter @rede-social/core exec vitest run tests/require-identity.test.ts`; `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/join.test.ts tests/integration/auth-middleware.test.ts` | ❌ W0 (`require-identity.test.ts`) / extend existing | ⬜ pending |
| 14-02-02 | 02 | 1 | GOOG-18 | T-14-17 | Plan 09.2-26 no longer deletes the identity lane and says the join contract stays for plan 09.2-27; a standing test pins the lane | API unit + file check | `pnpm --filter @rede-social/api exec vitest run tests/unit/identity-lane-kept.test.ts tests/unit/admin-lane-inventory.test.ts` | ❌ W0 | ⬜ pending |
| 14-02-03 | 02 | 1 | GOOG-18, GOOG-11 | T-14-17 | Plan 09.2-27 keeps the `/participar` screen and its actions, the `TENANT_HOST_MISMATCH` to `/participar` mapping, the `join` catalog minus the picker and the join contract with its `./join` subpath (only the picker, the choice header, the `join_draft` cookie and the retired `signup.existing.*` state go); plan 09.2-28's exit gate names the three standing tests; a Google-only person is not trapped once the state is retired (Google button and `Esqueceu a senha?` on `/entrar`, Google button on the plain `/cadastro`, detail-less duplicate answer) | web unit + contracts unit + file check | `pnpm --filter @rede-social/web exec vitest run lib/google-surfaces-kept.test.ts`; `pnpm --filter @rede-social/contracts exec vitest run tests/join-lane-kept.test.ts` | ❌ W0 | ⬜ pending |
| 14-03-01 | 03 | 2 | GOOG-04, GOOG-15 | T-14-02, T-14-05, T-14-07 | Bad signature, wrong `iss`, wrong `aud`, expired, wrong nonce, `email_verified` not true and missing `sub` are all refused; a reused code is refused | core unit (stand-in keys) + API unit | `pnpm --filter @rede-social/core exec vitest run tests/google-oidc.test.ts`; `pnpm --filter @rede-social/api exec vitest run tests/unit/google-oidc-stub.test.ts` | ❌ W0 | ⬜ pending |
| 14-03-02 | 03 | 2 | GOOG-03, GOOG-12 | T-14-01, T-14-07, T-14-08 | State and ticket sealed under two labels; expiry, tamper, truncation and wrong label refused; the bind hash compares in constant time; boundary at the exact expiry | core unit | `pnpm --filter @rede-social/core exec vitest run tests/google-ticket.test.ts` | ❌ W0 | ⬜ pending |
| 14-03-03 | 03 | 2 | GOOG-15 | T-14-11 | The stand-in runs as a process, serves the key set and the six scenarios, and refuses to start in production | script check | `pnpm --filter @rede-social/api run google:stub --check` | ❌ W0 | ⬜ pending |
| 14-04-01 | 04 | 2 | GOOG-05 | T-14-04, T-14-18 | A new person is created confirmed through the project's admin API, no password, no membership, no consent; the token mints a session via `verifyOtp`; the admin lane inventory lists the new sites | API integration + inventory unit | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/google-identity.test.ts tests/unit/admin-lane-inventory.test.ts` | ❌ W0 | ⬜ pending |
| 14-04-02 | 04 | 2 | GOOG-06, GOOG-07 | T-14-04, T-14-06 | A confirmed account is reused with no write; an UNCONFIRMED squatter is deleted and replaced; an unconfirmed invitee, a person with a live membership elsewhere and every other unconfirmed case are refused | API integration | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/google-identity.test.ts`; `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/gotrue-signup-disabled.test.ts tests/integration/signup.test.ts` | ❌ W0 | ⬜ pending |
| 14-04-03 | 04 | 2 | GOOG-08, GOOG-05 | T-14-18, T-14-09, T-14-10 | The gate is checked before any create or delete; two parallel redeems end with one user; no log line carries an e-mail, subject, name or token; no migration | API integration + drift gate | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/google-identity.test.ts`; `pnpm db:generate` prints "No schema changes" | ❌ W0 | ⬜ pending |
| 14-05-01 | 05 | 2 | GOOG-01, GOOG-09, GOOG-11 | T-14-06 | Button only on a tenant host with Google on (absent on platform and generic hosts and when the key is absent); neutral Google tokens; the single failure line on `/entrar`; a `never trapped` case: the Google button and `Esqueceu a senha?` sit together on `/entrar` with no join state involved | UI unit + web component | `pnpm --filter @rede-social/ui exec vitest run tests/tokens.test.ts`; `pnpm --filter @rede-social/web exec vitest run "app/(auth)/GoogleButton.test.tsx" "app/(auth)/entrar"` | ❌ W0 / extend existing | ⬜ pending |
| 14-05-02 | 05 | 2 | GOOG-01, GOOG-09, GOOG-11 | T-14-06 | The button on `/cadastro` above the form whatever `?erro=` token it carries (a `never trapped` case with no join draft); while the 08.1 "já tem conta" state exists (plan 09.2-27 retires it, in its own describe that plan deletes alone) it offers the Google button and reveals no sign-in method; every catalog string present | web component + catalog unit | `pnpm --filter @rede-social/web exec vitest run "app/(auth)/cadastro" i18n/google-messages.test.ts` | ❌ W0 / extend existing | ⬜ pending |
| 14-05-03 | 05 | 2 | GOOG-10 | T-14-19 | Participar name prefilled only for a Google identity, normalised, rendered as text; empty and one-word names handled | web component | `pnpm --filter @rede-social/web exec vitest run "app/(auth)/participar"` | extend existing | ⬜ pending |
| 14-06-01 | 06 | 3 | GOOG-02, GOOG-03, GOOG-04, GOOG-05 | T-14-01, T-14-03 | Existing person goes start, stand-in, callback, redeem and `verifyOtp` into a session the guards accept; routes carry no auth middleware and are in the isolation inventory | API integration + inventory unit | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/google.test.ts tests/unit/isolation-inventory.test.ts tests/unit/mounts.test.ts` | ❌ W0 | ⬜ pending |
| 14-06-02 | 06 | 3 | GOOG-09, GOOG-04 | T-14-09, T-14-06 | Every failure is the one failure line, malformed and hostile input is never a 500 and never echoed, a code is single-use | API integration | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/google.test.ts` | ❌ W0 | ⬜ pending |
| 14-06-03 | 06 | 3 | GOOG-02, GOOG-03, GOOG-05, GOOG-08, GOOG-12, GOOG-14 | T-14-01, T-14-08, T-14-16 | Ticket bound to the browser and the host, 89 s ok and 90 s refused, held-out and suspended tenants refused, the gate honoured, a new person reaches Participar and joins, `TENANT_HOST_MISMATCH` without details | API integration | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/google.test.ts tests/integration/gotrue-signup-disabled.test.ts tests/integration/hosts.test.ts` | ❌ W0 | ⬜ pending |
| 14-07-01 | 07 | 4 | GOOG-02, GOOG-03 | T-14-01, T-14-03 | Start sets the host-only HttpOnly bind cookie and follows the API's address; the return handler follows only an allowed address; concluir redeems with the bind and the host header and creates the session | web unit (chain) + inventory | `pnpm --filter @rede-social/web exec vitest run lib/google-bind.test.ts app/auth/google/chain.test.ts lib/route-handlers.inventory.test.ts` | ❌ W0 | ⬜ pending |
| 14-07-02 | 07 | 4 | GOOG-09, GOOG-12 | T-14-03, T-14-09 | Every failure lands on `/<origem>?erro=google`, the gate on `?erro=nao-liberado`; the callback is inert; the redirect guard refuses off-site, script and protocol-relative addresses; no secret in any answer | web route-handler unit | `pnpm --filter @rede-social/web exec vitest run app/auth/google` | ❌ W0 | ⬜ pending |
| 14-07-03 | 07 | 4 | GOOG-14, GOOG-12 | T-14-16 | The three addresses are reachable with no session on tenant, platform and generic hosts; the service worker and the page policy are untouched | web unit | `pnpm --filter @rede-social/web exec vitest run proxy.test.ts lib/sw-rules.test.ts lib/csp.test.ts` | extend existing | ⬜ pending |
| 14-08-01 | 08 | 5 | GOOG-15 | T-14-11 | The browser chain runs against the stand-in started only by Playwright; the copied constants equal the fixture's; the spec is registered in the affected map | web unit + e2e listing | `pnpm --filter @rede-social/web exec vitest run scripts/google-e2e-env.test.ts scripts/e2e-affected.test.ts`; `pnpm --filter @rede-social/web exec playwright test --list google.spec.ts` | ❌ W0 | ⬜ pending |
| 14-08-02 | 08 | 5 | GOOG-15, GOOG-13 | T-14-01, T-14-08 | New person to Participar, every failure line, the gate, the replay, the platform host, no CSP violation, the password login unchanged | e2e (listed; run is the owner's) | `pnpm --filter @rede-social/web exec playwright test --list google.spec.ts login.spec.ts signup.spec.ts` | ❌ W0 | ⬜ pending |
| 14-08-03 | 08 | 5 | GOOG-13, GOOG-17, GOOG-19 | T-14-14, T-14-15 | Release notes with the order and the off switch, Igor's steps in plain pt-BR, the ledger shipped pending, the exit gate recorded, no schema change | docs check + guards | `pnpm guard:workflows`; `pnpm db:generate` prints "No schema changes" | ❌ W0 | ⬜ pending |
| 14-09-01 | 09 | 6 | GOOG-19 | T-14-14 | The owner creates the Google app, publishes it, creates the client and the secret | human-action checkpoint | `test -f docs/deploy/google-login.md` | n/a | ⬜ pending |
| 14-09-02 | 09 | 6 | GOOG-16, GOOG-19 | T-14-15, T-14-14 | The three settings land together on the API service only, after the secret exists; the preflight checks the secret before any migration | script self-test + workflow guard | `bash scripts/check-release-env.sh --self-test && bash scripts/check-workflows.sh --self-test` | extend existing | ⬜ pending |
| 14-09-03 | 09 | 6 | GOOG-19 | T-14-15 | Notes, workflow and ledger agree; nothing claimed as run | docs check | `bash scripts/check-workflows.sh` | extend existing | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/core/tests/google-env.test.ts`, `packages/core/tests/google-oidc.test.ts`, `packages/core/tests/google-ticket.test.ts` and `packages/core/tests/require-identity.test.ts` — GOOG-16, 04, 03, 10 (stand-in keys and injected resolvers, no network)
- [ ] `packages/contracts/tests/google.test.ts` — GOOG-02, 10
- [ ] `apps/api/tests/fixtures/google-oidc-stub.ts` and `google-oidc-stub-server.ts`, `apps/api/tests/unit/google-oidc-stub.test.ts` — GOOG-15
- [ ] `apps/api/tests/integration/google-identity.test.ts` — GOOG-05..08 (the kernel decision table; fixtures: an unconfirmed squatter, an invitee, and the temporary active `allowEmail` row the local access hook needs for each stub e-mail)
- [ ] `apps/api/tests/integration/google.test.ts` — GOOG-02..05, 08, 09, 12, 14 (the route chain; the Google environment is forced empty in `apps/api/vitest.config.ts` and set by this file alone)
- [ ] `apps/api/tests/unit/identity-lane-kept.test.ts` — GOOG-18
- [ ] `apps/web/lib/google-surfaces-kept.test.ts` and `packages/contracts/tests/join-lane-kept.test.ts` — GOOG-18, GOOG-11 (the Participar screen, its mapping, the join catalog and the join contract that plan 09.2-27 must keep)
- [ ] `apps/web/app/auth/google/*.test.ts`, `apps/web/app/auth/google/chain.test.ts` and `apps/web/lib/google-bind.test.ts` — GOOG-02, 03, 09, 12
- [ ] `apps/web/e2e/google.spec.ts`, `apps/web/e2e/google-env.ts` and the stand-in process in the Playwright `webServer` list; the GOOGLE variables exported only to the API server of the e2e run — GOOG-15
- [ ] `packages/ui/tests/tokens.test.ts` assertions for the Google token group (UI-SPEC) and `apps/web/i18n/google-messages.test.ts`
- [ ] `apps/web/e2e/affected-map.json` group for the new spec and `apps/web/scripts/google-e2e-env.test.ts`

No pgTAP file: no migration is added (D-1065); the gate that proves it is `pnpm db:generate` printing "No schema changes" and `git status --porcelain -- supabase` empty.

---

## Manual-Only Verifications

All rows live in `.planning/phases/14-login-e-cadastro-com-conta-google-gmail/14-MANUAL-PROOFS.md` (written by plan 14-08, shipped `pending`); an agent never marks one `passed`.

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| The real Google round trip on a real tenant host with a real Google account (new person, then the same person again, then an existing password account with the same e-mail), with the measured seconds from the tap to the signed-in page and on Google's own screen | GOOG-17 | Google cannot be driven by Playwright or CI (D-1066); needs Igor's Google app | After Igor's one-time Google steps (`docs/deploy/google-login.md`), open a real tenant host, tap "Criar conta com Google" and "Entrar com Google", confirm Participar shows the Google name and the member lands in the app; record the measured seconds |
| The Google app reads "Em produção" (not "Testing") before any real member is invited | GOOG-17 | Only visible in Igor's Google console | Open the consent screen in the Google console and record the status text and the date |
| The installed home-screen app on an iPhone keeps the session after the Google round trip | GOOG-17 | Needs a real device (assumption A1) | Install the tenant PWA, sign in with Google, close and reopen; record pass or fail |
| Hosted GoTrue behaves like the local v2.197.0 for `createUser(email_confirm)`, `generateLink(magiclink)` and `verifyOtp` with signup disabled, and the real round trip works on a tenant that has its own project | GOOG-17 | Needs a hosted project (assumption A3) | Run the same four admin calls once on a hosted project before the UAT and record the result; repeat the round trip on a tenant of its own project |
| The browser spec run (`google.spec.ts`, `login.spec.ts`, `signup.spec.ts`) on a machine with the matching browser and the seeded stack | GOOG-15 | A browser install and the seed password are the owner's | Run the specs on the local stack and paste the counts |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
