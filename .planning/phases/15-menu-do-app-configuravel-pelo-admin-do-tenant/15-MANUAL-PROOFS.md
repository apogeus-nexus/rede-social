---
phase: "15"
status: pending
---

# Phase 15 manual proofs (P1 to P12)

This file is the ledger of what only the owner can judge or run: the decisions he has not approved (A1, A2, A3 and the
four UI-SPEC decisions), the preview and the bar at the real widths, the member's phone on a hosted tenant, the four
`(Phase 15)` rows of `apps/web/e2e/shell.spec.ts` on his own machine, and the release steps in the DEPLOY order with the
first-day checks. Everything an agent could build is built and proved on the local stack (plans 01 to 05); what is left
here cannot be faked, so nothing in this file is ever recorded as done by an agent.

**The rule.** Every row ships `pending`. A row becomes `passed` only when the owner pastes the evidence of its steps and the
date, in the row, himself. An agent never edits a Status line and never writes evidence it did not see. A phase whose
ledger has a `pending` row closes `human_needed`, never green. A phone cannot reach `*.localhost`, so a row that needs a
phone needs a homolog or production host.

**The evidence rule.** Paste shapes, counts, widths and the words the screens show. **Never** a key, a token, a project
reference, the e-mail address of a person or a screenshot that shows a person's name or photo. Name tenants "tenant 1" and
"tenant 2".

**The procedures** are in `docs/DEPLOY.md`, "Phase 15 release (phone menu)". The release is yours: nothing was pushed,
deployed or applied to a hosted project.

## P1 (A1: the third non-counter icon leaves, whatever its origin)

**Status:** pending

Steps: on a tenant whose phone menu was saved before the lupa (two top items, no lupa), open the app on a phone 359 px wide.
Confirm the unnamed slot (the lupa) is the one that leaves the bar and that it sits in the profile menu's first group,
"Atalhos do topo".

**Evidence:**

## P2 (A2: no preview chip for a sixth key)

**Status:** pending

Steps: in "Menu do app", put three extras and leave one key unnamed. Confirm the preview draws no chip for the key the bar
cannot draw, and that its row under "Itens do menu" still says it is unnamed.

**Evidence:**

## P3 (A3: the profile menu's "Atalhos do topo" group is phone-only)

**Status:** pending

Steps: on a computer window, open the profile menu on `/perfil` with three extras saved and confirm no "Atalhos do topo"
group is drawn.

**Evidence:**

## P4 (UI-SPEC decision 1: the 360 px rule)

**Status:** pending

Steps: at 320 px, with three extras, confirm the logo reads with four icons; confirm you accept three extras from 360 px up
and the third one leaving below it.

**Evidence:**

## P5 (UI-SPEC decision 2: the profile menu as the door)

**Status:** pending

Steps: at 359 px, from any screen, reach the extra that left the bar in three taps (the avatar, "Abrir menu do perfil", the
row in "Atalhos do topo"). Confirm it is acceptable as the door.

**Evidence:**

## P6 (UI-SPEC decision 3: the ladder eased at 376 and 396 px)

**Status:** pending

Steps: at 376 and 396 px with three extras, confirm the home link reads and the icons sit as you want them.

**Evidence:**

## P7 (UI-SPEC decision 4: the same single column on a computer)

**Status:** pending

Steps: as an administrator on a computer, open Configurações, then "Menu do app". Confirm the single column (680 px at
most, the 340 px phone, the item list) is what you want on a computer, with no second screen.

**Evidence:**

## P8 (E2 overflow backstop: the editor's preview at 320 px)

**Status:** pending

Steps: at 320 px with three extras, confirm the preview stays inside its frame, the handles can be dragged, and the arrow
keys move an item.

**Evidence:**

## P9 (E3 populated backstop: five icons at 360 to 412 px)

**Status:** pending

Steps: with five icons and a wide wordmark, at 360, 375, 390, 396 and 412 px, confirm nothing is clipped and the home link
is at least 52 px wide.

**Evidence:**

## P10 (E3 overflow backstop: four icons at 320 and 359 px)

**Status:** pending

Steps: at 320 and 359 px, confirm the third extra is not drawn and not focusable, the home link is 92 px or more, and the
page does not scroll sideways.

**Evidence:**

## P11 (a member's real phone on a hosted tenant)

**Status:** pending

Steps: save three extras on a hosted tenant; on a real phone, as a member, reload and confirm the three extras show in the
order saved, beside Notificações and Mensagens.

**Evidence:**

## P12 (the four specs, and the release in the DEPLOY order)

**Status:** pending

Steps: run the four `(Phase 15)` rows of `apps/web/e2e/shell.spec.ts` on your own machine (they write the local demo
tenant and put its menu back); then follow the release steps of `docs/DEPLOY.md` in order (API and worker, then web) and
do its smoke checks.

**Evidence:**

## What the exit gate measured (plan 05, local stack, 2026-12-22)

Real numbers from the runs of plan 05; no claim beyond what the commands printed.

- **The whole web unit suite** (`TURBO_CACHE=local:r pnpm turbo test --filter=@rede-social/web --concurrency=4`): 586 test
  files passed, 13385 tests passed, none failed (no rerun of `BannerForm` was needed).
- **The new test file** `page.menu-row.test.tsx`: 10 tests, red on the unmodified page for the `md:hidden` class (1 failed, 9
  passed), green after the class went.
- **`bash scripts/check-ui-literals.sh`:** OK. **`pnpm boundaries`:** no issues found in 3084 files. **`pnpm
  guard:lanes`:** OK. **`pnpm lint`:** no error (3 infos in files this phase did not touch).
- **`TURBO_CACHE=local:r pnpm turbo typecheck --filter=@rede-social/web`:** 3 tasks successful, no type error.
- **The e2e listing** (`playwright test shell.spec.ts --list`): 36 tests in 1 file; the four `(Phase 15)` rows are listed
  8 times (once for each of the two projects); the rows were NOT run.
