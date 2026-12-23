---
phase: 15-menu-do-app-configuravel-pelo-admin-do-tenant
plan: 04
subsystem: ui
tags: [phone-menu, editor, preview, narrow-phone, D-1082, D-1083, D-1086, D-1087, UI-D-1090, UI-D-1091, UI-D-1093, UI-D-1097, UI-D-1098, UI-D-1099]

requires:
  - phase: 15-01
    provides: PHONE_TOP_MAX = 3, the one source of the editor's limit
  - phase: 15-02
    provides: phoneTopRow, the helper the preview now reads
  - phase: 15-03
    provides: phoneShellNav, the nav that carries the search entry
provides:
  - the editor counting "{n} de 3 itens extras" with the existing refusal, and no pinned test left that says two
  - a compact preview at three extras (32 px items, gap-1) that is today's markup at two or fewer
  - the preview drawn from phoneTopRow: no chip for the key the bar overflows (A2)
  - the menu page building its nav with phoneShellNav and flagging the search entry (search: true, on that item only)
  - the note under the count, the dashed ring, the own accessible name and the row note for the named extra that leaves below 360 px
  - admin.menu.unnamedNote corrected, admin.menu.topNarrow / itemNarrow / itemNarrowName added, and apps/web/i18n/menu-messages.test.ts pinning them with the two profile strings
affects: [15-05]

plan_head_before: 01cd66ea9344a61f2b9f6fc203395c17e213ccb7
actuals:
  tokens: 9000
  tasks: 3
  commits: 6

tech-stack:
  added: []
  patterns:
    - "The editor holds no copy of the narrow rule: it reads narrowHidden and overflow from phoneTopRow over the draft's top row, so the preview, the bar and the profile menu cannot disagree"
    - "Compact and plain variants are two full literal class strings chosen by a ternary on top.length >= PHONE_TOP_MAX, never a built string"

key-files:
  created:
    - apps/web/i18n/menu-messages.test.ts
  modified:
    - apps/web/components/admin/PhoneMenuEditor.tsx
    - apps/web/components/admin/PhoneMenuEditor.test.tsx
    - apps/web/app/(app)/configuracoes/menu/page.tsx
    - apps/web/app/(app)/configuracoes/menu/page.test.tsx
    - apps/web/messages/pt-BR/admin.json

key-decisions:
  - "A1 followed: the narrow icon is the helper's third non-counter icon, so a legacy menu's unnamed item is the narrow one and the editor shows none of the three narrow affordances for it (only a named extra gets them); owner to confirm at UAT"
  - "A2 followed: no unnamed chip for a key in the helper's overflow; its row in Itens do menu keeps the unnamed note; the one filter in PhoneMenuEditor.tsx is the flip-point; owner to confirm at UAT"
  - "The ring's bare `outline` class is folded into `outline-dashed` by tailwind-merge (cn); outline-1 outline-dashed outline-offset-2 outline-brand are what reach the DOM, which draws the same dashed 1 px ring"
  - "The page maps `search: true` onto the item only when the nav item carries search words, so a non-search item keeps the exact { key, label, icon } shape"

patterns-established:
  - "Narrow affordances are driven by one derived key (narrowKey) that is null unless the helper's withheld icon is a NAMED extra"

requirements-completed: [MENU-03, MENU-06, MENU-13, MENU-14]

