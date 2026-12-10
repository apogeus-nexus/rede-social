-- social_explorar_banner_truncate (Phase 12.9-01, BANNER-02; D-956; T-12.9-03) - hand-written (`--custom`), applied right
-- after its generated companion `*_social_explorar_banner.sql`, which created `social_explorar_banner`.
--
-- WHY. Every table the app creates is followed by this statement: Supabase's default privileges hand TRUNCATE to
-- `authenticated` on every new public table, and TRUNCATE is not subject to row level security, so without it a tenant lane
-- could empty the table for every tenant. The policies of the table stay as the companion migration made them (a select
-- that shows a switched-off banner to the admin only, insert and update for the admin only, no delete policy).
--
-- RELEASE ORDER. EXPAND-ONLY and fan-out safe: one privilege removed from one role on the new table; no table, column or row
-- is touched, and an older API and an older web never name the table. There is no transaction control statement, no index
-- build and no reference to the platform schema in this file (the tenant-set guard test scans it).

revoke truncate on public.social_explorar_banner from authenticated;
--> statement-breakpoint
