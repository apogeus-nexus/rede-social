begin;
-- 250-youtube-videos.sql — Phase 12.12 plan 02 (VID-01, VID-02, VID-03, VID-04, VID-05, VID-06; D-992, D-994,
-- D-998, D-999, D-1000, D-1001; T-12.12-04..T-12.12-11): the YouTube library of migrations
-- `*_youtube_videos_tables.sql`, `*_videos_module_key.sql`, `*_feed_youtube_kind.sql` and
-- `*_youtube_video_functions.sql`, executed inside Postgres.
--
--  1. SHAPE: the id regex (10 and 12 characters and a `!` refused, 11 accepted), the kind, the title bounds in
--     code points (empty long refused, 100 accepted, 101 refused, a Short may hold none), the description cap, the
--     Short shape, a featured row needs the section, one featured per tenant, one live row per (tenant, id) with a
--     re-import after a soft delete, ids compared case-sensitively, the links' unique target and kind check.
--  2. RLS: the admin of A reads, writes and updates A's rows (positive controls); the admin of B reads zero and
--     changes zero of them; a member reads only the live section row and writes nothing (42501); the support role
--     reads the staff set and writes nothing; the links are staff-read and admin-write; a link naming another
--     tenant's video is refused 23503 by the composite key; a tenant with no rows answers zero to every role.
--
--  3. THE FEED COLUMN (VID-03; D-999): a post is `youtube` EXACTLY when it names a library video (each refusal beside
--     a positive control), the composite key refuses another tenant's video, a `youtube` post can hold no attachment
--     (23503 / 23514), a post pins its library row, and two posts of one instant order by id desc.
--  4. A SHORT'S ROW FOLLOWS ITS POST (VID-05; T-12.12-05): a member reads the Short row whose post they can read, not
--     an orphan, not a soft-deleted row, not the row of a soft-deleted post, not the row of a post in a community
--     locked for them (control: the locked community's sample post IS readable), and staff read all of them.
--  5. THE GATE FUNCTIONS (VID-05; D-994; T-12.12-08): `app.course_lesson_youtube` answers a lesson's card only through
--     the lesson's own gate (open lesson yes; locked lesson no for a member without the product, yes for the holder and
--     for staff; another tenant's lesson, a missing lesson and a deleted link no), `app.youtube_destination_card` answers
--     live and event targets and never a lesson, a foreign tenant, a soft-deleted video or a lane with no claims; a
--     member reads the link table directly zero rows yet gets the cards through the functions.
--  6. THE AVAILABILITY FUNCTIONS (D-1000; T-12.12-11): the recheck claim is the cooldown (one claim per window, again
--     after it, never for a null/negative cooldown, a soft-deleted row or another tenant's id); the apply function sets,
--     keeps the first stamp, clears, always moves the check stamp, and touches nothing of another tenant, nothing
--     soft-deleted and nothing on a null verdict; all four functions are definer, empty search_path, no anon.
--
-- Fixture ids use the `25000000-0000-4000-8000-…` prefix, used by no other file. Tenants `pgtap-yt-a`,
-- `pgtap-yt-b` and `pgtap-yt-c` (the empty one). Like its siblings, this file ROLLS BACK and leaves nothing behind.
select plan(113);

-- ── fixture (as the migration role) ────────────────────────────────────────────────────────────
select tests.tenant('pgtap-yt-a', 'Youtube A', '25000000-0000-4000-8000-010000000001');
select tests.tenant('pgtap-yt-b', 'Youtube B', '25000000-0000-4000-8000-010000000002');
select tests.tenant('pgtap-yt-c', 'Youtube C', '25000000-0000-4000-8000-010000000003');
select tests.auth_user('admin@yt-a.local', '25000000-0000-4000-8000-020000000001');
select tests.auth_user('admin@yt-b.local', '25000000-0000-4000-8000-020000000002');
select tests.auth_user('member@yt-a.local', '25000000-0000-4000-8000-020000000003');
select tests.auth_user('support@yt-a.local', '25000000-0000-4000-8000-020000000004');
select tests.member('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', 'admin_tenant');
select tests.member('25000000-0000-4000-8000-010000000002', '25000000-0000-4000-8000-020000000002', 'admin_tenant');
select tests.member('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000003', 'member');
select tests.member('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000004', 'support_tenant');

-- A: V1 long in the section, V2 long reachable only from a destination, V3 long in the section but soft-deleted.
-- B: V4 long in the section.
insert into public.youtube_videos (id, tenant_id, video_id, kind, title, in_section, deleted_at, created_by_user_id) values
  ('25000000-0000-4000-8000-030000000001', '25000000-0000-4000-8000-010000000001', 'AAAAAAAAAAA', 'long', 'Na secao de A', true, null, '25000000-0000-4000-8000-020000000001'),
  ('25000000-0000-4000-8000-030000000002', '25000000-0000-4000-8000-010000000001', 'BBBBBBBBBBB', 'long', 'So destino de A', false, null, '25000000-0000-4000-8000-020000000001'),
  ('25000000-0000-4000-8000-030000000003', '25000000-0000-4000-8000-010000000001', 'CCCCCCCCCCC', 'long', 'Removido de A', true, now(), '25000000-0000-4000-8000-020000000001'),
  ('25000000-0000-4000-8000-030000000004', '25000000-0000-4000-8000-010000000002', 'DDDDDDDDDDD', 'long', 'Na secao de B', true, null, '25000000-0000-4000-8000-020000000002');
-- A's link: V1 serves the lesson L1.
insert into public.youtube_video_links (id, tenant_id, video_uuid, target_kind, target_id) values
  ('25000000-0000-4000-8000-040000000001', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000001', 'lesson', '25000000-0000-4000-8000-050000000001');

-- ── (1) SHAPE, as the migration role ───────────────────────────────────────────────────────────
-- video id (VID-01, EDGE-VID-01 boundary and encoding)
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'abcdefghij', 'long', 'x', '25000000-0000-4000-8000-020000000001') $$,
  '23514', 'new row for relation "youtube_videos" violates check constraint "youtube_videos_video_id_chk"',
  '1: a 10-character id is refused');
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'abcdefghijkl', 'long', 'x', '25000000-0000-4000-8000-020000000001') $$,
  '23514', 'new row for relation "youtube_videos" violates check constraint "youtube_videos_video_id_chk"',
  '1: a 12-character id is refused');
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'dQw4w9WgXc!', 'long', 'x', '25000000-0000-4000-8000-020000000001') $$,
  '23514', 'new row for relation "youtube_videos" violates check constraint "youtube_videos_video_id_chk"',
  '1: an 11-character id holding a ! is refused');
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'long', 'x', '25000000-0000-4000-8000-020000000001') $$,
  '23502', null, '1: control of emptiness: video_id is not null');
