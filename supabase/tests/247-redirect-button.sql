begin;
-- 247-redirect-button.sql — Phase 12.10 (REDIR-05, REDIR-09, REDIR-10, REDIR-17, REDIR-22, REDIR-24, REDIR-33; D-965, D-966, D-967,
-- D-968, D-974, D-982; T-12.10-05, T-12.10-06, T-12.10-07, T-12.10-09): the redirect button columns of migration
-- `*_redirect_button_columns.sql`, executed inside Postgres. Four nullable columns on `feed_posts`, two on `stories`, ten CHECKs,
-- no new table, no edit of the member update guards or of the two social insert gates.
--
--  1. SHAPE (REDIR-17, D-982): the six columns exist, are nullable and have no default, the columns named `redirect_%` are exactly
--     four on `feed_posts` and exactly two on `stories` (so a counter, a schedule or an editor column added later is a red run), no
--     table is named like `%redirect%`, and the ten constraints exist by name and are validated.
--  2. THE CHECK BOUNDARIES (REDIR-05, REDIR-22, REDIR-33; D-968, D-974), as the migration role: every limit at its cap and one past it
--     (label 24 / 25, address 2048 / 2049, page key 24 / 25), the empty label, address and page key, a line break, `http://`, a space,
--     the destination shape (a kind with no value, a value with no kind, both values), the whole rule (a label with no kind, a kind with
--     no label) and the same story cases. The unit is the code point (`char_length`): 24 accented letters (more than 24 bytes) are
--     accepted. Each refusal is built to break exactly ONE constraint and asserts SQLSTATE 23514 AND the constraint name, so no
--     assertion depends on which CHECK Postgres reports first when several fail. The database enforces neither NFC nor the userinfo
--     rule of the link: the kernel contract does.
--  3. THE AUDIENCE DOOR (REDIR-10, D-965): a `followers` and a `community` post with a complete button are each refused by
--     `feed_posts_redirect_audience_chk` beside the same `tenant` post accepted, and a `followers` story with a button is refused by
--     `stories_redirect_audience_chk` beside the `tenant` story accepted.
--  4. THE MEMBER LANE (REDIR-09, REDIR-24, D-966, D-967): as a `member` claim, each negative sits beside its positive control run as
--     the same claim on the same row. UPDATE: the allow-list guards refuse an unnamed column with 42501 (the guard is a BEFORE trigger
--     and runs before every CHECK, so the update lane asserts 42501), a no-change write of a button column (null to null) is allowed,
--     and a member writing a label of another author's post (a label differing only in normalisation form) is refused. INSERT: the
--     audience CHECK refuses a button on a member row (23514), with the same insert without a button accepted. The admin of A sets,
--     changes and clears the button on their own post and sets a button on their own story, each accepted.
--  5. THE GUARDS ARE PINNED (REDIR-09, D-966): the definitions of `app.feed_posts_member_update_guard()` and
--     `app.stories_member_update_guard()` name no `redirect` column and the two social insert gates still exist without naming one, so
--     a later edit that puts a button column in an allow-list or in a gate is a red run.
--  6. CROSS-TENANT (T-12.10-07): the admin of B updating A's button changes zero rows beside the admin of A's positive control, and B
--     reads none of A's button rows beside A reading its own.
--
-- Concurrency: pgTAP is one session by design. The guards and the CHECKs are pure functions of the row and the claims, so two
-- concurrent statements cannot disagree about who may write; the serialisation of two admin writes is the service's row lock (plan 03).
-- Fixture ids use the `24700000-0000-4000-8000-…` prefix, used by no other file. Tenants `pgtap-redir-a` and `pgtap-redir-b`.
-- Like its siblings, this file ROLLS BACK and leaves nothing behind.
select plan(137);

-- ── fixture helpers (rolled back with the file) ─────────────────────────────────────────────────
-- The exact message PostgreSQL raises for a CHECK refusal, so `throws_ok` pins SQLSTATE 23514 AND the constraint name.
create function tests.rb_chk(p_rel text, p_name text) returns text language sql immutable as $$
  select 'new row for relation "' || p_rel || '" violates check constraint "' || p_name || '"'
$$;
-- Writes the four button columns of the boundary post K1 / the two of the boundary story KS, as the migration role.
create function tests.rb_post(p_label text, p_kind text, p_key text, p_url text) returns void language sql as $$
  update public.feed_posts
     set redirect_label = p_label, redirect_kind = p_kind, redirect_page_key = p_key, redirect_url = p_url
   where id = '24700000-0000-4000-8000-030000000003'
$$;
create function tests.rb_story(p_label text, p_url text) returns void language sql as $$
  update public.stories set redirect_label = p_label, redirect_url = p_url where id = '24700000-0000-4000-8000-060000000001'
$$;

