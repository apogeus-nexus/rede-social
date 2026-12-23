---
phase: 15-menu-do-app-configuravel-pelo-admin-do-tenant
plan: 03
subsystem: ui
tags: [phone-menu, profile-menu, shortcuts, narrow-phone, D-1085, D-1086, D-1087, UI-D-1093, UI-D-1095]

requires:
  - phase: 15-02
    provides: phoneTopRow, PHONE_NARROW_PX and the top bar that withholds the third icon below 360 px and a sixth at any width
provides:
  - phoneShellNav and phoneShortcuts in apps/web/lib/phone-shortcuts.ts, the rows the top bar withholds, from the same phoneChrome and phoneTopRow the bar reads
  - the optional shortcuts prop of ProfileMenu and its first group "Atalhos do topo" (phone-only)
  - the two catalog strings profile.menu.groups.shortcuts and profile.menu.rows.shortcut.hint
  - /perfil computing the rows on the server from the saved menu
affects: [15-04, 15-05]

plan_head_before: 1ffa4ce261c7cf646b3b140b96f9015e2a56e91d
actuals:
  tokens: 14000
  tasks: 2
  commits: 4

tech-stack:
  added: []
  patterns:
    - "The shortcuts ride in their own optional prop, never in profileMenuGroups (which is catalog-keyed); the label is the shell's already-translated label, the hint the only catalog key"
    - "A row is built by copying exactly key, href, icon, label and a boolean from a shell item, so no badge, dot, search words or stored key can leak into the sheet"

key-files:
  created:
    - apps/web/lib/phone-shortcuts.ts
    - apps/web/lib/phone-shortcuts.test.ts
  modified:
    - apps/web/components/profile/ProfileMenu.tsx
    - apps/web/components/profile/ProfileMenu.test.tsx
    - apps/web/messages/pt-BR/profile.json
    - apps/web/app/(app)/perfil/page.tsx
    - apps/web/app/(app)/perfil/page.test.tsx
    - apps/web/e2e/affected-map.json

key-decisions:
  - "A3 followed: the group carries md:hidden (phone widths only); the one md:hidden token in SHORTCUTS_GROUP is the flip-point; owner to confirm at UAT"
  - "UI-SPEC decision 2 followed: the door for the item that leaves the top is the profile menu; owner to confirm on a 320 px phone"
  - "phoneShellNav mirrors the layout's shellTabs, phone-tab slots and search-entry pipeline only; the layout's other wrappers change no item's place at the top"

patterns-established:
  - "Server computes, client draws: the page hands plain strings and a boolean, the client resolves the icon name with iconFor"

requirements-completed: [MENU-09, MENU-11, MENU-14]

coverage:
  - id: D1
    description: "phoneShortcuts answers one row for the narrow-only third icon and one per overflow icon, in the top list's order, never the search pill or a counter, with exactly key/href/icon/label/narrowOnly; empty for four icons or fewer, only counters, no slot; a forged saved key adds no row; same-label slots stay two rows"
    requirement: MENU-11
    verification:
      - kind: unit
        ref: "apps/web/lib/phone-shortcuts.test.ts (empty, narrow-only whole-object, overflow ordering, search, forged key, same label)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The profile sheet draws the group first, with its heading, the item's label, the hint and the chevron, md:hidden, min-[360px]:hidden on the group only when every row is narrow-only and on the narrow row's li; no group with no shortcut; choosing a row closes the sheet; text rendered literally; label and hint truncate; shortcut-store does not collide with the catalog store row"
    requirement: MENU-09
    verification:
      - kind: unit
        ref: "apps/web/components/profile/ProfileMenu.test.tsx#ProfileMenu: Atalhos do topo (15-03, MENU-11, UI-D-1095)"
        status: pass
    human_judgment: true
    rationale: "Vitest loads no Tailwind CSS, so class tokens prove the rule, not the rendered viewport at 359 and 360 px; plan 05's e2e row and the owner's walk on a 320 px phone are the viewport proof; A3 and the door are the owner's to confirm"
  - id: D3
    description: "/perfil computes the rows on the server from the saved menu (the layout is the saved menu's three lists, null when none) and hands them to ProfileMenu; the three roles' menu rows are unchanged"
    requirement: MENU-11
    verification:
      - kind: unit
        ref: "apps/web/app/(app)/perfil/page.test.tsx#the profile menu's shortcuts (MENU-11)"
        status: pass
    human_judgment: false
  - id: D4
    description: "The two strings are in the catalog with the exact wording and no pt-BR literal enters a .tsx"
    requirement: MENU-14
    verification:
      - kind: unit
        ref: "ProfileMenu.test.tsx#has the two catalog strings, worded exactly"
        status: pass
      - kind: command
        ref: "bash scripts/check-ui-literals.sh"
        status: pass
    human_judgment: false

duration: 6min
completed: 2026-12-23
status: complete
---

# Phase 15 Plan 03: Atalhos do topo in the profile menu Summary

**The icon the phone's top bar withholds (the third below 360 px, a sixth at any width) is now a row in a new first group "Atalhos do topo" of the `/perfil` menu sheet, computed on the server from the saved menu with the same `phoneChrome` and `phoneTopRow` the bar reads, phone-only.**

