---
phase: quick-261217-nsg
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/components/soon/SoonBoard.tsx
  - apps/web/components/soon/SoonBoard.test.tsx
  - apps/web/app/(app)/ferramentas/page.tsx
  - apps/web/app/(app)/apps/page.tsx
  - apps/web/app/(app)/apps/page.test.tsx
  - apps/web/messages/pt-BR/tools.json
  - apps/web/messages/pt-BR/apps.json
  - apps/web/messages/pt-BR/admin.json
  - apps/web/lib/shell-tabs.ts
  - apps/web/lib/shell-tabs.test.ts
  - apps/web/components/admin/PhoneMenuEditor.tsx
  - apps/web/components/admin/PhoneMenuEditor.test.tsx
  - packages/core/ui/nav.ts
  - packages/core/ui/BottomNav.tsx
  - packages/core/ui/AppShell.tsx
  - packages/core/tests/bottom-nav-hub.test.tsx
  - packages/core/tests/app-shell.test.tsx
  - packages/core/tests/nav.test.ts
  - scripts/check-static-routes.sh
  - apps/web/e2e/shell.spec.ts
  - apps/web/e2e/phase2-smoke.spec.ts
  - apps/web/e2e/phase4-smoke.spec.ts
  - apps/web/e2e/phase5-smoke.spec.ts
  - apps/web/e2e/phase6-smoke.spec.ts
autonomous: true
requirements: []
tags: [feat, front, shell, em-breve, quick]

estimate:
  tokens: 60000
  raw_tokens: 60000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "Any signed-in user of a tenant (member, admin_tenant, support_tenant) opens /ferramentas and sees a large 'Em breve' badge in the tenant's brand colour, a hero saying it will be a showcase of the community's tools with price and contact, and three generic cards (two tall, one wide). No photo, no product name, no price, no link."
    - "/apps shows the same large 'Em breve' and, under 'O que vai ter aqui', preview cards in the order Eventos, Loja, Descobrir, Cursos, Desafios. Eventos, Loja and Cursos exist only when that module is enabled with a nav entry; Descobrir and Desafios always. No card is a link and there is no red dot (decision 4)."
    - "On the phone the bottom bar has a Ferramentas tab (wrench) after Comunidades, else after Início, and a fixed apps square beside the pill that opens /apps and is aria-current there. No existing tab is removed. The square goes away when the bar folds, and with the whole bar on keyboard, modal and task screens (decision 5)."
    - "The desktop rail lists Ferramentas; the apps square exists only on the phone; the platform (super_admin) shell is unchanged (decisions 5 and 7)."
    - "'Menu do app' lists Ferramentas as a movable item. When the bar holds more than the six the contract accepts, the editor says so and how many to take out, instead of the generic rules error. No API, contract, database, manifest or flag change."
    - "Every pt-BR string lives in apps/web/messages/pt-BR/; no file from reference/ and no client content is copied or committed (decision 3)."
  artifacts:
    - path: "apps/web/components/soon/SoonBoard.tsx"
      provides: "the shared 'Em breve' hero plus 2-column card preview"
      contains: "data-soon-badge"
    - path: "apps/web/app/(app)/ferramentas/page.tsx"
      provides: "the Ferramentas coming-soon page"
      contains: "SoonBoard"
    - path: "apps/web/app/(app)/apps/page.tsx"
      provides: "the Apps coming-soon page"
      contains: "SoonBoard"
    - path: "packages/core/ui/BottomNav.tsx"
      provides: "the optional apps square beside the bar pill"
      contains: "data-shell-hub"
    - path: "apps/web/lib/shell-tabs.ts"
      provides: "the Ferramentas tab and the apps square entry for every tenant caller"
      contains: "/ferramentas"
  key_links:
    - from: "apps/web/lib/shell-tabs.ts"
      to: "packages/core/ui/BottomNav.tsx"
      via: "ShellNav.hub, preserved by every with* helper and handed over by AppShell"
      pattern: "hub=\\{nav\\.hub\\}"
    - from: "apps/web/lib/shell-tabs.ts"
      to: "packages/core/ui/nav.ts"
      via: "the icon name 'wrench' resolved by iconFor (an unknown name silently becomes the grid glyph)"
      pattern: "wrench"
