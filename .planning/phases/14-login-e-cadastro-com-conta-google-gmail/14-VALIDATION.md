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

> Per-phase validation contract for feedback sampling during execution. Seeded from `14-RESEARCH.md` § Validation Architecture; the planner replaces the `14-XX-XX` task ids with the real ones.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 5 (units in `apps/api/tests/unit`, `packages/core/tests`, colocated `apps/web/**/*.test.ts(x)`), API integration against the local Supabase stack (`apps/api/tests/integration`), Playwright 1.63 e2e (`apps/web/e2e`, CSP `enforce`); pgTAP only if a migration is added (none expected, D-1065) |
| **Config file** | `apps/api/vitest.config.ts`, `apps/web/vitest.config.ts`, `apps/web/playwright.config.ts` |
| **Quick run command** | `pnpm --filter @rede-social/core exec vitest run tests/<file>` (kernel), `pnpm --filter @rede-social/web exec vitest run <file>` (web) |
| **Full suite command** | `pnpm turbo typecheck test`, then `pnpm test:integration` (after `pnpm db:reset && pnpm db:seed`), then `pnpm e2e` (needs `SEED_PASSWORD` and the seeded stack) |
| **Estimated runtime** | ~60 s units, ~5 min integration, ~10 min e2e |

---

## Sampling Rate