select lives_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'dQw4w9WgXcQ', 'long', 'x', '25000000-0000-4000-8000-020000000001') $$,
  '1: control: an 11-character id of the allowed alphabet is accepted');
-- kind
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'FFFFFFFFFFF', 'medium', 'x', '25000000-0000-4000-8000-020000000001') $$,
  '23514', 'new row for relation "youtube_videos" violates check constraint "youtube_videos_kind_chk"',
  '1: a kind outside long and short is refused');
-- title in code points (EDGE-VID-01 boundary, empty, encoding)
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'GGGGGGGGGGG', 'long', '', '25000000-0000-4000-8000-020000000001') $$,
  '23514', 'new row for relation "youtube_videos" violates check constraint "youtube_videos_title_chk"',
  '1: a long video with an empty title is refused');
select lives_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'HHHHHHHHHHH', 'long', repeat('é', 100), '25000000-0000-4000-8000-020000000001') $$,
  '1: a title of 100 code points (multi-byte) is accepted');
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'IIIIIIIIIII', 'long', repeat('é', 101), '25000000-0000-4000-8000-020000000001') $$,
  '23514', 'new row for relation "youtube_videos" violates check constraint "youtube_videos_title_chk"',
  '1: a title of 101 code points is refused');
select lives_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, description, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'JJJJJJJJJJJ', 'short', '', '', '25000000-0000-4000-8000-020000000001') $$,
  '1: a Short may hold an empty title and an empty description');
-- description
select lives_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, description, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'KKKKKKKKKKK', 'long', 'x', repeat('d', 1000), '25000000-0000-4000-8000-020000000001') $$,
  '1: a description of 1000 is accepted');
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, description, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'LLLLLLLLLLL', 'long', 'x', repeat('d', 1001), '25000000-0000-4000-8000-020000000001') $$,
  '23514', 'new row for relation "youtube_videos" violates check constraint "youtube_videos_description_chk"',
  '1: a description of 1001 is refused');
-- Short shape and featured (VID-01)
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, in_section, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'MMMMMMMMMMM', 'short', 'x', true, '25000000-0000-4000-8000-020000000001') $$,
  '23514', 'new row for relation "youtube_videos" violates check constraint "youtube_videos_short_shape_chk"',
  '1: a Short in the section is refused');
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, featured, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'NNNNNNNNNNN', 'short', 'x', true, '25000000-0000-4000-8000-020000000001') $$,
  '23514', null, '1: a featured Short is refused');
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, featured, in_section, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'OOOOOOOOOOO', 'long', 'x', true, false, '25000000-0000-4000-8000-020000000001') $$,
  '23514', 'new row for relation "youtube_videos" violates check constraint "youtube_videos_featured_chk"',
  '1: a featured row outside the section is refused');
select lives_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, featured, in_section, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'PPPPPPPPPPP', 'long', 'x', true, true, '25000000-0000-4000-8000-020000000001') $$,
  '1: control: a featured long video in the section is accepted');
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, featured, in_section, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'QQQQQQQQQQQ', 'long', 'x', true, true, '25000000-0000-4000-8000-020000000001') $$,
  '23505', 'duplicate key value violates unique constraint "youtube_videos_featured_uq"',
  '1: a second featured row of the same tenant is refused');
select lives_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, featured, in_section, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000002', 'QQQQQQQQQQQ', 'long', 'x', true, true, '25000000-0000-4000-8000-020000000002') $$,
  '1: control: another tenant has its own featured row');
-- one live row per (tenant, id) and the re-import (EDGE-VID-01 idempotency, concurrency arbiter)
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'AAAAAAAAAAA', 'long', 'x', '25000000-0000-4000-8000-020000000001') $$,
  '23505', 'duplicate key value violates unique constraint "youtube_videos_tenant_video_uq"',
  '1: the same live id twice in one tenant is refused');
select lives_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000002', 'AAAAAAAAAAA', 'long', 'x', '25000000-0000-4000-8000-020000000002') $$,
  '1: control: the same id in another tenant is not a duplicate');
select lives_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'CCCCCCCCCCC', 'long', 'again', '25000000-0000-4000-8000-020000000001') $$,
  '1: an id whose earlier row is soft-deleted can be imported again');
select lives_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'aaaaaaaaaaa', 'long', 'lower', '25000000-0000-4000-8000-020000000001') $$,
  '1: ids are compared case-sensitively: aaaaaaaaaaa and AAAAAAAAAAA are two videos');
-- links (VID-02, EDGE-VID-02)
select throws_ok(
  $$ insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000002', 'lesson', '25000000-0000-4000-8000-050000000001') $$,
  '23505', 'duplicate key value violates unique constraint "youtube_video_links_target_uq"',
  '1: a second video for the same lesson is refused');