---

<objective>
Add two "Em breve" pages to the app, Ferramentas (`/ferramentas`) and Página de Apps (`/apps`), with their phone navigation, following the local visual mock. Front-end only.

Purpose: the owner wants both destinations visible now, clearly marked as coming soon ("POR AGORA paginas com 'Em Breve'... so front mesmo... uma indicacao forte de que estará 'Em breve'"). Ferramentas will later be "vitrine das ferramentas do cliente, com preço e contato"; Apps will be "botão que abre cards de Eventos, Loja, Cursos e outros".
Output: two pages sharing one presentational component, a Ferramentas tab, an apps square beside the phone bar, the "Menu do app" editor coping with seven bar items, tests and updated e2e expectations.
</objective>

<execution_context>
@/Users/igorvboas/Library/Developer/TRIA/rede_social/.claude/gsd-core/workflows/execute-plan.md
@/Users/igorvboas/Library/Developer/TRIA/rede_social/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.claude/CLAUDE.md
@apps/web/AGENTS.md
@apps/web/lib/shell-tabs.ts
@packages/core/ui/BottomNav.tsx

Before writing code, read the Next.js guides this needs under `apps/web/node_modules/next/dist/docs/01-app/`: `01-getting-started/03-layouts-and-pages.md`, `01-getting-started/14-metadata-and-og-images.md`, `03-api-reference/04-functions/not-found.md`.

Visual model, READ ONLY and git-excluded (take the layout and behaviour, never its photos, names, prices or texts; the repo is public and the app is white-label):
`reference/mock-v2/apps/web/app/(app)/apps/page.tsx`, `reference/mock-v2/apps/web/app/(app)/ferramentas/page.tsx`, `reference/mock-v2/apps/web/lib/phone-nav.ts`, and the `hub` prop plus `HubButton` in `reference/mock-v2/packages/core/ui/BottomNav.tsx`.

Facts read at planning time:
- `shellTabs()` returns `ShellNav` and is shared by `app/(app)/layout.tsx` and `configuracoes/menu/page.tsx`. It returns early when the caller gets no Explorar entry: whatever is added for everyone must be applied on BOTH return paths.
- Every `with*` nav helper (and `withConversationsDestination`) spreads `...nav`, so a new optional `ShellNav` field survives the layout's chain. The platform branch of the layout builds its own nav and gets nothing.
- `BottomNav` draws `phoneChrome(tabs, slots, layout).bar`, which includes the Loja (`phoneTab`), so the school tenant's bar already has six items (Início, Comunidades, Cursos or Membros, Reels, Eventos, Loja). With Ferramentas it has seven.
- The saved phone menu (contract `phoneMenuSchema` and `validatePhoneMenu`, run by the web action and the API) ACCEPTS the new key `tools` (unknown keys are kept). It REJECTS a bar of more than six (`PHONE_BAR_MAX`, `bar_too_large`). Do not change the contract or the API. The default (never saved) menu is not validated, so it draws seven; Task 3 makes the editor explain the limit.
- A school with a saved menu that does not name `tools` gets it appended at the end of its bar (existing `phoneChrome` behaviour).
- Tokens: `bg-brand`, `text-on-brand`, `bg-brand-soft`, `bg-card`, `bg-button`, `text-on-button` flip correctly in dark.
</context>

<tasks>

