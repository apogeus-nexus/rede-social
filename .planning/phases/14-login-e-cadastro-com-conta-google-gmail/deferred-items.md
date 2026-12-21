# Phase 14 deferred items

Found by plan 14-08 and left alone (outside the plan, and not caused by Google: they fail the same way with Google off).

- `apps/web/e2e/signup.spec.ts` case 1, on the phone project only: it reads the member's name with
  `getByText('Pessoa de Teste').first()`, which resolves to the top-bar name that is hidden below the `lg` width. It passes
  on the desktop project.
- `apps/web/e2e/signup.spec.ts` case 6, both projects: it expects the confirmation mail of a generic-host sign-up to link
  back to `http://localhost:3000/auth/confirm`; the mail now links to the tenant's own host
  (`http://rede-demo.localhost:3000/auth/confirm`).
- pgTAP: `090-feed` (39), `141-event-attendances` (21), `154-moderation-log` (65) and `232-feed-community-audience` (55, 56)
  are red on this local database. Phase 14 added no migration. Five are `EXPLAIN` index-name checks and one is a data-state
  check; a clean reseed is ledger row P13.