select lives_ok(
  $$ insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id) values
       ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000001', 'lesson', '25000000-0000-4000-8000-050000000002'),
       ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000001', 'live', '25000000-0000-4000-8000-050000000001'),
       ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000001', 'event', '25000000-0000-4000-8000-050000000001') $$,
  '1: one video serves many targets, and the same uuid under another kind is another target');
select throws_ok(
  $$ insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000001', 'course', '25000000-0000-4000-8000-050000000009') $$,
  '23514', 'new row for relation "youtube_video_links" violates check constraint "youtube_video_links_kind_chk"',
  '1: a target kind outside lesson, live and event is refused');
select lives_ok(
  $$ insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000001', 'lesson', '25000000-0000-4000-8000-050000000009') $$,
  '1: control: a link naming a target with no row at all is accepted (no foreign key on target_id, on purpose)');

-- ── (2) RLS, as each lane ──────────────────────────────────────────────────────────────────────
-- The admin of A: positive controls
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', 'admin_tenant');
select results_eq(
  $$ select id from public.youtube_videos where id in (
       '25000000-0000-4000-8000-030000000001', '25000000-0000-4000-8000-030000000002', '25000000-0000-4000-8000-030000000003')
     order by id $$,
  $$ values ('25000000-0000-4000-8000-030000000001'::uuid), ('25000000-0000-4000-8000-030000000002'::uuid), ('25000000-0000-4000-8000-030000000003'::uuid) $$,
  '2: control: the admin of A reads every row of A, the destination-only and the soft-deleted ones too');
select lives_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'RRRRRRRRRRR', 'long', 'Do admin', '25000000-0000-4000-8000-020000000001') $$,
  '2: control: the admin of A inserts into A');
select results_eq(
  $$ with u as (update public.youtube_videos set title = 'Editado' where id = '25000000-0000-4000-8000-030000000002' returning 1)
     select count(*)::int from u $$,
  array[1], '2: control: the admin of A updates A''s row');
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000002', 'SSSSSSSSSSS', 'long', 'x', '25000000-0000-4000-8000-020000000001') $$,
  '42501', null, '2: the admin of A cannot insert a row stamped with another tenant');
select throws_ok(
  $$ insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000004', 'live', '25000000-0000-4000-8000-050000000007') $$,
  '23503', null, '2: a link of A naming the video of B is refused by the composite key');
select lives_ok(
  $$ insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000002', 'live', '25000000-0000-4000-8000-050000000007') $$,
  '2: control: the same link naming A''s own video is accepted');
select results_eq(
  $$ select count(*)::int from public.youtube_video_links where target_id = '25000000-0000-4000-8000-050000000001' $$,
  array[3], '2: control: the admin of A reads the links of A (lesson, live and event of the same target id)');
reset role;

-- The admin of B reads and changes nothing of A
select tests.as_tenant('25000000-0000-4000-8000-010000000002', '25000000-0000-4000-8000-020000000002', 'admin_tenant');
select is_empty(
  $$ select id from public.youtube_videos where tenant_id = '25000000-0000-4000-8000-010000000001' $$,
  '2: the admin of B reads zero rows of A');
select results_eq(
  $$ select id from public.youtube_videos where id = '25000000-0000-4000-8000-030000000004' $$,
  array['25000000-0000-4000-8000-030000000004'::uuid], '2: control: the admin of B reads B''s own row');
select results_eq(
  $$ with u as (update public.youtube_videos set title = 'Invadido' where id = '25000000-0000-4000-8000-030000000001' returning 1)
     select count(*)::int from u $$,
  array[0], '2: the admin of B updates zero rows of A');
select results_eq(
  $$ with d as (delete from public.youtube_videos where id = '25000000-0000-4000-8000-030000000001' returning 1)
     select count(*)::int from d $$,
  array[0], '2: the admin of B deletes zero rows of A');
select is_empty(
  $$ select id from public.youtube_video_links where tenant_id = '25000000-0000-4000-8000-010000000001' $$,
  '2: the admin of B reads zero links of A');
reset role;

-- A member of A
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000003', 'member');
select results_eq(
  $$ select id from public.youtube_videos where tenant_id = '25000000-0000-4000-8000-010000000001'
        and id in ('25000000-0000-4000-8000-030000000001', '25000000-0000-4000-8000-030000000002', '25000000-0000-4000-8000-030000000003') $$,
  array['25000000-0000-4000-8000-030000000001'::uuid],
  '2: a member reads the live section row, not the destination-only row, not the soft-deleted section row');
select throws_ok(
  $$ insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
     values ('25000000-0000-4000-8000-010000000001', 'TTTTTTTTTTT', 'long', 'x', '25000000-0000-4000-8000-020000000003') $$,
  '42501', null, '2: a member inserts nothing');
select results_eq(
  $$ with u as (update public.youtube_videos set title = 'Membro' where id = '25000000-0000-4000-8000-030000000001' returning 1)
     select count(*)::int from u $$,
  array[0], '2: a member updates zero rows, even of a row it reads');
select results_eq(
  $$ with d as (delete from public.youtube_videos where id = '25000000-0000-4000-8000-030000000001' returning 1)
     select count(*)::int from d $$,
  array[0], '2: a member deletes zero rows, even of a row it reads');
select is_empty(
  $$ select id from public.youtube_video_links $$,
  '2: a member never reads the links table');
reset role;

-- The support role of A: the staff read set, no write
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000004', 'support_tenant');
select results_eq(
  $$ select count(*)::int from public.youtube_videos where id in (
       '25000000-0000-4000-8000-030000000001', '25000000-0000-4000-8000-030000000002', '25000000-0000-4000-8000-030000000003') $$,
  array[3], '2: the support role reads the whole library of its tenant');