<task type="tracer">
  <name>Task 1: Ferramentas end to end (shared "Em breve" board, page, strings, tab)</name>
  <files>apps/web/components/soon/SoonBoard.tsx, apps/web/components/soon/SoonBoard.test.tsx, apps/web/app/(app)/ferramentas/page.tsx, apps/web/messages/pt-BR/tools.json, apps/web/lib/shell-tabs.ts, apps/web/lib/shell-tabs.test.ts, packages/core/ui/nav.ts, packages/core/tests/nav.test.ts</files>
  <behavior>
    - SoonBoard: draws the badge text inside `[data-soon-badge]`, one h1, the heading, one `li[data-soon-card]` per card, and no anchor. Wide rhythm by index i of n cards: `i % 3 === 2`, or `i % 3 === 0` and i is the last. So n=2 none wide, n=3 the third, n=4 the third and fourth, n=5 the third only.
    - shellTabs: the `tools` tab (href /ferramentas, icon wrench, label Ferramentas) sits right after `communities`, after `home` when there is no communities tab, and is present for every permission set, including one with neither social nor moderation permission.
    - iconFor('wrench') is not the LayoutGrid fallback.
  </behavior>
  <action>
Create `SoonBoard`, a server-compatible presentational component (no 'use client', props only, per decisions 2 and 3). Props: `badge`, `title`, `body`, `heading`, optional `note`, and `cards` (each `key`, `icon` as a lucide-react component, `title`, `description`). Layout, ported from the mock without photos: a column with gap-3, `px-4 pt-3 pb-6 md:px-0`. Hero `header`: relative, rounded-2xl, `border border-border bg-brand-soft`, padded, no fixed aspect ratio (a fixed one clips at 320px). Inside it, in order: the badge, the h1 (`text-3xl font-bold text-text`), the body (`text-sm text-text-secondary`), and the mock's short brand bar along the bottom-left edge. The badge is the STRONG mark decision 2 asks for, not the neutral `ComingSoonPill`: a `w-fit` rounded-full `bg-brand text-on-brand` pill with `text-2xl font-extrabold uppercase tracking-wide`, roughly `px-5 py-2.5`, a shadow, an aria-hidden Clock icon and `data-soon-badge`. Below the hero: an h2 with `heading`, then a `ul` of two columns. Each card is an `li` with `data-soon-card={key}` and `data-wide` when wide: `rounded-2xl border border-border bg-card p-3`, the icon in a `bg-brand text-on-brand` circle at the top, title and description at the bottom; tall cards `aspect-[5/6]`, wide ones `col-span-2` with a min height. No `overflow-hidden` on cards, no link, no hover effect, no dot. `note`, when given, is a small tertiary line after the grid.

Create `tools.json` with root key `tools`: `nav` and `title` "Ferramentas"; `soon` "Em breve"; `body` "Aqui vai ficar a vitrine das ferramentas da sua comunidade, cada uma com preço e contato."; `heading` "O que vai ter aqui"; `cards.showcase` "Vitrine" / "As ferramentas da comunidade em um só lugar."; `cards.price` "Preço" / "Quanto custa cada uma, à vista de todos."; `cards.contact` "Contato" / "Um jeito direto de falar sobre a ferramenta que interessar." (each card has `title` and `description`). No invented tool names or prices (decision 3).

Create `app/(app)/ferramentas/page.tsx`: `generateMetadata` titles it from `tools.title`; the component calls `notFound()` when `getHostTenant()` answers platform mode (same gate style as `configuracoes/menu/page.tsx`), awaits `requireBootstrap()` (keeps the route dynamic and authenticated, decision 1) and renders `SoonBoard` with the three cards (Wrench, Tag, MessageCircle). No `[slug]` route.

In `shell-tabs.ts` add a small helper that splices the `tools` entry into `nav.tabs` after `communities`, else after `home`, label `tRoot('tools.nav')`, and apply it to the nav BEFORE the Explorar early return (decisions 5 and 7). Update the docblock. In `packages/core/ui/nav.ts` import `Wrench` from lucide-react and register it as `wrench` in `ICONS`.

