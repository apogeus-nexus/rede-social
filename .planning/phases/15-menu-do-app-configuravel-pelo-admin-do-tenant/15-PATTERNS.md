# Phase 15: Menu do app configurável pelo admin do tenant - Pattern Map

**Mapped:** 2026-12-22
**Files analyzed:** 22 (6 new, 16 modified)
**Analogs found:** 22 / 22 (all analog paths verified git-tracked)

Line numbers below were read this session. Where an excerpt is from RESEARCH.md only, it is marked (RESEARCH).

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match |
|---|---|---|---|---|
| `packages/contracts/src/branding.ts` (M) | config/contract | transform | itself, lines 205-208 | exact |
| `packages/core/ui/nav.ts` (M: add `phoneTopRow`) | utility (pure) | transform | `phoneChrome` / `isFixedTopSlot`, nav.ts:370-432 | exact |
| `packages/core/ui/index.ts` (M) | barrel | - | existing export of `phoneChrome` (index.ts:41,50) | exact |
| `packages/core/ui/TopBar.tsx` (M) | component | request-response (render) | itself, 55-120, 170-190, 255-275 | exact |
| `apps/web/lib/<shortcut builder>.ts` (N) | utility (server) | transform | `configuracoes/menu/page.tsx` 41-62 nav build + `apps/web/lib/profile-menu.ts` | role-match |
| `apps/web/app/(app)/perfil/page.tsx` (M) | server page | request-response | `configuracoes/menu/page.tsx` | role-match |
| `apps/web/components/profile/ProfileMenu.tsx` (M) | client component | request-response | itself, 47-48, 61, 90-123 | exact |
| `apps/web/components/admin/PhoneMenuEditor.tsx` (M) | client component | CRUD (draft) | itself, 140-160, 310, 370, 393 | exact |
| `apps/web/app/(app)/configuracoes/menu/page.tsx` (M) | server page | request-response | itself | exact |
| `apps/web/app/(app)/configuracoes/page.tsx` (M) | server page | request-response | itself, line 265 | exact |
| `apps/web/messages/pt-BR/admin.json`, `profile.json` (M) | catalog | - | existing `menu` blocks | exact |
| `docs/DEPLOY.md` (M) | doc | - | block D ~4385 (RESEARCH) | exact |
| `packages/core/tests/phone-top-row.test.ts` (N) | test | unit | `packages/core/tests/nav.test.ts` | role-match |
| `apps/web/app/(app)/configuracoes/page.menu-row.test.tsx` (N) | test | static markup | `page.blocked-row.test.tsx` | exact |
| `apps/web/i18n/menu-messages.test.ts` (N) | test | catalog | `apps/web/i18n/google-messages.test.ts` | exact |
| shortcut-builder test (N) | test | unit | `apps/web/lib/profile-menu.test.ts` | role-match |
| `apps/web/e2e/shell.spec.ts` (M, new cases) | e2e | viewport loop | UIC-28 and the 320 px backstop, shell.spec.ts:700-840 | exact |
| `apps/web/e2e/affected-map.json` (M) | config | - | `phone-menu` entry (RESEARCH) | exact |
| Pinned tests to rewrite: `packages/contracts/tests/branding.test.ts` (631-644), `apps/api/tests/integration/admin-branding.test.ts` (579, 671-695), `PhoneMenuEditor.test.tsx` (267-274, 310, 338-447), `packages/core/tests/app-shell.test.tsx` (~889-891, 966-976, 1020-1050), plus add cases to `area-menu.test.tsx`, `ProfileMenu.test.tsx`, `perfil/page.test.tsx`, `menu/page.test.tsx` | test | - | themselves | exact |

## Pattern Assignments

### `packages/contracts/src/branding.ts` (config, one value)

Keep: one constant read by API, web action and editor. Current (lines 205-208):
```ts
/** The bar holds two to six items (six fit the 320px phone). */
export const PHONE_BAR_MIN = 2;
export const PHONE_BAR_MAX = 6;
/** The administrator's own items at the top, beside the counter slots. */
export const PHONE_TOP_MAX = 2;
```
Change `2` to `3` and update the doc comment. The check is `if (menu.top.length > PHONE_TOP_MAX) return 'top_too_large';` (line 259); leave it. Do not add a second copy of the number anywhere in `apps/web`.