select results_eq(
  $$ with u as (update public.youtube_videos set title = 'Suporte' where id = '25000000-0000-4000-8000-030000000002' returning 1)
     select count(*)::int from u $$,
  array[0], '2: the support role updates zero rows');
select throws_ok(
  $$ insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000002', 'event', '25000000-0000-4000-8000-050000000008') $$,
  '42501', null, '2: the support role inserts no link');
select results_eq(
  $$ select count(*)::int from public.youtube_video_links where target_kind = 'lesson' and target_id = '25000000-0000-4000-8000-050000000001' $$,
  array[1], '2: control: the support role reads the links of its tenant');
reset role;

-- A tenant with no library rows (EDGE-VID-05 empty), and a lane with no claims
select tests.as_tenant('25000000-0000-4000-8000-010000000003', '25000000-0000-4000-8000-020000000001', 'admin_tenant');
select is_empty($$ select id from public.youtube_videos $$, '2: the admin of an empty tenant reads zero rows');
reset role;
select tests.as_tenant('25000000-0000-4000-8000-010000000003', '25000000-0000-4000-8000-020000000003', 'member');
select is_empty($$ select id from public.youtube_videos $$, '2: a member of an empty tenant reads zero rows');
reset role;
select tests.as_tenant_without_claims();
select is_empty($$ select id from public.youtube_videos $$, '2: a lane with no claims reads zero rows');
reset role;

-- ── (3) THE FEED COLUMN (VID-03; D-999; EDGE-VID-03), as the migration role ────────────────────
-- Fixture: library rows of kind short (S1 readable, S2 orphan, S3 post hidden by a locked community, S4 soft-deleted
-- row with a live post, S5 live row whose post is soft-deleted, S6 post is the locked community's sample, S7 of B,
-- S8 the positive control, S9 and S10 the ordering pair, S11 unreferenced), two communities of A (open and locked by
-- a product of the store) and the posts that name them.
insert into public.youtube_videos (id, tenant_id, video_id, kind, title, deleted_at, created_by_user_id) values
  ('25000000-0000-4000-8000-060000000001', '25000000-0000-4000-8000-010000000001', 'SHORTAAAAA1', 'short', '', null, '25000000-0000-4000-8000-020000000001'),
  ('25000000-0000-4000-8000-060000000002', '25000000-0000-4000-8000-010000000001', 'SHORTAAAAA2', 'short', '', null, '25000000-0000-4000-8000-020000000001'),
  ('25000000-0000-4000-8000-060000000003', '25000000-0000-4000-8000-010000000001', 'SHORTAAAAA3', 'short', '', null, '25000000-0000-4000-8000-020000000001'),
  ('25000000-0000-4000-8000-060000000004', '25000000-0000-4000-8000-010000000001', 'SHORTAAAAA4', 'short', '', now(), '25000000-0000-4000-8000-020000000001'),
  ('25000000-0000-4000-8000-060000000005', '25000000-0000-4000-8000-010000000001', 'SHORTAAAAA5', 'short', '', null, '25000000-0000-4000-8000-020000000001'),
  ('25000000-0000-4000-8000-060000000006', '25000000-0000-4000-8000-010000000001', 'SHORTAAAAA6', 'short', '', null, '25000000-0000-4000-8000-020000000001'),
  ('25000000-0000-4000-8000-060000000007', '25000000-0000-4000-8000-010000000002', 'SHORTBBBBB7', 'short', '', null, '25000000-0000-4000-8000-020000000002'),
  ('25000000-0000-4000-8000-060000000008', '25000000-0000-4000-8000-010000000001', 'SHORTAAAAA8', 'short', '', null, '25000000-0000-4000-8000-020000000001'),
  ('25000000-0000-4000-8000-060000000009', '25000000-0000-4000-8000-010000000001', 'SHORTAAAAA9', 'short', '', null, '25000000-0000-4000-8000-020000000001'),
  ('25000000-0000-4000-8000-06000000000a', '25000000-0000-4000-8000-010000000001', 'SHORTAAAAAa', 'short', '', null, '25000000-0000-4000-8000-020000000001'),
  ('25000000-0000-4000-8000-06000000000b', '25000000-0000-4000-8000-010000000001', 'SHORTAAAAAb', 'short', '', null, '25000000-0000-4000-8000-020000000001');