In `shell-tabs.test.ts` add the cases from the behavior block and fix the existing "a saved menu's order wins on the phone" expectation: the unnamed `tools` is now appended, so the bar is `home, explore, profile, tools`. Add the icon case to `nav.test.ts`. `SoonBoard.test.tsx` can render with `renderToStaticMarkup` in the node environment.
  </action>
  <verify>
    <automated>pnpm --filter @rede-social/web exec vitest run components/soon lib/shell-tabs.test.ts i18n && pnpm --filter @rede-social/core exec vitest run tests/nav.test.ts && pnpm --filter @rede-social/web typecheck; echo "exit=$?"</automated>
  </verify>
  <done>Exit 0 and no "Errors" line in either vitest summary; /ferramentas exists, the nav carries the Ferramentas tab with the wrench icon for every tenant caller, committed atomically (`feat(quick-261217-nsg): ...`).</done>
</task>

<task type="auto">
  <name>Task 2: Página de Apps and the apps square beside the phone bar</name>
  <files>packages/core/ui/nav.ts, packages/core/ui/BottomNav.tsx, packages/core/ui/AppShell.tsx, packages/core/tests/bottom-nav-hub.test.tsx, packages/core/tests/app-shell.test.tsx, apps/web/lib/shell-tabs.ts, apps/web/lib/shell-tabs.test.ts, apps/web/app/(app)/apps/page.tsx, apps/web/app/(app)/apps/page.test.tsx, apps/web/messages/pt-BR/apps.json</files>
  <behavior>
    - With `hub`: the nav holds a link named by `hub.label`, `data-shell-hub`, after the row links; `aria-current="page"` on /apps and its sub-paths only; the row wrapper (`data-shell-row`) carries `glass-bar` and the nav itself does not.
    - Without `hub`: markup as today (nav has `glass-bar`, no `data-shell-row`, no `data-shell-hub`).
    - Folded on Comunidades: no hub link, the collapse button present, the nav carries `glass-bar`; scrolling up brings the hub back. On the media tab the nav is dark and the hub is inside it.
    - AppShell with `nav.hub`: the bottom nav has it, the rail does not.
    - shellTabs: `hub` = key apps, href /apps, icon layout-grid, label Apps, for every permission set; it is not in `tabs` or `topbar`.
    - /apps: all modules on gives cards events, store, discover, courses, challenges; none on gives discover, challenges; no anchor in the markup; "Em breve" present; platform host is notFound.
  </behavior>
  <action>
Kernel: add optional `hub?: NavItem` to `ShellNav` in `nav.ts` (documented as the phone-only apps square: never a tab or slot, so the desktop and "Menu do app" do not see it). `AppShell` passes `hub={nav.hub}` to `BottomNav`.

`BottomNav`: port the mock's `hub` prop and `HubButton`, keeping one DOM structure across folding so the tab links are not remounted (their transitions and the refocus effect depend on it). Let `split` mean "hub given and not collapsed". The `nav` has `gap-1.5` when split, else today's `glass-bar rounded-full px-1.5 py-1`. When `hub` is given, wrap the row links in a `div data-shell-row` whose class is `glass-bar flex min-w-0 flex-1 items-center rounded-full px-1 py-1` when split and `contents` when collapsed; without `hub`, render the links directly as today. Render `HubButton` only when split. All other nav attributes and inline styles stay, so the existing hide rules (keyboard, modal, task screen, media data-theme) cover the square too.

`HubButton`: a Link with `aria-label`, `aria-current` through `isNavItemActive`, `data-shell-hub`, the filled-button classes used by `packages/ui/src/primitives/buttonClasses.ts` (`bg-button`, its image and hover pair, `text-on-button`), rounded about 1.15rem, `shrink-0`, a visible focus outline, the existing `COLLAPSED_SHADOW`, the `layout-grid` icon filled with currentColor at 24px, and `reselectTab` on click like the tabs. Size `h-12 w-12 min-[360px]:h-14 min-[360px]:w-14`: with seven tabs this leaves about 32px per tab at 320px and 39px at 375px, the 23px icon fitting both (decision 6). No dot (decision 4). Update the component docblock.

`shellTabs`: set `hub` (href /apps, label `tRoot('apps.nav')`) on both return paths.

