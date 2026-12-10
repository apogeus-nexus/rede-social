begin;
-- 246-social-explorar-banner.sql — Phase 12.9 (BANNER-01, BANNER-02, BANNER-03, BANNER-04; D-946, D-951, D-953, D-956, D-960, D-961,
-- D-962; T-12.9-01, T-12.9-02, T-12.9-03, T-12.9-04): the table `social_explorar_banner` of migration `*_social_explorar_banner.sql`
-- and the privilege revoke of `*_social_explorar_banner_truncate.sql`, executed inside Postgres.
--
--  1. SHAPE (BANNER-01, D-946, D-960..D-962): the table exists with row-level security on, EXACTLY the nine columns of the decision
--     (so a count, a schedule, a dismissal, a per-member state or an editor column is a red run), `tenant_id` is the primary key and
--     follows its tenant on delete, `enabled` defaults to false, and the six CHECKs exist by name.
--  2. THE CHECK BOUNDARIES (BANNER-03, D-951, D-953), as the migration role on tenant K: every limit at its cap and one past it
--     (text 140 / 141, label 24 / 25, link 2048 / 2049, page key 24 / 25), the empty string, a line break, whitespace only, the
--     destination pair (a kind with no value is refused, the null kind with both values null is accepted), `enabled` with each of the
--     four parts missing, and the primary key (a second row of one tenant is 23505, `on conflict do nothing` leaves one row). Every
--     refusal asserts SQLSTATE 23514 AND the constraint name, never which constraint reports first when several fail (Postgres does not
--     order its CHECK evaluation). The unit is the code point (`char_length`). The database enforces neither NFC nor the userinfo
--     rule of the link: the API does.
--  3. THE POLICIES (BANNER-02, BANNER-04, D-956): the admin of A writes A's row; a member and a support user of A and the admin of B
--     write none, each negative beside its positive control; a member of A reads A's row while it is ON and reads nothing once it is
--     switched OFF (the admin still reads it); a tenant-B lane reads none of A's row in either state; nobody deletes.
--  4. PRIVILEGES: TRUNCATE is revoked from `authenticated` (truncate is not seen by RLS), and `pg_policies` lists exactly three names
--     with no delete and no `for all` policy.
--  5. CASCADE: removing a tenant removes its banner row.
--
-- Fixture ids use the `24600000-0000-4000-8000-…` prefix, used by no other file. Tenants: A (policies; admin, support, member), B (the
-- other tenant; admin, member), K (CHECK boundaries) and D (cascade). Like its siblings, this file ROLLS BACK and leaves nothing behind.
select plan(107);

-- ── fixture helpers (rolled back with the file) ─────────────────────────────────────────────────
-- The exact message PostgreSQL raises for a CHECK refusal of this table, so `throws_ok` pins SQLSTATE 23514 AND the constraint name.
create function tests.eb_chk(p_name text) returns text language sql immutable as $$
  select 'new row for relation "social_explorar_banner" violates check constraint "' || p_name || '"'
$$;

-- ── fixture (as the migration role) ────────────────────────────────────────────────────────────
select tests.tenant('pgtap-banner-a', 'Banner A', '24600000-0000-4000-8000-010000000001');
select tests.tenant('pgtap-banner-b', 'Banner B', '24600000-0000-4000-8000-010000000002');
select tests.tenant('pgtap-banner-k', 'Banner K', '24600000-0000-4000-8000-010000000003');
select tests.tenant('pgtap-banner-d', 'Banner D', '24600000-0000-4000-8000-010000000004');
-- admin, support and member of A; admin and member of B.
select tests.auth_user('admin@banner-a.local', '24600000-0000-4000-8000-020000000001');
select tests.auth_user('support@banner-a.local', '24600000-0000-4000-8000-020000000002');
select tests.auth_user('member@banner-a.local', '24600000-0000-4000-8000-020000000003');
select tests.auth_user('admin@banner-b.local', '24600000-0000-4000-8000-020000000004');
select tests.auth_user('member@banner-b.local', '24600000-0000-4000-8000-020000000005');
select tests.member('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-020000000001', 'admin_tenant');
select tests.member('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-020000000002', 'support_tenant');
select tests.member('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-020000000003', 'member');
select tests.member('24600000-0000-4000-8000-010000000002', '24600000-0000-4000-8000-020000000004', 'admin_tenant');
select tests.member('24600000-0000-4000-8000-010000000002', '24600000-0000-4000-8000-020000000005', 'member');
-- one cover image for A and one for K (the image column references media_assets).
insert into public.media_assets (id, tenant_id, owner_user_id, kind, purpose, status, mime, bytes, filename) values
  ('24600000-0000-4000-8000-050000000001', '24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-020000000001', 'image', 'cover', 'ready', 'image/jpeg', 1024, 'banner-a.jpg'),
  ('24600000-0000-4000-8000-050000000003', '24600000-0000-4000-8000-010000000003', '24600000-0000-4000-8000-020000000001', 'image', 'cover', 'ready', 'image/jpeg', 1024, 'banner-k.jpg');

