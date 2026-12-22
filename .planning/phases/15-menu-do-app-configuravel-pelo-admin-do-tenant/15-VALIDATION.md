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

> Per-phase validation contract for feedback sampling during execution. Seeded from `15-RESEARCH.md` § Validation Architecture. The task ids are filled in by the planner (`15-NN-TT` = plan NN, task TT); until then each row is keyed by the requirement it proves.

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
| 15-TBD | TBD | TBD | MENU-01 | T-15 (V5) | `PHONE_TOP_MAX` is 3; `validatePhoneMenu` accepts 0..3 top keys and refuses 4 with `top_too_large`; the bar rule 2..6 is unchanged; no second definition of the limit | contracts unit | `pnpm --filter @rede-social/contracts exec vitest run tests/branding.test.ts` | ✅ edit existing | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-01, MENU-02 | T-15 (V5) | The API accepts 3 and refuses 4 on `PUT /v1/admin/branding/phone-menu`; a menu saved with two stays stored untouched | API integration | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/admin-branding.test.ts` | ✅ edit existing | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-02, MENU-15 | — | A saved menu with three top items round-trips through the bootstrap to every role | API integration | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/bootstrap.test.ts` | ✅ add a case | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-03, MENU-06, MENU-13 | — | "n de 3", "Topo" disabled at three, an unnamed key never counted so the first Save never fails; compact preview at 3 and byte-for-byte today's at 2; note, dashed ring, accessible name and row note only when the helper says an icon leaves | web component | `pnpm --filter @rede-social/web exec vitest run components/admin/PhoneMenuEditor.test.tsx` | ✅ rewrite pinned cases, add | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-04 | T-15 (V4) | The row is drawn without `md:hidden`; the `tenant.manage` gate is kept; absent on the platform host | web page test (static markup) | `pnpm --filter @rede-social/web exec vitest run "app/(app)/configuracoes/page.menu-row.test.tsx"` | ❌ W0 | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-05 | T-15 (V4) | The screen has no desktop guard; its intro and footer lines are unchanged | web page + catalog test | `pnpm --filter @rede-social/web exec vitest run "app/(app)/configuracoes/menu/page.test.tsx" i18n/menu-messages.test.ts` | ✅ extend / ❌ W0 | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-07, MENU-08, MENU-09 | — | The helper caps the cluster at five (search pill not an icon), names the icon hidden below 360 px, lists the overflow, never removes a counter, leaves `phoneChrome` unchanged | core unit | `pnpm --filter @rede-social/core exec vitest run tests/phone-top-row.test.ts tests/nav.test.ts` | ❌ W0 (`phone-top-row.test.ts`) | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-08, MENU-10 | — | The narrow-hidden link's merged class has `hidden` and no bare `inline-flex`; dense classes chosen by the full cluster length; new ladder constants and the five-icon table | core component | `pnpm --filter @rede-social/core exec vitest run tests/app-shell.test.tsx` | ✅ add / rewrite ladder | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-09, MENU-12 | — | A sixth unnamed slot is not in the cluster, is in the overflow and stays in the area menu; the sandwich lists every top item | core unit + component | `pnpm --filter @rede-social/core exec vitest run tests/phone-top-row.test.ts tests/area-menu.test.tsx` | ❌ W0 / ✅ add | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-11 | T-15 (V4) | The shortcuts group comes first, narrow rows `min-[360px]:hidden`, the group hidden when all rows are narrow-only and not drawn when empty, the row closes the sheet and goes to the item's address; rows derive from the role-aware shell nav, destinations keep their own guards | web component + page + lib unit | `pnpm --filter @rede-social/web exec vitest run components/profile/ProfileMenu.test.tsx "app/(app)/perfil/page.test.tsx"` plus the new shortcut-builder test under `apps/web/lib/` | ✅ add / ❌ W0 (builder test) | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-14 | — | The new strings exist exactly, the replaced `admin.menu.unnamedNote` reads the new sentence, and no `.tsx` carries a pt-BR literal | catalog test + guard | `pnpm --filter @rede-social/web exec vitest run i18n/menu-messages.test.ts` and `bash scripts/check-ui-literals.sh` | ❌ W0 / ✅ script | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-05, MENU-08, MENU-11, MENU-15 | — | The row and screen open on a computer; the third icon is hidden at 320 and 359 px and shown at 360 px; the profile row is visible at 359 px and the group hidden at 360 px; a member sees the three extras | e2e (desktop-chromium, mobile-chromium), written and listed not run | `pnpm --filter @rede-social/web exec playwright test --list` (cases inside `apps/web/e2e/shell.spec.ts`) | ❌ W0 (written, run by the owner) | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-16 | — | The DEPLOY release-order note (API and worker first, then web) exists | doc check | `grep -n "phone menu" docs/DEPLOY.md` | doc task | ⬜ pending |
| 15-TBD | TBD | TBD | MENU-17 | — | Whole-repo gates are green | all | `pnpm turbo typecheck test && pnpm lint && pnpm boundaries` | ✅ | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/core/tests/phone-top-row.test.ts` — stubs for MENU-07, MENU-08, MENU-09
- [ ] `apps/web/app/(app)/configuracoes/page.menu-row.test.tsx` — MENU-04 (model: `page.blocked-row.test.tsx`)
- [ ] `apps/web/i18n/menu-messages.test.ts` — MENU-14 (model: `google-messages.test.ts`)
- [ ] a shortcut-builder unit test under `apps/web/lib/` — MENU-11
- [ ] e2e cases inside `apps/web/e2e/shell.spec.ts` (no new spec file, so `e2e/affected-map.json` needs only the new lib file glob added to the `phone-menu` entry)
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