`apps.json`, root key `apps`: `nav` and `title` "Apps"; `soon` "Em breve"; `body` "Um botão que abre os atalhos para cada área, em um só lugar. Esta página ainda está sendo montada."; `heading` "O que vai ter aqui"; `note` "O que você já usa continua no menu, como sempre."; `cards` with `title`/`description`: `events` "Eventos" / "A agenda da comunidade."; `store` "Loja" / "Os produtos da comunidade."; `discover` "Descobrir" / "Pessoas e publicações para conhecer."; `courses` "Cursos" / "Aulas e trilhas para aprender."; `challenges` "Desafios" / "Desafios para participar junto.".

`app/(app)/apps/page.tsx`: same metadata, platform gate and `requireBootstrap` as Ferramentas. Build the cards in the decision 4 order and keep `events`, `store`, `courses` only when `bootstrap.modules` holds that key WITH a `nav` entry (the source `buildNav` reads); `discover` and `challenges` always. Icons CalendarDays, ShoppingBag, Compass, GraduationCap, Sparkles. Cards are a preview, never links; no tab dots.

Tests: new `bottom-nav-hub.test.tsx` (follow `bottom-nav-collapse.test.tsx` for the happy-dom scroll stub), one wiring case in `app-shell.test.tsx`, hub cases in `shell-tabs.test.ts`, and `apps/page.test.tsx` mocking bootstrap, tenant host, next/navigation and next-intl/server the way `configuracoes/menu/page.test.tsx` does.
  </action>
  <verify>
    <automated>pnpm --filter @rede-social/core exec vitest run tests/bottom-nav-hub.test.tsx tests/bottom-nav-collapse.test.tsx tests/bottom-nav-keyboard.test.tsx tests/tab-reselect.test.tsx tests/app-shell.test.tsx tests/nav.test.ts && pnpm --filter @rede-social/web exec vitest run "app/(app)/apps" lib/shell-tabs.test.ts i18n && pnpm --filter @rede-social/core typecheck && pnpm --filter @rede-social/web typecheck; echo "exit=$?"</automated>
  </verify>
  <done>Exit 0 and no "Errors" line; the square opens /apps from the phone bar, is absent from the rail and the platform shell; existing BottomNav tests pass unchanged; committed atomically.</done>
</task>

<task type="auto">
  <name>Task 3: Seven items in "Menu do app", route gate, e2e expectations and full gates</name>
  <files>apps/web/components/admin/PhoneMenuEditor.tsx, apps/web/components/admin/PhoneMenuEditor.test.tsx, apps/web/messages/pt-BR/admin.json, scripts/check-static-routes.sh, apps/web/e2e/shell.spec.ts, apps/web/e2e/phase2-smoke.spec.ts, apps/web/e2e/phase4-smoke.spec.ts, apps/web/e2e/phase5-smoke.spec.ts, apps/web/e2e/phase6-smoke.spec.ts</files>
  <behavior>
    - Editor opened with seven bar items: a sentence says the bar passed six and how many to take out.
    - With seven still in the bar, a change plus Salvar calls neither action and shows that sentence, not the generic rules one.
    - After one item goes to Oculto the sentence disappears and Salvar calls the save action with six.
  </behavior>
  <action>
`PhoneMenuEditor`: when `bar.length > PHONE_BAR_MAX`, show under the bar counter a line (`data-testid="menu-bar-over"`, `text-danger`) from a new `admin.menu.barOver` string, and in `save` use that same sentence as the footer failure in place of `errors.rules`. String: "A barra passou de {max} itens. Para salvar mudanças, tire {count, plural, one {# item} other {# itens}} da barra." "Restaurar o padrão" keeps working (a draft equal to the shell's menu clears, unvalidated). Add the editor test case (seven bar keys; extend the test's item list with `tools`). Do not touch `PHONE_BAR_MAX`, the action or the API.

`check-static-routes.sh`: add `/(app)/ferramentas/page` and `/(app)/apps/page` to `REQUIRED_KEYS` with a one-line comment (both read the session per request).

