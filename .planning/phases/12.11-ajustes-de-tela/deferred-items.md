# Deferred items, Phase 12.11

Found during execution, outside the scope of the plan that found them. Not fixed.

| Found in | File | Item |
|----------|------|------|
| 12.11-02 | `apps/web/e2e/store.spec.ts` (UI-D-366) | By reading the code (not run): on the phone project the case expects `/loja` among the visible `header`/`aside` links, but the Loja has been a bottom-bar tab on phones since 2026-10-28. |
| 12.11-02 | `apps/web/app/(app)/inicio/FeedSuggestions.tsx:41` | Biome reports one info, `lint/complexity/noUselessFragments`. |

- Two cases of `apps/api/tests/integration/feed-query-budget.test.ts` fail on the local data (12.11-06)
  status: open
  **What:** the events list and story strip budgets find no row (`items.length` 0): the seeded events are no longer upcoming and the seeded stories are older than 24 h. No file of those two features was changed.

- Two events integration cases fail on the local data (12.11-07)
  status: open
  **What:** `events.test.ts` case 3 does not find `Semana de integracao` among the upcoming events, and `events-rsvp.test.ts` case 7 gets no list item for the seeded upcoming event (its detail key set passes first). Every seeded `rede-demo` event had already ended (latest 2026-11-18). Both cases are still unproven until the owner approves a reset and reseed.