coverage:
  - id: D1
    description: "The editor counts to three: '{n} de 3 itens extras' at 0 to 3 with the empty line at 0, every other Topo disabled at three with 'O topo já tem 3 itens extras.', a legacy menu opens at 2 de 3 with Topo enabled for the unnamed lupa, a stored four opens '4 de 3' and its Save is stopped by the rules with no onSave call, an unnamed key beside three counts in no list, order is kept, a repeated press is idempotent, a double Save calls onSave once"
    requirement: MENU-03
    verification:
      - kind: unit
        ref: "apps/web/components/admin/PhoneMenuEditor.test.tsx#PhoneMenuEditor counts to three (Phase 15, MENU-03) and the rewritten legacy and lupa cases"
        status: pass
      - kind: unit
        ref: "apps/web/components/admin/PhoneMenuEditor.test.tsx#the component holds no numeric literal for the limit and reads PHONE_TOP_MAX"
        status: pass
    human_judgment: false
  - id: D2
    description: "The preview is compact at three extras (row and list gap-1, handles and unnamed chips size-8, counters size-9) and today's exact classes at zero to two; it draws from phoneTopRow, so no chip for the overflow key, a chip for the search item, no drop with one counter; the order is extras, chips, counters, avatar"
    requirement: MENU-06
    verification:
      - kind: unit
        ref: "apps/web/components/admin/PhoneMenuEditor.test.tsx#PhoneMenuEditor preview: compact at three extras (Phase 15, MENU-06)"
        status: pass
      - kind: unit
        ref: "apps/web/app/(app)/configuracoes/menu/page.test.tsx (search flag on the lupa only, three saved top items, gates)"
        status: pass
    human_judgment: true
    rationale: "Vitest loads no Tailwind CSS, so the class tokens prove the rule, not that nothing leaves the 340 px frame at 320 px; the e2e row of plan 05 (written, not run) and the owner's walk are the visual proof"
  - id: D3
    description: "With three named extras, two counters and no search pill the third extra shows the note under the count, a dashed ring, the accessible name 'X, posição 3 de 3, passa para o menu do Perfil em celulares estreitos' and the row note; with fewer extras, one counter, the search among three, or an unnamed third icon none of the three appears; reordering moves them; labels render literally"
    requirement: MENU-13
    verification:
      - kind: unit
        ref: "apps/web/components/admin/PhoneMenuEditor.test.tsx#PhoneMenuEditor says which extra leaves a narrow phone (Phase 15, MENU-13)"
        status: pass
    human_judgment: true
    rationale: "A1 (an unnamed third icon is the narrow one and gets no named-item affordance) and the wording of the three sentences are the owner's to confirm on a 320 px phone"
  - id: D4
    description: "The unnamed note and the three narrow strings are in admin.json with exact wording, NFC, placeholders {item} {position} {total} and no straight apostrophe; no pt-BR literal enters a .tsx"
    requirement: MENU-14
    verification:
      - kind: unit
        ref: "apps/web/i18n/menu-messages.test.ts"
        status: pass
      - kind: command
        ref: "bash scripts/check-ui-literals.sh"
        status: pass
    human_judgment: false

duration: 7min
completed: 2026-12-23
status: complete
---

# Phase 15 Plan 04: The editor counts to three and says who leaves a narrow phone Summary

**Configurações › Menu do app now reads "{n} de 3 itens extras" from `PHONE_TOP_MAX`, draws a compact preview at three extras from the shared `phoneTopRow`, marks the search entry through `phoneShellNav`, and tells the administrator in three places which named extra moves to the profile menu below 360 px.**

PLAN_BASE: `01cd66ea9344a61f2b9f6fc203395c17e213ccb7`

## Performance

- **Duration:** 7 min (approximate; started about 2026-12-23T00:53Z, completed 2026-12-23T01:00Z)
- **Tasks:** 3 (tracer, then page and compact preview, then the narrow affordances)
- **Files:** 6 (1 created, 5 modified)

## Accomplishments
- Tracer: a legacy menu (two named extras plus the unnamed lupa) opens "2 de 3" with Topo enabled for the lupa; pressing it names it ("3 de 3") and Save sends three top keys. `admin.menu.unnamedNote` is now "Fica no topo ou no menu do Perfil até você escolher um lugar." and the six known-red cases of `PhoneMenuEditor.test.tsx` are rewritten to three.
- The page builds its nav with `phoneShellNav` and maps `search: true` onto the item with search words only (`PhoneMenuItem.search?` in the editor); the other items keep `{ key, label, icon }`.
- The preview reads `phoneTopRow` over the draft's top row (named extras, unnamed keys, counters as `{ key, badge: true }`); compact mode (`top.length >= PHONE_TOP_MAX`) switches the row and list to `gap-1` and the handles and unnamed chips to `size-8`, with two full literals per spot, so zero to two extras keep today's strings exactly. The overflow key draws no chip (A2).
- Narrow affordances for a named extra only (`narrowKey`): `data-testid="menu-top-narrow"` note under the count, `data-menu-narrow` plus the dashed ring and `itemNarrowName` on the preview item, `itemNarrow` in its row (precedence unnamed, home, profile, narrow).
- `apps/web/i18n/menu-messages.test.ts`: a real translator over the real catalog pinning the five Phase 15 strings of this plan and the two profile strings of plan 03.

## Task Commits

