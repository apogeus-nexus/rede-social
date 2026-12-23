---
phase: 15-menu-do-app-configuravel-pelo-admin-do-tenant
reviewed: 2026-12-22T00:00:00Z
depth: standard
files_reviewed: 31
files_reviewed_list:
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
findings:
  critical: 0
  warning: 3
  info: 3
  total: 6
status: issues_found
---

# Phase 15: Code Review Report

**Reviewed:** 2026-12-22
**Depth:** standard
**Files Reviewed:** 31
**Status:** issues_found

## Summary

The production logic is sound. I traced `phoneTopRow` against `phoneChrome`, the TopBar, the editor preview and `phoneShortcuts` at the boundaries, and found no incorrect behaviour:

- Five icons plus the cap: the overflow is always the last non-counter, so unnamed slots leave first, and the counters never leave.
- Search pill: the first `search` item is taken out of the cluster in all three readers (bar, editor, shortcuts).
- Narrow-hidden: exactly five icons, the third non-counter else the last, and the same reference object is used by the bar and the sheet.
- `cn` plus `tailwind-merge` does drop the base `inline-flex` in favour of `hidden`.
- Limit source: `PHONE_TOP_MAX` is the only source of the limit. No second hard-coded `2` or `3` remains in the API (`validatePhoneMenu` is the only check), the editor, the TopBar or the area menu.
- Tenant and permission: the shortcut rows come from the caller's own `shellTabs` (the same role-aware builder the layout uses). Each row copies only `key`, `href`, `icon` and `label`, so there is no tenant or permission leak.
- Accessibility: the hidden icon is `display:none`, so it is out of the tab order and the accessibility tree, and there is no hydration risk because it is CSS only.

What remains are one documentation defect that would make the owner's smoke check fail on a correct build, one structural duplication that can silently break the "bar and sheet cannot disagree" guarantee, and a few stale statements. There are no blockers.

## Warnings

### WR-01: Smoke check 2 in the release notes expects a count that a correct build never shows

**File:** `docs/DEPLOY.md:7706`
**Issue:** The Phase 15 smoke check says the editor reads "Topo do app · 0 de 3 itens extras" on a tenant with no saved menu. With no saved menu, `menu/page.tsx` fills the editor's `top` from `phoneChrome(...).top` minus the counters, which is every non-`phoneTab` slot. Those are the lupa (`feed`) and, with `social` on, Explorar. The editor therefore opens at "1 de 3" or "2 de 3" on any tenant with the feed module. The same file already says so at 6524: "A tenant with no saved menu has the lupa at the top by default". The developer running the checklist will see a "failure" on a correct release, or will learn to ignore the checklist.
**Fix:** Reword check 2 to the real default, for example:
```
2. The editor reads "Topo do app · N de 3 itens extras", N being the slots the shell puts at the top by default
   (the lupa, plus Explorar while `social` is on) on a tenant with no saved menu, or the saved count otherwise.
```

### WR-02: The nav pipeline is duplicated by hand, so the bar and the profile menu can silently disagree

**File:** `apps/web/lib/phone-shortcuts.ts:37-58` (mirror of `apps/web/app/(app)/layout.tsx:157-188`)
**Issue:** The stated guarantee is that the bar, the profile menu and the editor "cannot disagree". It only holds while two hand-written chains stay equal: the layout's `withSearchEntry(withConversationsDestination(withPhoneLayout(withPhoneTabSlots(withRailMainSlots(withAreas(...)))))))` and `phoneShellNav`'s `withSearchEntry(withPhoneTabSlots(shellTabs(...)))`. The search key `'feed'` and its two words are now written in both files. The layout was not changed to call `phoneShellNav`. If someone changes `PHONE_TAB_SLOTS`, the search key, or adds a wrapper that moves or relabels a slot (for example a new host slot, as `withExploreSlot` once was), the bar changes and the "Atalhos do topo" rows and the editor's narrow/overflow notes keep describing the old bar. No test fails: `phone-shortcuts.test.ts` tests the helper, not its equality with the layout.
**Fix:** Make the layout start from the shared function instead of re-implementing it. For example, export the phone-affecting part as one builder and have the layout apply the remaining wrappers (dots, collapse, areas, rail slots, conversations) on top of it, or add a unit test that builds both navs from one bootstrap fixture and asserts `phoneChrome(...).top` keys, labels and hrefs are equal:
```ts
// layout.tsx
const base = phoneShellNav(bootstrap, { tApp: t, tRoot });
const nav = withConversationsDestination(withPhoneLayout(withRailMainSlots(withAreas(withCollapsingTabs(withTabDots(base, dots), ...), areas), RAIL_MAIN_SLOTS), savedPhoneLayout(branding)), permissions, label);
```

