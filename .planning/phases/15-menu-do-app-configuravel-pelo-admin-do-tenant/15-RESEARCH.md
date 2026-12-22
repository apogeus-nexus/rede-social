# Phase 15: Menu do app configurável pelo admin do tenant - Research

**Researched:** 2026-12-22
**Domain:** an ADJUSTMENT of an existing screen (Configurações › Menu do app) and of the phone top bar in a Next.js 16 / Hono / Supabase monorepo. No new library, no migration, no new route.
**Confidence:** HIGH (every claim below was checked against the code opened this session; the two Tailwind facts were checked by compiling the CSS)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-1082:** The phase adjusts the existing "Menu do app" screen (`/configuracoes/menu`, `PhoneMenuEditor`); it builds no second screen. Nothing about the editor's model changes: three lists (`bar`, `top`, `hidden`), one menu per tenant for every role and language (D-698), saved in the tenant's brand (`branding.phoneMenu`).
- **D-1083:** The top holds up to **3** items the admin chooses (`PHONE_TOP_MAX` 2 → 3, in `packages/contracts/src/branding.ts`, the one constant the API's `validatePhoneMenu` and the editor both read). The 3 are counted APART from Notificações and Mensagens (those two counter slots stay always at the top, cannot be removed, and do not count). The bottom bar stays 2 to 6 (`PHONE_BAR_MIN`, `PHONE_BAR_MAX = 6`, unchanged). A menu saved today (at most 2 at the top) stays valid: no migration, no rewrite of stored values. Reversibility: costly (lowering the constant again makes a saved 3-top menu fail `validatePhoneMenu` with `top_too_large` until the admin edits it).
- **D-1084:** The "Menu do app" row in Configurações is shown on the computer as well as on the phone (today `className="md:hidden"` on `data-settings-row="menu"` in `apps/web/app/(app)/configuracoes/page.tsx`). The screen opens on a computer with the phone preview. The row keeps Marca's gate (`tenant.manage`).
- **D-1085:** The menu remains **phone-only**: the desktop's rail and header do not read it, and the screen's own lines stay true ("Vale só no celular. Todos os membros veem este menu."; "No computador, o menu continua o mesmo.").
- **D-1086:** From 360 px wide, the top draws all three admin-chosen items. **Below 360 px it draws two**, and the third is not drawn at the top. Guardrail: an item the admin put at the top never becomes unreachable on a narrow phone; where the third item goes instead is for the UI-SPEC and the research. `/apps` is announced and not built, so it cannot be the only door. Reversibility: reversible (one width rule in `TopBar`/`phoneChrome` plus its words). Premise to re-measure (done below, section "TopBar geometry").
- **D-1087:** The top never draws more icons than the geometry table measures (five in the cluster, beside the avatar). `phoneChrome` appends after the named top items every top slot the saved menu does not name; with three named items that could make a sixth icon. The unnamed slot that would be the sixth stays out of the top until the admin places it, and the editor keeps such a key unnamed, in none of the three lists, as 12.8-12 already does (`unnamedTopKeys`), so the editor never opens over its own limit and fails its first Save. The mechanics are the researcher's and planner's.

### Claude's Discretion
- The words: `topCount` and `topFull` already take `{max}` from the constant; any new line is pt-BR in the catalog (`apps/web/messages/pt-BR/admin.json`), never a literal.
- Where the third item goes below 360 px (D-1086), within the guardrail.
- How the preview shows a narrow phone.
- Which of the existing tests pin "two" and how they are updated.

### Deferred Ideas (OUT OF SCOPE)
- Letting the admin configure the desktop's own menu (rail and header).
- Letting the admin remove Notificações or Mensagens from the top.
- The `/apps` page (announced, not built) as a home for items that do not fit.

### Approved UI contract (15-UI-SPEC.md, UI-D-1088..UI-D-1099)
Treated as locked design input. Where the real code contradicts it, section "Contradictions" lists it; the planner decides.
</user_constraints>

## Project Constraints (from CLAUDE.md)

- All UI copy is pt-BR in `apps/web/messages/pt-BR/*.json`, never a literal; `bash scripts/check-ui-literals.sh` (run by `pnpm lint`) fails on JSX text with diacritics and on quoted `aria-label`/`title`/`label`/`alt`/`placeholder` literals in `.tsx` [VERIFIED: scripts/check-ui-literals.sh:1-60].
- Brand colour only through tenant tokens (`bg-brand`, `text-brand`, `ring-brand`); no hex literal in `.tsx`.
- Modularity: `@rede-social/core/ui` is the kernel the shell lives in; `apps/web` may import it (already does: `iconFor`, `TenantLogo`, `phoneChrome`). `pnpm boundaries` (turbo boundaries) guards imports.
- `apps/web/AGENTS.md`: "This is NOT the Next.js you know" — read `node_modules/next/dist/docs/` before writing Next code. This phase writes no new Next API (a server page, a client component, plain classes), so no new Next feature is needed; the executor must still skim the guide before touching `app/(app)/perfil/page.tsx`.
- GSD workflow: all file changes go through a GSD command (this research is one).
- Memory notes that bind the plans: Supabase/DB commands need `--local`; no DB reset or dev server in agents; execution is sequential; `pnpm test:integration -- <file>` does NOT filter (use `pnpm --filter @rede-social/api exec vitest run tests/integration/<file>`); API integration needs `VIDEO_PROVIDER=fake`; Igor wants UI-first plain answers; real-device proofs are his ledger rows.

<phase_requirements>
## Phase Requirements

ROADMAP.md says `**Requirements**: TBD` and REQUIREMENTS.md has no entry for this phase. Drafted ids below (prefix `MENU-`), in the style of GOOG-* / VID-* (one testable behavior per row, decisions in italics). The planner finalises the wording and writes them into REQUIREMENTS.md (a `### Menu do app (Phase 15)` block with an "Added by Phase 15 planning" paragraph, the traceability rows, the total count line) and into the ROADMAP line.

| ID | Text | Source decision |
|----|------|-----------------|
| MENU-01 | `PHONE_TOP_MAX` is 3 in `packages/contracts/src/branding.ts`, the one place the limit lives; `validatePhoneMenu` accepts a top of 0 to 3 keys and refuses 4 with `top_too_large`; the bar rule (2 to 6) and every other rule are unchanged; the API route, the web server action and the editor all read that constant and none redefines it | D-1083; UI-D-1090 |
| MENU-02 | A phone menu saved with at most two top items stays valid and applied exactly as stored; nothing is rewritten, sorted or migrated; there is no migration, no schema change, no new route and no API change beyond the constant; a menu saved with three is valid and is carried by the bootstrap to every role | D-1083, D-1082; UI-D-1099 |
| MENU-03 | The editor counts "{n} de {max} itens extras" with max 3 and, at three, disables "Topo" on every other item with the existing reason "O topo já tem {max} itens extras."; unnamed keys count toward no list, so the editor never opens over its limit and the first Save of an opened menu never fails with `top_too_large` | D-1083, D-1087; UI-D-1090, UI-D-1093 |
| MENU-04 | The "Menu do app" row (`data-settings-row="menu"`) in Configurações is drawn at every width (the `md:hidden` wrapper class goes), with the same place, icon, label, chevron and `tenant.manage` gate; on the platform host the screen is `notFound` and the row is not drawn | D-1084; UI-D-1088 |
| MENU-05 | `/configuracoes/menu` opens on a computer as the same single column (`max-w-[680px]`, `PageHeader` with back link, "Prévia no celular" card, "Itens do menu" card, footer), with mouse drag and arrow keys working; its intro and footer lines ("No computador, o menu continua o mesmo."; "Vale só no celular. Todos os membros veem este menu.") are unchanged and true because the desktop rail and header still do not read the menu | D-1084, D-1085; UI-D-1089 |
| MENU-06 | With three extras the preview's top row is compact (items `size-8`, row gap `gap-1`); with two or fewer extras the preview is today's markup byte for byte | UI-D-1091 |
| MENU-07 | ONE pure helper in `packages/core/ui/nav.ts` takes the top list `phoneChrome` returns and answers the icons the cluster draws (capped at five, the search pill not an icon), the icon that is hidden below 360 px, and the overflow; `TopBar`, the profile menu's data and the editor all read it; `phoneChrome` itself is unchanged | D-1086, D-1087; UI-D-1092, UI-D-1095 |
| MENU-08 | From 360 px the top bar draws every top icon the shell gives it (up to five in the cluster); below 360 px it draws at most four: the third non-counter icon is in the DOM with `hidden min-[360px]:inline-flex` (a CSS rule, no script), so it is out of sight, out of the tab order and out of the accessibility tree below 360 px; the two counters never leave; the dense classes stay chosen by the full cluster length | D-1086; UI-D-1092 |
| MENU-09 | The cluster never draws more than five icons at any width: a top slot the saved menu does not name that would be the sixth is not drawn at the top, stays in the editor as an unnamed key and is listed in the profile menu's "Atalhos do topo" group at every phone width | D-1087; UI-D-1093 |
| MENU-10 | The dense ladder is `gap-0`, then `min-[360px]:gap-1`, then `min-[396px]:gap-2` (the 376 px and `gap-3` steps go), so with five icons the home link is at least 52 px from 360 px up (52, 67, 82, 68, 84 at 360, 375, 390, 396, 412 px) and 48 px at 320 px; the four-or-fewer classes stay byte for byte; the geometry comment in `TopBar.tsx` is rewritten (three extras, cap of five) | UI-D-1094 |
| MENU-11 | `/perfil`'s menu sheet gets a first group "Atalhos do topo" before "Minha conta", with one row per item the helper says left the top below 360 px (row `min-[360px]:hidden`) or overflowed (visible at every phone width); the group is hidden from 360 px when every row is of the first kind and is not drawn with no row; choosing a row closes the sheet and goes to the item's address; the rows are computed on the server from the same shell nav the top bar reads | D-1086; UI-D-1095 |
| MENU-12 | Inside an area (Eventos, Loja, Membros, Cursos) the sandwich menu lists every top item of the admin at every width: neither the 360 px rule nor the cap of five applies there | UI-D-1096 |
| MENU-13 | Only while the editor's draft holds a top icon that leaves below 360 px (same helper), the editor shows the note "Em celulares com menos de 360 px, {item} sai do topo e passa para o menu do Perfil.", the preview item wears a dashed ring and its accessible name adds ", passa para o menu do Perfil em celulares estreitos", and its row in "Itens do menu" carries "Em celulares estreitos, passa para o menu do Perfil."; with no such item none of the three appears | UI-D-1097 |
| MENU-14 | `admin.menu.unnamedNote` reads "Fica no topo ou no menu do Perfil até você escolher um lugar."; every new string (`admin.menu.topNarrow`, `itemNarrow`, `itemNarrowName`; `profile.menu.groups.shortcuts`; `profile.menu.rows.shortcut.hint`) lives in the pt-BR catalog and none is a literal | UI-D-1098; project rule |
| MENU-15 | A member of the tenant, of any role, sees the menu the admin chose on the next load: the bootstrap carries `branding.phoneMenu` to every role and the phone chrome draws the three extras, the bar of two to six, and the counters, with the desktop rail and header unchanged | D-1082, D-1085 |
| MENU-16 | Release order is written in `docs/DEPLOY.md`: API and worker image first (it carries the constant), the web second; a web ahead of the API lets an admin pick three and the old API refuses the Save with the editor's rules sentence; rolling the constant back later makes a saved 3-top menu fail its next Save until edited | D-1083 reversibility |
| MENU-17 | The proofs exist: unit, component and catalog tests for MENU-01..16; the e2e cases are written in `shell.spec.ts` (and registered in the affected map) and listed, not run by an agent; the visual backstops (E2 overflow, E3 populated, E3 overflow of the UI-SPEC) and real-device rows are the owner's ledger; `pnpm lint`, `pnpm typecheck`, `pnpm boundaries` are green | UI Considerations |
</phase_requirements>

## Summary

The phase is small and almost entirely on the web side. Server-side exactly ONE value changes: `export const PHONE_TOP_MAX = 2;` at `packages/contracts/src/branding.ts:208`. Nothing else on the server needs to move: the API route (`apps/api/src/routes/admin/branding.ts`) and the kernel writer (`packages/core/server/platform/branding.ts:686`, `const issue = validatePhoneMenu(menu);`) both call the shared `validatePhoneMenu`; the stored menu is JSON in `tenants.branding`; reading it (`phoneMenu: phoneMenuSchema.optional().catch(undefined)`, branding.ts:319) parses the schema only and never re-validates the limit, so a saved 3-top menu is applied by the shell whatever the constant. No migration, no pgTAP, no seed, no isolation-inventory row, no new route. I searched `supabase/`, `scripts/`, `apps/api/src`, `packages/core/server` for `phoneMenu`/`top_too_large`/`PHONE_TOP_MAX`: only the files listed in "Hard-coded two" below carry it.

The real work is the top bar: (a) three extras plus the two counters is five icons, the geometry the project already accepts, but a menu may also leave unnamed slots that `phoneChrome` appends (a sixth icon); (b) below 360 px the third extra must hide by CSS and stay reachable; (c) the only door the contract allows is the profile menu's new group, and `/perfil` has no access to the layout's `nav`, so its page must rebuild the same nav the menu editor page already builds. The design that holds all of this together is ONE pure helper next to `phoneChrome` (leave `phoneChrome` itself untouched: `AreaMenu`, `BottomNav`, `nav.test.ts:741` and the editor depend on its uncapped output).

Two traps were found by checking, not by reading: (1) the UI-SPEC's literal class `hidden min-[360px]:inline-flex` does NOT hide the item when added next to the slot's existing `inline-flex`, because Tailwind 4.3.3 emits `.hidden` before `.inline-flex` (verified by compiling), so the bar's `cn()` (tailwind-merge) must resolve it; (2) the profile sheet's new group would also show on a computer, where the top bar and the menu do not exist (D-1085).

**Primary recommendation:** Change the constant; add one helper `phoneTopRow()` in `packages/core/ui/nav.ts` (cap 5, hidden-below-360 icon, overflow); make `TopBar` draw its cluster from it with `cn(... 'hidden min-[360px]:inline-flex')`; give `/perfil` a server-computed `shortcuts` prop for `ProfileMenu` (separate from `profileMenuGroups`); give the editor a `search` flag per item so it asks the same helper; rewrite the pinned tests listed in "Test inventory".

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| The limit (top ≤ 3) | Contracts package (shared constant) | API (validates), Web server action + editor (pre-check) | One constant read by three consumers; the web never redefines it (12.3-16 rule) [VERIFIED: apps/web/components/admin/PhoneMenuEditor.tsx:4-6 imports it] |
| Persisting the menu | API / Backend (`PUT/DELETE /v1/admin/branding/phone-menu`, `tenant.manage`) | Database (`tenants.branding` jsonb) | Unchanged; JSON never rewritten |
| Delivering the menu to members | API bootstrap (`branding.phoneMenu`, every role) | Frontend Server (layout applies `withPhoneLayout`) | Unchanged |
| Deciding what the top draws (cap, narrow rule, overflow) | Kernel UI package (`packages/core/ui/nav.ts`, pure) | TopBar (client), profile page (server), editor (client) | One function so bar, sheet and editor cannot disagree |
| The 360 px rule | Browser / CSS (`min-[360px]:` variants) | — | UI-D-1092: no script, no flash, no hydration mismatch |
| "Atalhos do topo" rows | Frontend Server (`/perfil` page rebuilds the shell nav, calls the helper) | Browser (ProfileMenu renders; `min-[360px]:hidden` classes) | `/perfil` is a server page with the bootstrap; the layout's nav is not reachable from it |
| Settings row + screen on desktop | Frontend Server (page.tsx) | Browser (editor) | Remove one class; the screen already carries `md:` classes |

## Standard Stack

No new package, no version change. The phase uses what is installed [VERIFIED: apps/web/package.json, packages/core/package.json scripts; `node -v` v24.14.0, `pnpm -v` 12.4.1].

### Core (already in the repo, used as is)
| Library | Version | Purpose | Why |
|---------|---------|---------|-----|
| Tailwind CSS | 4.3.3 | the `min-[360px]:` variants, literal class strings | in use by `TopBar.tsx` today |
| tailwind-merge via `cn` (`@rede-social/ui`) | 3.7.0 | resolves `hidden` against `inline-flex` | required, see Pitfall 1 |
| next-intl | catalog loader `apps/web/i18n/messages.ts` | pt-BR strings | project rule |
| motion `Reorder` | in use | the editor's drag | unchanged |
| Vitest 5 / Testing Library / happy-dom | in use | unit + component tests | existing |
| Playwright | in use | e2e, `mobile-chromium` project | existing |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| One helper beside `phoneChrome` | Cap inside `phoneChrome().top` | Breaks `AreaMenu` (UI-D-1096 needs every top item), the editor's `unnamedTopKeys` and `nav.test.ts:741` ("phoneChrome is unchanged") |
| JS width detection (`matchMedia`/resize) for 360 px | CSS `min-[360px]:` | JS flashes and risks hydration mismatch; UI-D-1092 forbids it |

**Installation:** none.

## Package Legitimacy Audit

No external package is installed or upgraded by this phase. **Packages removed due to [SLOP] verdict:** none. **Packages flagged [SUS]:** none. The `package-legitimacy` seam was not run because there is nothing to check. The research-plan seam was not used either: every question is answered by in-repo code and one local CSS compile, so no provider fetch or cache entry applies.

## Architecture Patterns

### System Architecture Diagram

```
 admin (phone or computer)                                  any member (phone)
        |                                                          |
  /configuracoes  --row "Menu do app" (all widths, D-1084)         |
        |                                                          |
  /configuracoes/menu (server page: shellTabs + phoneChrome + unnamedTopKeys)
        |  items(+search flag), fixed, initial, unnamed
        v
  PhoneMenuEditor (client) --draft--> phoneTopRow(draft) --> note / ring / preview-compact
        | Save: validatePhoneMenu (PHONE_TOP_MAX=3) in the server action
        v
  PUT /v1/admin/branding/phone-menu  --validatePhoneMenu (same constant)--> tenants.branding.phoneMenu (jsonb)
                                                                                 |
                                                       bootstrap.tenant.branding.phoneMenu (every role)
                                                                                 |
   app/(app)/layout.tsx: shellTabs -> ... -> withPhoneLayout -> withSearchEntry -> AppShell
                                                                                 |
                  TopBar (client): chrome = phoneChrome(tabs, slots, layout)    BottomNav: chrome.bar
                         |  chrome.top (UNCAPPED)                  \
                         |                                          AreaMenu (inside an area): lists chrome.top, all of it
                         v
                   phoneTopRow(chrome.top) -> { cluster (<=5 icons, search = pill, not an icon),
                                                narrowHidden (hidden < 360px), overflow (not drawn) }
                         |
                   cluster: cn(slotLinkClasses, 'hidden min-[360px]:inline-flex' on narrowHidden)
                         +  avatar link (/perfil)
                                            |
                          /perfil (server page): rebuilds the same nav -> phoneTopRow -> shortcuts[]
                                            |
                          ProfileMenu: group "Atalhos do topo" FIRST (narrow rows min-[360px]:hidden,
                                       overflow rows visible; group phone-only)
```

### Recommended change map
```
packages/contracts/src/branding.ts          PHONE_TOP_MAX 2 -> 3 (+ comment "two" -> "three")
packages/core/ui/nav.ts                     + phoneTopRow() + 2 constants; phoneChrome untouched
packages/core/ui/index.ts                   export the new names (next to phoneChrome, isFixedTopSlot)
packages/core/ui/TopBar.tsx                 cluster from phoneTopRow; ladder; doc comment; AreaMenu keeps chrome.top
apps/web/app/(app)/configuracoes/page.tsx   drop `className="md:hidden"` (and the "phone only" comment)
apps/web/app/(app)/configuracoes/menu/page.tsx   pass `search` flag per item (see Pitfall 6)
apps/web/components/admin/PhoneMenuEditor.tsx    note, ring, compact preview, row note, item flag
apps/web/app/(app)/perfil/page.tsx          rebuild nav, compute `shortcuts`, pass to ProfileMenu
apps/web/components/profile/ProfileMenu.tsx new `shortcuts` prop, group rendered first
apps/web/lib/ (new small module)            shortcut builder: nav -> {key, href, icon, label, narrowOnly}[]
apps/web/messages/pt-BR/admin.json, profile.json   new/changed strings (same files, see Pitfall 5)
docs/DEPLOY.md                              release note (API before web) + stale "at most two" sentences
```

### Pattern 1: the shared top-row helper (proposal)
**What:** a pure function over the list `phoneChrome` returns. **When:** every consumer that must agree on what the phone's top draws. Names and the constant values `5` and `4` are this research's proposal; they come from UI-D-1092/1093 text, not from existing code `[CITED: 15-UI-SPEC.md UI-D-1092, UI-D-1093]`.

```ts
// packages/core/ui/nav.ts — PROPOSAL (names are new, behavior is the UI-SPEC's)
export const PHONE_TOP_CLUSTER_MAX = 5; // icons beside the avatar, at any width
export const PHONE_NARROW_PX = 360;     // the breakpoint the `min-[360px]:` classes spell (literal in class strings)

type TopItem = Pick<NavItem, 'key' | 'search' | 'badge'>;
export function phoneTopRow<T extends TopItem>(top: ReadonlyArray<T>): {
  cluster: T[];          // icons drawn: top minus the search slot, minus overflow, in order, length <= 5
  search: T | undefined; // the pill's slot (never an icon, never overflow)
  narrowHidden: T | null;// the third non-counter icon when the cluster holds five; hidden below 360 px
  overflow: T[];         // non-counter, non-search icons past the fifth: never drawn at the top
};
```
Rules, in order: (1) `search` = the first item with `search`; icons = the rest. (2) While `icons.length > 5`, drop the LAST item that is not `isFixedTopSlot` (named items are first in `phoneChrome`'s order, so the unnamed append is what leaves) into `overflow`. (3) If `icons.length === 5`, `narrowHidden` = the third non-counter icon (index 2 among the items that are not `isFixedTopSlot`); with fewer than three non-counters take the last one; none → `null`. Because the editor has no NavItem, the generic type takes only `key`, `search`, `badge`.

### Pattern 2: TopBar draws from the helper, AreaMenu from the uncapped list
**What:** keep `barSlots` (full) for `AreaMenu` and the `searchSlot`, use `cluster` for the icons. `dense` stays `cluster.length >= 5` (now exactly five).
Current code, verbatim `[VERIFIED: packages/core/ui/TopBar.tsx:177-188]`:
```tsx
  const barSlots = phoneChrome(tabs ?? [], slots, layout).top;
  ...
  const searchSlot = barSlots.find((slot) => slot.search);
  const cluster = searchSlot ? barSlots.filter((slot) => slot !== searchSlot) : barSlots;
  ...
  const dense = cluster.length >= 5;
```
and the area branch passes the full list `[VERIFIED: TopBar.tsx:245-252]`: `<AreaMenu area={area} slots={barSlots} ...`.

### Pattern 3: the shortcuts group is NOT a `profileMenuGroups` group
`profileMenuGroups` is pure and returns catalog KEYS (`label: 'rows.<key>.label'`); a test requires every title, label and hint it names to exist in the catalog `[VERIFIED: apps/web/lib/profile-menu.test.ts:154-172 "every title, label and hint it names is in the catalog"]`. The shortcut label is the item's own, already translated nav label, so it cannot be a catalog key. Give `ProfileMenu` a separate `shortcuts` prop and render the group before `groups.map`, with `data-profile-menu-group="shortcuts"`. Row look to mirror, verbatim `[VERIFIED: apps/web/components/profile/ProfileMenu.tsx:47-48, 99-123]`:
```tsx
const ROW =
  'flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-bg-hover active:bg-bg-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset';
...
<h3 className="mb-2 text-xs font-bold uppercase text-text-tertiary">
<ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
```
The icon comes from `iconFor(name)` (`@rede-social/core/ui`, already used by TopBar and the editor), not from the component's `ICONS` map.

### Anti-Patterns to Avoid
- **Capping inside `phoneChrome`:** `nav.test.ts:741` says "phoneChrome is unchanged" with the unnamed lupa appended; AreaMenu and the editor's `unnamedTopKeys` need the uncapped list.
- **Building class strings:** TopBar's convention is literal constants so Tailwind sees every class `[VERIFIED: TopBar.tsx:60-71 comment "Literal strings, never built"]`.
- **Detecting width in JS** for the 360 px rule (UI-D-1092).
- **Using the layout's `nav` from `/perfil`:** impossible; rebuild it (see Pitfall 3).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Which icons the bar draws | a second copy of the rule in the editor or the profile page | `phoneTopRow` | Three consumers must agree (UI-D-1095) |
| Hiding below 360 px | `useEffect` + `matchMedia` | `cn(..., 'hidden min-[360px]:inline-flex')` | no flash, no hydration mismatch, out of tab order and a11y tree for free (`display:none`) |
| Limit check in the web | a local `3` | `PHONE_TOP_MAX` / `validatePhoneMenu` | 12.3-16 rule |
| Narrow-phone test | a browser-resize unit test | class-string assertions + `data-` attribute + Playwright viewport rows | Tailwind CSS is not loaded in Vitest, see Pitfall 2 |
| The nav on `/perfil` | a copy of the layout pipeline | `shellTabs` + `withPhoneTabSlots` + `withSearchEntry` + `withPhoneLayout` (as `configuracoes/menu/page.tsx` does) | only href/label/icon/search matter for a non-counter top item |

**Key insight:** the cap, the narrow rule and the overflow are one decision; computing it in three places is how a bar and a sheet end up disagreeing.

## Common Pitfalls

### Pitfall 1: the UI-SPEC's hide class does not hide (VERIFIED by compiling)
**What goes wrong:** the slot link's base classes already contain `inline-flex`; adding the literal `hidden min-[360px]:inline-flex` leaves both `.hidden` and `.inline-flex` unprefixed on the element. Tailwind 4.3.3 emits `.hidden` BEFORE `.inline-flex`, so `.inline-flex` wins and the item is never hidden.
**Evidence (this session, `compile('@tailwind utilities;')` of tailwindcss@4.3.3 with those classes):**
```
.hidden {
  display: none;
}
.inline-flex {
  display: inline-flex;
}
@media (width >= 360px) {
  .min-\[360px\]\:hidden { display: none; }
  .min-\[360px\]\:inline-flex { display: inline-flex; }
}
```
and `twMerge('relative inline-flex h-11 w-11', 'hidden min-[360px]:inline-flex')` → `relative h-11 w-11 hidden min-[360px]:inline-flex` (the base `inline-flex` is dropped).
**How to avoid:** build the slot's class with `cn(slotLinkClasses, narrowHidden && 'hidden min-[360px]:inline-flex', active && 'text-brand')` (TopBar already uses `cn` for this link, TopBar.tsx:268), the hide string AFTER the base. The profile sheet row (`flex ...` + `min-[360px]:hidden`) is safe without it because variants sort after base utilities.
**Warning signs:** a unit test that only asserts the class string passes and the item still shows on a 320 px phone; the Playwright row (E3 overflow) is what would catch it. Add a unit test that asserts the rendered class string has no bare `inline-flex` and does contain `hidden`.

### Pitfall 2: Vitest cannot see a media query
happy-dom/jsdom load no Tailwind CSS, so `toBeVisible()` ignores `hidden`/`min-[360px]:`. Assert class strings (the repo already does, `app-shell.test.tsx:971`, `DENSE_CLUSTER`), and add a stable test attribute on the narrow-hidden link (suggest `data-shell-narrow-hidden`) and on the shortcut rows so unit and e2e select by the same hook. Viewport truth is only Playwright.

### Pitfall 3: `/perfil` has no `nav`
`ProfileMenu` is rendered only by `app/(app)/perfil/page.tsx` [VERIFIED: grep of ProfileMenu importers]; the nav is built inside `app/(app)/layout.tsx` and handed to `AppShell`, not to pages. The menu editor page already rebuilds it, verbatim `[VERIFIED: apps/web/app/(app)/configuracoes/menu/page.tsx:41-62]`:
```tsx
  const nav = withPhoneTabSlots(
    shellTabs(
      bootstrap,
      { home: tApp('nav.home'), profile: tApp('nav.profile'), memberNav: tRoot('courses.memberNav') },
      tRoot,
    ),
    PHONE_TAB_SLOTS,
  );
  ...
  const saved = savedPhoneLayout(branding);
  const now = phoneChrome(nav.tabs, nav.topbar, saved);
```
`/perfil` should do the same plus `withSearchEntry(nav, 'feed', words)` (the layout marks the search slot that way, `layout.tsx:157-162`, key `'feed'`, words `tRoot('feed.searchBar.label')`/`('feed.searchBar.short')`) so the helper knows the pill. Extract one small server helper in `apps/web/lib` used by `/perfil` and the menu page (the layout's pipeline also adds `withAreas`, `withRailMainSlots`, `withConversationsDestination`; none changes the label/href/icon of a NON-counter top slot, and `withConversationsDestination` only touches the chat slot, which is a counter and never a shortcut). Role-awareness: `shellTabs` already makes the Membros/Cursos tab href role-aware.
Do not put a `shortcuts` call in the layout: a client `TopBar` cannot hand data to a page.

### Pitfall 4: the shortcut group shows on a computer
UI-D-1095 says the overflow rows are "visible at every width". But `TopBar` is `md:hidden` and the desktop does not read the menu (D-1085); on a desktop the sheet (`desktopCard`) would list "Atalhos do topo" pointing at a bar that is not there. Recommend `md:hidden` on the whole group (the phone-only rule of D-1085). Flagged for the planner under Open Questions.

### Pitfall 5: where the new strings live
`PhoneMenuEditor.test.tsx` loads only `messages/pt-BR/admin.json` [VERIFIED: PhoneMenuEditor.test.tsx:20-28 reads `admin.json`], so new `admin.menu.*` keys must go in `admin.json` itself, not in a sibling file. The loader forbids two files declaring the same leaf and requires each file's single root key to equal its filename prefix [VERIFIED: apps/web/i18n/messages.ts:7-22]. `profile.menu.*` can go in `profile.json` (parallel-plan sibling files like `profile.menuVideos.json` existed to avoid conflicts; execution here is sequential). `ProfileMenu.test.tsx` loads the whole directory via `loadMessages`.

### Pitfall 6: the editor cannot see which item is the search
The editor's items are `{key,label,icon}` and the menu page builds `nav` WITHOUT `withSearchEntry`, so `slot.search` is undefined there. The UI-SPEC rule "the search entry is the pill and is skipped" needs the editor to know it. Add an optional `search?: boolean` to `PhoneMenuItem`, set by the page (`Boolean(entry.search)` after `withSearchEntry`, or `key === 'feed'`), and feed the helper `[...top, ...unnamed, ...fixed]` (the order the preview already draws).

### Pitfall 7: the preview overflows a 320 px device with a sixth chip
The preview header is `h-14 ... px-3`, cluster `shrink-0`, logo box `min-w-0` `[VERIFIED: PhoneMenuEditor.tsx:279-283]`. Computed on a 320 px device (card `p-4` → phone ≈ 288 px, minus 2×5 px border, minus `px-3` ×2, minus `gap-2` ≈ 246 px for logo + cluster): three `size-8` extras with `gap-1` (104) + two `size-9` counters (72) + `size-8` avatar placeholder (32) + parent gaps = 220, logo 26 px (UI-SPEC accepts a sliver). With a fourth chip (an unnamed key, `size-9` today) the cluster is 256 px and the avatar placeholder is clipped by the frame's `overflow-hidden`. Mitigation: do not draw an unnamed chip in the preview when the helper puts that key in `overflow` (it is not at the top of the real phone), or draw it `size-8` in the compact row. The row note already says where it goes ("Fica no topo ou no menu do Perfil...").

### Pitfall 8: dense ladder tests pin the OLD numbers
`app-shell.test.tsx` pins `DENSE_CLUSTER` (`gap-0 min-[360px]:gap-1 min-[376px]:gap-2 min-[396px]:gap-3`) and a table where 376, 390, 395, 396, 412, 430 px give 48, 62, 67, 48, 64, 82. These are the numbers UI-D-1094 replaces (new table in "TopBar geometry").

### Pitfall 9: release order
The constant is shared by two deployables. A web ahead of the API lets an admin place three and the old API answers `400 details.phoneMenu = top_too_large`; the editor maps it to "O menu não segue as regras. Atualize a página e tente de novo." (`phone-menu.ts` `answer()`: a 400 with a known code → `{status:'rules'}`). The API ahead of the web is harmless (the old editor still caps at 2). So API/worker first, web second. DEPLOY.md has precedent text for this (block D, line 4385 ff.) and three sentences that become false.

## Hard-coded "two" inventory (item 1)

Server / contract (one value):
- `packages/contracts/src/branding.ts:208` `export const PHONE_TOP_MAX = 2;` and the comment block at 195-199 and 248-250 ("the top at most `PHONE_TOP_MAX`"). The check is `branding.ts:259` `if (menu.top.length > PHONE_TOP_MAX) return 'top_too_large';`.
- Readers of the constant: `apps/web/components/admin/PhoneMenuEditor.tsx:6,149,370` (`blocked()` and the count line) and `validatePhoneMenu` itself. API: `apps/api/src/routes/admin/branding.ts` and `packages/core/server/platform/branding.ts:686` call `validatePhoneMenu` (no copy of the number). The web server action `apps/web/app/(app)/configuracoes/menu/actions.ts` calls `validatePhoneMenu` too. `apps/web/lib/phone-nav-layout.ts` re-exports nothing of the limit (its doc comment says "the top two extras at the most").

Comments and docs that say two (rewrite, not behavior): `PhoneMenuEditor.tsx:72` ("the top two extras at the most"), `phone-nav-layout.ts` doc, `apps/web/lib/phone-menu.ts` doc, `TopBar.tsx:105-111` ("at most two items", "the bar never draws six icons"), `app-shell.test.tsx` comments ~871-886, `docs/DEPLOY.md` lines 4385-4391 ("the top at most 2 own items"), 6414, 6519 ("A top row of six or more slots is unreachable... at most two named top items"), 6581, and `docs/pendencias-backend.md:190` ("o topo até 2 próprios"). Planning artifacts (`.planning/sketches/029*`, phase 12.x docs) are history; leave them.

Catalog: no string hard-codes 2 (`topCount`, `topFull` take `{max}`). `admin.menu.unnamedNote` becomes false and is replaced (UI-D-1098). No `docs`/README/seed/pgTAP/Playwright constant pins the limit (searched `supabase/`, `scripts/`, `apps/web/e2e`, `docs/`, root README).

## Test inventory: what a change will break (item 5)

Will FAIL and must be rewritten (verified by reading each):
| File | Lines | What pins two |
|------|-------|---------------|
| `packages/contracts/tests/branding.test.ts` | 631-644 (`it('the top holds at most 2: 3 is refused, 0 and 2 are accepted'`) | `menu(['home','a'], ['b','c','d'])` expects `'top_too_large'`; now valid; make 3 accepted and 4 refused |
| `apps/api/tests/integration/admin-branding.test.ts` | 579 (REFUSED table `['top_too_large', body(['home','a'], ['b','c','d'])]`) and 671-695 (`'phone menu adjacency: ... the top of 2 is accepted, 3 is 400'`, the 3-key PUT expects 400 `top_too_large`) | three keys are now accepted; use four |
| `apps/web/components/admin/PhoneMenuEditor.test.tsx` | 267-274 (`'Topo do app · 2 de 2 itens extras'`, `placeButton('feed','top').disabled` true, title `'O topo já tem 2 itens extras.'`), 338, 366, 375, 396 (`'1 de 2'`), 360 (`'Topo is refused for the lupa while two named items sit at the top'`), 421-441 (`toBeLessThanOrEqual(2)`), 310 and 447 (`NOTE` = old `unnamedNote`) | the LEGACY fixture (`communities`, `events` + unnamed `feed`) now opens at "2 de 3" with Topo enabled; build a 3-named + unnamed fixture to keep the "full" cases |
| `packages/core/tests/app-shell.test.tsx` | ~889-891 (`DENSE_CLUSTER`), 966-976, 1020-1050 (n=5 table) | new ladder; see geometry table |

Will NOT fail but do not prove what the phase needs (add cases): `apps/web/lib/phone-menu.test.ts` (the CONTEXT names it as pinning two; it does not: its only link to the limit is the closed list of issue codes, `top_too_large` among them, lines 49-56), `apps/web/app/(app)/configuracoes/menu/actions.test.ts` (no three-top case), `apps/web/app/(app)/configuracoes/menu/page.test.tsx` (wires `initial.top` and `unnamed`; add the `search` flag and a three-extras case), `packages/core/tests/nav.test.ts` (keep `phoneChrome` cases green; add `phoneTopRow` cases in a new file), `apps/web/components/profile/ProfileMenu.test.tsx` and `apps/web/lib/profile-menu.test.ts` (unaffected if shortcuts stay out of `profileMenuGroups`), `apps/web/app/(app)/configuracoes/page*.test.tsx` (no existing test touches `data-settings-row`; add one in the style of `page.blocked-row.test.tsx`).

e2e (`apps/web/e2e/shell.spec.ts`): UIC-28 (line 754) uses two named top items + the pill: unaffected. The 320 px backstop (line 701) is the default top: unaffected. New cases belong in `shell.spec.ts` because `e2e/affected-map.json` already maps the `phone-menu` entry (globs `configuracoes/menu/**`, `PhoneMenuEditor*`, `phone-nav-layout*`, `phone-menu*`) to `shell.spec.ts` and `courses-member-area.spec.ts`, and `packages/core/**` (line 21) maps to the whole suite; a NEW `*.spec.ts` must be registered in the map (`apps/web/scripts/e2e-affected.test.ts` imports `findUnmappedSpecs`). The new ProfileMenu/lib files fall under the existing `members-profile` entry (`apps/web/components/profile/**`, `apps/web/lib/profile-menu*`); a new lib file with another name needs a glob. Add the new shortcut-builder file to the `phone-menu` globs.

Catalog tests: no test pins the `admin.menu` key set or `profile.menu` key set (`i18n/messages.test.ts` has no `admin.menu` rows; `videos-messages.test.ts:49` pins `profile.menu.rows.videos.label` only). A new `apps/web/i18n/menu-messages.test.ts` in the style of `google-messages.test.ts` (real translator over the real catalog, exact sentences) is the place for the new strings.

Repo guards the new code can trip: `bash scripts/check-ui-literals.sh` (no pt-BR literal in `.tsx`, no `aria-label="..."`), `pnpm lint` (Biome), `pnpm typecheck`, `pnpm boundaries` (the helper lives in `@rede-social/core/ui` and imports nothing new; web imports `@rede-social/core/ui` as today). `pnpm guard:lanes` is about `set role` in SQL/TS and is irrelevant here; `pnpm guard:hooks`/`guard:workflows` irrelevant. No isolation-inventory change (no new route).

## TopBar geometry re-derived (item 2)

Source constants, verbatim `[VERIFIED: packages/core/ui/TopBar.tsx:65-71, 187]`:
```
const BAR_CLASSES = 'flex h-12 items-center justify-between px-4';
const BAR_CLASSES_DENSE = 'flex h-12 items-center justify-between px-2 min-[360px]:px-4';
const CLUSTER_CLASSES = 'flex shrink-0 items-center gap-1 min-[360px]:gap-3';
const CLUSTER_CLASSES_DENSE =
  'flex shrink-0 items-center gap-0 min-[360px]:gap-1 min-[376px]:gap-2 min-[396px]:gap-3';
const CLUSTER_CLASSES_SEARCH = 'flex shrink-0 items-center gap-0';
const dense = cluster.length >= 5;
```
Home link (`W - 2*padding - (n*44 + 36 + n*gap)`) and pill (`W - 2*padding - (n*44 + 36)`): I recomputed every figure of UI-SPEC section 3 and of the TopBar table; **all match, no mismatch**:
- five icons, 320 px: padding 8, gap 0 → 320-16-256 = **48**; 359 → 87; 360 (16, gap 4) → 360-32-256-20 = **52**. Four icons below 360 (dense padding, gap 0): 320 → **92**, 359 → **131**. UI-SPEC's "Four icons ... 92 px (131 px at 359)" is right.
- pill with five: 320 → 48, 360 → 72, 390 → 102 (the table in TopBar.tsx); with four icons below 360 the pill is 92 at 320 and 131 at 359.
- the OLD ladder gives 48 px at 376 and 396 (376-32-256-40 = 48; 396-32-256-60 = 48): the correction in UI-D-1094 is real.

**New five-icon home-link table (use it to rewrite the pinned test and the TopBar comment)** with `px-2 min-[360px]:px-4` and `gap-0 min-[360px]:gap-1 min-[396px]:gap-2`:
| W | 320 | 359 | 360 | 375 | 376 | 390 | 395 | 396 | 412 | 430 |
|---|-----|-----|-----|-----|-----|-----|-----|-----|-----|-----|
| home link | 48 | 87 | 52 | 67 | 68 | 82 | 87 | 68 | 84 | 102 |
n=3 (108/124/154 at 320/360/390) and n=4 (60/68/98) are unchanged because those bars use `CLUSTER_CLASSES` / `BAR_CLASSES`.

The CONTEXT's premise ("five icons at 320 px leave the logo 48 px; the same row a menu with two named items and one unnamed slot draws today") is confirmed: that case is the existing `fiveSlots()` test (`reels`, `store`, `feed`, `notifications`, `chat`). So D-1086 stands and the UI-SPEC's "condition that would put the choice back to the owner is not met" is correct.

**How `phoneChrome` appends today, exactly** `[VERIFIED: packages/core/ui/nav.ts:398-432]`:
```ts
  const top = [
    ...pick(layout.top),
    ...defaultTop.filter(
      (slot) => isFixedTopSlot(slot) || (!placed.has(slot.key) && !taken.has(slot.key)),
    ),
  ];
```
with `isFixedTopSlot(slot)` = `slot.badge !== undefined` (nav.ts:373-375). So the order is: named top items (layout order), then every default top slot that is a counter OR not named anywhere, in the shell row's order. No cap exists; five is reached with 3 named non-search + 2 counters; a sixth needs an unnamed non-search, non-counter slot (e.g. `explore`, `EXPLORE_SLOT_KEY`, for a menu saved before 12.11-03, or a module turned on later). The unnamed search (`feed`) is the pill, never an icon, so it never overflows.

What must change to enforce the cap (D-1087) and share one rule (UI-D-1092/1093/1095): add `phoneTopRow` (Pattern 1) and nothing else in `nav.ts`; `phoneChrome` stays. TopBar consumes `cluster`, passes `chrome.top` (uncapped) to `AreaMenu` (UI-D-1096), tags the `narrowHidden` link. The profile page and the editor call the same function.

One decision the UI-SPEC leaves implicit: UI-D-1092 says the hidden icon is "the third admin-chosen icon". For a legacy menu (two named + an unnamed non-search slot, five icons today) the third is an UNNAMED slot. The UI-SPEC's first sentence is "Below 360 px it draws at most four", so the helper above hides the third non-counter icon whatever its origin. Recommend that reading (one rule, no case split); it also removes the 48 px home link at 320 px from today's legacy bars. Confirm with the owner as it changes what today's legacy bars show below 360 px (Open Question 1).

## Profile menu details (item 3)

- Page: `apps/web/app/(app)/perfil/page.tsx` (server). It already holds `bootstrap` (role, permissions, modules, tenant.branding) and renders `<ProfileMenu groups={profileMenuGroups({ role, permissions, modules })} />` inside `ProfileHero`'s `actions`. The platform host redirects to `/inicio` before any of this.
- Component: `ProfileMenu` (client): `BottomSheet ... desktopCard`, sections `data-profile-menu-group={group.key}`, rows `data-profile-menu-row={entry.key}`, closes on click. e2e reads `[data-profile-menu-group="management"]` and `[data-profile-menu-row="..."]` (`profile.spec.ts:130-132`), so the new group should use `data-profile-menu-group="shortcuts"` and rows `data-profile-menu-row="shortcut-<key>"`.
- Catalog shape `[VERIFIED: apps/web/messages/pt-BR/profile.json:183-196, 197-250]`: `profile.menu.groups.{account,wallet,participation,management,app}` and `profile.menu.rows.<key>.{label,hint}`; the title is looked up as `t(group.title)` and rows as `t(entry.label)`, `t(entry.hint)`. New: `profile.menu.groups.shortcuts` = "Atalhos do topo", `profile.menu.rows.shortcut.hint` = "Atalho do topo do app" (the label is the nav label, passed already translated).
- `AreaMenu` (UI-D-1096): `export function AreaMenu({ area, slots, counters, profile, pathname })`, lists `slots.filter((slot) => slot.key !== area.key)` after the screens `[VERIFIED: AreaMenu.tsx:55-80]`. Needs no change as long as TopBar keeps passing the uncapped `chrome.top`.

## Settings row and screen on desktop (item 4)

- Row, verbatim `[VERIFIED: apps/web/app/(app)/configuracoes/page.tsx, the "Menu do app" block]`: `<div data-settings-row="menu" className="md:hidden">` wrapping `<Row icon="smartphone" label={t('settings.rows.menu')} href="/configuracoes/menu" trailing={null} />`, inside `{canManageBrand ? ( ... ) : null}`. Removing `className="md:hidden"` (keep the wrapper `div` and its `data-settings-row`, so the attribute hook stays) is the whole change; also fix the comment "the row shows on the phone only".
- Group visibility: the "admin" Group renders when any permission flag is true; `canManageBrand` is `tenant.manage`. On the platform host all flags are false, so nothing renders there.
- `/configuracoes/menu`: `notFound()` for the platform host and for a caller without `tenant.manage`; no `md:` hidden/notFound guard anywhere. The page is `mx-auto flex w-full max-w-[680px] flex-col gap-4`, `PageHeader ... className="md:static md:px-0"`, the editor's cards carry `md:p-6`, `md:px-0`, the phone is `max-w-[340px]`. There is no `configuracoes/layout.tsx`. So the screen already renders on a desktop; nothing but the row hides it. (Real-browser desktop proof stays e2e: `desktop-chromium` project exists.)

## Server side (item 6)

Confirmed: **no migration, no route change, no schema change** beyond the constant. Evidence: `validatePhoneMenu` is the only enforcement and is a pure function in the contract; the stored value is a jsonb key `branding.phoneMenu` with no SQL constraint (`grep` of `supabase/` for `phoneMenu`: none); the three branding writers "carry" the key through `resolveBranding` without re-validating; reading never re-validates (`phoneMenuSchema.optional().catch(undefined)`); `docs/DEPLOY.md:4385-4396` records "no migration". The only server-adjacent artifacts are tests (admin-branding integration, contracts) and the DEPLOY text. API integration suite needs the local stack (`pnpm db:reset`-style steps are the owner's/executor's, not this research's).

## Playwright and viewports (item 7)

- Config `apps/web/playwright.config.ts`: projects `mobile-chromium` (iPhone 14 on Chromium), `pixel-chromium` (only `branding|phase2-smoke` specs), `desktop-chromium`; `workers: 1`, `fullyParallel: false`; `baseURL` `http://rede-demo.localhost:3000`; webServers (Google stub, API on 8787, web on 3000) with `reuseExistingServer: true`. Convention for viewport rows: `test.skip(testInfo.project.name !== 'mobile-chromium', ...)`, `await page.setViewportSize({ width, height: 800 })`, and `test.skip(isRemote, 'local stack only (writes the demo tenant ...)')` for cases that write the tenant [VERIFIED: shell.spec.ts:700-710, 754-760].
- Writing a menu: `setTenantPhoneMenu(slug, menu)` in `e2e/branding-admin.ts` (jsonb write, returns the previous value, a leftover-safe restore), with the module-level `phoneMenuRestore` + `restorePhoneMenu()` in `afterAll` and `finally` (shell.spec.ts:183-198).
- Closest model: UIC-28 (shell.spec.ts:754-838) loops widths 320, 360, 375, 390, 396, 412 and asserts the `a[data-slot]` list, the group `columnGap`, every box ≥ 44 px, no sideways scroll. The phase's rows: same loop plus 359, a menu with three named non-search top items (e.g. `top: ['reels','events','store']`, bar `['home','communities','courses','profile']`, hidden `[]`, valid; `validatePhoneMenu` it first like UIC-28 does): at 320 and 359 the third link `toBeHidden()` and the other four visible with the home link (`[data-shell-brand]`, search hidden so the logo shows: add `'feed'` to `hidden`) ≥ 92 px; from 360 all five visible, home link ≥ 52 px; the page never scrolls sideways. A profile-menu row at 359 vs 360 px (`openProfileMenu` helper style from `profile.spec.ts:69-74`): the shortcut row visible at 359, the group hidden at 360. A desktop-chromium row: admin sees `[data-settings-row="menu"]` on `/configuracoes` and opens `[data-testid="menu-screen"]`.
- Users `users.demoAdmin` / `users.demoMember` (`e2e/fixtures.ts:18-19`), `hosts.demo`, `SEED_PASSWORD`. These specs are WRITTEN, LISTED (`playwright test --list`) and not run by an agent; running them is the owner's ledger (memory: real-device UAT is blocked locally, hosted proofs are his).

## Code Examples

### The Settings row after the change
```tsx
// apps/web/app/(app)/configuracoes/page.tsx — only the class goes; the data attribute hook stays
{canManageBrand ? (
  <div data-settings-row="menu">
    <Row icon="smartphone" label={t('settings.rows.menu')} href="/configuracoes/menu" trailing={null} />
  </div>
) : null}
```
(The `icon`, `label` key and `href` are the current ones, quoted above.)

### TopBar slot link with the narrow rule (proposal)
```tsx
// Source: TopBar.tsx:262-269 (current) + UI-D-1092; the data attribute name is a proposal
const NARROW_HIDDEN = 'hidden min-[360px]:inline-flex';
<Link ... data-slot={slot.key}
  data-shell-narrow-hidden={narrowHidden === slot ? '' : undefined}
  className={cn(slotLinkClasses, narrowHidden === slot && NARROW_HIDDEN, active && 'text-brand')}>
```

### The profile sheet's new group (proposal)
```tsx
// rows: { key, href, icon, label, narrowOnly }, computed on the server; label already translated
<section data-profile-menu-group="shortcuts" className={cn(allNarrowOnly && 'min-[360px]:hidden', 'md:hidden')}>
  <h3 className="mb-2 text-xs font-bold uppercase text-text-tertiary">{t('groups.shortcuts')}</h3>
  <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
    {shortcuts.map((row) => (
      <li key={row.key} className={cn(row.narrowOnly && 'min-[360px]:hidden')}>
        <Link href={row.href} data-profile-menu-row={`shortcut-${row.key}`} className={ROW} onClick={() => setOpen(false)}>
```
(`md:hidden` is the recommendation of Pitfall 4, not the UI-SPEC's text.)

## State of the Art

| Old | Current | When | Impact |
|-----|---------|------|--------|
| Ladder `gap-0 → 1 → 2 → 3` at 360/376/396 | `gap-0 → 1 → 2` at 360/396 | UI-D-1094 (this phase) | home link ≥ 52 px at five icons |
| "At most two" at the top | three | D-1083 | six icons possible only via unnamed slots → cap |

**Deprecated:** the TopBar comment "the bar never draws six icons"/"at most two items" and DEPLOY.md's "A top row of six or more slots is unreachable".

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The helper hides the third NON-COUNTER icon whatever its origin (named or an unnamed append), so a legacy 2-named + unnamed bar also loses its third icon below 360 px | TopBar geometry | The owner may want legacy bars untouched; then restrict the rule to named items and accept 48 px logos on legacy bars |
| A2 | The preview should not draw an unnamed chip for a key the helper puts in `overflow` (or must draw it `size-8`) | Pitfall 7 | Preview clips the avatar placeholder on a 320 px device |
| A3 | `md:hidden` on the "Atalhos do topo" group is wanted (phone-only) | Pitfall 4 | If the owner wants the group on desktop, drop it; UI-D-1095 literally says every width |
| A4 | (VERIFIED, not an assumption) `withTabDots`, `withCollapsingTabs`, `withRailMainSlots`, `withAreas` only add flags/areas and `withConversationsDestination` rewrites only the chat slot (a counter) [VERIFIED: packages/core/ui/nav.ts:291-330, 543; apps/web/lib/chat-nav.ts:32-52], so `/perfil` may skip them | Pitfall 3 | none |
| A5 | Proposed names (`phoneTopRow`, `PHONE_TOP_CLUSTER_MAX`, `data-shell-narrow-hidden`, `shortcut-<key>`) | Patterns | Naming only |

## Open Questions

1. **The third icon of a legacy bar (A1).** UI-D-1092 says "the third admin-chosen icon"; today's legacy menus draw five icons with an unnamed third. Recommendation: one rule on position (hide the third non-counter icon when five are drawn), then the profile group and the editor note follow. Owner confirmation needed because it changes what existing tenants' phones draw below 360 px.
2. **The shortcut group on a computer (A3).** Recommend phone-only (`md:hidden`), consistent with D-1085.
3. **Preview chip of an overflow key (A2).** Recommend not drawing it as a top icon.
4. **UI-D-1099 wording.** "A menu saved with at most two extras opens exactly as before" is not literally true for a legacy bar: it now opens "2 de 3" with "Topo" enabled for the unnamed lupa. This is the intended effect of D-1083, only the existing 12.8-12 tests that assert the disabled button need rewriting.

## Contradictions between CONTEXT/UI-SPEC and the real code

1. **CONTEXT names `phone-menu.test.ts` as pinning "two"; it does not** (`apps/web/lib/phone-menu.test.ts` only lists the issue codes). The real pins are `branding.test.ts`, `admin-branding.test.ts`, `PhoneMenuEditor.test.tsx`, and `app-shell.test.tsx` (ladder).
2. **UI-D-1092's literal `hidden min-[360px]:inline-flex` does not hide on its own** (Pitfall 1, verified by compiling); it only works through `cn`/tailwind-merge.
3. **UI-D-1095 "computed on the server from the same list the top bar reads"**: the bar's list lives in the layout and the client TopBar; `/perfil` must rebuild the nav. And the rows cannot ride in `profileMenuGroups` (catalog-key test).
4. **UI-D-1095 "visible at every width"** would show the group on desktop where the menu does not exist (D-1085).
5. **UI-D-1091 compact row at three extras** does not cover the preview's unnamed chip: three named + one unnamed chip overflows a 320 px device (Pitfall 7).
6. **UI-D-1099 "opens exactly as before"** (Open Question 4).
7. The existing TopBar geometry table and the `shell` tests that carry 376/396 px = 48 px are superseded by UI-D-1094; nothing else in UI-SPEC section 3's arithmetic disagrees with the code.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node | all tests | ✓ | v24.14.0 | — |
| pnpm | all commands | ✓ | 12.4.1 | — |
| vitest, playwright (apps/web), biome, turbo | tests, lint, boundaries | ✓ | `ls node_modules/.bin`, `apps/web/node_modules/.bin` | — |
| Local Supabase stack + API + web dev server | `admin-branding` integration, Playwright | not probed (forbidden here: no db commands, no dev server) | — | integration and e2e are written and listed; running them is the executor's/owner's step |
| `gsd-tools.cjs` | commit | ✓ `.claude/gsd-core/bin/gsd-tools.cjs` | — | — |

## Validation Architecture

> `workflow.nyquist_validation` is `true` in `.planning/config.json`.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 5 (contracts, core, web, api unit + integration), Testing Library + happy-dom per file (`// @vitest-environment happy-dom`), Playwright (web e2e) |
| Config files | `packages/contracts/vitest.config.ts`, `packages/core/vitest.config.ts` (include `tests/**/*.test.{ts,tsx}`), `apps/web/vitest.config.ts` (include `**/*.test.{ts,tsx}`, alias `@`), `apps/api/vitest.config.ts`, `apps/web/playwright.config.ts` |
| Quick run (contracts) | `pnpm --filter @rede-social/contracts exec vitest run tests/branding.test.ts` |
| Quick run (core) | `pnpm --filter @rede-social/core exec vitest run tests/nav.test.ts tests/app-shell.test.tsx tests/area-menu.test.tsx` |
| Quick run (web) | `pnpm --filter @rede-social/web exec vitest run components/admin/PhoneMenuEditor.test.tsx components/profile/ProfileMenu.test.tsx lib/phone-menu.test.ts lib/profile-menu.test.ts` and `"app/(app)/configuracoes"` |
| API integration, one file | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/admin-branding.test.ts` (needs the local stack; run pgTAP first per memory; `pnpm test:integration -- file` does not filter) |
| Full suite | `pnpm turbo typecheck test`, then `pnpm lint` (includes `scripts/check-ui-literals.sh`), `pnpm boundaries` |
| e2e list | `pnpm --filter @rede-social/web exec playwright test --list` (specs written, not run by an agent) |

Verified in this session: the scripts `lint`, `typecheck`, `test`, `boundaries`, `e2e` exist in `package.json`/`apps/web/package.json`; the four test files named in the quick commands exist (`git`-tracked paths listed above); `playwright`, `vitest`, `biome`, `turbo` binaries exist.

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| MENU-01 | limit 3 accepted, 4 refused; bar rule unchanged | contracts unit | `pnpm --filter @rede-social/contracts exec vitest run tests/branding.test.ts` | ✅ edit existing |
| MENU-01/02 | API accepts 3, refuses 4, stored menu untouched | API integration | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/admin-branding.test.ts` | ✅ edit existing |
| MENU-02 | a menu with 3 top items round-trips through the bootstrap | API integration | `VIDEO_PROVIDER=fake pnpm --filter @rede-social/api exec vitest run tests/integration/bootstrap.test.ts` | ✅ add a case (19. already reads a saved menu) |
| MENU-03 | "n de 3", Topo disabled at 3, unnamed never over limit, Save never `top_too_large` | web component | `pnpm --filter @rede-social/web exec vitest run components/admin/PhoneMenuEditor.test.tsx` | ✅ rewrite pinned cases |
| MENU-04 | row drawn without `md:hidden`, gate kept, absent on platform | web page test (static markup) | `pnpm --filter @rede-social/web exec vitest run "app/(app)/configuracoes/page.menu-row.test.tsx"` | ❌ Wave 0 |
| MENU-05 | screen has no desktop guard; copy lines unchanged | web catalog + page test | `pnpm --filter @rede-social/web exec vitest run "app/(app)/configuracoes/menu/page.test.tsx" i18n/menu-messages.test.ts` | ✅ extend / ❌ Wave 0 |
| MENU-05 | the row and screen open on a computer | e2e (desktop-chromium) | `pnpm --filter @rede-social/web exec playwright test shell.spec.ts -g "Menu do app" --project=desktop-chromium` | ❌ Wave 0 (written, not run) |
| MENU-06 | compact preview at 3, byte-for-byte at ≤2 | web component | PhoneMenuEditor.test.tsx | ✅ add |
| MENU-07 | helper: cap, search not an icon, narrowHidden, overflow, counters never leave, phoneChrome unchanged | core unit | `pnpm --filter @rede-social/core exec vitest run tests/phone-top-row.test.ts tests/nav.test.ts` | ❌ Wave 0 (`phone-top-row.test.ts`) |
| MENU-08 | narrow-hidden link classes, `cn` result has `hidden` and no bare `inline-flex`, dense by full length | core component | `pnpm --filter @rede-social/core exec vitest run tests/app-shell.test.tsx` | ✅ add |
| MENU-08 | the third icon is hidden at 320/359, shown at 360 | e2e (mobile-chromium) | `pnpm --filter @rede-social/web exec playwright test shell.spec.ts -g "three extras"` | ❌ Wave 0 (written, not run) |
| MENU-09 | sixth unnamed slot not in the cluster, kept by AreaMenu, listed as overflow | core unit + component | `tests/phone-top-row.test.ts`, `tests/area-menu.test.tsx` | ❌ / ✅ add |
| MENU-10 | new ladder constants and the n=5 table | core component | `tests/app-shell.test.tsx` | ✅ rewrite |
| MENU-11 | shortcuts group first, narrow rows `min-[360px]:hidden`, group hidden when all narrow, none when empty, closes sheet | web component | `pnpm --filter @rede-social/web exec vitest run components/profile/ProfileMenu.test.tsx` | ✅ add |
| MENU-11 | the page computes shortcuts from the saved layout | web page test | `pnpm --filter @rede-social/web exec vitest run "app/(app)/perfil/page.test.tsx"` | ✅ add (file exists) |
| MENU-11 | row visible at 359, group hidden at 360 | e2e | `shell.spec.ts`/`profile.spec.ts` (mobile-chromium) | ❌ written, not run |
| MENU-12 | sandwich lists every top item incl. overflow | core component | `tests/area-menu.test.tsx` | ✅ add |
| MENU-13 | note, ring, accessible name, row note only when helper says | web component | PhoneMenuEditor.test.tsx | ✅ add |
| MENU-14 | new strings exact, no literal in `.tsx` | catalog test + guard | `pnpm --filter @rede-social/web exec vitest run i18n/menu-messages.test.ts`; `bash scripts/check-ui-literals.sh` | ❌ Wave 0 / ✅ script |
| MENU-15 | member's phone follows the saved 3-extras menu | e2e | `shell.spec.ts` (member login after `setTenantPhoneMenu`) | ❌ written, not run |
| MENU-16 | DEPLOY release note present | doc check (grep in verify) | `grep -n "phone menu" docs/DEPLOY.md` | doc task |
| MENU-17 | gates green | all | `pnpm turbo typecheck test && pnpm lint && pnpm boundaries` | ✅ |

### Sampling Rate
- **Per task commit:** the touched unit file(s) only (commands above).
- **Per wave merge:** `pnpm --filter @rede-social/contracts exec vitest run`, `pnpm --filter @rede-social/core exec vitest run`, `pnpm --filter @rede-social/web exec vitest run <touched dirs>`; `pnpm lint`.
- **Phase gate:** `pnpm turbo typecheck test` + `pnpm lint` + `pnpm boundaries`; API integration file by name; Playwright specs listed. Memory: the whole-web gate has a known flaky `BannerForm` aria-busy case (rerun alone 3x before blaming this phase).

### Wave 0 Gaps
- [ ] `packages/core/tests/phone-top-row.test.ts` — MENU-07/08/09
- [ ] `apps/web/app/(app)/configuracoes/page.menu-row.test.tsx` — MENU-04 (model: `page.blocked-row.test.tsx`)
- [ ] `apps/web/i18n/menu-messages.test.ts` — MENU-14 (model: `google-messages.test.ts`)
- [ ] a shortcut-builder unit test (`apps/web/lib/<new file>.test.ts`) — MENU-11
- [ ] e2e cases inside `apps/web/e2e/shell.spec.ts` (no new spec file, so `affected-map.json` needs only the new lib file glob added to the `phone-menu` entry)
- [ ] no framework install needed

## Security Domain

`security_enforcement` is not set to false; ASVS review (the phase adds no endpoint and no data):
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | unchanged |
| V3 Session | no | unchanged |
| V4 Access Control | yes (unchanged, must stay) | the Settings row and the screen keep `tenant.manage`; the PUT keeps `requirePermission`; the new profile shortcuts are navigation only (destinations keep their own guards, same stance as `profile-menu.ts`: "The menu is navigation, never access control") |
| V5 Input Validation | yes | `phoneMenuSchema` (strict, key regex, 16 per list) + `validatePhoneMenu` on both web action and API; the saved menu is never trusted for hrefs (hrefs come from the shell's own nav, never from the stored keys) |
| V6 Cryptography | no | — |

| Pattern | STRIDE | Mitigation |
|---------|--------|------------|
| A forged top key pointing nowhere | Tampering | unknown keys are ignored by `phoneChrome` (`items.get(key)` → skipped), never rendered as a link |
| A member sees a shortcut to a screen they cannot open | Information disclosure | rows derive from `shellTabs(bootstrap)` which is already role-aware; the destination page keeps its own guard |
| Tenant leakage through the menu | Information disclosure | the menu is in the tenant's own brand, read from the caller's own bootstrap; no new cross-tenant path |

No new route, so no isolation-inventory entry; the existing `phase 12.3 sweep: phone menu` cases cover PUT/DELETE.

## Sources

### Primary (HIGH confidence): files opened this session
- `packages/contracts/src/branding.ts` (195-265, 305-320), `packages/core/ui/TopBar.tsx` (whole), `packages/core/ui/nav.ts` (170-230, 335-432), `packages/core/ui/AreaMenu.tsx` (1-140), `apps/web/components/admin/PhoneMenuEditor.tsx` (whole), `apps/web/lib/phone-nav-layout.ts`, `apps/web/lib/phone-menu.ts`, `apps/web/lib/profile-menu.ts`, `apps/web/components/profile/ProfileMenu.tsx`, `apps/web/app/(app)/perfil/page.tsx`, `apps/web/app/(app)/configuracoes/page.tsx`, `.../menu/page.tsx`, `.../menu/actions.ts`, `apps/web/app/(app)/layout.tsx` (100-290), `apps/web/lib/shell-tabs.ts` (1-80), `packages/core/server/platform/branding.ts` (660-700)
- Tests: `packages/contracts/tests/branding.test.ts` (615-660), `apps/api/tests/integration/admin-branding.test.ts` (560-700), `apps/web/components/admin/PhoneMenuEditor.test.tsx` (1-460), `packages/core/tests/app-shell.test.tsx` (780-800, 870-1060, 1340-1445), `apps/web/lib/profile-menu.test.ts`, `apps/web/components/profile/ProfileMenu.test.tsx`, `apps/web/app/(app)/configuracoes/menu/page.test.tsx`, `.../menu/actions.test.ts`, `apps/web/lib/phone-menu.test.ts`, `apps/web/e2e/shell.spec.ts` (180-200, 696-840), `apps/web/e2e/branding-admin.ts`, `apps/web/playwright.config.ts`, `apps/web/e2e/affected-map.json`
- Catalog and docs: `apps/web/messages/pt-BR/admin.json` (menu block), `profile.json` (menu block), `profile.menuVideos.json`, `apps/web/i18n/messages.ts`, `scripts/check-ui-literals.sh`, `docs/DEPLOY.md` (4380-4420, 6405-6420, 6500-6585), `docs/pendencias-backend.md:188-190`
- Local CSS compile of `tailwindcss@4.3.3` and `tailwind-merge@3.7.0` (scratchpad script, output quoted in Pitfall 1)

### Secondary / Tertiary
- None: no web search was needed; no external library is involved.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH, nothing new.
- Architecture: HIGH for the shared helper and the `/perfil` rebuild (read the code); MEDIUM on A1-A4 (owner/UI choices).
- Pitfalls: HIGH (Pitfall 1 reproduced; 7 computed from the shipped classes).

**Research date:** 2026-12-22
**Valid until:** 30 days (the code is stable; revisit if 12.x phases touch `TopBar.tsx` or `phoneChrome`).
