# Phase 15: Menu do app configurável pelo admin do tenant - Context

**Gathered:** 2026-12-22
**Status:** Ready for planning

<domain>
## Phase Boundary

The tenant's admin chooses which items appear in the phone's bottom menu (at most 6) and in the top menu (at most 3). **The screen already exists**: Configurações › Menu do app (`/configuracoes/menu`), built in Phase 12.3 plan 16 (D-695..D-698). Today it holds 2 to 6 items in the bottom bar and at most **2** admin-chosen items at the top, by drag, with a phone preview, one menu for every member and role, on the phone only. This phase is therefore an **adjustment of that screen**, not a new screen:

1. The top limit goes from 2 to 3 admin-chosen items. The bottom bar limit (6) is already what the owner asked for and does not change.
2. The "Menu do app" row in Configurações is reachable from a computer too (today it is hidden there, so an admin who configures from a desktop cannot find the screen).
3. The top of a very narrow phone keeps working with three extras.

Out of the phase: any change to the desktop's own menu (rail and header), a new screen, new items to choose from, per-role menus.

</domain>

<decisions>
## Implementation Decisions

### What the phase is
- **D-1082:** The phase adjusts the existing "Menu do app" screen (`/configuracoes/menu`, `PhoneMenuEditor`); it builds no second screen. The owner was shown that the screen exists, and chose "Ajustar a que existe" over a different screen and over extending the menu to the computer. Nothing about the editor's model changes: three lists (`bar`, `top`, `hidden`), one menu per tenant for every role and language (D-698), saved in the tenant's brand (`branding.phoneMenu`).

