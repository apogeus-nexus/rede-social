begin;
-- 248-events-featured.sql — Phase 12.11 (AJU-10; D-987; T-12.11-20): the `events.featured` column of migration
-- `*_events_featured.sql`, executed inside Postgres.
--
--  1. SHAPE: boolean, not null, default false; an insert that does not name it stores false (no automatic mark).
--  2. CROSS-TENANT: the admin of B neither reads nor changes A's featured event, each beside the admin of A's
--     positive control on the same row.
--
-- Fixture ids use the `24800000-0000-4000-8000-…` prefix, used by no other file. Tenants `pgtap-feat-a` and
-- `pgtap-feat-b`. Like its siblings, this file ROLLS BACK and leaves nothing behind.
select plan(11);

-- ── fixture (as the migration role) ────────────────────────────────────────────────────────────
select tests.tenant('pgtap-feat-a', 'Featured A', '24800000-0000-4000-8000-010000000001');
select tests.tenant('pgtap-feat-b', 'Featured B', '24800000-0000-4000-8000-010000000002');
select tests.auth_user('admin@feat-a.local', '24800000-0000-4000-8000-020000000001');
select tests.auth_user('admin@feat-b.local', '24800000-0000-4000-8000-020000000002');
select tests.member('24800000-0000-4000-8000-010000000001', '24800000-0000-4000-8000-020000000001', 'admin_tenant');
select tests.member('24800000-0000-4000-8000-010000000002', '24800000-0000-4000-8000-020000000002', 'admin_tenant');
insert into public.events (id, tenant_id, created_by_user_id, title, format, venue_name, address, starts_at, ends_at) values
  ('24800000-0000-4000-8000-030000000001', '24800000-0000-4000-8000-010000000001', '24800000-0000-4000-8000-020000000001',
   'Destaque de A', 'in_person', 'Sede', 'Rua Um, 1', now() + interval '3 days', now() + interval '3 days 2 hours');

-- ── (1) SHAPE ──────────────────────────────────────────────────────────────────────────────────
select col_type_is('public', 'events', 'featured', 'boolean', '1: events.featured is a boolean');
select col_not_null('public', 'events', 'featured', '1: events.featured is not null');
select col_default_is('public', 'events', 'featured', 'false', '1: events.featured defaults to false');
select results_eq(
  $$ select featured from public.events where id = '24800000-0000-4000-8000-030000000001' $$,
  array[false], '1: an insert that does not name the column stores false');

-- ── (2) CROSS-TENANT, as the admin claims ──────────────────────────────────────────────────────
select tests.as_tenant('24800000-0000-4000-8000-010000000001', '24800000-0000-4000-8000-020000000001', 'admin_tenant');
select results_eq(
  $$ with u as (update public.events set featured = true where id = '24800000-0000-4000-8000-030000000001' returning 1)
     select count(*)::int from u $$,
  array[1], '2: control: the admin of A features A''s event');
select results_eq(
  $$ select featured from public.events where id = '24800000-0000-4000-8000-030000000001' $$,
  array[true], '2: control: the admin of A reads the mark');
reset role;

select tests.as_tenant('24800000-0000-4000-8000-010000000002', '24800000-0000-4000-8000-020000000002', 'admin_tenant');
select is_empty(
  $$ select featured from public.events where id = '24800000-0000-4000-8000-030000000001' $$,
  '2: the admin of B cannot read A''s featured event');
select is_empty(
  $$ select id from public.events where featured $$,
  '2: a filter on the mark returns nothing of another tenant to B');
select results_eq(
  $$ with u as (update public.events set featured = false where id = '24800000-0000-4000-8000-030000000001' returning 1)
     select count(*)::int from u $$,
  array[0], '2: the admin of B changes zero rows of A''s event');
reset role;

select results_eq(
  $$ select featured from public.events where id = '24800000-0000-4000-8000-030000000001' $$,
  array[true], '2: the mark survived B''s attempt');
select results_eq(
  $$ select count(*)::int from information_schema.columns
      where table_schema = 'public' and table_name = 'events' and column_name like 'featured%' $$,
  array[1], '2: exactly one featured column, with no order field (EDGE-AJU-10)');

select * from finish();
rollback;