-- ── fixture (as the migration role) ────────────────────────────────────────────────────────────
select tests.tenant('pgtap-redir-a', 'Redir A', '24700000-0000-4000-8000-010000000001');
select tests.tenant('pgtap-redir-b', 'Redir B', '24700000-0000-4000-8000-010000000002');
select tests.auth_user('admin@redir-a.local', '24700000-0000-4000-8000-020000000001');
select tests.auth_user('m1@redir-a.local', '24700000-0000-4000-8000-020000000002');
select tests.auth_user('admin@redir-b.local', '24700000-0000-4000-8000-020000000003');
select tests.member('24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'admin_tenant');
select tests.member('24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002');
select tests.member('24700000-0000-4000-8000-010000000002', '24700000-0000-4000-8000-020000000003', 'admin_tenant');
-- `social` on for A so a member insert reaches the row check (a refusal is then the button's, never the module gate's).
insert into public.tenant_modules (tenant_id, module_key, enabled) values
  ('24700000-0000-4000-8000-010000000001', 'social', true),
  ('24700000-0000-4000-8000-010000000002', 'social', true);
insert into public.communities (id, tenant_id, created_by_user_id, name, slug, description) values
  ('24700000-0000-4000-8000-040000000001', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'Um', 'um', '');
-- Posts of A: ORG1 (the admin's, the subject of the admin lane), P1 (M1's followers post, the subject of the member lane), K1 (an
-- organization post for the CHECK boundaries), ORG2 (the admin's, carries an NFC label, the encoding case of the member lane).
insert into public.feed_posts (id, tenant_id, author_user_id, caption, visibility, media_kind) values
  ('24700000-0000-4000-8000-030000000001', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'organizacao', 'tenant', 'none'),
  ('24700000-0000-4000-8000-030000000002', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', 'de M1', 'followers', 'none'),
  ('24700000-0000-4000-8000-030000000003', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'limites', 'tenant', 'none');
insert into public.feed_posts (id, tenant_id, author_user_id, caption, visibility, media_kind, redirect_label, redirect_kind, redirect_url) values
  ('24700000-0000-4000-8000-030000000004', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'com botao', 'tenant', 'none',
   'caf' || chr(233), 'link', 'https://exemplo.com/a');
-- Media for the stories (the admin owns the organization ones, M1 the member ones).
insert into public.media_assets (id, tenant_id, owner_user_id, kind, purpose, status, mime, bytes, variant_widths) values
  ('24700000-0000-4000-8000-050000000001', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'image', 'story', 'ready', 'image/jpeg', 1024, '{640}'),
  ('24700000-0000-4000-8000-050000000002', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'image', 'story', 'ready', 'image/jpeg', 1024, '{640}'),
  ('24700000-0000-4000-8000-050000000003', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', 'image', 'story', 'ready', 'image/jpeg', 1024, '{640}'),
  ('24700000-0000-4000-8000-050000000004', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', 'image', 'story', 'ready', 'image/jpeg', 1024, '{640}'),
  ('24700000-0000-4000-8000-050000000005', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', 'image', 'story', 'ready', 'image/jpeg', 1024, '{640}'),
  ('24700000-0000-4000-8000-050000000006', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'image', 'story', 'ready', 'image/jpeg', 1024, '{640}'),
  ('24700000-0000-4000-8000-050000000007', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'image', 'story', 'ready', 'image/jpeg', 1024, '{640}'),
  ('24700000-0000-4000-8000-050000000008', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', 'image', 'story', 'ready', 'image/jpeg', 1024, '{640}'),
  ('24700000-0000-4000-8000-050000000009', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', 'image', 'story', 'ready', 'image/jpeg', 1024, '{640}');
-- Stories of A: KS (organization, the CHECK boundaries), AS (organization, the admin lane), S1 (M1's followers story, the member
-- lane), S3 (M1's followers story, soft-deleted by M1 in the member lane).
insert into public.stories (id, tenant_id, author_user_id, media_asset_id, media_kind, caption, visibility) values
  ('24700000-0000-4000-8000-060000000001', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', '24700000-0000-4000-8000-050000000001', 'image', 'limites', 'tenant'),
  ('24700000-0000-4000-8000-060000000002', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', '24700000-0000-4000-8000-050000000002', 'image', 'da organizacao', 'tenant'),
  ('24700000-0000-4000-8000-060000000003', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', '24700000-0000-4000-8000-050000000003', 'image', 'de M1', 'followers'),
  ('24700000-0000-4000-8000-060000000004', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', '24700000-0000-4000-8000-050000000004', 'image', 'de M1, b', 'followers');

-- ── (1) SHAPE (REDIR-17, D-968, D-974, D-982) ─────────────────────────────────────────────────
select has_column('public', 'feed_posts', 'redirect_label', '1: feed_posts.redirect_label exists');
select has_column('public', 'feed_posts', 'redirect_kind', '1: feed_posts.redirect_kind exists');
select has_column('public', 'feed_posts', 'redirect_page_key', '1: feed_posts.redirect_page_key exists');
select has_column('public', 'feed_posts', 'redirect_url', '1: feed_posts.redirect_url exists');
select has_column('public', 'stories', 'redirect_label', '1: stories.redirect_label exists');
select has_column('public', 'stories', 'redirect_url', '1: stories.redirect_url exists');
select col_is_null('public', 'feed_posts', 'redirect_label', '1: feed_posts.redirect_label is nullable');
select col_is_null('public', 'feed_posts', 'redirect_kind', '1: feed_posts.redirect_kind is nullable');
select col_is_null('public', 'feed_posts', 'redirect_page_key', '1: feed_posts.redirect_page_key is nullable');
select col_is_null('public', 'feed_posts', 'redirect_url', '1: feed_posts.redirect_url is nullable');
select col_is_null('public', 'stories', 'redirect_label', '1: stories.redirect_label is nullable');
select col_is_null('public', 'stories', 'redirect_url', '1: stories.redirect_url is nullable');
select col_hasnt_default('public', 'feed_posts', 'redirect_label', '1: feed_posts.redirect_label has no default');
select col_hasnt_default('public', 'feed_posts', 'redirect_kind', '1: feed_posts.redirect_kind has no default');
select col_hasnt_default('public', 'feed_posts', 'redirect_page_key', '1: feed_posts.redirect_page_key has no default');
select col_hasnt_default('public', 'feed_posts', 'redirect_url', '1: feed_posts.redirect_url has no default');
select col_hasnt_default('public', 'stories', 'redirect_label', '1: stories.redirect_label has no default');
select col_hasnt_default('public', 'stories', 'redirect_url', '1: stories.redirect_url has no default');
select col_type_is('public', 'feed_posts', 'redirect_url', 'text', '1: the address is plain text');
select results_eq(
  $$ select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'feed_posts' and column_name like 'redirect\_%' $$,
  array[4], '1: exactly four columns named redirect_% on feed_posts (EDGE-REDIR-17: no counter, schedule or editor column)');
select results_eq(
  $$ select count(*)::int from information_schema.columns where table_schema = 'public' and table_name = 'stories' and column_name like 'redirect\_%' $$,
  array[2], '1: exactly two columns named redirect_% on stories (a story has no kind and no page key, D-974)');
select is_empty(
  $$ select table_name from information_schema.tables where table_schema = 'public' and table_name like '%redirect%' $$,
  '1: no table is named like %redirect% (nothing is counted, D-982)');
select results_eq(
  $$ select c.conname::text collate "default" from pg_constraint c
      where c.conrelid = 'public.feed_posts'::regclass and c.conname like 'feed\_posts\_redirect\_%' order by 1 $$,
  $$ values ('feed_posts_redirect_audience_chk'), ('feed_posts_redirect_destination_chk'), ('feed_posts_redirect_label_chk'),
            ('feed_posts_redirect_link_chk'), ('feed_posts_redirect_page_key_chk'), ('feed_posts_redirect_whole_chk') $$,
  '1: the six feed_posts CHECKs exist by name');
select results_eq(
  $$ select c.conname::text collate "default" from pg_constraint c
      where c.conrelid = 'public.stories'::regclass and c.conname like 'stories\_redirect\_%' order by 1 $$,
  $$ values ('stories_redirect_audience_chk'), ('stories_redirect_label_chk'), ('stories_redirect_link_chk'), ('stories_redirect_whole_chk') $$,
  '1: the four stories CHECKs exist by name');
select results_eq(
  $$ select count(*)::int from pg_constraint where conname ~ '^(feed_posts|stories)_redirect_' and not convalidated $$,
  array[0], '1: every one of the ten CHECKs is validated (added NOT VALID, validated in the same file)');

-- ── (2) THE CHECK BOUNDARIES, as the migration role, on K1 and KS ──────────────────────────────
-- 2a. posts. Each refusal breaks exactly one constraint.
select lives_ok($$ select tests.rb_post(repeat('a', 24), 'page', 'cursos', null) $$, '2: a 24-character label with a page destination is accepted');
select throws_ok($$ select tests.rb_post(repeat('a', 25), 'page', 'cursos', null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_label_chk'),
  '2: a 25-character label is refused (23514, label_chk)');
select lives_ok($$ select tests.rb_post(repeat('ã', 24), 'page', 'cursos', null) $$, '2: encoding: 24 accented letters (48 bytes) are accepted, the unit is the code point');
select throws_ok($$ select tests.rb_post(repeat('ã', 25), 'page', 'cursos', null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_label_chk'),
  '2: encoding: 25 accented letters are refused');
select lives_ok($$ select tests.rb_post('a', 'page', 'cursos', null) $$, '2: a one-character label is accepted');
select throws_ok($$ select tests.rb_post('', 'page', 'cursos', null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_label_chk'),
  '2: empty: the empty label is refused (label_chk)');
select throws_ok($$ select tests.rb_post('Ver' || chr(10) || 'mais', 'page', 'cursos', null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_label_chk'),
  '2: encoding: a label with a line feed is refused');
select throws_ok($$ select tests.rb_post('Ver' || chr(13), 'page', 'cursos', null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_label_chk'),
  '2: encoding: a label with a carriage return is refused');
-- the address
select lives_ok($$ select tests.rb_post('Ver', 'link', null, 'https://' || repeat('a', 2040)) $$, '2: an address of exactly 2048 characters is accepted');
select throws_ok($$ select tests.rb_post('Ver', 'link', null, 'https://' || repeat('a', 2041)) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_link_chk'),
  '2: an address of 2049 characters is refused (link_chk)');
select throws_ok($$ select tests.rb_post('Ver', 'link', null, '') $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_link_chk'),
  '2: empty: the empty address is refused (link_chk)');
select throws_ok($$ select tests.rb_post('Ver', 'link', null, 'http://exemplo.com') $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_link_chk'),
  '2: an http:// address is refused');
select throws_ok($$ select tests.rb_post('Ver', 'link', null, 'https://exemplo.com/a b') $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_link_chk'),
  '2: an address with a space is refused');
select throws_ok($$ select tests.rb_post('Ver', 'link', null, 'javascript:alert(1)') $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_link_chk'),
  '2: a script-scheme address is refused');
select lives_ok($$ select tests.rb_post('Ver', 'link', null, 'https://exemplo.com/a?b=1#c') $$, '2: a plain https address is accepted');
-- the page key
select lives_ok($$ select tests.rb_post('Ver', 'page', repeat('a', 24), null) $$, '2: a page key of 24 lowercase letters is accepted by the class');
select throws_ok($$ select tests.rb_post('Ver', 'page', repeat('a', 25), null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_page_key_chk'),
  '2: a page key of 25 letters is refused (page_key_chk)');
select throws_ok($$ select tests.rb_post('Ver', 'page', '', null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_page_key_chk'),
  '2: empty: the empty page key is refused (page_key_chk)');
select throws_ok($$ select tests.rb_post('Ver', 'page', 'Cursos', null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_page_key_chk'),
  '2: a page key with an uppercase letter is refused');
select throws_ok($$ select tests.rb_post('Ver', 'page', 'cursos1', null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_page_key_chk'),
  '2: a page key with a digit is refused');
-- the destination shape (the NULL-branch trap: written as three explicit branches)
select lives_ok($$ select tests.rb_post('Ver', 'page', 'loja', null) $$, '2: kind page with a page key and no address is accepted');
select lives_ok($$ select tests.rb_post('Ver', 'link', null, 'https://exemplo.com') $$, '2: kind link with an address and no page key is accepted');
select throws_ok($$ select tests.rb_post('Ver', 'page', 'cursos', 'https://exemplo.com') $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_destination_chk'),
  '2: kind page with an address set is refused (destination_chk)');
select throws_ok($$ select tests.rb_post('Ver', 'link', 'cursos', 'https://exemplo.com') $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_destination_chk'),
  '2: kind link with a page key set is refused');
select throws_ok($$ select tests.rb_post(null, null, 'cursos', null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_destination_chk'),
  '2: a page key with no kind is refused');
select throws_ok($$ select tests.rb_post(null, null, null, 'https://exemplo.com') $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_destination_chk'),
  '2: an address with no kind is refused');
select throws_ok($$ select tests.rb_post('Ver', 'page', null, null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_destination_chk'),
  '2: empty: kind page with no page key is refused');
select throws_ok($$ select tests.rb_post('Ver', 'link', null, null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_destination_chk'),
  '2: empty: kind link with no address is refused');
select throws_ok($$ select tests.rb_post('Ver', 'deeplink', 'cursos', null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_destination_chk'),
  '2: a kind outside page and link is refused');
-- the whole rule
select throws_ok($$ select tests.rb_post('Ver', null, null, null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_whole_chk'),
  '2: a label with no kind is refused (whole_chk)');
select throws_ok($$ select tests.rb_post(null, 'page', 'cursos', null) $$, '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_whole_chk'),
  '2: a kind with no label is refused (whole_chk)');
select lives_ok($$ select tests.rb_post(null, null, null, null) $$, '2: empty: all four columns null (no button) is accepted');
select results_eq(
  $$ select (redirect_label is null and redirect_kind is null and redirect_page_key is null and redirect_url is null) from public.feed_posts where id = '24700000-0000-4000-8000-030000000003' $$,
  array[true], '2: …and the row holds no button');

-- 2b. stories
select lives_ok($$ select tests.rb_story(repeat('a', 24), 'https://exemplo.com') $$, '2: story: a 24-character label with an address is accepted');
select throws_ok($$ select tests.rb_story(repeat('a', 25), 'https://exemplo.com') $$, '23514', tests.rb_chk('stories', 'stories_redirect_label_chk'),
  '2: story: a 25-character label is refused (label_chk)');
select lives_ok($$ select tests.rb_story(repeat('ã', 24), 'https://exemplo.com') $$, '2: story encoding: 24 accented letters are accepted');
select throws_ok($$ select tests.rb_story('', 'https://exemplo.com') $$, '23514', tests.rb_chk('stories', 'stories_redirect_label_chk'),
  '2: story empty: the empty label is refused');
select throws_ok($$ select tests.rb_story('Ver' || chr(10) || 'mais', 'https://exemplo.com') $$, '23514', tests.rb_chk('stories', 'stories_redirect_label_chk'),
  '2: story encoding: a label with a line feed is refused');
select throws_ok($$ select tests.rb_story('Ver' || chr(13), 'https://exemplo.com') $$, '23514', tests.rb_chk('stories', 'stories_redirect_label_chk'),
  '2: story encoding: a label with a carriage return is refused');
select lives_ok($$ select tests.rb_story('Ver', 'https://' || repeat('a', 2040)) $$, '2: story: an address of exactly 2048 characters is accepted');
select throws_ok($$ select tests.rb_story('Ver', 'https://' || repeat('a', 2041)) $$, '23514', tests.rb_chk('stories', 'stories_redirect_link_chk'),
  '2: story: an address of 2049 characters is refused (link_chk)');
select throws_ok($$ select tests.rb_story('Ver', '') $$, '23514', tests.rb_chk('stories', 'stories_redirect_link_chk'),
  '2: story empty: the empty address is refused');
select throws_ok($$ select tests.rb_story('Ver', 'http://exemplo.com') $$, '23514', tests.rb_chk('stories', 'stories_redirect_link_chk'),
  '2: story: an http:// address is refused');
select throws_ok($$ select tests.rb_story('Ver', 'https://exemplo.com/a b') $$, '23514', tests.rb_chk('stories', 'stories_redirect_link_chk'),
  '2: story: an address with a space is refused');
select throws_ok($$ select tests.rb_story('Ver', null) $$, '23514', tests.rb_chk('stories', 'stories_redirect_whole_chk'),
  '2: story: a label with no address is refused (whole_chk)');
select throws_ok($$ select tests.rb_story(null, 'https://exemplo.com') $$, '23514', tests.rb_chk('stories', 'stories_redirect_whole_chk'),
  '2: story: an address with no label is refused (whole_chk)');
select lives_ok($$ select tests.rb_story(null, null) $$, '2: story empty: both columns null (no button) is accepted');

-- ── (3) THE AUDIENCE DOOR (REDIR-10, D-965), as the migration role ─────────────────────────────
select throws_ok(
  $$ insert into public.feed_posts (id, tenant_id, author_user_id, caption, visibility, media_kind, redirect_label, redirect_kind, redirect_page_key)
     values ('24700000-0000-4000-8000-030000000011', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', 'x', 'followers', 'none', 'Ver', 'page', 'cursos') $$,
  '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_audience_chk'), '3: a followers post with a complete button is refused (audience_chk)');
select throws_ok(
  $$ insert into public.feed_posts (id, tenant_id, author_user_id, caption, visibility, media_kind, community_id, redirect_label, redirect_kind, redirect_url)
     values ('24700000-0000-4000-8000-030000000012', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', 'x', 'community', 'none',
             '24700000-0000-4000-8000-040000000001', 'Ver', 'link', 'https://exemplo.com') $$,
  '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_audience_chk'), '3: a community post with a complete button is refused (audience_chk)');
select lives_ok(
  $$ insert into public.feed_posts (id, tenant_id, author_user_id, caption, visibility, media_kind, redirect_label, redirect_kind, redirect_page_key)
     values ('24700000-0000-4000-8000-030000000013', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'x', 'tenant', 'none', 'Ver', 'page', 'cursos') $$,
  '3: the same button on a tenant post is accepted (positive control)');
select lives_ok(
  $$ insert into public.feed_posts (id, tenant_id, author_user_id, caption, visibility, media_kind)
     values ('24700000-0000-4000-8000-030000000014', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', 'x', 'followers', 'none') $$,
  '3: a followers post with no button is accepted (so the refusal above is the button''s)');
select throws_ok(
  $$ update public.feed_posts set visibility = 'followers' where id = '24700000-0000-4000-8000-030000000013' $$,
  '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_audience_chk'), '3: moving a post that carries a button to followers is refused (the check judges the resulting row)');
select throws_ok(
  $$ insert into public.stories (id, tenant_id, author_user_id, media_asset_id, media_kind, caption, visibility, redirect_label, redirect_url)
     values ('24700000-0000-4000-8000-060000000011', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', '24700000-0000-4000-8000-050000000005', 'image', 'x', 'followers', 'Ver', 'https://exemplo.com') $$,
  '23514', tests.rb_chk('stories', 'stories_redirect_audience_chk'), '3: a followers story with a button is refused (audience_chk)');
select lives_ok(
  $$ insert into public.stories (id, tenant_id, author_user_id, media_asset_id, media_kind, caption, visibility, redirect_label, redirect_url)
     values ('24700000-0000-4000-8000-060000000012', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', '24700000-0000-4000-8000-050000000006', 'image', 'x', 'tenant', 'Ver', 'https://exemplo.com') $$,
  '3: the same button on a tenant story is accepted (positive control)');
select lives_ok(
  $$ insert into public.stories (id, tenant_id, author_user_id, media_asset_id, media_kind, caption, visibility)
     values ('24700000-0000-4000-8000-060000000013', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', '24700000-0000-4000-8000-050000000005', 'image', 'x', 'followers') $$,
  '3: a followers story with no button is accepted (so the refusal above is the button''s)');
select throws_ok(
  $$ update public.stories set visibility = 'followers' where id = '24700000-0000-4000-8000-060000000012' $$,
  '23514', tests.rb_chk('stories', 'stories_redirect_audience_chk'), '3: moving a story that carries a button to followers is refused');

-- ── (4) THE MEMBER LANE (REDIR-09, REDIR-24, D-966, D-967): each negative beside its positive control ──
select tests.as_tenant('24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002');
-- 4a. posts, UPDATE: M1 on their own post P1.
select lives_ok(
  $$ update public.feed_posts set caption = 'editado' where id = '24700000-0000-4000-8000-030000000002' $$,
  '4: the member M1 updates the caption of their own post (positive control, the same row)');
select throws_ok(
  $$ update public.feed_posts set redirect_label = 'Ver' where id = '24700000-0000-4000-8000-030000000002' $$,
  '42501', null, '4: …and the label of the same post is refused (42501)');
select throws_ok(
  $$ update public.feed_posts set redirect_kind = 'page' where id = '24700000-0000-4000-8000-030000000002' $$,
  '42501', null, '4: …the kind is refused');
select throws_ok(
  $$ update public.feed_posts set redirect_page_key = 'cursos' where id = '24700000-0000-4000-8000-030000000002' $$,
  '42501', null, '4: …the page key is refused');
select throws_ok(
  $$ update public.feed_posts set redirect_url = 'https://exemplo.com' where id = '24700000-0000-4000-8000-030000000002' $$,
  '42501', null, '4: …the address is refused');
select throws_ok(
  $$ update public.feed_posts set redirect_label = 'Ver', redirect_kind = 'link', redirect_url = 'https://exemplo.com' where id = '24700000-0000-4000-8000-030000000002' $$,
  '42501', null, '4: …a complete button written in one statement is refused (the guard runs before every CHECK)');
select throws_ok(
  $$ update public.feed_posts set caption = 'misto', redirect_label = 'Ver', redirect_kind = 'page', redirect_page_key = 'cursos' where id = '24700000-0000-4000-8000-030000000002' $$,
  '42501', null, '4: …a button beside an allow-listed column is refused as a whole');
select lives_ok(
  $$ update public.feed_posts set redirect_label = null, redirect_kind = null, redirect_page_key = null, redirect_url = null where id = '24700000-0000-4000-8000-030000000002' $$,
  '4: empty: naming the four button columns with the value they already hold (null) is not a change and is allowed');
select results_eq(
  $$ select caption, (redirect_label is null and redirect_kind is null and redirect_page_key is null and redirect_url is null) from public.feed_posts where id = '24700000-0000-4000-8000-030000000002' $$,
  $$ values ('editado'::text, true) $$, '4: …and the post still holds the edited caption and no button');
-- the encoding case: another author's post that carries an NFC label; a label differing only in normalisation form is a change.
select lives_ok(
  $$ update public.feed_posts set like_count = like_count + 1 where id = '24700000-0000-4000-8000-030000000004' $$,
  '4: M1 moves the counter of the admin''s labelled post (positive control, the counters are allow-listed)');
select throws_ok(
  $$ update public.feed_posts set redirect_label = 'cafe' || chr(769) where id = '24700000-0000-4000-8000-030000000004' $$,
  '42501', null, '4: encoding: a label that differs from the stored one only in normalisation form (NFD for NFC) is a change and is refused');
select throws_ok(
  $$ update public.feed_posts set redirect_url = null, redirect_label = null, redirect_kind = null where id = '24700000-0000-4000-8000-030000000004' $$,
  '42501', null, '4: …and clearing the button of the admin''s post is refused too');
reset role;
-- 4b. posts, INSERT: M1.
select tests.as_tenant('24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002');
select lives_ok(
  $$ insert into public.feed_posts (id, tenant_id, author_user_id, caption, visibility, media_kind)
     values ('24700000-0000-4000-8000-030000000021', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', 'sem botao', 'followers', 'none') $$,
  '4: the member M1 inserts a followers post with no button (positive control: social is on, the row passes the gate)');
select throws_ok(
  $$ insert into public.feed_posts (id, tenant_id, author_user_id, caption, visibility, media_kind, redirect_label, redirect_kind, redirect_url)
     values ('24700000-0000-4000-8000-030000000022', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', 'com botao', 'followers', 'none', 'Ver', 'link', 'https://exemplo.com') $$,
  '23514', tests.rb_chk('feed_posts', 'feed_posts_redirect_audience_chk'), '4: …the same insert with a button is refused (23514, audience_chk)');
select throws_ok(
  $$ insert into public.feed_posts (id, tenant_id, author_user_id, caption, visibility, media_kind, redirect_label, redirect_kind, redirect_page_key)
     values ('24700000-0000-4000-8000-030000000023', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', 'forjado', 'tenant', 'none', 'Ver', 'page', 'cursos') $$,
  '42501', null, '4: …and a forged organization post (visibility tenant) with a button is refused by the insert gate (42501), not accepted');
reset role;
-- 4c. stories, UPDATE: M1 on their own story S1.
select tests.as_tenant('24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002');
select lives_ok(
  $$ update public.stories set like_count = like_count + 1 where id = '24700000-0000-4000-8000-060000000003' $$,
  '4: the member M1 moves a counter of their own story (positive control, the same row)');
select throws_ok(
  $$ update public.stories set redirect_label = 'Ver' where id = '24700000-0000-4000-8000-060000000003' $$,
  '42501', null, '4: …and the label of the same story is refused (42501)');
select throws_ok(
  $$ update public.stories set redirect_url = 'https://exemplo.com' where id = '24700000-0000-4000-8000-060000000003' $$,
  '42501', null, '4: …the address is refused');
select throws_ok(
  $$ update public.stories set redirect_label = 'Ver', redirect_url = 'https://exemplo.com' where id = '24700000-0000-4000-8000-060000000003' $$,
  '42501', null, '4: …a complete button written in one statement is refused (the guard runs before every CHECK)');
select throws_ok(
  $$ update public.stories set like_count = 9, redirect_url = 'https://exemplo.com' where id = '24700000-0000-4000-8000-060000000003' $$,
  '42501', null, '4: …a button beside a counter is refused as a whole');
select lives_ok(
  $$ update public.stories set redirect_label = null, redirect_url = null where id = '24700000-0000-4000-8000-060000000003' $$,
  '4: empty: naming the two button columns with the value they already hold (null) is not a change and is allowed');
select lives_ok(
  $$ update public.stories set deleted_at = now() where id = '24700000-0000-4000-8000-060000000004' $$,
  '4: M1 soft-deletes their own story S3 (positive control)');
select throws_ok(
  $$ update public.stories set redirect_label = 'Diferente' where id = '24700000-0000-4000-8000-060000000012' $$,
  '42501', null, '4: M1 cannot write a different button on the admin''s story either (42501)');
reset role;
-- 4d. stories, INSERT: M1.
select tests.as_tenant('24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002');
select lives_ok(
  $$ insert into public.stories (id, tenant_id, author_user_id, media_asset_id, media_kind, caption, visibility)
     values ('24700000-0000-4000-8000-060000000021', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', '24700000-0000-4000-8000-050000000008', 'image', 'sem botao', 'followers') $$,
  '4: the member M1 inserts a followers story with no button (positive control)');
select throws_ok(
  $$ insert into public.stories (id, tenant_id, author_user_id, media_asset_id, media_kind, caption, visibility, redirect_label, redirect_url)
     values ('24700000-0000-4000-8000-060000000022', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000002', '24700000-0000-4000-8000-050000000009', 'image', 'com botao', 'followers', 'Ver', 'https://exemplo.com') $$,
  '23514', tests.rb_chk('stories', 'stories_redirect_audience_chk'), '4: …the same insert with a button is refused (23514, audience_chk)');
reset role;
-- 4e. the admin of A: the positive controls of the admin-only rule.
select tests.as_tenant('24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'admin_tenant');
select lives_ok(
  $$ update public.feed_posts set redirect_label = 'Ver cursos', redirect_kind = 'page', redirect_page_key = 'cursos' where id = '24700000-0000-4000-8000-030000000001' $$,
  '4: the admin of A sets the button on their own post');
select results_eq(
  $$ select redirect_label, redirect_kind, redirect_page_key from public.feed_posts where id = '24700000-0000-4000-8000-030000000001' $$,
  $$ values ('Ver cursos'::text, 'page'::text, 'cursos'::text) $$, '4: …and the button is stored');
select lives_ok(
  $$ update public.feed_posts set redirect_label = 'Abrir', redirect_kind = 'link', redirect_page_key = null, redirect_url = 'https://exemplo.com/x' where id = '24700000-0000-4000-8000-030000000001' $$,
  '4: the admin of A changes the button to a link');
select results_eq(
  $$ select redirect_label, redirect_kind, redirect_page_key, redirect_url from public.feed_posts where id = '24700000-0000-4000-8000-030000000001' $$,
  $$ values ('Abrir'::text, 'link'::text, null::text, 'https://exemplo.com/x'::text) $$, '4: …and the change is stored');
select lives_ok(
  $$ update public.feed_posts set redirect_label = null, redirect_kind = null, redirect_page_key = null, redirect_url = null where id = '24700000-0000-4000-8000-030000000001' $$,
  '4: the admin of A clears the button');
select results_eq(
  $$ select (redirect_label is null and redirect_kind is null and redirect_page_key is null and redirect_url is null) from public.feed_posts where id = '24700000-0000-4000-8000-030000000001' $$,
  array[true], '4: …and no column of it remains');
select lives_ok(
  $$ update public.feed_posts set redirect_label = 'Ver', redirect_kind = 'page', redirect_page_key = 'loja' where id = '24700000-0000-4000-8000-030000000001' $$,
  '4: the admin of A sets the button again (kept for the cross-tenant block)');
select lives_ok(
  $$ update public.stories set redirect_label = 'Saiba mais', redirect_url = 'https://exemplo.com/s' where id = '24700000-0000-4000-8000-060000000002' $$,
  '4: the admin of A sets a button on their own story');
select results_eq(
  $$ select redirect_label, redirect_url from public.stories where id = '24700000-0000-4000-8000-060000000002' $$,
  $$ values ('Saiba mais'::text, 'https://exemplo.com/s'::text) $$, '4: …and the story button is stored');
select lives_ok(
  $$ insert into public.stories (id, tenant_id, author_user_id, media_asset_id, media_kind, caption, visibility, redirect_label, redirect_url)
     values ('24700000-0000-4000-8000-060000000031', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', '24700000-0000-4000-8000-050000000007', 'image', 'x', 'tenant', 'Ver', 'https://exemplo.com') $$,
  '4: the admin of A inserts an organization story with a button');
select lives_ok(
  $$ insert into public.feed_posts (id, tenant_id, author_user_id, caption, visibility, media_kind, redirect_label, redirect_kind, redirect_url)
     values ('24700000-0000-4000-8000-030000000031', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'x', 'tenant', 'none', 'Ver', 'link', 'https://exemplo.com') $$,
  '4: the admin of A inserts an organization post with a button');
reset role;

-- ── (5) THE GUARDS ARE PINNED (REDIR-09, D-966) ────────────────────────────────────────────────
select doesnt_match(
  pg_get_functiondef(to_regprocedure('app.feed_posts_member_update_guard()')), 'redirect',
  '5: the feed member update guard names no redirect column (a member is refused by omission)');
select doesnt_match(
  pg_get_functiondef(to_regprocedure('app.stories_member_update_guard()')), 'redirect',
  '5: the stories member update guard names no redirect column (a member is refused by omission)');
select matches(
  pg_get_functiondef(to_regprocedure('app.feed_posts_member_update_guard()')), 'v_allow constant text\[\] := array\[''caption'', ''media_kind'', ''link_preview_id'', ''edited_at'', ''like_count'', ''comment_count'', ''pinned_at''\]',
  '5: the feed allow-list is still exactly the seven names of the 12.7 migration');
select matches(
  pg_get_functiondef(to_regprocedure('app.stories_member_update_guard()')), 'array\[''like_count'', ''comment_count'', ''deleted_at''\]',
  '5: the stories allow-list is still the two counters and the soft delete');
select has_trigger('public', 'feed_posts', 'feed_posts_member_update_guard', '5: the feed guard trigger is still on feed_posts');
select has_trigger('public', 'stories', 'stories_member_update_guard', '5: the stories guard trigger is still on stories');
select results_eq(
  $$ select count(*)::int from pg_policies where policyname in ('feed_posts_social_insert_gate', 'stories_social_insert_gate') $$,
  array[2], '5: the two social insert gates still exist');
select results_eq(
  $$ select count(*)::int from pg_policies where policyname in ('feed_posts_social_insert_gate', 'stories_social_insert_gate') and coalesce(with_check, '') like '%redirect%' $$,
  array[0], '5: …and neither names a redirect column (the audience CHECKs close the insert door, not the gates)');
select results_eq(
  $$ select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('feed_posts', 'stories')
        and (coalesce(qual, '') like '%redirect%' or coalesce(with_check, '') like '%redirect%') $$,
  array[0], '5: no policy of either table names a redirect column');

-- ── (6) CROSS-TENANT (T-12.10-07) ──────────────────────────────────────────────────────────────
select tests.as_tenant('24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000001', 'admin_tenant');
select results_eq(
  $$ with u as (update public.feed_posts set redirect_label = 'Outro' where id = '24700000-0000-4000-8000-030000000001' returning 1) select count(*)::int from u $$,
  array[1], '6: positive control, the lane of A: the admin of A changes the button of A''s post (one row)');
select results_eq(
  $$ select count(*)::int from public.feed_posts where redirect_label is not null and id = '24700000-0000-4000-8000-030000000001' $$,
  array[1], '6: …and A reads its own button row');
select results_eq(
  $$ with u as (update public.stories set redirect_label = 'Outro' where id = '24700000-0000-4000-8000-060000000002' returning 1) select count(*)::int from u $$,
  array[1], '6: positive control, the lane of A: the admin of A changes the button of A''s story (one row)');
select results_eq(
  $$ select count(*)::int from public.stories where redirect_label is not null and id = '24700000-0000-4000-8000-060000000002' $$,
  array[1], '6: …and A reads its own story button row');
reset role;
select tests.as_tenant('24700000-0000-4000-8000-010000000002', '24700000-0000-4000-8000-020000000003', 'admin_tenant');
select results_eq(
  $$ with u as (update public.feed_posts set redirect_label = 'Roubado' where id = '24700000-0000-4000-8000-030000000001' returning 1) select count(*)::int from u $$,
  array[0], '6: the admin of B updating A''s post button changes zero rows');
select results_eq(
  $$ with u as (update public.feed_posts set redirect_label = null, redirect_kind = null, redirect_page_key = null where id = '24700000-0000-4000-8000-030000000001' returning 1) select count(*)::int from u $$,
  array[0], '6: …and clearing it changes zero rows');
select results_eq(
  $$ with u as (update public.stories set redirect_label = 'Roubado' where id = '24700000-0000-4000-8000-060000000002' returning 1) select count(*)::int from u $$,
  array[0], '6: the admin of B updating A''s story button changes zero rows');
select results_eq(
  $$ select count(*)::int from public.feed_posts where redirect_label is not null $$,
  array[0], '6: the lane of B reads none of A''s post button rows');
select results_eq(
  $$ select count(*)::int from public.stories where redirect_label is not null $$,
  array[0], '6: …and none of A''s story button rows');
select throws_ok(
  $$ insert into public.feed_posts (id, tenant_id, author_user_id, caption, visibility, media_kind, redirect_label, redirect_kind, redirect_url)
     values ('24700000-0000-4000-8000-030000000041', '24700000-0000-4000-8000-010000000001', '24700000-0000-4000-8000-020000000003', 'cruzado', 'tenant', 'none', 'Ver', 'link', 'https://exemplo.com') $$,
  '42501', null, '6: the admin of B cannot write a button post into tenant A (42501)');
reset role;
-- the button survived every refusal above: the row is unchanged as the migration role reads it.
select results_eq(
  $$ select redirect_label from public.feed_posts where id = '24700000-0000-4000-8000-030000000001' $$,
  array['Outro'::text], '6: A''s post still holds A''s admin''s last write, untouched by tenant B');

select * from finish();
rollback;