PLAN_BASE: `1ffa4ce261c7cf646b3b140b96f9015e2a56e91d`

## Performance

- **Duration:** 6 min (approximate; started about 2026-12-23T00:43Z, completed 2026-12-23T00:50Z)
- **Tasks:** 2 (tracer, then wiring)
- **Files:** 8 (2 created, 6 modified)

## Accomplishments
- `phoneShellNav` (the layout's `shellTabs`, phone-tab slots and search-entry pipeline, for the one purpose of knowing which items reach the top) and `phoneShortcuts` (rows in the order of the top list, built by copying only `key`, `href`, `icon`, `label`) plus the `PhoneShortcut` type.
- `ProfileMenu` takes an optional `shortcuts` prop (default none): a first `data-profile-menu-group="shortcuts"` section, rows `data-profile-menu-row="shortcut-<key>"`, three literal class constants (`md:hidden`; `md:hidden min-[360px]:hidden` when every row is narrow-only; `min-[360px]:hidden` on a narrow row). `profile-menu.ts` and its test are untouched.
- `profile.json`: `menu.groups.shortcuts` = "Atalhos do topo", `menu.rows.shortcut.hint` = "Atalho do topo do app".
- `/perfil` reads two more translators and passes `phoneShortcuts(phoneShellNav(bootstrap, ...), savedPhoneLayout(resolveBranding(tenant.branding)))` to the menu; the `phone-menu` group of the affected map lists `apps/web/lib/phone-shortcuts*`.

## Task Commits

1. **Task 1 RED:** `c64415e4` (test) failing tests for the rows, the group and the catalog (typed stub that answers nothing)
2. **Task 1 GREEN:** `438677ba` (feat) helper, group markup and the two strings
3. **Task 2 RED:** `a9af1941` (test) failing page cases
4. **Task 2 GREEN:** `c1ad758b` (feat) page wiring and affected map

No REFACTOR commit. Metadata: the docs commit carrying this SUMMARY, STATE.md, ROADMAP.md and REQUIREMENTS.md.

## TDD Gate Compliance

Each task has a RED commit before its GREEN commit. RED failures were behavior assertions (rows missing, group not drawn, catalog key returned raw, page called the helper 0 times), against a typed stub so the files load. Some RED cases (empty answers, "no group with no shortcut") pass against the stub by design. `check tdd-red-evidence` expects TAP, which Vitest does not emit, so it was not run and no counts were fabricated.

## Decisions Made
- Followed A3 and UI-SPEC decision 2 as the plan states; both stay the owner's to confirm (one `md:hidden` token; the profile menu as the door).
- The sheet test uses `PHONE_NARROW_PX` to build the expected narrow class, so the class literal and the constant cannot drift apart silently.

## Deviations from Plan

None - plan executed exactly as written. (The sheet test renders the catalog `store` row by giving the admin the store permission and module, which the plan left open.)

## Issues Encountered

Whole web suite (`TURBO_CACHE=local:r pnpm turbo test --filter=@rede-social/web --concurrency=4`): 584 files, 13329 tests; 6 failed, all the KNOWN reds in `components/admin/PhoneMenuEditor.test.tsx` ("2 de 2", two top items; plan 15-04 rewrites them). Nothing else failed, including `chat-cases-messages`, `filled-cta`, the catalog tests and `e2e-affected`. Green: `bash scripts/check-ui-literals.sh`, `pnpm boundaries`, `pnpm guard:lanes`, `pnpm lint`, `TURBO_CACHE=local:r pnpm turbo typecheck --filter=@rede-social/web`. `.turbo/cache`, `apps/web/.next/cache` and `apps/web/.next/dev` were removed afterwards.

## Known Stubs
None.

## Threat Flags
None. T-15-09 and T-15-10 (rows only from the viewer's role-aware `shellTabs`; href from the item, never from a key), T-15-11 (exact field copy, whole-object test), T-15-12 (label as React text, markup test), T-15-13 (the page reads only its own host-confirmed bootstrap) are mitigated as planned.

## Next Phase Readiness
- Plan 04 can reuse `phoneShellNav` for the menu page. The viewport proof (359 versus 360 px) is plan 05's e2e row; A3 and the profile menu as the door are the owner's to walk on a 320 px phone. Nothing pushed, nothing deployed.

## Self-Check: PASSED

- Created files exist: `phone-shortcuts.ts`, `phone-shortcuts.test.ts`.
- Commits `c64415e4`, `438677ba`, `a9af1941`, `c1ad758b` on `master`; `git rev-list --count $PLAN_BASE..HEAD` is 4; `git diff --name-only $PLAN_BASE..HEAD` lists only the plan's `files_modified`; `git diff --stat` on `profile-menu.ts`, its test and `packages/core/ui` is empty.
- Acceptance greps: one `export function phoneShortcuts`, one `export function phoneShellNav`, `data-profile-menu-group="shortcuts"` and `shortcut-` in `ProfileMenu.tsx`, the two strings once each in `profile.json`, `phoneShortcuts` import and call plus `shortcuts=` in `perfil/page.tsx`, `phone-shortcuts` in the affected map (valid JSON).
