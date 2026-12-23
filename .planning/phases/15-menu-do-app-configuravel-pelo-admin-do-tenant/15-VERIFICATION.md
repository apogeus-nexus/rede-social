---
phase: 15-menu-do-app-configuravel-pelo-admin-do-tenant
verified: 2026-12-22T22:30:00Z
status: human_needed
score: 17/17 requirements verified in code and tests; 0 gaps; 12 owner proofs pending
covered_files:
  - .planning/REQUIREMENTS.md
  - .planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-01-PLAN.md
  - .planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-01-SUMMARY.md
  - .planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-02-PLAN.md
  - .planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-02-SUMMARY.md
  - .planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-03-PLAN.md
  - .planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-03-SUMMARY.md
  - .planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-04-PLAN.md
  - .planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-04-SUMMARY.md
  - .planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-05-PLAN.md
  - .planning/phases/15-menu-do-app-configuravel-pelo-admin-do-tenant/15-05-SUMMARY.md
  - apps/api/tests/integration/admin-branding.test.ts
  - apps/api/tests/integration/bootstrap.test.ts
  - apps/web/app/(app)/configuracoes/menu/page.test.tsx
  - apps/web/app/(app)/configuracoes/menu/page.tsx
  - apps/web/app/(app)/configuracoes/page.menu-row.test.tsx
  - apps/web/app/(app)/configuracoes/page.tsx
  - apps/web/app/(app)/perfil/page.test.tsx
  - apps/web/app/(app)/perfil/page.tsx
  - apps/web/components/admin/PhoneMenuEditor.test.tsx
  - apps/web/components/admin/PhoneMenuEditor.tsx
  - apps/web/components/profile/ProfileMenu.test.tsx
  - apps/web/components/profile/ProfileMenu.tsx
  - apps/web/e2e/affected-map.json
  - apps/web/e2e/branding-admin.ts
  - apps/web/e2e/shell.spec.ts
  - apps/web/i18n/menu-messages.test.ts
  - apps/web/lib/phone-nav-layout.ts
  - apps/web/lib/phone-shortcuts.test.ts
  - apps/web/lib/phone-shortcuts.ts
  - apps/web/messages/pt-BR/admin.json
  - apps/web/messages/pt-BR/profile.json
  - docs/DEPLOY.md
  - docs/pendencias-backend.md
  - packages/contracts/src/branding.ts
  - packages/contracts/tests/branding.test.ts
  - packages/core/tests/app-shell.test.tsx
  - packages/core/tests/area-menu.test.tsx
  - packages/core/tests/phone-top-row.test.ts
  - packages/core/ui/TopBar.tsx
  - packages/core/ui/index.ts
  - packages/core/ui/nav.ts
covered_digest: "v1:sha256:83400803b5a74909c10fd5b913de7489da8c2f2fdd0503102c7976ee097206a0"
behavior_unverified: 0
overrides_applied: 0
re_verification: false
gaps: []
deferred: []
warnings:
  - id: WR-01
    file: docs/DEPLOY.md
    note: "Smoke check 2 of the Phase 15 release (line ~7706) says the editor reads '0 de 3' on a tenant with no saved menu. The page fills the top with the shell's default non-counter top slots (the lupa, plus Explorar while social is on), so a correct build reads '1 de 3' or '2 de 3'. Confirmed by reading the DEPLOY text at 6524 and the page code. Docs defect that would fail the owner's smoke check on a correct release; not a must-have truth."
  - id: WR-02
    file: apps/web/lib/phone-shortcuts.ts
    note: "phoneShellNav hand-mirrors the layout's wrapper chain. I checked the wrappers the layout adds on top (withTabDots, withCollapsingTabs, withAreas, withRailMainSlots, withPhoneLayout, withConversationsDestination): none changes which items sit at the top or their order, so today bar, sheet and editor agree. No test pins the equality, so a future wrapper could split them silently. Advisory."
  - id: WR-03
    file: apps/web/e2e/shell.spec.ts
    note: "The 359 vs 360 px 'Atalhos do topo' row implicitly needs the demo tenant to have social off. Spec is never run by an agent; it is the owner's row P12."
