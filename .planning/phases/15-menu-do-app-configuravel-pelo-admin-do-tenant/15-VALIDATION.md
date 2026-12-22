---
phase: "15"
slug: "menu-do-app-configuravel-pelo-admin-do-tenant"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-12-22"
---

# Phase 15 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution. Seeded from `15-RESEARCH.md` § Validation Architecture. The task ids are filled in by the planner (`15-NN-TT` = plan NN, task TT); the map below carries the real ids (plans 01 to 05, 12 tasks).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 5 (contracts, core, web, api unit + integration), Testing Library + happy-dom per file (`// @vitest-environment happy-dom`), Playwright (web e2e, written and listed, not run by an agent) |
| **Config file** | `packages/contracts/vitest.config.ts`, `packages/core/vitest.config.ts` (include `tests/**/*.test.{ts,tsx}`), `apps/web/vitest.config.ts` (include `**/*.test.{ts,tsx}`, alias `@`), `apps/api/vitest.config.ts`, `apps/web/playwright.config.ts` |
| **Quick run command** | `pnpm --filter @rede-social/contracts exec vitest run tests/branding.test.ts` (contracts); `pnpm --filter @rede-social/core exec vitest run tests/nav.test.ts tests/app-shell.test.tsx tests/area-menu.test.tsx` (core); `pnpm --filter @rede-social/web exec vitest run components/admin/PhoneMenuEditor.test.tsx components/profile/ProfileMenu.test.tsx lib/phone-menu.test.ts lib/profile-menu.test.ts` (web) |
| **Integration, one file** | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/admin-branding.test.ts` (needs the local stack; run pgTAP first; `pnpm test:integration -- <file>` does NOT filter) |
| **Full suite command** | `pnpm turbo typecheck test`, then `pnpm lint` (includes `scripts/check-ui-literals.sh`), then `pnpm boundaries`; the API integration files by name; `pnpm --filter @rede-social/web exec playwright test --list` |
| **Estimated runtime** | ~60 s units per package, ~2 min integration file, ~4-5 min `turbo typecheck test` (builds web); the Playwright run is the owner's ledger row |

---

## Sampling Rate

- **After every task commit:** the touched unit file(s) only (commands above).
- **After every plan wave:** `pnpm --filter @rede-social/contracts exec vitest run`, `pnpm --filter @rede-social/core exec vitest run`, `pnpm --filter @rede-social/web exec vitest run <touched dirs>`, then `pnpm lint`.
- **Before `/gsd-verify-work`:** `pnpm turbo typecheck test` + `pnpm lint` + `pnpm boundaries`; `admin-branding.test.ts` and `bootstrap.test.ts` integration files by name; `playwright test --list` shows the new `shell.spec.ts` cases. The web gate has a known flaky `BannerForm` aria-busy case (12.9): rerun it alone three times before blaming this phase. Check `uptime` before calling a timeout real.
- **Max feedback latency:** 120 seconds for a task-level check.

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 15-01-01 | 01 | 1 | MENU-01, MENU-02 | T-15-01, T-15-02 (V5) | `PHONE_TOP_MAX` is 3 in the one place it lives; `validatePhoneMenu` accepts 0..3 top keys and refuses 4 with `top_too_large`, the bar rule 2..6 is unchanged; the API accepts 3 and refuses 4 on `PUT /v1/admin/branding/phone-menu`, a menu saved with two stays stored untouched, two parallel PUTs leave one valid menu | contracts unit + API integration | `pnpm --filter @rede-social/contracts exec vitest run tests/branding.test.ts` then `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/admin-branding.test.ts` | ✅ edit existing | ⬜ pending |
| 15-01-02 | 01 | 1 | MENU-02, MENU-15 | T-15-03 | A saved menu with three top items round-trips through the bootstrap to member, support and admin, and the public by-host answer carries no `phoneMenu` | API integration | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/bootstrap.test.ts` | ✅ add cases | ⬜ pending |
| 15-02-01 | 02 | 1 | MENU-07, MENU-08, MENU-09 | T-15-05, T-15-06 | The helper caps the cluster at five (the search pill is not an icon), names the third non-counter hidden below 360 px, lists the overflow, never removes a counter and never mutates its input; `phoneChrome` is unchanged; the bar draws the hidden link through `cn()` with `hidden` and no bare `inline-flex` plus `data-shell-narrow-hidden` | core unit + component | `pnpm --filter @rede-social/core exec vitest run tests/phone-top-row.test.ts tests/app-shell.test.tsx tests/nav.test.ts` | ❌ W0 (`phone-top-row.test.ts`) / ✅ add | ⬜ pending |
| 15-02-02 | 02 | 1 | MENU-10, MENU-12 | T-15-07 | The dense ladder is `gap-0`, `min-[360px]:gap-1`, `min-[396px]:gap-2` with the five-icon home-link table exact; the four-or-fewer classes are byte for byte; the area menu lists every top item (six included) at every width | core component | `pnpm --filter @rede-social/core exec vitest run tests/app-shell.test.tsx tests/area-menu.test.tsx` then the whole core suite | ✅ rewrite / add | ⬜ pending |
| 15-03-01 | 03 | 2 | MENU-09, MENU-11, MENU-14 | T-15-09, T-15-10, T-15-11, T-15-12 | `phoneShortcuts` answers the narrow-only row and the overflow rows from the same helper (nothing for four icons or fewer, the search item and counters never a row, no stored-key href, no badge leaked); the sheet draws the group first, narrow rows `min-[360px]:hidden`, the group hidden when all rows are narrow-only, not drawn when empty, a row closes the sheet; the two strings exist | web lib unit + component | `pnpm --filter @rede-social/web exec vitest run lib/phone-shortcuts.test.ts components/profile/ProfileMenu.test.tsx lib/profile-menu.test.ts` | ❌ W0 (`phone-shortcuts.test.ts`) / ✅ add | ⬜ pending |
| 15-03-02 | 03 | 2 | MENU-11 | T-15-13 | `/perfil` computes the shortcuts on the server from the saved layout and hands them to the sheet; the existing role cases are unchanged; the new file is in the affected map | web page test | `pnpm --filter @rede-social/web exec vitest run "app/(app)/perfil/page.test.tsx" scripts/e2e-affected.test.ts` | ✅ add | ⬜ pending |
| 15-04-01 | 04 | 3 | MENU-03, MENU-14 | T-15-15, T-15-18 | "n de 3", "Topo" disabled at three, an unnamed key never counted so the first Save never fails (a legacy menu opens "2 de 3" with Topo enabled), a stored four-key top is stopped by `validatePhoneMenu`, a double Save calls once; the replaced `unnamedNote` and the profile strings read exactly | web component + catalog | `pnpm --filter @rede-social/web exec vitest run components/admin/PhoneMenuEditor.test.tsx i18n/menu-messages.test.ts` | ✅ rewrite pinned cases / ❌ W0 (`menu-messages.test.ts`) | ⬜ pending |
| 15-04-02 | 04 | 3 | MENU-06 | T-15-14, T-15-17 | The menu page marks the search entry (`search: true` on that item only); the preview is compact at three extras and today's markup byte for byte at two or fewer; no unnamed chip for the overflow key | web page + component | `pnpm --filter @rede-social/web exec vitest run components/admin/PhoneMenuEditor.test.tsx "app/(app)/configuracoes/menu/page.test.tsx"` | ✅ add | ⬜ pending |
| 15-04-03 | 04 | 3 | MENU-13, MENU-14 | T-15-16 | The note, the dashed ring, the accessible name and the row note appear only when the helper says a named extra leaves below 360 px, follow the draft's order and render a label literally | web component + catalog | `pnpm --filter @rede-social/web exec vitest run components/admin/PhoneMenuEditor.test.tsx i18n/menu-messages.test.ts` then the whole web suite | ✅ add | ⬜ pending |
| 15-05-01 | 05 | 4 | MENU-04, MENU-05 | T-15-19 | The row is drawn with no width class, the `tenant.manage` gate is kept (absent for member, support, an administrator without it and on the platform host), order Marca then Menu do app then Membros, exact label and address; the screen's intro and footer lines are unchanged | web page test (static markup) | `pnpm --filter @rede-social/web exec vitest run "app/(app)/configuracoes/page.menu-row.test.tsx"` | ❌ W0 | ⬜ pending |
| 15-05-02 | 05 | 4 | MENU-05, MENU-08, MENU-11, MENU-15 | T-15-21 | The row and screen open on a computer; the third icon is hidden at 320 and 359 px and shown at 360 px with the exact gaps and home-link floors; the profile row is visible at 359 px and the group hidden at 360 px; a member sees the three extras; the editor's preview stays inside the frame at 320 px | e2e (desktop-chromium, mobile-chromium), written and listed, not run | `pnpm --filter @rede-social/web exec playwright test shell.spec.ts --list` (four cases titled "(Phase 15)") | ❌ W0 (written, run by the owner) | ⬜ pending |
| 15-05-03 | 05 | 4 | MENU-16, MENU-17 | T-15-22, T-15-23 | The DEPLOY release-order section (API and worker first, web second, the windows, the rollbacks, the smoke checks) exists, the stale limit sentences are annotated, the ledger ships with every row pending, and the whole-repo gates are green | doc check + all | `grep -c "Phase 15 release (phone menu)" docs/DEPLOY.md`, then the whole web suite, `bash scripts/check-ui-literals.sh`, `pnpm boundaries`, `pnpm lint`, `TURBO_CACHE=local:r pnpm turbo typecheck --filter=@rede-social/web --concurrency=4` | doc task / ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/core/tests/phone-top-row.test.ts` — stubs for MENU-07, MENU-08, MENU-09
- [ ] `apps/web/app/(app)/configuracoes/page.menu-row.test.tsx` — MENU-04 (model: `page.blocked-row.test.tsx`)
- [ ] `apps/web/i18n/menu-messages.test.ts` — MENU-14 (model: `google-messages.test.ts`)
- [ ] `apps/web/lib/phone-shortcuts.test.ts` — MENU-11 (the shortcut builder's unit test, task 15-03-01)
- [ ] four e2e cases titled "(Phase 15)" inside `apps/web/e2e/shell.spec.ts` (task 15-05-02; no new spec file, so `e2e/affected-map.json` needs only the new lib file glob `apps/web/lib/phone-shortcuts*` added to the `phone-menu` entry, task 15-03-02)
- [ ] `.planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-MANUAL-PROOFS.md` — the owner's ledger of 12 pending rows (task 15-05-03)
- [ ] no framework install needed

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Preview phone with three extras on a 320 px device: nothing leaves the frame, handles stay draggable and keyboard movable (UI-SPEC E2 overflow backstop) | MENU-06 | A viewport and drag check; vitest cannot see media queries | Open `/configuracoes/menu` at 320 px, put three items at the top, drag and arrow-key each icon |
| Five icons and a wide wordmark at 360, 375, 390, 396 and 412 px: no icon clipped, home link at least 52 px, pill at least 72 px (UI-SPEC E3 populated backstop) | MENU-08, MENU-10 | Real layout widths | Load the app as a member at each width with a saved three-extras menu |
| Four visible icons at 320 and 359 px, the third extra not drawn and not focusable, home link 92 px or more, no horizontal scroll (UI-SPEC E3 overflow backstop) | MENU-08 | Real layout widths and focus order | Load at 320 and 359 px, press Tab through the top bar, open Perfil › Menu and find "Atalhos do topo" |
| Real-device pass of the member's phone and of an admin on a computer | MENU-05, MENU-15 | Phones cannot reach `*.localhost`; the owner's ledger row | The owner's UAT after the release |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 120s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
