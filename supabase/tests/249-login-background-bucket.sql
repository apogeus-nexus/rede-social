begin;
-- 249-login-background-bucket.sql — the public `login-background` Storage bucket (quick 261217-ody) as
-- the DATABASE sees it. Locally the row may come from `[storage.buckets.login-background]` in
-- supabase/config.toml; everywhere else from `*_login_background_bucket.sql`, an idempotent upsert.
-- The API's per-kind caps and accepted mimes are pinned to these values: the bucket's limit is the
-- video cap, and the photo cap (5 MiB) is enforced by the API at `complete`.
--
-- No `storage.objects` policy is asserted: reads of a public bucket bypass RLS by design and every
-- write goes through service-key signed upload URLs or the service key itself.
--
-- Runs in one transaction that rolls back, so it re-runs identically in any order.
select plan(4);

select is(
  (select count(*)::int from storage.buckets where id = 'login-background'),
  1,
  'the login-background bucket exists'
);

select is(
  (select public from storage.buckets where id = 'login-background'),
  true,
  'it is public: the login screen is shown to logged-out visitors'
);

select is(
  (select file_size_limit from storage.buckets where id = 'login-background'),
  20971520::bigint,
  'it caps files at 20 MiB (20971520), the video cap'
);

select is(
  (select array_agg(mime order by mime)
     from storage.buckets, unnest(allowed_mime_types) as mime
    where id = 'login-background'),
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4'],
  'the allow-list is exactly JPEG, PNG, WebP and MP4'
);

select * from finish();
rollback;