human_verification:
  - id: P1
    test: "On a tenant whose phone menu was saved before the lupa (two top items, no lupa), open the app on a phone 359 px wide. Confirm the unnamed slot (the lupa) is the one that leaves the bar and that it sits in the profile menu's first group, 'Atalhos do topo'."
    expected: "The third non-counter icon leaves below 360 px whatever its origin (assumption A1)."
    why_human: "Viewport behaviour; Vitest loads no Tailwind CSS, and a phone cannot reach *.localhost."
  - id: P2
    test: "In 'Menu do app' put three extras and leave one key unnamed."
    expected: "The preview draws no chip for the key the bar cannot draw, and its row under 'Itens do menu' still says it is unnamed (assumption A2)."
    why_human: "Owner has not approved A2; rendering at real width."
  - id: P3
    test: "On a computer window, open the profile menu on /perfil with three extras saved."
    expected: "No 'Atalhos do topo' group is drawn (assumption A3)."
    why_human: "Needs Tailwind's md breakpoint in a real browser (md:hidden)."
  - id: P4
    test: "At 320 px with three extras, confirm the logo reads with four icons; confirm three extras from 360 px up and the third leaving below it is acceptable (UI-SPEC decision 1)."
    expected: "Owner accepts the 360 px rule."
    why_human: "Owner decision plus real geometry."
  - id: P5
    test: "At 359 px, reach the extra that left the bar in three taps (avatar, 'Abrir menu do perfil', the row in 'Atalhos do topo')."
    expected: "Owner accepts the profile menu as the door (UI-SPEC decision 2)."
    why_human: "Owner decision."
  - id: P6
    test: "At 376 and 396 px with three extras, confirm the home link reads and the icons sit as wanted (UI-SPEC decision 3, the eased ladder)."
    expected: "Home link 68 / 68 px or more, icons spaced as the owner wants."
    why_human: "Real widths; the numbers are in a comment table, not measurable in jsdom."
  - id: P7
    test: "As an administrator on a computer, open Configuracoes, then 'Menu do app'."
    expected: "The single column (680 px at most, the 340 px phone, the item list) is what the owner wants on a computer (UI-SPEC decision 4)."
    why_human: "Owner decision; layout at desktop width."
  - id: P8
    test: "At 320 px with three extras, open the editor."
    expected: "The preview stays inside its frame, handles drag, arrow keys move an item."
    why_human: "Overflow at 320 px cannot be proven without CSS."
  - id: P9
    test: "With five icons and a wide wordmark, at 360, 375, 390, 396 and 412 px."
    expected: "Nothing clipped; home link at least 52 px wide."
    why_human: "Real-width geometry backstop."
  - id: P10
    test: "At 320 and 359 px with five icons."
    expected: "The third extra is not drawn and not focusable, home link 92 px or more, no sideways scroll."
    why_human: "Computed layout at real width; the hidden class itself is unit-tested."
  - id: P11
    test: "Save three extras on a hosted tenant; on a real phone, as a member, reload."
    expected: "The three extras show in the order saved, beside Notificacoes and Mensagens."
    why_human: "A phone cannot reach *.localhost; needs a homolog or production host."
  - id: P12
    test: "Run the four '(Phase 15)' rows of apps/web/e2e/shell.spec.ts on the owner's machine (they write the local demo tenant and restore its menu), then follow the release steps of docs/DEPLOY.md in order (API and worker, then web) and do its smoke checks (note WR-01: check 2 reads N de 3, not necessarily 0 de 3)."
    expected: "Four specs pass; release done; smoke checks pass."
    why_human: "Specs were deliberately never run by an agent; the release is the owner's."
---

# Phase 15: Menu do app configuravel pelo admin do tenant - Verification Report

**Phase Goal:** The tenant's admin has a screen to choose which items appear in the app's bottom menu (at most 6) and in the top menu (at most 3), and the tenant's members then see the menus the admin chose.
**Verified:** 2026-12-22
**Status:** human_needed
**Re-verification:** No, initial verification.

## Verdict

The code achieves the goal as far as an agent can prove it. Nothing is missing, stubbed or unwired. The phase is not `passed`
because 12 rows of the owner's ledger (`15-MANUAL-PROOFS.md`, P1..P12) are pending and they cover things that Vitest cannot see
(viewport behaviour at 320 to 412 px, three owner-to-confirm assumptions, four UI-SPEC decisions, a real member's phone, the
specs and the release). By the project's own rule, a phase whose ledger has a pending row closes `human_needed`, never green.

The goal has one clause that is easy to over-read: "a screen to choose". The screen already existed (Phase 12.3, D-1082); this
phase adjusted it (limit 2 to 3, row on a computer, narrow-phone handling). I confirmed the screen, its API route and the
bootstrap delivery are present and unchanged in shape, so the goal holds.

## Observable Truths (roadmap goal and requirement contract)

