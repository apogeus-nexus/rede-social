---
phase: quick-261217-nsg
plan: 01
subsystem: ui
tags: [feat, front, shell, em-breve, quick]
status: complete

requires: []
provides:
  - "/ferramentas and /apps coming-soon pages for every tenant role"
  - "Ferramentas tab (rail and phone bar) and the phone apps square (ShellNav.hub)"
  - "SoonBoard, the shared coming-soon presentational component"
affects: [shell, phone-menu, e2e]

tech-stack:
  added: []
  patterns:
    - "Optional ShellNav.hub: a phone-only link beside the bar, never a tab or slot"

key-files:
  created:
    - apps/web/components/soon/SoonBoard.tsx
    - apps/web/components/soon/SoonBoard.test.tsx
    - apps/web/app/(app)/ferramentas/page.tsx
    - apps/web/app/(app)/apps/page.tsx
    - apps/web/app/(app)/apps/page.test.tsx
    - apps/web/messages/pt-BR/tools.json
    - apps/web/messages/pt-BR/apps.json
    - packages/core/tests/bottom-nav-hub.test.tsx
  modified:
    - apps/web/lib/shell-tabs.ts
    - packages/core/ui/nav.ts
    - packages/core/ui/BottomNav.tsx
    - packages/core/ui/AppShell.tsx
    - apps/web/components/admin/PhoneMenuEditor.tsx
    - apps/web/messages/pt-BR/admin.json
    - scripts/check-static-routes.sh
    - apps/web/e2e/shell.spec.ts
    - apps/web/e2e/phase2-smoke.spec.ts
    - apps/web/e2e/phase4-smoke.spec.ts
    - apps/web/e2e/phase5-smoke.spec.ts
    - apps/web/e2e/phase6-smoke.spec.ts

key-decisions:
  - "The six-item limit of a saved phone menu is unchanged; the editor says how many items to take out"
  - "The over-limit sentence follows the draft, so it leaves as soon as the bar is back to six"

requirements-completed: []

actuals:
  tokens: 16629
  tasks: 3
  commits: 3
plan_head_before: 6737f8313901e33839234738aed93d8275cf29e7

duration: 8min
completed: 2026-12-17
---

# Quick 261217-nsg: Ferramentas and Apps as "Em breve" Summary

**Two "Em breve" pages (/ferramentas and /apps) sharing one board, a Ferramentas tab, and an apps square beside the phone bar. Front-end only, nothing pushed.**

## Accomplishments

- `/ferramentas`: large "Em breve" badge in the tenant's brand colour, hero and three generic cards. Not found on the platform host.
- `/apps`: preview cards in the order Eventos, Loja, Descobrir, Cursos, Desafios. Eventos, Loja and Cursos appear only while the module is enabled with a nav entry. No card is a link.
- Ferramentas tab after Comunidades, else after Início, for every tenant caller.
- Apps square beside the phone bar; it leaves when the bar folds, is absent from the desktop rail and from the platform shell.
- "Menu do app" says when the bar holds more than six items and how many to take out.

## Task Commits

1. **Ferramentas page, board, strings and tab** - `4a4a8ab8`
2. **Apps page and apps square** - `20a614f9`
3. **Six-item limit, route gate, e2e expectations** - `84faf0c9`

## Things the owner should know

- **Seven tabs in a school with every module.** To save a custom "Menu do app", one item has to come out (the contract takes six). The never-saved default menu draws all seven. A school with an already saved menu gets Ferramentas appended at the end of its bar, so a saved six becomes seven on screen.
- **Tab widths (computed from the classes, not measured in a browser):** about 32px per tab at 320px (apps square 48px) and about 39px at 375px (square 56px). The icon is 23px.

## Gates

All exit 0:

| Gate | Result |
|------|--------|
| Editor, menu page and i18n vitest | 2285 tests |
| `turbo typecheck test` | 41/41 tasks, no vitest "Errors" line |
| `pnpm lint` | ok |
| `pnpm boundaries` | ok |
| `scripts/check-ui-literals.sh` | ok |
| `pnpm guard:lanes` | ok |
| web `build` | ok, /apps and /ferramentas dynamic |
| `pnpm check:static-routes` | 0 offenders |

The build log prints "Dynamic server usage" messages for `/eventos/check-in`, `/eventos/fotos`, `/eventos/meus` and `/loja`. These routes were not touched and the build exits 0; no baseline build was run to compare.

## Not verified

- Playwright: the five specs were updated and type-checked, not run (no browser install). The phone expectations now include the Loja tab, which the old lists omitted; that correction comes from reading the code and is not confirmed by a run.
- Human check pending: 320px and 375px, light and dark, school tenant with seven tabs plus the square (no clipped icon, square fully visible, bar folding on Comunidades, "Em breve" legible on both pages).
- Recorded as one `unrun-verify` entry in `.planning/WINDOWS.md` (modified, not committed).

## Deviations from Plan

None in behaviour. Small notes:

- The `BottomNav` comment about tab widths was updated from six tabs to seven plus the square.
- One `.planning/WINDOWS.md` entry was appended for the unrun verification (executor protocol, not in the plan).
- STATE.md and ROADMAP.md were not touched (orchestrator's).

## Self-Check: PASSED

The eight created files exist and the three commits are in the log.
