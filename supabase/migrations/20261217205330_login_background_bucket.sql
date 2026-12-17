-- login_background_bucket (quick 261217-ody): the public `login-background` Storage bucket, the photo or
-- video a tenant's admin puts behind the login screen.
--
-- A SECOND bucket, not a wider `branding`: the logo and icon bucket keeps its 2 MiB cap and its mime
-- list at the Storage layer too, and large video stays out of the path the service worker caches.
--
-- Why a migration: `[storage.buckets.login-background]` in supabase/config.toml seeds the bucket on
-- LOCAL stacks only; every hosted project (the central one and each tenant's own) gets the row from
-- here through the migration pipeline. Idempotent upsert, so both agree on every value.
--
-- Layout: `<tenant_id>/login-background/<uuid>.<ext>`, uploaded through API-minted signed upload URLs
-- (PUT up to 6 MiB, TUS above it). The bucket's limit is the VIDEO cap (20 MiB); the photo cap (5 MiB)
-- is the API's, enforced on the stored object at `complete`.
--
-- Why no `storage.objects` policy: reads of a PUBLIC bucket bypass RLS by design (a brand asset shown
-- to logged-out visitors), listing needs a select policy this migration does NOT create (keys are a
-- tenant uuid and a random uuid), and every write happens through service-key signed URLs.
--
-- Guarded with `to_regclass`: `supabase test db` / a bare Postgres without the storage schema must
-- still apply the migration set.

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'login-background',
      'login-background',
      true,
      20971520,
      array[
        'image/jpeg',
        'image/png',
        'image/webp',
        'video/mp4'
      ]
    )
    on conflict (id) do update
      set public = excluded.public,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end
$$;