| # | Truth | Status | Evidence (read in the code, not from SUMMARY) |
|---|-------|--------|-----------------------------------------------|
| 1 | Bottom menu max 6 (the bar rule 2 to 6) | VERIFIED | `PHONE_BAR_MIN=2`, `PHONE_BAR_MAX=6` unchanged in `packages/contracts/src/branding.ts:204-206`; `validatePhoneMenu` still checks them (branding.test.ts boundaries 1/2/6/7 pass, 71 tests green). |
| 2 | Top menu max 3 admin-chosen items, counted apart from the two counters | VERIFIED | `PHONE_TOP_MAX = 3` at `branding.ts:211`; `validatePhoneMenu` line 262 `menu.top.length > PHONE_TOP_MAX` returns `top_too_large`. Only definition (grep): no second hard-coded 2 or 3 in API, editor, TopBar or area menu. `git diff --stat` shows no `apps/api` source, no migration, no schema change. |
| 3 | The admin has a screen and can save the choice | VERIFIED | `/configuracoes/menu/page.tsx` renders `PhoneMenuEditor`; `savePhoneMenuAction`/`clearPhoneMenuAction` exist; PUT/DELETE route unchanged from 12.3-16; `admin-branding.test.ts` pins accept 0..3, refuse 4 (run per file by the plan 01 executor against the local stack, not re-run by me). |
| 4 | Members of every role see the menu the admin chose on next load | VERIFIED | `bootstrap.test.ts` (+75 lines) pins a three-extras menu returned verbatim for member, support and admin, absent from the public by-host answer. TopBar reads `phoneChrome(tabs, slots, layout).top` and BottomNav `phoneChrome(...).bar`; layout passes `savedPhoneLayout(branding)` via `withPhoneLayout`. Wiring read in `apps/web/app/(app)/layout.tsx:157-188`. Real-phone proof is P11. |
| 5 | Open questions of the roadmap (offered items, default, order, module off, role cannot reach) | VERIFIED | Decided in CONTEXT D-1082..D-1087 and carried: items come from the role-aware shell nav (`shellTabs`), so module-off and role-unreachable items never appear; unnamed slots are kept and handled by `phoneTopRow`; order is the admin's by drag. No leak: shortcut rows copy only `key/href/icon/label` from the caller's own nav. |

## Requirements coverage (every ID accounted for)

All 17 IDs appear in plan frontmatter (01: MENU-01,02,15; 02: 07,08,09,10,12; 03: 09,11,14; 04: 03,06,13,14; 05: 04,05,15,16,17) and in the REQUIREMENTS.md traceability table (all `Complete`). No orphans.

| ID | Status | Evidence |
|----|--------|----------|
| MENU-01 | SATISFIED | Constant 3 in one place; refusal of 4; bar rule intact; `contracts` test file green (71). |
| MENU-02 | SATISFIED | No migration/schema/route/API source in the diff; bootstrap integration test for three extras. |
| MENU-03 | SATISFIED | `PhoneMenuEditor.tsx:174` `top.length >= PHONE_TOP_MAX` returns `topFull` with `max`; `topCount` line 414; unnamed keys are in none of the lists; editor tests green. |
| MENU-04 | SATISFIED | `configuracoes/page.tsx` row `data-settings-row="menu"` no longer carries `md:hidden`; gate `canManageBrand` kept; `page.menu-row.test.tsx` (10 tests) green. |
| MENU-05 | SATISFIED (layout at desktop width is P7) | Same page and column; row opens it at every width; menu page tests green. |
| MENU-06 | SATISFIED | `compact = top.length >= PHONE_TOP_MAX` swaps `size-9`/`gap-1.5` for `size-8`/`gap-1`; markup unchanged below three (editor tests). |
| MENU-07 | SATISFIED | `phoneTopRow` in `packages/core/ui/nav.ts:~470`; read by TopBar, `phoneShortcuts` (profile menu) and the editor; `phoneChrome` untouched (diff shows only an addition after it). 133 core tests green. |
| MENU-08 | SATISFIED in code; viewport is P10 | `NARROW_HIDDEN_CLASSES = 'hidden min-[360px]:inline-flex'` applied through `cn()` after the base classes only to `narrowHidden` (the third non-counter of exactly five); counters never hidden; dense class still from the full cluster length. |
| MENU-09 | SATISFIED | Cluster capped at `PHONE_TOP_CLUSTER_MAX = 5`; overflow = last non-counter, so unnamed slots leave first; overflow is listed by `phoneShortcuts` and not drawn in the preview (`overflowKeys`). |
| MENU-10 | SATISFIED in code; real widths are P6, P9 | `CLUSTER_CLASSES_DENSE = 'gap-0 min-[360px]:gap-1 min-[396px]:gap-2'`; geometry comment rewritten with the new table (52/67/82/68/84). |
| MENU-11 | SATISFIED | `ProfileMenu` renders a first `shortcuts` section before `groups`, `md:hidden`, `min-[360px]:hidden` on narrow-only rows and on the group when all are narrow-only; row is a `Link` that closes the sheet; rows computed on the server in `perfil/page.tsx` via `phoneShortcuts(phoneShellNav(...), savedPhoneLayout(...))`, passed as `shortcuts` prop. Tests green. |
| MENU-12 | SATISFIED | `AreaMenu` takes `slots.filter(key !== area.key)`; it does not call `phoneTopRow`; `area-menu.test.tsx` has a dedicated Phase 15 describe. |
| MENU-13 | SATISFIED | `narrowKey` from `topRow.narrowHidden`, only when named; `data-testid="menu-top-narrow"` note, dashed outline, `itemNarrowName` accessible name, `itemNarrow` row note; none when no such item. |
| MENU-14 | SATISFIED | `admin.json` has the five strings and the new `unnamedNote`; `profile.json` has `groups.shortcuts` and `rows.shortcut.hint`; `check-ui-literals.sh` re-run by me: OK; `menu-messages.test.ts` green. |
| MENU-15 | SATISFIED | See truth 4. Desktop rail and header files are not in the diff. |
| MENU-16 | SATISFIED with a docs warning | `docs/DEPLOY.md` "Phase 15 release (phone menu)" at 7650: order API and worker first then web, the web-ahead-of-API window, the rollback note, stale "two" sentences corrected (4389, 6414, 6417, 6516-6521, pendencias-backend). See WR-01 and IN-01 of the review. |
| MENU-17 | SATISFIED as the exit list | See below. |