### WR-03: The e2e that asserts the profile-menu door only passes while the demo tenant has `social` off

**File:** `apps/web/e2e/shell.spec.ts:~1040-1085` (the "Atalhos do topo shows at 359px and not at 360px" test, `THREE_EXTRAS` at 842)
**Issue:** `THREE_EXTRAS` names three extras and leaves every other top slot unnamed. If the seed tenant ever has `social` on, Explorar (key `explore`) is an unnamed top slot, the cap pushes it to `overflow`, and its row has `narrowOnly: false`. The group then stays visible at 360 px, so the final `toBeHidden()` fails, and the first test's exact slot list would be unaffected only because Explorar overflows. The test encodes "demo has no Explorar" implicitly, the way line 259 of the same file does, but never states it. It is a spec the owner runs by hand, so a failure there reads as a product bug.
**Fix:** Name the unnamed top slots in the fixture, or assert the precondition so a change fails loudly:
```ts
await expect(page.locator('a[data-slot="explore"]')).toHaveCount(0); // demo has social off
```
or add `'explore'` to `hidden` in `THREE_EXTRAS`.

## Info

### IN-01: Stale checklist lines in the Phase 12.8 release notes now contradict the code

**File:** `docs/DEPLOY.md:6415`, `docs/DEPLOY.md:6582-6583`
**Issue:** Phase 15 updated the sentence about the limit, but two nearby statements are still wrong. The note under the lupa row is quoted as "Aparece no topo até você escolher um lugar." (6415), while `admin.menu.unnamedNote` now reads "Fica no topo ou no menu do Perfil até você escolher um lugar." The post-release check at 6582-6583 still says the editor opens at "2 de 2 itens extras", although it now opens "2 de 3". Anyone replaying that checklist hits false mismatches.
**Fix:** Update the quoted note and change the count to "2 de 3" (or add the same "since Phase 15" parenthesis used at 6414).

### IN-02: `PHONE_NARROW_PX` is exported but used only by tests

**File:** `packages/core/ui/nav.ts:441`, `packages/core/ui/index.ts`
**Issue:** The 360 appears as the literal `min-[360px]` in `TopBar.tsx` (`NARROW_HIDDEN_CLASSES`) and in `ProfileMenu.tsx` (`SHORTCUTS_GROUP_NARROW_ONLY`, `SHORTCUT_NARROW_ROW`), and the constant is not read at runtime. The test that ties them together is the only enforcement, and it covers the tests it knows about. A future change of the constant alone looks effective and does nothing.
**Fix:** Keep the tie-test, and note in the constant's doc that it is a documentation value that the three class strings must follow (already partly said). A knip run will flag it as unused production export.

### IN-03: `/perfil` now has one more unguarded server computation

**File:** `apps/web/app/(app)/perfil/page.tsx:162-165`
**Issue:** `phoneShortcuts(phoneShellNav(...), savedPhoneLayout(resolveBranding(...)))` runs inline in the page's render path, and a throw in it (a missing translation key such as `feed.searchBar.label`, or `resolveBranding` on a malformed stored brand) takes the whole profile to `app/error.tsx`. The page's own header comment promises that a failed read is "that section's error card and never `app/error.tsx`". In practice the layout runs the same `resolveBranding` and the same translations first, so the exposure is small, but this is a new failure surface on a core screen for a convenience group.
**Fix:** Optional hardening: wrap the shortcuts in a small `try/catch` that falls back to `[]` and logs, since the group is additive.

---

_Reviewed: 2026-12-22_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