1. **Task 1 RED** `316846e6` (test): count to three, rewritten pinned cases, new catalog test
2. **Task 1 GREEN** `6f60fbe5` (feat): corrected `unnamedNote`, doc comment names D-1083
3. **Task 2 RED** `d92fbab0` (test): page search flag, compact and plain preview, A2 cases
4. **Task 2 GREEN** `4cce60ad` (feat): page via `phoneShellNav`, helper-driven compact preview
5. **Task 3 RED** `24e32685` (test): narrow note, ring, name, row note, three strings
6. **Task 3 GREEN** `74c445a0` (feat): the three strings and the narrow affordances

No REFACTOR commit. Metadata: the docs commits carrying this SUMMARY, STATE.md, ROADMAP.md and REQUIREMENTS.md.

## TDD Gate Compliance

Every task has a RED commit before its GREEN commit. Task 1 RED failed only on the corrected `unnamedNote` text (3 cases): the count already read three because the editor reads `PHONE_TOP_MAX` since plan 01, so most rewritten cases pass at once (they pin existing correct behavior to three, as the plan intends). Task 2 RED: the search flag cases and the compact-class cases failed on assertions. Task 3 RED: 10 cases failed (missing catalog strings, no note, no ring, no name, no row note). `check tdd-red-evidence` expects TAP, which Vitest does not emit, so it was not run and no counts were fabricated.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Bare `outline` class dropped by tailwind-merge**
- **Found during:** Task 3 GREEN
- **Issue:** the plan's ring literal `outline outline-1 outline-dashed outline-offset-2 outline-brand` goes through `cn`, and tailwind-merge folds `outline` into the later `outline-dashed` (same style group), so the DOM carries `outline-1 outline-dashed outline-offset-2 outline-brand`.
- **Fix:** the test asserts those four tokens (comment explains why); the rendered ring is the same dashed 1 px outline.
- **Files modified:** `apps/web/components/admin/PhoneMenuEditor.test.tsx`
- **Commit:** `74c445a0`

**Total deviations:** 1 (a test expectation corrected to the code). **Impact:** none on scope or on the rendered ring.

## Issues Encountered

Whole-suite checks required by the repo rules, all green after this plan:
- `TURBO_CACHE=local:r pnpm turbo test --filter=@rede-social/web --concurrency=4`: 585 files, 13375 tests, all passed (the six known reds are fixed; no flake this run). `chat-cases-messages`, `filled-cta` and the whole-catalog tests pass with the edited `admin.json`.
- `pnpm boundaries`, `bash scripts/check-ui-literals.sh`, `pnpm guard:lanes`, `pnpm lint` and `TURBO_CACHE=local:r pnpm turbo typecheck --filter=@rede-social/web --concurrency=4` all green. `.turbo/cache`, `apps/web/.next/cache` and `apps/web/.next/dev` removed afterwards.
- `git diff --stat $PLAN_BASE..HEAD -- packages/core packages/contracts apps/api` is empty; `git diff --name-only $PLAN_BASE..HEAD` lists only the six `files_modified`.

## Known Stubs
None.

## Threat Flags
None. T-15-14 (both gate cases of the page test kept), T-15-15 (`blocked` and `validatePhoneMenu`; the four-key case proves the rules sentence with no `onSave`), T-15-16 (the markup-characters case renders literally, no `b` element), T-15-17 (the page reads only its own host-confirmed bootstrap) and T-15-18 (double Save calls `onSave` once) are mitigated as planned.

## Next Phase Readiness
- Plan 05 (Settings row, e2e) can follow. The viewport proofs (preview inside the 340 px frame at 320 px, the narrow note against the real bar at 359 and 360 px) are plan 05's e2e row (written, not run) and the owner's walk. A1 and A2 are the owner's to confirm at UAT, each a one-line flip (`plain[2]` in `phoneTopRow`, the `overflowKeys` filter in the editor). Nothing pushed, nothing deployed.

## Self-Check: PASSED

- Created file exists: `apps/web/i18n/menu-messages.test.ts`; the five modified files exist.
- Commits `316846e6`, `6f60fbe5`, `d92fbab0`, `4cce60ad`, `24e32685`, `74c445a0` on `master`; `git rev-list --count $PLAN_BASE..HEAD` is 6.
- Acceptance greps: `phoneShellNav` imported and called once in the page, `withPhoneTabSlots` count 0, `phoneTopRow` imported and called in the editor, no length-versus-digit comparison, the two plain-mode literals present, `topNarrow`/`itemNarrow`/`itemNarrowName` three lines in `admin.json`, `menu-top-narrow`, `data-menu-narrow` and `outline-dashed` present, no "de 2 itens" left in the editor test.
