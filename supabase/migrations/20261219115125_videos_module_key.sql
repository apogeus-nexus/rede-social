-- videos_module_key (Phase 12.12 plan 02, VID-04; D-1001) — the `videos` module key and its backfill, in ONE file.
--
-- The two statements drizzle-kit generated come first, unchanged: drop `tenant_modules_key_chk` and recreate it, now
-- ending in 'videos'. It is GENERATED from `TOGGLEABLE_MODULES` in packages/contracts/src/modules.ts, so appending the
-- key there is what produced it, and the near miss 'video' stays refused.
--
-- Then ONE hand-written statement, the D-1001 backfill (the `reels_module` pattern): every EXISTING tenant gets an
-- enabled `videos` row, because a missing row reads as disabled and the key is on by default for a new tenant too
-- (`videos` is in `REAL_TENANT_DEFAULT_MODULES`). Why it lives in this file:
--   - it MUST run after the widened CHECK (the old CHECK refuses the key); two files could be applied in the wrong
--     order on some future environment, one file cannot;
--   - `on conflict (tenant_id, module_key) do nothing`: a row that already exists keeps its value, so a tenant a
--     super_admin already switched OFF stays off, and a second run writes no second row;
--   - the generated snapshot is untouched, so `pnpm db:generate` stays idempotent (it diffs the snapshot, never this
--     file's body).
-- EXPAND-ONLY: a widened CHECK is satisfied by every existing row and the older API never names the key, so it keeps
-- working on the migrated database. ONE-WAY DOOR: the `videos` row is written into every tenant project (decided by the
-- owner, 12.12-02 task 1). Applied locally with `bash scripts/supabase.sh migration up --local`; hosted projects only
-- through the release (every tenant project gets it through the ledgered `migrateAll`).

ALTER TABLE "tenant_modules" DROP CONSTRAINT "tenant_modules_key_chk";--> statement-breakpoint
ALTER TABLE "tenant_modules" ADD CONSTRAINT "tenant_modules_key_chk" CHECK ("tenant_modules"."module_key" in ('feed','communities','stories','events','chat','notifications','reels','store','courses','social','payments','profile_form','videos'));--> statement-breakpoint

-- D-1001 backfill. AFTER the widened CHECK above, which is the statement that admits the key.
insert into public.tenant_modules (tenant_id, module_key, enabled)
select t.id, 'videos', true from public.tenants t
on conflict (tenant_id, module_key) do nothing;
