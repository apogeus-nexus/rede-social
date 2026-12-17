# Deferred items, Phase 12.11

Found during execution, outside the scope of the plan that found them. Not fixed.

| Found in | File | Item |
|----------|------|------|
| 12.11-02 | `apps/web/e2e/store.spec.ts` (UI-D-366) | By reading the code (not run): on the phone project the case expects `/loja` among the visible `header`/`aside` links, but the Loja has been a bottom-bar tab on phones since 2026-10-28. |
| 12.11-02 | `apps/web/app/(app)/inicio/FeedSuggestions.tsx:41` | Biome reports one info, `lint/complexity/noUselessFragments`. |