-- ── (1) SHAPE (BANNER-01, D-946, D-960..D-962) ────────────────────────────────────────────────
select has_table('public', 'social_explorar_banner', 'shape: social_explorar_banner exists');
select results_eq(
  $$ select relrowsecurity from pg_class where oid = 'public.social_explorar_banner'::regclass $$,
  array[true], 'shape: row-level security is on');
select columns_are('public', 'social_explorar_banner',
  array['tenant_id', 'enabled', 'image_asset_id', 'text', 'action_label', 'destination_kind', 'page_key', 'link_url', 'updated_at'],
  'shape: exactly the nine columns of the decision (no count, schedule, dismissal, per-member state or editor column)');
select col_is_pk('public', 'social_explorar_banner', 'tenant_id', 'shape: one row per tenant (tenant_id is the primary key)');
select results_eq(
  $$ select (c.conname || '=' || c.confdeltype::text)::text collate "default" from pg_constraint c
      where c.conrelid = 'public.social_explorar_banner'::regclass and c.contype = 'f' order by 1 $$,
  $$ values ('social_explorar_banner_image_asset_id_media_assets_id_fk=a'), ('social_explorar_banner_tenant_id_tenants_id_fk=c') $$,
  'shape: two foreign keys only, the tenant (on delete cascade) and the cover image (no action, the cover convention)');
select results_eq(
  $$ select pg_get_expr(d.adbin, d.adrelid)::text collate "default" from pg_attrdef d
      where d.adrelid = 'public.social_explorar_banner'::regclass
        and d.adnum = (select attnum from pg_attribute where attrelid = d.adrelid and attname = 'enabled') $$,
  array['false'], 'shape: enabled defaults to false (a new banner is a draft)');
select results_eq(
  $$ select attname::text collate "default" from pg_attribute
      where attrelid = 'public.social_explorar_banner'::regclass and attnum > 0 and not attisdropped and attnotnull order by 1 $$,
  $$ values ('enabled'), ('tenant_id'), ('updated_at') $$,
  'shape: only tenant_id, enabled and updated_at are required; the five content columns are optional');
select results_eq(
  $$ select c.conname::text collate "default" from pg_constraint c
      where c.conrelid = 'public.social_explorar_banner'::regclass and c.contype = 'c' order by 1 $$,
  $$ values ('social_explorar_banner_destination_chk'), ('social_explorar_banner_enabled_chk'), ('social_explorar_banner_label_chk'),
            ('social_explorar_banner_link_chk'), ('social_explorar_banner_page_key_chk'), ('social_explorar_banner_text_chk') $$,
  'shape: exactly the six CHECKs of the decision, by name');

-- ── (2) THE CHECK BOUNDARIES, as the migration role on tenant K ───────────────────────────────
-- 2a. the first row: enabled false (the default) with every content column null is accepted.
select lives_ok(
  $$ insert into public.social_explorar_banner (tenant_id) values ('24600000-0000-4000-8000-010000000003') $$,
  'empty: a draft row with every content column null is accepted while enabled is false');

-- text: 1..140 characters, no CR or LF, not whitespace only (the unit is the code point).
select lives_ok(
  $$ update public.social_explorar_banner set text = repeat('a', 140) where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'text boundary: exactly 140 characters is accepted');