### The limits
- **D-1083:** The top holds up to **3** items the admin chooses (`PHONE_TOP_MAX` 2 → 3, in `packages/contracts/src/branding.ts`, the one constant the API's `validatePhoneMenu` and the editor both read). The 3 are counted APART from Notificações and Mensagens: those two counter slots stay always at the top, cannot be removed, and do not count (the owner chose "3 itens escolhidos" over "3 no total" and over "3 in total with the two removable"). The bottom bar stays 2 to 6 (`PHONE_BAR_MIN`, `PHONE_BAR_MAX = 6`, unchanged). A menu saved today (at most 2 at the top) stays valid: no migration, no rewrite of stored values. — **Reversibility:** costly — once a tenant saves three top items, lowering the constant again makes that saved menu fail `validatePhoneMenu` (`top_too_large`) until the admin edits it.

### Where the screen is found
- **D-1084:** The "Menu do app" row in Configurações is shown on the computer as well as on the phone (today `className="md:hidden"` on `data-settings-row="menu"` in `apps/web/app/(app)/configuracoes/page.tsx`). The screen opens on a computer with the phone preview, which is how an admin on a desktop arranges the phone. The row keeps Marca's gate (`tenant.manage`).
- **D-1085:** The menu remains **phone-only**: the desktop's rail and header do not read it, and the screen's own lines stay true ("Vale só no celular. Todos os membros veem este menu."; "No computador, o menu continua o mesmo."). The owner did not ask for the desktop menu to be configurable; that is a deferred idea.

### A very narrow phone
- **D-1086:** From 360 px wide, the top draws all three admin-chosen items. **Below 360 px it draws two**, and the third is not drawn at the top. The owner chose this on the reading that three extras plus Notificações, Mensagens and the avatar do not fit a 320 px phone beside the logo or the search pill. **Guardrail:** an item the admin put at the top never becomes unreachable on a narrow phone; where the third item goes instead (the profile/avatar menu, an area menu, a shortcut list) is for the UI-SPEC and the research to choose. The `/apps` page is announced and not built (`apps/web/app/(app)/apps/page.tsx`), so it cannot be the only door. — **Reversibility:** reversible — it is one width rule in `TopBar`/`phoneChrome` plus its words.
  - **Premise to re-measure (flagged to the owner on 2026-12-22):** the TopBar's own geometry table (`packages/core/ui/TopBar.tsx`, "How many icons the bar draws") counts the cluster WITHOUT the avatar and already covers five icons: at 320 px a five-icon cluster leaves the pill or the logo 48 px (the same row a saved menu with two named items and one unnamed top slot already draws today). Three extras plus the two counters is **five** icons, so this phase does not exceed the measured geometry; six arises only if a slot the menu does not name is appended after three named ones (D-1087). The 360 px rule was chosen on the first reading ("quase some"); the UI-SPEC measures it again and, if five icons at 320 px reads acceptably, puts the choice back to the owner (always three) before the plan relies on it.

### Unnamed slots at the top
- **D-1087:** The top never draws more icons than the geometry table measures (five in the cluster, beside the avatar). `phoneChrome` appends after the named top items every top slot the saved menu does not name (for example a module turned on later); with three named items that could make a sixth icon. The unnamed slot that would be the sixth stays out of the top until the admin places it, and the editor keeps such a key unnamed, in none of the three lists, as 12.8-12 already does (`unnamedTopKeys`), so the editor never opens over its own limit and fails its first Save. The mechanics are the researcher's and planner's.

### Claude's Discretion
- The words: `topCount` ("{n} de {max} itens extras") and `topFull` ("O topo já tem {max} itens extras.") already take `{max}` from the constant, so the editor's copy follows the new number with no new string; any new line (the narrow-phone note, if the UI-SPEC wants one) is pt-BR in the catalog (`apps/web/messages/pt-BR/admin.json`), never a literal.
- Where the third item goes below 360 px (D-1086), within the guardrail.
- How the preview shows a narrow phone.
- Which of the existing tests pin "two" (`PhoneMenuEditor.test.tsx`, `phone-menu.test.ts`, `admin-branding.test.ts`, `branding.test.ts`) and how they are updated.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### The existing screen and its rules
- `.planning/phases/12.3-pendencias-de-backend-do-front-de-novembro/12.3-CONTEXT.md` — D-695..D-698: the menu is kept in the tenant's brand, one for every role and language, phone only.
- `.planning/phases/12.3-pendencias-de-backend-do-front-de-novembro/12.3-16-PLAN.md` and `12.3-16-SUMMARY.md` — how the API route, the contract and the editor were built.
- `.planning/phases/12.3-pendencias-de-backend-do-front-de-novembro/12.3-UI-SPEC.md` — the editor's design contract (bar, top, "Itens do menu", preview).
- `packages/contracts/src/branding.ts` (the "phone menu" block: `PHONE_BAR_MIN`, `PHONE_BAR_MAX`, `PHONE_TOP_MAX`, `PHONE_MENU_BAR_ONLY`, `PHONE_MENU_NEVER_TOP`, `validatePhoneMenu`, `PHONE_MENU_ISSUES`) — the one place the limits live.
- `apps/api/src/routes/admin/branding.ts` — `PUT`/`DELETE /v1/admin/branding/phone-menu`, `tenant.manage`.
- `apps/web/components/admin/PhoneMenuEditor.tsx`, `apps/web/app/(app)/configuracoes/menu/page.tsx`, `apps/web/app/(app)/configuracoes/menu/actions.ts`, `apps/web/lib/phone-menu.ts`, `apps/web/lib/phone-nav-layout.ts` (`unnamedTopKeys`, `placementAllowed`) — the editor and its client.
- `apps/web/messages/pt-BR/admin.json` (the `menu` block) and `apps/web/messages/pt-BR/app.json` (`settings.rows.menu`) — the screen's words.

### How the phone draws the menu
- `packages/core/ui/nav.ts` — `PhoneLayout`, `phoneChrome`, `phoneBarItems`, `isFixedTopSlot`, `withPhoneLayout`.
- `packages/core/ui/TopBar.tsx` — the geometry table (icons in the cluster, pill and logo widths at 320 / 360 / 390 px, the `min-[360px]` ladder, 44 px targets) that D-1086 and D-1087 depend on.
- `packages/core/ui/BottomNav.tsx` — the bottom bar (six items fit 320 px).
- `apps/web/lib/shell-tabs.ts` — the host's tabs and slots (Ferramentas, Explorar, the apps square).
- `apps/web/app/(app)/configuracoes/page.tsx` — the Settings row (`data-settings-row="menu"`, `md:hidden`) D-1084 changes.

### Earlier decisions that touch the same row and bar
- `.planning/phases/12.8-busca-de-publicacoes-pela-lupa-do-header/` (plan 12, D-945, UI-D-936 rule 4) — the unnamed top key and the editor that must not open over its own limit.
- `.planning/phases/12.11-ajustes-de-tela/12.11-CONTEXT.md` — D-986 (Explorar is a slot the admin places, hides or moves in Menu do app), UI-D-978/979 (the search pill at the top).

No external specs — the requirements are the owner's request and the decisions above.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `PhoneMenuEditor`: already counts and refuses by `PHONE_TOP_MAX` (`topFull`, `topCount`), so most of the editor follows the constant.
- `validatePhoneMenu` + `PHONE_MENU_ISSUES`: the shared rule, applied by the API and the web; `top_too_large` already exists.
- `phoneChrome` / `unnamedTopKeys`: the placement and the "unnamed key" handling D-1087 relies on.

### Established Patterns
- The limits are contract constants, never redefined in the web (the 12.3-16 rule).
- The saved menu is JSON in the tenant's brand and is never rewritten or sorted by the server; unknown keys are kept.
- The TopBar's geometry is chosen by the cluster's icon count with plain string constants, and every target stays 44 px.

### Integration Points
- `packages/contracts/src/branding.ts` (constant) → `apps/api` (validation) → `apps/web` editor → `TopBar`/`phoneChrome` (drawing).
- `apps/web/app/(app)/configuracoes/page.tsx` (the row) → `/configuracoes/menu`.
- The bootstrap carries `branding.phoneMenu` to every role, so the member's phone applies the new top on its next load.

</code_context>

<specifics>
## Specific Ideas

The owner's words (2026-12-22): "o admin do tenant deverá ter uma tela para escolher quais itens irão aparecer no menu inferior (max 6) e no menu superior (max 3)". He did not know the screen existed; shown it, he kept it and asked for the top limit of 3 and for the row to be findable from a computer.

</specifics>

<deferred>
## Deferred Ideas

- Letting the admin configure the desktop's own menu (rail and header). The owner kept the menu phone-only for this phase.
- Letting the admin remove Notificações or Mensagens from the top (offered and not chosen).
- The `/apps` page (announced, not built) as a home for items that do not fit.

</deferred>

---

*Phase: 15-menu-do-app-configuravel-pelo-admin-do-tenant*
*Context gathered: 2026-12-22*