### `packages/core/ui/nav.ts` — add `phoneTopRow()` beside `phoneChrome`

**Analog:** `isFixedTopSlot` (370-375) and `phoneChrome` (398-432). Pure, generic over the item, no imports needed.
```ts
export function isFixedTopSlot(slot: NavItem): boolean {
  return slot.badge !== undefined;
}
```
`phoneChrome` returns `{ bar, top }` with named items first, then `defaultTop.filter(slot => isFixedTopSlot(slot) || (!placed.has(...) && !taken.has(...)))`. Leave it untouched (AreaMenu, editor `unnamedTopKeys`, `nav.test.ts:741` depend on its uncapped output). Write `phoneTopRow(top)` returning `{ cluster, search, narrowHidden, overflow }` per RESEARCH Pattern 1 (cap 5, search = first item with `search`, drop the last non-fixed icon into `overflow`, `narrowHidden` = third non-counter icon when 5). Export the two constants and the function from `packages/core/ui/index.ts` next to `phoneChrome` / `isFixedTopSlot` (lines 41 and 50 of the barrel).

### `packages/core/ui/TopBar.tsx` (component, modify)

**Current cluster derivation** (177-188) to replace with the helper, keeping `barSlots` for `AreaMenu`:
```tsx
const barSlots = phoneChrome(tabs ?? [], slots, layout).top;
const searchSlot = barSlots.find((slot) => slot.search);
const cluster = searchSlot ? barSlots.filter((slot) => slot !== searchSlot) : barSlots;
...
const dense = cluster.length >= 5;
const clusterClasses = dense ? CLUSTER_CLASSES_DENSE : CLUSTER_CLASSES;
```
Area branch keeps passing the uncapped list: `<AreaMenu area={area} slots={barSlots} ...>` (~245-252).

**Ladder to change** (65-71): drop `min-[376px]:gap-2 min-[396px]:gap-3`, becoming `gap-0 min-[360px]:gap-1 min-[396px]:gap-2`. `BAR_CLASSES`, `BAR_CLASSES_DENSE`, `CLUSTER_CLASSES`, `CLUSTER_CLASSES_SEARCH` stay byte for byte. Class strings are literals, never built.

**Slot link to change** (~262-269); the hide string must come after the base inside `cn` (tailwind-merge drops the base `inline-flex`; the bare literal does not hide, RESEARCH Pitfall 1):
```tsx
className={cn(slotLinkClasses, active && 'text-brand')}
// becomes
className={cn(slotLinkClasses, slot === narrowHidden && 'hidden min-[360px]:inline-flex', active && 'text-brand')}
data-shell-narrow-hidden={slot === narrowHidden ? '' : undefined}
```
Rewrite the doc comment at 105-111 ("at most two ... the bar never draws six icons") and the geometry paragraph (three extras, cap of five; new table 48/87/52/67/68/82/87/68/84/102 at 320/359/360/375/376/390/395/396/412/430).

### `apps/web/app/(app)/configuracoes/menu/page.tsx` (modify, and the model for `/perfil`)

Nav build to mirror (lines 41-62):
```tsx
const nav = withPhoneTabSlots(
  shellTabs(bootstrap, { home: tApp('nav.home'), profile: tApp('nav.profile'), memberNav: tRoot('courses.memberNav') }, tRoot),
  PHONE_TAB_SLOTS,
);
const saved = savedPhoneLayout(branding);
const now = phoneChrome(nav.tabs, nav.topbar, saved);
const topKeys = keys(now.top);
const unnamed = unnamedTopKeys(topKeys, saved);
```
Imports to copy: `isFixedTopSlot, type NavItem, phoneChrome, withPhoneTabSlots` from `@rede-social/core/ui`; `savedPhoneLayout, unnamedTopKeys` from `@/lib/phone-nav-layout`; `PHONE_TAB_SLOTS, shellTabs` from `@/lib/shell-tabs`. Guards: `getHostTenant()` platform => `notFound()`, then `KERNEL_PERMISSIONS.tenantManage` => `notFound()`. The edit: the local `item` mapper (`({ key, label, icon })`) gains `search: Boolean(entry.search)` (apply `withSearchEntry(nav, 'feed', words)` as the layout does, layout.tsx:157) so the editor can call the helper (Pitfall 6).