E2E (written and type-checked, NOT run; do not install Playwright browsers). In `shell.spec.ts`, `phase2-smoke.spec.ts`, `phase4-smoke.spec.ts`, `phase5-smoke.spec.ts` and `phase6-smoke.spec.ts`: add 'Ferramentas' to every expected tab list passed to `navFor`, after 'Comunidades', else after 'Início'. In each `navFor`, the phone branch must return the labels, then 'Loja' when `store` is true, then 'Apps' (the square is the last link in the bottom nav); the desktop branch is unchanged apart from the new label flowing through. The phone expectations currently omit the Loja bottom tab (read from code: it has been a phone tab since 2026-10-28; not confirmed by a run), so this also corrects them. Then grep `apps/web/e2e` for any other assertion on the full list of bottom-nav links and update it the same way.

Then run the full gates below from the repo root. `check:static-routes` reads the build output, so build the web app first. Before each commit check `git status` and stage explicit paths only: never `.claude/`, `.planning/sketches/`, `.planning/debug/`, `reference/`, any `referencia/` folder, `*.docx` or `.DS_Store`. Commit messages carry no co-author trailer and no mention of the assistant or its vendor. Do not push.
  </action>
  <verify>
    <automated>pnpm --filter @rede-social/web exec vitest run components/admin/PhoneMenuEditor.test.tsx "app/(app)/configuracoes/menu" i18n && TURBO_CACHE=local:r pnpm turbo typecheck test --continue --concurrency=4 && pnpm lint && pnpm boundaries && bash scripts/check-ui-literals.sh && pnpm guard:lanes && pnpm --filter @rede-social/web build && pnpm check:static-routes; echo "exit=$?"</automated>
    <human-check>On a phone or a 320px and 375px viewport, light and dark, in a school tenant (seven tabs plus the square): no icon clipped or overlapping and the square fully visible; on Comunidades scrolling down folds the bar and hides the square; /ferramentas and /apps show the large "Em breve" legibly.</human-check>
  </verify>
  <done>Every command exits 0 with no vitest "Errors" line (report any failure that reproduces without this change as pre-existing, with proof); the e2e lists include Ferramentas and, on phones, Apps; committed; nothing pushed.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| browser to Next server | two new authenticated pages; no input, parameter, form or new request |
| repository to public | the repo is public; the local mock holds one client's content |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-quick-01 | Information disclosure | /ferramentas, /apps | medium | mitigate | proxy.ts already requires a session (paths are not in PUBLIC); both pages call requireBootstrap, answer notFound on the platform host and are added to check-static-routes REQUIRED_KEYS |
| T-quick-02 | Information disclosure | committed files | high | mitigate | no asset, name, price or text copied from reference/; explicit-path staging; reference/ stays git-excluded |
| T-quick-03 | Elevation of privilege | /apps card list | low | accept | preview only, no links; presence follows the bootstrap modules and grants nothing |
| T-quick-SC | Tampering | package installs | high | accept | no install in this plan (lucide-react and next-intl are already dependencies) |
</threat_model>

<verification>
- The Task 3 gate chain exits 0.
- `git status` shows no staged or committed file from the excluded paths; `git log` messages have no trailer.
- `git diff --stat` against the starting commit touches nothing under `apps/api`, `packages/contracts`, `packages/modules`, `packages/db` or `supabase`.
</verification>

<success_criteria>
- /ferramentas and /apps render the strong "Em breve" preview for every tenant role, light and dark.
- Phone: Ferramentas tab plus apps square; desktop: Ferramentas in the rail; platform shell unchanged.
- "Menu do app" can move or hide Ferramentas and explains the six-item limit.
- Front-end only, all gates green, atomic commits, nothing pushed.
</success_criteria>

<output>
Create `.planning/quick/261217-nsg-paginas-ferramentas-e-apps-como-em-breve/261217-nsg-SUMMARY.md` when done. Record there that with seven tabs a school must take one out to save a custom "Menu do app" (contract limit of six), and the tab widths at 320px.
</output>