select throws_ok(
  $$ update public.social_explorar_banner set text = repeat('a', 141) where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_text_chk'), 'text boundary: 141 characters is refused (23514, text_chk)');
select lives_ok(
  $$ update public.social_explorar_banner set text = repeat('ç', 140) where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'encoding: 140 accented letters (280 bytes) are accepted, the unit is the code point');
select throws_ok(
  $$ update public.social_explorar_banner set text = repeat('ç', 141) where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_text_chk'), 'encoding: 141 accented letters are refused');
select lives_ok(
  $$ update public.social_explorar_banner set text = 'a' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'text boundary: one character is accepted');
select throws_ok(
  $$ update public.social_explorar_banner set text = '' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_text_chk'), 'empty: the empty string is refused for the text');
select throws_ok(
  $$ update public.social_explorar_banner set text = '   ' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_text_chk'), 'empty: a whitespace-only text is refused');
select throws_ok(
  $$ update public.social_explorar_banner set text = 'linha um' || chr(10) || 'linha dois' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_text_chk'), 'encoding: a text with a line feed is refused');
select throws_ok(
  $$ update public.social_explorar_banner set text = 'linha um' || chr(13) || 'linha dois' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_text_chk'), 'encoding: a text with a carriage return is refused');
select lives_ok(
  $$ update public.social_explorar_banner set text = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'empty: a null text is accepted while enabled is false');

-- label: 1..24 characters, no CR or LF.
select lives_ok(
  $$ update public.social_explorar_banner set action_label = repeat('b', 24) where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'label boundary: exactly 24 characters is accepted');
select throws_ok(
  $$ update public.social_explorar_banner set action_label = repeat('b', 25) where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_label_chk'), 'label boundary: 25 characters is refused (23514, label_chk)');
select lives_ok(
  $$ update public.social_explorar_banner set action_label = repeat('ã', 24) where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'encoding: 24 accented letters are accepted for the label');
select throws_ok(
  $$ update public.social_explorar_banner set action_label = '' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_label_chk'), 'empty: the empty string is refused for the label');
select throws_ok(
  $$ update public.social_explorar_banner set action_label = 'Ver' || chr(10) || 'mais' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_label_chk'), 'encoding: a label with a line feed is refused');
select throws_ok(
  $$ update public.social_explorar_banner set action_label = 'Ver' || chr(13) where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_label_chk'), 'encoding: a label with a carriage return is refused');
select lives_ok(
  $$ update public.social_explorar_banner set action_label = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'empty: a null label is accepted while enabled is false');

-- link: null, or https:// with no space, at most 2048 characters (the payment_products_url_chk shape).
select lives_ok(
  $$ update public.social_explorar_banner set destination_kind = 'link', link_url = 'https://' || repeat('a', 2040) where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'link boundary: exactly 2048 characters is accepted');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'link', link_url = 'https://' || repeat('a', 2041) where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_link_chk'), 'link boundary: 2049 characters is refused (23514, link_chk)');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'link', link_url = 'http://exemplo.com.br/oferta' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_link_chk'), 'link shape: an http:// address is refused');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'link', link_url = 'https://exemplo.com.br/uma oferta' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_link_chk'), 'link shape: an address with a space is refused');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'link', link_url = 'https://' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_link_chk'), 'link shape: the bare scheme is refused');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'link', link_url = '' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_link_chk'), 'empty: the empty string is refused for the address');
select lives_ok(
  $$ update public.social_explorar_banner set destination_kind = 'link', link_url = 'https://exemplo.com.br/oferta?a=1' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'link shape: an https:// address is accepted');

-- page key: a class only, [a-z]{1,24}.
select lives_ok(
  $$ update public.social_explorar_banner set destination_kind = 'page', page_key = repeat('c', 24), link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'page key boundary: exactly 24 lowercase letters are accepted');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'page', page_key = repeat('c', 25), link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_page_key_chk'), 'page key boundary: 25 letters are refused (23514, page_key_chk)');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'page', page_key = 'Loja', link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_page_key_chk'), 'page key shape: an uppercase key is refused');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'page', page_key = 'loja2', link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_page_key_chk'), 'page key shape: a key with a digit is refused');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'page', page_key = '', link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_page_key_chk'), 'empty: the empty string is refused for the page key');
select lives_ok(
  $$ update public.social_explorar_banner set destination_kind = 'page', page_key = 'loja', link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'page key shape: a lowercase key is accepted (the closed list is a contract constant, not the database''s)');

-- the destination pair (D-953): the kind and the matching value together, the other value null.
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'page', page_key = 'loja', link_url = 'https://exemplo.com.br' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_destination_chk'), 'destination: kind page with a link set is refused');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'link', page_key = 'loja', link_url = 'https://exemplo.com.br' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_destination_chk'), 'destination: kind link with a page key set is refused');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = null, page_key = 'loja', link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_destination_chk'), 'destination: no kind with a page key set is refused');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = null, page_key = null, link_url = 'https://exemplo.com.br' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_destination_chk'), 'destination: no kind with a link set is refused');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'banner', page_key = null, link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_destination_chk'), 'destination: a kind outside page and link is refused');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'page', page_key = null, link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_destination_chk'), 'destination pair: kind page with a null key is refused (the database is strict by design)');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = 'link', page_key = null, link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_destination_chk'), 'destination pair: kind link with a null address is refused (the database is strict by design)');
select lives_ok(
  $$ update public.social_explorar_banner set destination_kind = null, page_key = null, link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'destination pair: no kind with both values null is accepted, the shape the API stores for a chosen kind with no value');
select lives_ok(
  $$ update public.social_explorar_banner set destination_kind = 'page', page_key = 'eventos', link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'destination: kind page with its key is accepted');
select lives_ok(
  $$ update public.social_explorar_banner set destination_kind = 'link', page_key = null, link_url = 'https://exemplo.com.br/x' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'destination: kind link with its address is accepted');

-- enabled implies the image, the text, the label and the destination kind are all present.
select lives_ok(
  $$ update public.social_explorar_banner set image_asset_id = '24600000-0000-4000-8000-050000000003', text = 'Oferta da semana', action_label = 'Ver agora',
       destination_kind = 'page', page_key = 'loja', link_url = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'enabled: a fully filled row is accepted while enabled is still false');
select lives_ok(
  $$ update public.social_explorar_banner set enabled = true where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'enabled (positive control): enabled with the image, text, label and destination kind all present is accepted');
select throws_ok(
  $$ update public.social_explorar_banner set image_asset_id = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_enabled_chk'), 'enabled: no image while enabled is refused (23514, enabled_chk)');
select throws_ok(
  $$ update public.social_explorar_banner set text = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_enabled_chk'), 'enabled: no text while enabled is refused');
select throws_ok(
  $$ update public.social_explorar_banner set action_label = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_enabled_chk'), 'enabled: no label while enabled is refused');
select throws_ok(
  $$ update public.social_explorar_banner set destination_kind = null, page_key = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', tests.eb_chk('social_explorar_banner_enabled_chk'), 'enabled: no destination kind while enabled is refused');
select throws_ok(
  $$ update public.social_explorar_banner set text = '' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', null, 'enabled: an empty text while enabled is refused (SQLSTATE only: which CHECK reports first is not ordered)');
select throws_ok(
  $$ update public.social_explorar_banner set action_label = '' where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  '23514', null, 'enabled: an empty label while enabled is refused (SQLSTATE only)');
select throws_ok(
  $$ insert into public.social_explorar_banner (tenant_id, enabled) values ('24600000-0000-4000-8000-010000000004', true) $$,
  '23514', tests.eb_chk('social_explorar_banner_enabled_chk'), 'enabled: an insert that switches on a banner with none of the four parts is refused');
select lives_ok(
  $$ update public.social_explorar_banner set enabled = false where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'enabled: the banner is switched off again');
select lives_ok(
  $$ update public.social_explorar_banner set text = null, action_label = null where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  'enabled: a partly filled row is accepted while enabled is false (the content survives the switch, D-958)');

-- the primary key: one row per tenant.
select throws_ok(
  $$ insert into public.social_explorar_banner (tenant_id) values ('24600000-0000-4000-8000-010000000003') $$,
  '23505', null, 'primary key: a second row of one tenant is refused (23505)');
select lives_ok(
  $$ insert into public.social_explorar_banner (tenant_id) values ('24600000-0000-4000-8000-010000000003') on conflict (tenant_id) do nothing $$,
  'primary key: insert ... on conflict (tenant_id) do nothing converges on the existing row');
select results_eq(
  $$ select count(*)::int from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000003' $$,
  array[1], 'primary key: exactly one row of K exists after the repeated insert');
select results_eq(
  $$ select count(*)::int from public.social_explorar_banner where tenant_id <> '24600000-0000-4000-8000-010000000003' $$,
  array[0], 'adjacency: no other tenant has a row yet (section 2 touched only K)');

-- ── (3) THE POLICIES (BANNER-02, BANNER-04, D-956; T-12.9-01, T-12.9-02) ──────────────────────
-- 3a. THE POSITIVE CONTROL: the admin of A inserts and updates A's row.
select tests.as_tenant('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-020000000001', 'admin_tenant');
select results_eq(
  $$ with i as (insert into public.social_explorar_banner (tenant_id, text) values ('24600000-0000-4000-8000-010000000001', 'Rascunho de A') returning 1) select count(*)::int from i $$,
  array[1], 'positive control: the admin of A inserts A''s row (a draft, enabled false)');
select results_eq(
  $$ select count(*)::int from public.social_explorar_banner $$,
  array[1], 'positive control: the admin of A reads A''s draft (and no other tenant''s row: K exists too)');
select results_eq(
  $$ with u as (update public.social_explorar_banner set image_asset_id = '24600000-0000-4000-8000-050000000001', text = 'Oferta de A', action_label = 'Ver',
       destination_kind = 'page', page_key = 'loja', enabled = true where tenant_id = '24600000-0000-4000-8000-010000000001' returning 1) select count(*)::int from u $$,
  array[1], 'positive control: the admin of A fills and switches on A''s banner');
reset role;

-- 3b. a MEMBER of A: reads the row while it is ON (positive control), writes nothing.
select tests.as_tenant('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-020000000003', 'member');
select results_eq(
  $$ select count(*)::int from public.social_explorar_banner $$,
  array[1], 'positive control: a member of A reads A''s row while the banner is ON (and not K''s)');
select results_eq(
  $$ select text::text from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000001' $$,
  array['Oferta de A'], 'positive control: the row a member reads is A''s own content');
select throws_ok(
  $$ insert into public.social_explorar_banner (tenant_id) values ('24600000-0000-4000-8000-010000000001') $$,
  '42501', null, 'T-12.9-02: a member of A cannot insert A''s row');
select results_eq(
  $$ with u as (update public.social_explorar_banner set text = 'Hack' where tenant_id = '24600000-0000-4000-8000-010000000001' returning 1) select count(*)::int from u $$,
  array[0], 'T-12.9-02: a member of A updates zero rows of A');
select results_eq(
  $$ with u as (update public.social_explorar_banner set enabled = false where tenant_id = '24600000-0000-4000-8000-010000000001' returning 1) select count(*)::int from u $$,
  array[0], 'T-12.9-02: a member of A cannot switch A''s banner off');
select results_eq(
  $$ with d as (delete from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000001' returning 1) select count(*)::int from d $$,
  array[0], 'a member of A deletes zero rows');
reset role;

-- 3c. a SUPPORT user of A.
select tests.as_tenant('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-020000000002', 'support_tenant');
select results_eq(
  $$ select count(*)::int from public.social_explorar_banner $$,
  array[1], 'positive control: a support user of A reads A''s row while the banner is ON');
select throws_ok(
  $$ insert into public.social_explorar_banner (tenant_id) values ('24600000-0000-4000-8000-010000000001') $$,
  '42501', null, 'T-12.9-02: a support user of A cannot insert A''s row');
select results_eq(
  $$ with u as (update public.social_explorar_banner set text = 'Hack' where tenant_id = '24600000-0000-4000-8000-010000000001' returning 1) select count(*)::int from u $$,
  array[0], 'T-12.9-02: a support user of A updates zero rows of A');
select results_eq(
  $$ with d as (delete from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000001' returning 1) select count(*)::int from d $$,
  array[0], 'a support user of A deletes zero rows');
reset role;

-- 3d. the ADMIN OF B, aimed at A (the cross-tenant negatives), beside B's own positive control.
select tests.as_tenant('24600000-0000-4000-8000-010000000002', '24600000-0000-4000-8000-020000000004', 'admin_tenant');
select results_eq(
  $$ with i as (insert into public.social_explorar_banner (tenant_id, text) values ('24600000-0000-4000-8000-010000000002', 'Rascunho de B') returning 1) select count(*)::int from i $$,
  array[1], 'positive control: the admin of B inserts B''s own row');
select results_eq(
  $$ select count(*)::int from public.social_explorar_banner $$,
  array[1], 'positive control: the admin of B reads exactly one row, B''s own draft');
select is_empty(
  $$ select 1 from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000001' $$,
  'T-12.9-01: the admin of B reads nothing of A''s row while A''s banner is ON');
select throws_ok(
  $$ insert into public.social_explorar_banner (tenant_id) values ('24600000-0000-4000-8000-010000000001') $$,
  '42501', null, 'T-12.9-02: the admin of B cannot insert a row stamped with A''s tenant_id');
select results_eq(
  $$ with u as (update public.social_explorar_banner set text = 'Hack' where tenant_id = '24600000-0000-4000-8000-010000000001' returning 1) select count(*)::int from u $$,
  array[0], 'T-12.9-02: the admin of B updates zero rows of A');
select results_eq(
  $$ with d as (delete from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000001' returning 1) select count(*)::int from d $$,
  array[0], 'T-12.9-02: the admin of B deletes zero rows of A');
select throws_ok(
  $$ update public.social_explorar_banner set tenant_id = '24600000-0000-4000-8000-010000000001' where tenant_id = '24600000-0000-4000-8000-010000000002' $$,
  '42501', null, 'T-12.9-02: the admin of B cannot re-stamp B''s own row with A''s tenant_id (update with check)');
reset role;
-- and the admin of A aimed at B
select tests.as_tenant('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-020000000001', 'admin_tenant');
select throws_ok(
  $$ update public.social_explorar_banner set tenant_id = '24600000-0000-4000-8000-010000000002' where tenant_id = '24600000-0000-4000-8000-010000000001' $$,
  '42501', null, 'T-12.9-02: the admin of A cannot move A''s row to tenant B (update with check)');
select results_eq(
  $$ with u as (update public.social_explorar_banner set text = 'Hack' where tenant_id = '24600000-0000-4000-8000-010000000002' returning 1) select count(*)::int from u $$,
  array[0], 'T-12.9-02: the admin of A updates zero rows of B');
reset role;

-- 3e. SWITCH A's banner OFF (the admin's own update, the positive control of the draft rule), then the lanes.
select tests.as_tenant('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-020000000001', 'admin_tenant');
select results_eq(
  $$ with u as (update public.social_explorar_banner set enabled = false where tenant_id = '24600000-0000-4000-8000-010000000001' returning 1) select count(*)::int from u $$,
  array[1], 'positive control: the admin of A switches A''s banner off');
select results_eq(
  $$ select text::text from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000001' $$,
  array['Oferta de A'], 'positive control: the admin of A still reads A''s switched-off row, content intact (D-958)');
reset role;
select tests.as_tenant('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-020000000003', 'member');
select is_empty(
  $$ select 1 from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000001' $$,
  'T-12.9-01: a member of A reads nothing of A''s row once it is switched off (a draft is never exposed)');
reset role;
select tests.as_tenant('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-020000000002', 'support_tenant');
select is_empty(
  $$ select 1 from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000001' $$,
  'T-12.9-01: a support user of A reads nothing of A''s switched-off row');
reset role;
select tests.as_tenant('24600000-0000-4000-8000-010000000002', '24600000-0000-4000-8000-020000000004', 'admin_tenant');
select is_empty(
  $$ select 1 from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000001' $$,
  'T-12.9-01: the admin of B reads nothing of A''s row in either state');
reset role;
select tests.as_tenant('24600000-0000-4000-8000-010000000002', '24600000-0000-4000-8000-020000000005', 'member');
select is_empty(
  $$ select 1 from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000001' $$,
  'T-12.9-01: a member of B reads nothing of A''s row');
select is_empty(
  $$ select 1 from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000002' $$,
  'T-12.9-01: a member of B reads nothing of B''s own row while it is a draft (enabled false)');
reset role;
select tests.as_tenant_without_claims();
select is_empty(
  $$ select 1 from public.social_explorar_banner $$,
  'empty: a lane with no tenant claim reads no banner row at all');
reset role;

-- 3f. nobody deletes: the admin of A's own update touches one row, its delete touches none.
select tests.as_tenant('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-020000000001', 'admin_tenant');
select results_eq(
  $$ with u as (update public.social_explorar_banner set action_label = 'Ver mais' where tenant_id = '24600000-0000-4000-8000-010000000001' returning 1) select count(*)::int from u $$,
  array[1], 'positive control: the admin of A updates A''s row (one row touched)');
select results_eq(
  $$ with d as (delete from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000001' returning 1) select count(*)::int from d $$,
  array[0], 'no delete: the admin of A deletes zero rows (no delete policy exists)');
reset role;

-- 3g. A's and B's rows are intact after every refused write above (read as the migration role).
select results_eq(
  $$ select (tenant_id::text || ':' || enabled::text || ':' || coalesce(text, '') || ':' || coalesce(action_label, '') || ':' || coalesce(page_key, ''))::text collate "default"
       from public.social_explorar_banner where tenant_id in ('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-010000000002') order by 1 $$,
  $$ values ('24600000-0000-4000-8000-010000000001:false:Oferta de A:Ver mais:loja'), ('24600000-0000-4000-8000-010000000002:false:Rascunho de B::') $$,
  'after every refused write A''s row holds the admin''s last content (switched off) and B''s row is untouched');

-- ── (4) PRIVILEGES AND POLICIES (T-12.9-03) ───────────────────────────────────────────────────
select results_eq(
  $$ select has_table_privilege('authenticated', 'public.social_explorar_banner', 'TRUNCATE') $$,
  array[false], 'T-12.9-03: TRUNCATE is revoked from authenticated (truncate skips RLS)');
select results_eq(
  $$ select has_table_privilege('authenticated', 'public.social_explorar_banner', 'SELECT') $$,
  array[true], 'privileges: authenticated keeps SELECT (the policies decide the rows)');
select results_eq(
  $$ select has_table_privilege('authenticated', 'public.social_explorar_banner', 'INSERT') $$,
  array[true], 'privileges: authenticated keeps INSERT (the admin policy decides who)');
select results_eq(
  $$ select has_table_privilege('authenticated', 'public.social_explorar_banner', 'UPDATE') $$,
  array[true], 'privileges: authenticated keeps UPDATE (the admin policy decides who)');
select results_eq(
  $$ select policyname::text collate "default" from pg_policies
      where schemaname = 'public' and tablename = 'social_explorar_banner' order by 1 $$,
  $$ values ('social_explorar_banner_insert_admin'), ('social_explorar_banner_select'), ('social_explorar_banner_update_admin') $$,
  'policies: exactly three, each name once (a re-applied migration cannot double a policy)');
select is_empty(
  $$ select 1 from pg_policies
      where schemaname = 'public' and tablename = 'social_explorar_banner' and cmd in ('DELETE', 'ALL') $$,
  'policies: no delete policy and no for-all policy');
select results_eq(
  $$ select qual::text collate "default" from pg_policies
      where schemaname = 'public' and tablename = 'social_explorar_banner' and policyname = 'social_explorar_banner_select' $$,
  $$ values ('((tenant_id = app.tenant_id()) AND (enabled OR (app.tenant_role() = ''admin_tenant''::text)))') $$,
  'policies: the select policy keeps the "enabled or admin" form, never the bare tenant predicate');

-- ── (5) CASCADE (D-946) ───────────────────────────────────────────────────────────────────────
insert into public.social_explorar_banner (tenant_id, text) values ('24600000-0000-4000-8000-010000000004', 'Rascunho de D');
select results_eq(
  $$ select count(*)::int from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000004' $$,
  array[1], 'cascade (positive control): tenant D has its banner row');
delete from public.tenants where id = '24600000-0000-4000-8000-010000000004';
select results_eq(
  $$ select count(*)::int from public.social_explorar_banner where tenant_id = '24600000-0000-4000-8000-010000000004' $$,
  array[0], 'cascade: removing a tenant removes its banner row');
select results_eq(
  $$ select count(*)::int from public.social_explorar_banner where tenant_id in ('24600000-0000-4000-8000-010000000001', '24600000-0000-4000-8000-010000000002', '24600000-0000-4000-8000-010000000003') $$,
  array[3], 'cascade: the rows of the other tenants stay');

select * from finish();
rollback;