### `/perfil` server page + shortcut builder (new lib under `apps/web/lib/`)

**Analog for the page edit:** `perfil/page.tsx` lines 164-175 render `<ProfileMenu groups={profileMenuGroups({ role, permissions: bootstrap.permissions, modules: bootstrap.modules })} />`; add `shortcuts={...}` as a separate prop (not a `profileMenuGroups` group: `profile-menu.test.ts:154-172` demands every title/label/hint be a catalog key). Rebuild the nav exactly as the menu page does, add `withPhoneLayout(nav, savedPhoneLayout(branding))` and `withSearchEntry`, then `phoneTopRow(phoneChrome(...).top)`. Extract ONE helper in `apps/web/lib` (e.g. `phone-shortcuts.ts`) returning `{ key, href, icon, label, narrowOnly }[]` and use it from `/perfil` (optionally from the menu page's nav build too). Imports in `perfil/page.tsx` already include `requireBootstrap`, `getHostTenant`, `getTranslations`; add the same `tApp`/`tRoot` translators as the menu page. Platform host already redirects before this.

### `apps/web/components/profile/ProfileMenu.tsx` (client, modify)

Signature today (line 61): `export function ProfileMenu({ groups }: { groups: ProfileMenuGroup[] })`; add `shortcuts`. Row and section markup to copy (lines 47-48, 90-123):
```tsx
const ROW = 'flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-bg-hover active:bg-bg-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset';
<h3 className="mb-2 text-xs font-bold uppercase text-text-tertiary">{t(group.title)}</h3>
<ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
  <li key={entry.key}>
    <Link href={entry.href} data-profile-menu-row={entry.key} className={ROW} onClick={() => setOpen(false)}>
      <Icon aria-hidden size={20} className="shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-bold">{t(entry.label)}</span>
        <span className="truncate text-xs text-text-tertiary">{t(entry.hint)}</span>
      </span>
      <ChevronRight aria-hidden size={18} className="shrink-0 text-text-tertiary" />
```
New group first, before `groups.map`: `data-profile-menu-group="shortcuts"`, rows `data-profile-menu-row={`shortcut-${key}`}`, row `<li>` gets `min-[360px]:hidden` when `narrowOnly`; section gets `min-[360px]:hidden` when all rows narrowOnly and `md:hidden` (Open Question A3). Icon via `iconFor(name)` from `@rede-social/core/ui`; label is already translated (use `row.label`, not `t()`), hint `t('rows.shortcut.hint')`. Translator is `useTranslations('profile.menu')`.

### `apps/web/components/admin/PhoneMenuEditor.tsx` (client, modify)

`blocked()` today (lines 143-152) reads the constant, already correct for 3:
```tsx
if (place === 'top' && top.length >= PHONE_TOP_MAX) return t('topFull', { max: PHONE_TOP_MAX });
```
Keep that and the count line (370) `t('topCount', { n: top.length, max: PHONE_TOP_MAX })`. Add: the helper call over `[...top, ...unnamed, ...fixed]` (the preview's order), the `topNarrow` note, dashed ring plus `itemNarrowName` on the preview item, `itemNarrow` row note, compact preview (`size-8`, `gap-1`) only at 3 extras, and no chip for a key in `overflow` (Pitfall 7). Items gain optional `search?: boolean`. `unnamedNote` is used at 310 and 393; only its catalog text changes. Update the comment at line 72 ("top two extras").

### `apps/web/app/(app)/configuracoes/page.tsx` (modify)

Current (line 265): `<div data-settings-row="menu" className="md:hidden">` wrapping `<Row icon="smartphone" label={t('settings.rows.menu')} href="/configuracoes/menu" trailing={null} />` inside `{canManageBrand ? (...) : null}`. Remove only `className="md:hidden"`; keep the wrapper `div` and its attribute; fix the comment at 262-263.

### Catalogs

`admin.json` `menu` block (lines 112+): existing `topCount` "{n} de {max} itens extras", `topFull` "O topo já tem {max} itens extras.", `unnamedNote` (now false, becomes "Fica no topo ou no menu do Perfil até você escolher um lugar."). Add `topNarrow`, `itemNarrow`, `itemNarrowName` in this same file (PhoneMenuEditor.test.tsx loads only `admin.json`). `profile.json` (lines 186-192): add `menu.groups.shortcuts` = "Atalhos do topo" and `menu.rows.shortcut.hint` = "Atalho do topo do app". No literal pt-BR in `.tsx` (`scripts/check-ui-literals.sh`).

### `packages/core/tests/phone-top-row.test.ts` (new)

**Analog:** `packages/core/tests/nav.test.ts` (plain `describe/it/expect` from `vitest`, imports from `'../ui'`, no DOM needed, so no environment header). Build `NavItem` fixtures like the `fiveSlots()` case there and assert: cap 5, search never in cluster, narrowHidden is the third non-counter, counters never overflow/hidden, `phoneChrome` output unchanged.

### `apps/web/app/(app)/configuracoes/page.menu-row.test.tsx` (new)

**Analog:** `page.blocked-row.test.tsx` (verified). Copy verbatim: header `// @vitest-environment node`; imports `join`, `NextIntlClientProvider`, `renderToStaticMarkup`, `beforeEach, describe, expect, it, vi`, `loadMessages` from `@/i18n/messages`; the `vi.hoisted` mocks (`requireBootstrap`, `mode: 'tenant' | 'platform'`); `messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'))`; mocks for `@/lib/bootstrap` (spread `importOriginal`), `@/lib/tenant-host` (`getHostTenant` using `mocks.mode`), `@/lib/platform`, `@/lib/env`, `next/headers`, `../actions`, `@/components/push/PushControls`, `@/components/shell/LogoutForm`, `./ActionToast`, `next/link`, `next-intl/server` (`createTranslator`); `const { default: SettingsPage } = await import('./page')`; `html()` renders `await SettingsPage({ searchParams: Promise.resolve({}) })` inside `NextIntlClientProvider`. Bootstrap shape: `{ membership: { role }, permissions: [], modules: [], tenant: { displayName: 'Ana Mentoria' } }`. Assertions: with `tenant.manage` the markup contains `data-settings-row="menu"` and `href="/configuracoes/menu"` and NOT `md:hidden`; without it absent; platform mode absent. Note: this analog's header is `node` (static markup); the task note's `happy-dom` header applies to the component tests (`ProfileMenu.test.tsx:1`, `app-shell.test.tsx:1`, `area-menu.test.tsx:1`), not here.

### `apps/web/i18n/menu-messages.test.ts` (new)

**Analog:** `google-messages.test.ts` (verified). Shape:
```ts
const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
type Translate = (key: string) => string;
const t = createTranslator({ locale: 'pt-BR', messages, namespace: 'admin.menu' }) as unknown as Translate;
it.each(KEYS)('%s exists and renders non-empty', (key) => {
  expect(typeof (messages as Record<string, Record<string, unknown>>).admin?.menu...).toBe('string');
  expect(t(key).trim().length).toBeGreaterThan(0);
});
it('carries the exact approved copy', () => { expect(t('unnamedNote')).toBe('Fica no topo ou no menu do Perfil até você escolher um lugar.'); ... });
```
(Do not copy its "exactly five keys" test: `admin.menu` has many keys; use per-key checks.) Add a second translator on namespace `profile.menu` for `groups.shortcuts` and `rows.shortcut.hint`. Also assert `topCount` with `{max: 3}`.

### Shortcut-builder test (new, `apps/web/lib/<name>.test.ts`)

**Analog:** `apps/web/lib/profile-menu.test.ts` (pure-function table tests). Feed it a `ShellNav`-like object built with `buildNav`/`shellTabs` fixtures as `shell-tabs.test.ts` does; assert narrowOnly vs overflow rows, counters never listed, empty list when no overflow and no narrow item.

### `apps/web/e2e/shell.spec.ts` (new cases)

**Analog:** lines 700-840. Conventions:
```ts
test("...", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-chromium', 'the 320px backstop is a phone check');
  test.skip(isRemote, 'local stack only (writes the demo tenant on the local database)');
  await page.setViewportSize({ width: 320, height: 800 });
  await login(page, users.demoMember, SEED_PASSWORD, hosts.demo);
  const bar = page.locator('header[data-shell-topbar]');
  const group = bar.locator('[data-shell-slots]');
  expect(await group.evaluate((el) => getComputedStyle(el).columnGap)).toBe('0px');
  const slots = group.locator('a[data-slot]');
  // boxes >= 44 px, right <= viewport + 0.5, scrollWidth <= viewport
```
Menu write: `setTenantPhoneMenu(slug, menu)` from `e2e/branding-admin.ts`, with the module-level `phoneMenuRestore` and `restorePhoneMenu()` in `afterAll`/`finally` (shell.spec.ts:183-198); `validatePhoneMenu` the menu first like UIC-28. Loop widths including 359; home link is `[data-shell-brand]`; pill is `[data-shell-search]`; new hook `data-shell-narrow-hidden`. Profile row: `[data-profile-menu-group="shortcuts"]` / `[data-profile-menu-row="shortcut-<key>"]` (existing hooks: `profile.spec.ts:130-132`, `openProfileMenu` at `profile.spec.ts:69-74`). Desktop row: `desktop-chromium` project, `[data-settings-row="menu"]`, `[data-testid="menu-screen"]`. Write and list only (`playwright test --list`); no new spec file, so only add the new lib glob to the `phone-menu` entry of `apps/web/e2e/affected-map.json`.

## Shared Patterns

### One decision, three consumers
**Source:** `phoneTopRow` in `packages/core/ui/nav.ts`. **Apply to:** `TopBar.tsx`, the `/perfil` shortcut builder, `PhoneMenuEditor.tsx`. Nobody re-implements the cap, the 360 px rule or the overflow.

### Tailwind class discipline
**Source:** `TopBar.tsx:60-71` ("Literal strings, never built"). **Apply to:** every new class string. Narrow hide on a link that already has `inline-flex` goes through `cn(...)` with the hide string after the base; unit tests assert class strings plus a `data-` hook (Vitest loads no Tailwind CSS), viewport truth only in Playwright.

### Catalog and literals
**Source:** `scripts/check-ui-literals.sh`, `apps/web/i18n/messages.ts` (one root key per file matching its filename prefix; no leaf declared twice). **Apply to:** all new strings; new `admin.menu.*` keys go in `admin.json` itself.

### Limit lives in the contract
**Source:** `packages/contracts/src/branding.ts` `PHONE_TOP_MAX` read by `validatePhoneMenu`, `apps/web/app/(app)/configuracoes/menu/actions.ts`, `PhoneMenuEditor.tsx`. Never a literal `3` in web code or tests of the editor (use the constant or `{max}`).

### Tests that must be rewritten (they pin "two")
`packages/contracts/tests/branding.test.ts:631-644` (3 accepted, 4 refused), `apps/api/tests/integration/admin-branding.test.ts:579` and `671-695` (use four keys), `PhoneMenuEditor.test.tsx:267-274, 310, 338, 360, 366, 375, 396, 421-441, 447` (legacy fixture now opens "2 de 3"; build a 3-named + unnamed fixture for the "full" cases), `app-shell.test.tsx` `DENSE_CLUSTER` and the n=5 table (new ladder and numbers). `apps/web/lib/phone-menu.test.ts` does not pin two (CONTEXT was wrong; RESEARCH Contradiction 1).

## No Analog Found

None. The only novel piece is the helper's logic itself; `isFixedTopSlot` and `phoneChrome` set its style, and RESEARCH Pattern 1 gives its rules.

## Metadata

**Analog search scope:** `packages/core/ui`, `packages/core/tests`, `packages/contracts`, `apps/web/app/(app)/{configuracoes,perfil}`, `apps/web/components/{admin,profile}`, `apps/web/lib`, `apps/web/i18n`, `apps/web/e2e`, `apps/web/messages/pt-BR`.
**Tracked-source gate:** `git ls-files` confirmed `nav.ts`, `TopBar.tsx`, `page.blocked-row.test.tsx`, `google-messages.test.ts` are tracked; no `.gsd` capability mirrors involved.
**Pattern extraction date:** 2026-12-22