- **After every task commit:** the touched unit file(s) only.
- **After every plan wave:** `pnpm turbo typecheck test` plus the new `google.test.ts`, `join.test.ts` and `auth-middleware.test.ts` integration files.
- **Before `/gsd-verify-work`:** units, `pnpm test:integration` and `google.spec.ts` + `login.spec.ts` + `signup.spec.ts` e2e all green. `test:integration -- <file>` does not filter; run pgTAP first if a migration was added.
- **Max feedback latency:** 120 seconds for a task-level check.

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 14-XX-XX | — | — | GOOG-01 | — | Button only on a non-held tenant host with Google on; absent on platform and generic hosts | web unit + component | `pnpm --filter @rede-social/web exec vitest run "app/(auth)/entrar/page.test.tsx" "app/(auth)/cadastro/[slug]/page.test.tsx"` | extend existing | ⬜ pending |
| 14-XX-XX | — | — | GOOG-02, GOOG-03 | login CSRF, replay | State sealed (host, origem, verifier, nonce, bindHash, exp); expiry, tamper and wrong-AAD refused; ticket lives 90 s; handoff host only from `tenant_domains` | core unit | `pnpm --filter @rede-social/core exec vitest run tests/google-ticket.test.ts` | ❌ W0 | ⬜ pending |
| 14-XX-XX | — | — | GOOG-04 | forged or unverified ID token | Bad signature, wrong `iss`, wrong `aud`, expired, wrong nonce, `email_verified` not true and missing `sub` are all refused | core unit (stub keys) | `pnpm --filter @rede-social/core exec vitest run tests/google-oidc.test.ts` | ❌ W0 | ⬜ pending |
| 14-XX-XX | — | — | GOOG-05, GOOG-06, GOOG-07, GOOG-08 | pre-hijack, membership without consent | New person created confirmed, no password, no membership; confirmed password account reused; UNCONFIRMED squatter deleted and its password dead; unconfirmed invitee refused; gated newcomer creates nothing; races | API integration | `pnpm --filter @rede-social/api exec vitest run tests/integration/google.test.ts` | ❌ W0 | ⬜ pending |
| 14-XX-XX | — | — | GOOG-09 | provider text leak, enumeration | Every failure lands on `/<origem>?erro=google`, no provider text in the URL or body | route-handler unit + e2e | `pnpm --filter @rede-social/web exec vitest run app/auth/google` | ❌ W0 | ⬜ pending |
| 14-XX-XX | — | — | GOOG-10 | wrong-project bearer | `GET /v1/join/state` and `POST /v1/join` accept a bearer of the HOST's project (central and own-project tenant), refuse another project's; Participar name prefilled, trimmed, collapsed, cut | API integration + web unit | `pnpm --filter @rede-social/api exec vitest run tests/integration/join.test.ts`; `pnpm --filter @rede-social/web exec vitest run "app/(auth)/participar/page.test.tsx"` | extend existing | ⬜ pending |
| 14-XX-XX | — | — | GOOG-11 | sign-in-method oracle | The single "já tem conta" state offers the Google button and reveals no sign-in method | web unit | `pnpm --filter @rede-social/web exec vitest run "app/(auth)/cadastro/[slug]/page.test.tsx"` | extend existing | ⬜ pending |
| 14-XX-XX | — | — | GOOG-12 | token in URL, ticket replay | Cookies HttpOnly, no token in any URL except the one-shot ticket, ticket dead after success, replay without the cookie refused | API integration + e2e | `pnpm --filter @rede-social/api exec vitest run tests/integration/google.test.ts`; `pnpm e2e -- google.spec.ts` | ❌ W0 | ⬜ pending |
| 14-XX-XX | — | — | GOOG-13 | regression | E-mail and password sign-up, sign-in, recovery and confirmation unchanged | existing suites | `pnpm test:integration` (`signup.test.ts`, `auth-middleware.test.ts`, `gotrue-signup-disabled.test.ts`); `e2e/login.spec.ts`, `e2e/signup.spec.ts` | ✅ | ⬜ pending |
| 14-XX-XX | — | — | GOOG-14 | cross-tenant leak | `TENANT_HOST_MISMATCH` for a Google session of another tenant; new routes in the API isolation inventory and the web route-handler inventory, each with a cross-tenant case | unit gates + integration | `pnpm --filter @rede-social/api exec vitest run tests/unit/isolation-inventory.test.ts`; `pnpm --filter @rede-social/web exec vitest run lib/route-handlers.inventory.test.ts` | add entries | ⬜ pending |
| 14-XX-XX | — | — | GOOG-15 | stub in production | Whole chain runs against the stub OIDC provider; the stub is refused outside non-production and guarded in `scripts/check-workflows.sh` | e2e + core unit + script | `pnpm e2e -- google.spec.ts`; `bash scripts/check-workflows.sh` | ❌ W0 | ⬜ pending |
| 14-XX-XX | — | — | GOOG-16 | half-configured secrets | `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI` are an all-or-none set; secret only in Secret Manager; `.env.example` and workflows updated | core unit | `pnpm --filter @rede-social/core exec vitest run tests/env.test.ts` | extend existing | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/core/tests/google-ticket.test.ts` and `packages/core/tests/google-oidc.test.ts` — GOOG-02, 03, 04 (stub keys, no network)
- [ ] `apps/api/tests/integration/google.test.ts` — GOOG-05..08, 12 (plus a fixtures helper: an unconfirmed squatter made through `signupMember`, an invitee, and the temporary active `access_grants` row the local access hook needs for the stub e-mail)
- [ ] `apps/web/e2e/google.spec.ts` and the in-process stub OIDC server started by the Playwright `webServer` list; `GOOGLE_OIDC_STUB_URL` plus the `GOOGLE_*` trio exported to the API and web servers — GOOG-15
- [ ] `apps/web/app/auth/google/*.test.ts` and `apps/web/lib/google-bind.test.ts` — GOOG-09
- [ ] `packages/ui/tests/tokens.test.ts` assertions for the Google token group (UI-SPEC)
- [ ] `apps/web/e2e/affected-map.json` entries for the new files

No pgTAP file unless a migration is added.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| The real Google round trip on a real tenant host with a real Google account (new person, then the same person again, then an existing password account with the same e-mail) | GOOG-17 | Google cannot be driven by Playwright or CI (D-1066); needs Igor's Google app | After Igor's one-time Google steps in `14-RESEARCH.md`, open a real tenant host, tap "Criar conta com Google" and "Entrar com Google", confirm Participar shows the Google name and the member lands in the app |
| The installed home-screen app on an iPhone keeps the session after the Google round trip | GOOG-17 | Needs a real device (assumption A1) | Install the tenant PWA, sign in with Google, close and reopen; record pass or fail |
| Hosted GoTrue behaves like the local v2.197.0 for `createUser(email_confirm)`, `generateLink(magiclink)` and `verifyOtp` with signup disabled | GOOG-17 | Needs a hosted project (assumption A3) | Run the same four admin calls once on a hosted project before the UAT and record the result |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