insert into public.tenant_modules (tenant_id, module_key, enabled) values ('25000000-0000-4000-8000-010000000001', 'store', true);
insert into public.communities (id, tenant_id, created_by_user_id, name, slug) values
  ('25000000-0000-4000-8000-080000000001', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', 'Aberta', 'yt-aberta'),
  ('25000000-0000-4000-8000-080000000002', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', 'Trancada', 'yt-trancada');
insert into public.store_products (id, tenant_id, created_by_user_id, name, price_cents, status) values
  ('25000000-0000-4000-8000-090000000001', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', 'Produto', 1990, 'active');
insert into public.store_product_communities (tenant_id, product_id, community_id) values
  ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-090000000001', '25000000-0000-4000-8000-080000000002');
insert into public.feed_posts (id, tenant_id, author_user_id, caption, media_kind, youtube_video_id, community_id, created_at, deleted_at) values
  ('25000000-0000-4000-8000-070000000001', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', '', 'youtube', '25000000-0000-4000-8000-060000000001', '25000000-0000-4000-8000-080000000001', now() - interval '1 day', null),
  ('25000000-0000-4000-8000-070000000003', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', '', 'youtube', '25000000-0000-4000-8000-060000000003', '25000000-0000-4000-8000-080000000002', now() - interval '2 hours', null),
  ('25000000-0000-4000-8000-070000000004', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', '', 'youtube', '25000000-0000-4000-8000-060000000004', null, now() - interval '3 hours', null),
  ('25000000-0000-4000-8000-070000000005', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', '', 'youtube', '25000000-0000-4000-8000-060000000005', null, now() - interval '4 hours', now()),
  ('25000000-0000-4000-8000-070000000006', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', '', 'youtube', '25000000-0000-4000-8000-060000000006', '25000000-0000-4000-8000-080000000002', now() - interval '1 hour', null),
  ('25000000-0000-4000-8000-070000000008', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', 'texto', 'none', null, null, now(), null);
insert into public.media_assets (id, tenant_id, owner_user_id, kind, purpose, status, mime, bytes)
values ('25000000-0000-4000-8000-0a0000000001', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', 'file', 'attachment', 'ready', 'application/pdf', 1024);

select throws_ok(
  $$ insert into public.feed_posts (tenant_id, author_user_id, caption, media_kind)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', '', 'youtube') $$,
  '23514', 'new row for relation "feed_posts" violates check constraint "feed_posts_youtube_chk"',
  '3: a youtube post with no video column is refused');
select throws_ok(
  $$ insert into public.feed_posts (tenant_id, author_user_id, caption, media_kind, youtube_video_id)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', '', 'none', '25000000-0000-4000-8000-060000000008') $$,
  '23514', 'new row for relation "feed_posts" violates check constraint "feed_posts_youtube_chk"',
  '3: a video column on a post of kind none is refused');
select throws_ok(
  $$ insert into public.feed_posts (tenant_id, author_user_id, caption, media_kind, youtube_video_id)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', '', 'gallery', '25000000-0000-4000-8000-060000000008') $$,
  '23514', 'new row for relation "feed_posts" violates check constraint "feed_posts_youtube_chk"',
  '3: a video column on a gallery post is refused');
select throws_ok(
  $$ insert into public.feed_posts (tenant_id, author_user_id, caption, media_kind, youtube_video_id)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', '', 'video', '25000000-0000-4000-8000-060000000008') $$,
  '23514', 'new row for relation "feed_posts" violates check constraint "feed_posts_youtube_chk"',
  '3: a video column on a hosted-video post is refused');
select lives_ok(
  $$ insert into public.feed_posts (tenant_id, author_user_id, caption, media_kind, youtube_video_id)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', '', 'youtube', '25000000-0000-4000-8000-060000000008') $$,
  '3: control: a youtube post naming a video of its own tenant is accepted');
select lives_ok(
  $$ insert into public.feed_posts (tenant_id, author_user_id, caption, media_kind) values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', 'texto', 'none') $$,
  '3: control (EDGE-VID-03 empty): a null column is legal for every other kind');
select throws_ok(
  $$ insert into public.feed_posts (tenant_id, author_user_id, caption, media_kind, youtube_video_id)
     values ('25000000-0000-4000-8000-010000000002', '25000000-0000-4000-8000-020000000002', '', 'youtube', '25000000-0000-4000-8000-060000000001') $$,
  '23503', 'insert or update on table "feed_posts" violates foreign key constraint "feed_posts_youtube_video_fk"',
  '3: a post of B naming the video of A is refused by the composite key');
select lives_ok(
  $$ insert into public.feed_posts (tenant_id, author_user_id, caption, media_kind, youtube_video_id)
     values ('25000000-0000-4000-8000-010000000002', '25000000-0000-4000-8000-020000000002', '', 'youtube', '25000000-0000-4000-8000-060000000007') $$,
  '3: control: a post of B naming the video of B is accepted');
-- a youtube post can hold no media row (D-999): the foreign key refuses a row that names its kind as none, the
-- CHECK refuses a row that names it youtube; the same file row on a plain post is the positive control.
select throws_ok(
  $$ insert into public.feed_post_media (tenant_id, post_id, post_media_kind, media_asset_id, kind, position)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-070000000001', 'none', '25000000-0000-4000-8000-0a0000000001', 'file', 0) $$,
  '23503', 'insert or update on table "feed_post_media" violates foreign key constraint "feed_post_media_kind_fk"',
  '3: an attachment on a youtube post is refused 23503 (the post kind does not match)');
select throws_ok(
  $$ insert into public.feed_post_media (tenant_id, post_id, post_media_kind, media_asset_id, kind, position)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-070000000001', 'youtube', '25000000-0000-4000-8000-0a0000000001', 'file', 0) $$,
  '23514', 'new row for relation "feed_post_media" violates check constraint "feed_post_media_kind_chk"',
  '3: an attachment that names the youtube kind is refused by the media kind CHECK');
select lives_ok(
  $$ insert into public.feed_post_media (tenant_id, post_id, post_media_kind, media_asset_id, kind, position)
     values ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-070000000008', 'none', '25000000-0000-4000-8000-0a0000000001', 'file', 0) $$,
  '3: control: the same attachment on a plain post is accepted');
-- a post pins its library row: a hard delete of a video a post names is refused (soft delete is the path)
select throws_ok(
  $$ delete from public.youtube_videos where id = '25000000-0000-4000-8000-060000000001' $$,
  '23503', null, '3: a library row named by a post cannot be hard-deleted');
select lives_ok(
  $$ delete from public.youtube_videos where id = '25000000-0000-4000-8000-06000000000b' $$,
  '3: control: an unreferenced library row can');
-- ordering (EDGE-VID-03): two youtube posts with the same instant order by id desc, the keyset the Reels index serves
insert into public.feed_posts (id, tenant_id, author_user_id, caption, media_kind, youtube_video_id, created_at) values
  ('25000000-0000-4000-8000-07000000000a', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', '', 'youtube', '25000000-0000-4000-8000-060000000009', '2026-01-01 00:00:00+00'),
  ('25000000-0000-4000-8000-07000000000b', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', '', 'youtube', '25000000-0000-4000-8000-06000000000a', '2026-01-01 00:00:00+00');
select results_eq(
  $$ select id from public.feed_posts where id in ('25000000-0000-4000-8000-07000000000a', '25000000-0000-4000-8000-07000000000b') order by created_at desc, id desc $$,
  $$ values ('25000000-0000-4000-8000-07000000000b'::uuid), ('25000000-0000-4000-8000-07000000000a'::uuid) $$,
  '3: two posts of the same instant order by id desc (the keyset never repeats or skips a row)');

-- ── (4) A SHORT'S LIBRARY ROW FOLLOWS ITS POST (VID-05; T-12.12-05; EDGE-VID-05), as a member of A ───────────
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000003', 'member');
select results_eq(
  $$ select id from public.feed_posts where id in ('25000000-0000-4000-8000-070000000003', '25000000-0000-4000-8000-070000000006') $$,
  $$ values ('25000000-0000-4000-8000-070000000006'::uuid) $$,
  '4: precondition: in the locked community the member reads only the newest post (the sample), not the older one');
select results_eq(
  $$ select id from public.youtube_videos where id = '25000000-0000-4000-8000-060000000001' $$,
  $$ values ('25000000-0000-4000-8000-060000000001'::uuid) $$,
  '4: control: a member reads the Short whose post is readable (open community)');
select results_eq(
  $$ select id from public.youtube_videos where id = '25000000-0000-4000-8000-060000000006' $$,
  $$ values ('25000000-0000-4000-8000-060000000006'::uuid) $$,
  '4: control: a member reads the Short whose post is the sample of a locked community');
select is_empty(
  $$ select id from public.youtube_videos where id = '25000000-0000-4000-8000-060000000003' $$,
  '4: a member does not read the Short whose post sits in a community locked for them');
select is_empty(
  $$ select id from public.youtube_videos where id = '25000000-0000-4000-8000-060000000002' $$,
  '4: a member does not read an orphan Short (no post)');
select is_empty(
  $$ select id from public.youtube_videos where id = '25000000-0000-4000-8000-060000000004' $$,
  '4: a member does not read a soft-deleted Short row, though its post is readable');
select is_empty(
  $$ select id from public.youtube_videos where id = '25000000-0000-4000-8000-060000000005' $$,
  '4: a member does not read a live Short row whose post is soft-deleted');
select is_empty(
  $$ select id from public.youtube_videos where id = '25000000-0000-4000-8000-060000000007' $$,
  '4: a member of A does not read the Short of B');
reset role;
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', 'admin_tenant');
select results_eq(
  $$ select count(*)::int from public.youtube_videos where id in (
       '25000000-0000-4000-8000-060000000002', '25000000-0000-4000-8000-060000000003', '25000000-0000-4000-8000-060000000004', '25000000-0000-4000-8000-060000000005') $$,
  array[4], '4: control: staff read the orphan, hidden, soft-deleted and orphaned-by-deletion Short rows too');
reset role;

-- ── (5) THE GATE FUNCTIONS (VID-05; D-994; T-12.12-08), fixture then lanes ──────────────────────
-- A's course P is sold by product Q: the free lesson opens for everyone, the paid lesson only for H, who holds Q.
-- N (the member of block 2) holds nothing. B has a course of its own. The tenant lane is the caller in every assertion.
select tests.auth_user('h@yt-a.local', '25000000-0000-4000-8000-020000000005');
select tests.member('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000005', 'member');
insert into public.tenant_modules (tenant_id, module_key, enabled) values
  ('25000000-0000-4000-8000-010000000001', 'courses', true), ('25000000-0000-4000-8000-010000000002', 'store', true), ('25000000-0000-4000-8000-010000000002', 'courses', true);
insert into public.store_products (id, tenant_id, created_by_user_id, name, price_cents, status) values
  ('25000000-0000-4000-8000-090000000002', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', 'Q', 1990, 'active');
insert into public.courses (id, tenant_id, created_by_user_id, title, instructor_name, status, published_at) values
  ('25000000-0000-4000-8000-0b0000000001', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', 'P', 'Ana', 'published', now()),
  ('25000000-0000-4000-8000-0b0000000002', '25000000-0000-4000-8000-010000000002', '25000000-0000-4000-8000-020000000002', 'PB', 'Ana', 'published', now());
insert into public.store_product_courses (tenant_id, product_id, course_id) values
  ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-090000000002', '25000000-0000-4000-8000-0b0000000001');
insert into public.course_modules (id, tenant_id, course_id, title, position, requires_previous) values
  ('25000000-0000-4000-8000-0c0000000001', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-0b0000000001', 'Modulo P', 1, false),
  ('25000000-0000-4000-8000-0c0000000002', '25000000-0000-4000-8000-010000000002', '25000000-0000-4000-8000-0b0000000002', 'Modulo PB', 1, false);
insert into public.course_lessons (id, tenant_id, course_id, module_id, title, description, position, is_free, requires_previous) values
  ('25000000-0000-4000-8000-0d0000000001', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-0b0000000001', '25000000-0000-4000-8000-0c0000000001', 'Livre', '', 1, true, false),
  ('25000000-0000-4000-8000-0d0000000002', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-0b0000000001', '25000000-0000-4000-8000-0c0000000001', 'Paga', '', 2, false, false),
  ('25000000-0000-4000-8000-0d0000000003', '25000000-0000-4000-8000-010000000002', '25000000-0000-4000-8000-0b0000000002', '25000000-0000-4000-8000-0c0000000002', 'Livre de B', '', 1, true, false);
select tests.as_service();
insert into public.store_entitlements (tenant_id, user_id, product_id, source, granted_by_user_id) values
  ('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000005', '25000000-0000-4000-8000-090000000002', 'grant', '25000000-0000-4000-8000-020000000001');
reset role;
-- the links: the free lesson serves V2, the paid lesson V1; B's lesson serves B's Short row; live 4 serves V1;
-- live 3 names a soft-deleted video; V1 already serves live 1 and event 1 (the fixture of block 1)
insert into public.youtube_video_links (id, tenant_id, video_uuid, target_kind, target_id) values
  ('25000000-0000-4000-8000-040000000010', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000002', 'lesson', '25000000-0000-4000-8000-0d0000000001'),
  ('25000000-0000-4000-8000-040000000011', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000001', 'lesson', '25000000-0000-4000-8000-0d0000000002'),
  ('25000000-0000-4000-8000-040000000012', '25000000-0000-4000-8000-010000000002', '25000000-0000-4000-8000-060000000007', 'lesson', '25000000-0000-4000-8000-0d0000000003'),
  ('25000000-0000-4000-8000-040000000013', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000003', 'live', '25000000-0000-4000-8000-050000000003'),
  ('25000000-0000-4000-8000-040000000014', '25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-030000000001', 'live', '25000000-0000-4000-8000-050000000004');

-- the member without the product: the free lesson's card, never the paid lesson's
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000003', 'member');
select results_eq(
  $$ select video_id, unavailable from app.course_lesson_youtube('25000000-0000-4000-8000-0d0000000001') $$,
  $$ values ('BBBBBBBBBBB'::text, false) $$,
  '5: control: a member gets the card of an open (free) lesson');
select is_empty(
  $$ select * from app.course_lesson_youtube('25000000-0000-4000-8000-0d0000000002') $$,
  '5: a member without the product gets NO card for the locked (paid) lesson');
select is_empty(
  $$ select * from app.course_lesson_youtube('25000000-0000-4000-8000-0d0000000003') $$,
  '5: a member of A gets no card for the lesson of another tenant');
select is_empty(
  $$ select * from app.course_lesson_youtube('25000000-0000-4000-8000-0d00000000ff') $$,
  '5: a lesson that does not exist answers nothing');
select results_eq(
  $$ select video_id from app.youtube_destination_card('live', '25000000-0000-4000-8000-050000000001') $$,
  $$ values ('AAAAAAAAAAA'::text) $$,
  '5: control: the destination card of a live target answers the library video');
select results_eq(
  $$ select video_id from app.youtube_destination_card('event', '25000000-0000-4000-8000-050000000001') $$,
  $$ values ('AAAAAAAAAAA'::text) $$,
  '5: control: the destination card of an event target answers the library video');
select is_empty(
  $$ select * from app.youtube_destination_card('lesson', '25000000-0000-4000-8000-050000000001') $$,
  '5: the destination card refuses kind lesson even though a lesson link exists: a lesson id leaves only through its gate');
select is_empty(
  $$ select * from app.youtube_destination_card('course', '25000000-0000-4000-8000-050000000001') $$,
  '5: the destination card refuses a kind outside live and event');
select is_empty(
  $$ select * from app.youtube_destination_card('live', '25000000-0000-4000-8000-050000000003') $$,
  '5: the destination card answers nothing for a soft-deleted video');
select results_eq(
  $$ select video_id from app.youtube_destination_card('live', '25000000-0000-4000-8000-050000000004') $$,
  $$ values ('AAAAAAAAAAA'::text) $$,
  '5: control: the live target beside it, with a live video, answers');
select results_eq(
  $$ select count(*)::int from public.youtube_video_links $$,
  array[0], '5: a member reads no row of the link table directly, yet got the cards above through the functions');
reset role;

-- the holder of the product, staff, and B's own lane
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000005', 'member');
select results_eq(
  $$ select video_id from app.course_lesson_youtube('25000000-0000-4000-8000-0d0000000002') $$,
  $$ values ('AAAAAAAAAAA'::text) $$,
  '5: the holder of the product gets the card of the paid lesson');
reset role;
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000001', 'admin_tenant');
select results_eq(
  $$ select video_id from app.course_lesson_youtube('25000000-0000-4000-8000-0d0000000002') $$,
  $$ values ('AAAAAAAAAAA'::text) $$,
  '5: staff get the card of the paid lesson');
reset role;
select tests.as_tenant('25000000-0000-4000-8000-010000000002', '25000000-0000-4000-8000-020000000002', 'admin_tenant');
select results_eq(
  $$ select video_id from app.course_lesson_youtube('25000000-0000-4000-8000-0d0000000003') $$,
  $$ values ('SHORTBBBBB7'::text) $$,
  '5: control: staff of B get the card of B''s own lesson');
select is_empty(
  $$ select * from app.course_lesson_youtube('25000000-0000-4000-8000-0d0000000001') $$,
  '5: B gets nothing for the lesson of A');
select is_empty(
  $$ select * from app.youtube_destination_card('live', '25000000-0000-4000-8000-050000000001') $$,
  '5: B gets nothing for the live target of A');
reset role;

-- the flag and the removal of the link
update public.youtube_videos set unavailable_at = now() where id = '25000000-0000-4000-8000-030000000002';
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000003', 'member');
select results_eq(
  $$ select unavailable from app.course_lesson_youtube('25000000-0000-4000-8000-0d0000000001') $$,
  array[true], '5: an unavailable video is answered with unavailable = true');
reset role;
delete from public.youtube_video_links where id = '25000000-0000-4000-8000-040000000010';
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000003', 'member');
select is_empty(
  $$ select * from app.course_lesson_youtube('25000000-0000-4000-8000-0d0000000001') $$,
  '5: once the link is deleted the lesson answers nothing');
reset role;
select tests.as_tenant_without_claims();
select is_empty(
  $$ select * from app.youtube_destination_card('live', '25000000-0000-4000-8000-050000000001') $$,
  '5: a lane with no claims gets nothing');
reset role;

-- ── (6) THE AVAILABILITY FUNCTIONS (D-1000; T-12.12-11), as the member of A ─────────────────────
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000003', 'member');
select results_eq(
  $$ select app.youtube_recheck_claim('SHORTAAAAA8', 300) $$,
  array['SHORTAAAAA8'::text], '6: control: the first claim of a never-checked video returns its id');
select results_eq(
  $$ select app.youtube_recheck_claim('SHORTAAAAA8', 300) $$,
  array[null::text], '6: a second claim inside the cooldown returns nothing (the claim is the cooldown)');
select results_eq(
  $$ select availability_checked_at is not null from public.youtube_videos where id = '25000000-0000-4000-8000-060000000008' $$,
  array[true], '6: the claim stamped availability_checked_at');
reset role;
update public.youtube_videos set availability_checked_at = now() - interval '10 minutes' where id = '25000000-0000-4000-8000-060000000008';
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000003', 'member');
select results_eq(
  $$ select app.youtube_recheck_claim('SHORTAAAAA8', 300) $$,
  array['SHORTAAAAA8'::text], '6: a stamp older than the cooldown is claimed again');
select results_eq(
  $$ select app.youtube_recheck_claim('SHORTAAAAA8', -1) $$,
  array[null::text], '6: a negative cooldown claims nothing');
select results_eq(
  $$ select app.youtube_recheck_claim('SHORTAAAAA8', null) $$,
  array[null::text], '6: a null cooldown claims nothing');
select results_eq(
  $$ select app.youtube_recheck_claim('SHORTAAAAA4', 0) $$,
  array[null::text], '6: a soft-deleted row is never claimed');
select results_eq(
  $$ select app.youtube_recheck_claim('SHORTAAAAA9', 0) $$,
  array['SHORTAAAAA9'::text], '6: control: with a zero cooldown a live never-checked row is claimed');
reset role;
select tests.as_tenant('25000000-0000-4000-8000-010000000002', '25000000-0000-4000-8000-020000000002', 'admin_tenant');
select results_eq(
  $$ select app.youtube_recheck_claim('SHORTAAAAAa', 0) $$,
  array[null::text], '6: the admin of B cannot claim a video of A');
reset role;

-- apply: set, keep the first stamp, clear, always move the check stamp, tenant and delete pins
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000003', 'member');
select results_eq(
  $$ select app.youtube_availability_apply('SHORTAAAAAa', true) $$,
  array[true], '6: control: a verdict of unavailable touches the row and says so');
select results_eq(
  $$ select unavailable_at is not null and availability_checked_at is not null from public.youtube_videos where id = '25000000-0000-4000-8000-06000000000a' $$,
  array[true], '6: the flag and the check stamp are set');
reset role;
update public.youtube_videos set unavailable_at = '2026-01-01 00:00:00+00', availability_checked_at = '2026-01-01 00:00:00+00' where id = '25000000-0000-4000-8000-06000000000a';
select tests.as_tenant('25000000-0000-4000-8000-010000000001', '25000000-0000-4000-8000-020000000003', 'member');
select results_eq(
  $$ select app.youtube_availability_apply('SHORTAAAAAa', true) $$,
  array[true], '6: a second unavailable verdict touches the row again');
select results_eq(
  $$ select unavailable_at = '2026-01-01 00:00:00+00' and availability_checked_at > '2026-01-01 00:00:00+00' from public.youtube_videos where id = '25000000-0000-4000-8000-06000000000a' $$,
  array[true], '6: the FIRST unavailable_at is kept while the check stamp always moves');
select results_eq(
  $$ select app.youtube_availability_apply('SHORTAAAAAa', false) $$,
  array[true], '6: an available verdict touches the row');
select results_eq(
  $$ select unavailable_at is null from public.youtube_videos where id = '25000000-0000-4000-8000-06000000000a' $$,
  array[true], '6: an available verdict clears the flag');
select results_eq(
  $$ select app.youtube_availability_apply('SHORTAAAAAa', null) $$,
  array[false], '6: a null verdict touches nothing');
select results_eq(
  $$ select app.youtube_availability_apply('SHORTAAAAA4', true) $$,
  array[false], '6: a soft-deleted row is never touched');
select results_eq(
  $$ select app.youtube_availability_apply('dQw4w9WgXcZ', true) $$,
  array[false], '6: an id with no row touches nothing');
reset role;
select tests.as_tenant('25000000-0000-4000-8000-010000000002', '25000000-0000-4000-8000-020000000002', 'admin_tenant');
select results_eq(
  $$ select app.youtube_availability_apply('SHORTAAAAAa', true) $$,
  array[false], '6: the admin of B touches zero rows of A');
reset role;
select results_eq(
  $$ select unavailable_at is null from public.youtube_videos where id = '25000000-0000-4000-8000-06000000000a' $$,
  array[true], '6: and A''s row is as it was');
select results_eq(
  $$ select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'app' and p.proname in ('course_lesson_youtube', 'youtube_destination_card', 'youtube_recheck_claim', 'youtube_availability_apply')
        and p.prosecdef and p.proconfig = array['search_path=""']
        and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') $$,
  array[4], '6: all four functions are SECURITY DEFINER with an empty search_path, executable by authenticated and not by anon');

select * from finish();
rollback;