## MENU-17: do I agree with the plan's reading?

Yes. The requirement text in REQUIREMENTS.md already says what it is: unit, component and catalog tests exist; the e2e rows are
written and only listed; visual backstops and real-device rows are on the owner's ledger with every row pending; lint, web
typecheck and boundaries green. That is an exit list, and an agent cannot honestly tick "the browser rows passed". I checked each
element: tests exist and pass (below); four `(Phase 15)` rows exist in `shell.spec.ts` (lines 848, 953, 1009, 1035) and the
orchestrator's list shows them; `15-MANUAL-PROOFS.md` has P1..P12 all `pending` and no invented evidence; gates were run by the
orchestrator and are green (not re-run here by me, except `check-ui-literals.sh`). The consequence is the correct one: `[x]` on MENU-17
means "the proofs exist", and the phase still closes `human_needed`.

## Behavioural spot-checks I ran (read-only, per file)

| Command | Result |
|---------|--------|
| `vitest run` core: `phone-top-row`, `app-shell`, `area-menu` | 3 files, 133 tests passed |
| `vitest run` contracts: `branding.test.ts` | 71 passed |
| `vitest run` web: `PhoneMenuEditor`, `ProfileMenu`, `phone-shortcuts`, `menu-messages`, `page.menu-row`, `menu/page`, `perfil/page` | 7 files, 135 tests passed |
| `bash scripts/check-ui-literals.sh` | OK |
| `git diff --stat 0104bf1f..HEAD -- apps/api packages/db supabase` | only the two integration test files; no source, no migration |
| grep `PHONE_TOP_MAX` and literal two-checks | one definition, consumers read it; no hard-coded second limit |
| `verification.fingerprint` | written above |

Not re-run: API integration files (need the local Supabase stack, run by the plan 01 executor per the orchestrator), Playwright
rows, `pnpm lint`/`typecheck`/`boundaries` (orchestrator gates, reported green).

## Behaviour-dependent truths

The CSS-only hiding (MENU-08) and the md and 360 px breakpoints (MENU-11, MENU-10) are behaviour that depends on a viewport.
They are verified at class level (the exact classes, their order through `cn`, and the constant tie-test between `PHONE_NARROW_PX`
and the literals), and the rendered result is routed to the owner (P1, P3, P6, P9, P10). They are not state transitions or
cancellation invariants, so I did not mark them PRESENT_BEHAVIOR_UNVERIFIED; `behavior_unverified: 0`. There is no
coincidental-reliance finding.

## Anti-patterns

No TBD/FIXME/XXX in the changed non-doc source files. No stub or placeholder returns on the new code paths. Data flow: the
shortcut rows and the editor's preview read the real shell nav and the saved brand (not hardcoded). Review: 0 critical, 3 warnings
(above), 3 info (stale DEPLOY lines at 6415 and 6582-6583 still say "2 de 2" and quote the old note; `PHONE_NARROW_PX` is not read
at runtime; a new unguarded server computation on /perfil). None blocks a must-have.

## Gaps Summary

None. The warnings are documentation and structural-risk items for the owner or a quick task; the one worth doing before the release is WR-01
(reword smoke check 2 to "N de 3", N being the default top slots or the saved count) and IN-01's two stale lines, because the owner will replay that
checklist by hand.

## Human verification required

P1..P12 in the frontmatter, mirroring `15-MANUAL-PROOFS.md`. Build the UAT file from them.

---

_Verified: 2026-12-22_
_Verifier: Claude (gsd-verifier)_
