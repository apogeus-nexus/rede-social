-- youtube_video_functions (Phase 12.12 plan 02, VID-05, VID-06; D-994, D-1000) — the four SECURITY DEFINER functions
-- the lesson, live and event reads and the member recheck use. Hand-written (`--custom`), applied AFTER the tables of
-- `*_youtube_videos_tables.sql` they read. EXPAND-ONLY: four NEW functions in schema `app`, no existing function, column,
-- policy or row is touched, so the older API keeps working on the migrated database.
--
-- Why definer functions: a member holds no read policy on `youtube_video_links` and may read a library row only through
-- the section or a readable Short, yet a lesson's, a live's and an event's card must reach the member THROUGH THE
-- DESTINATION'S OWN GATE (D-994), and a member's recheck must move two stamps on a table the member cannot write. The
-- kernel may not open the service lane, so each of those is one definer function.
--
--   1. `app.course_lesson_youtube(p_lesson)`: the card of a lesson, answered ONLY when
--      `(select app.course_lesson_access(p_lesson)) is null`, the SAME predicate as `app.course_lesson_content`. That
--      function is deliberately NOT altered (`create or replace` cannot add return columns, and the older API still calls
--      it): a lesson id leaves the database through its gate or not at all. The lesson's own tenant and `deleted_at` pins
--      are repeated.
--   2. `app.youtube_destination_card(p_kind, p_target)`: the card of a LIVE or an EVENT target, whose own gate the API
--      has already passed. It answers nothing for `lesson` (a lesson id can only leave through function 1), for another
--      tenant's target and for a soft-deleted video. A link whose target is gone is inert: nothing joins to it.
--   3. `app.youtube_recheck_claim(p_video_id, p_cooldown_seconds)`: the member's recheck claim (D-1000). One UPDATE whose
--      `where` carries the tenant pin, the live pin and the cooldown predicate, computed here in SQL with `now()` and
--      `make_interval`, never in the caller; the statement sets `availability_checked_at = now()` and returns the stored
--      id. The claim IS the cooldown, atomic under the row lock: two members racing get one claim, because the loser
--      re-evaluates the predicate against the winner's row. A null or negative cooldown claims nothing (fail closed).
--   4. `app.youtube_availability_apply(p_video_id, p_unavailable)`: writes the verdict. It keeps the FIRST `unavailable_at`
--      on a second `true`, clears it on `false`, always moves `availability_checked_at`, and returns whether a row was
--      touched. The verdict is only ever supplied by the server from its own oEmbed answer (plan 03); both functions are
--      keyed by the 11-character YouTube id, never by the library uuid (a card never carries the uuid).
--
-- Every card carries `video_id`, `title` and `unavailable` and nothing else: never the library uuid, never a description.
--
-- Hardening (the T-08.2-15 posture): SECURITY DEFINER with `search_path = ''` and fully qualified names. The owner bypasses
-- RLS, so EVERY statement pins `tenant_id = app.tenant_id()` itself and `deleted_at is null` on the video: a link or video of
-- another tenant matches nothing, and a lane with no claims matches nothing. EXECUTE is revoked from PUBLIC and granted to
-- `authenticated` only (so `anon` cannot call any of them).

create or replace function app.course_lesson_youtube(p_lesson uuid)
returns table (video_id text, title text, unavailable boolean)
language sql stable security definer set search_path = '' as $$
  select v.video_id,
         v.title,
         v.unavailable_at is not null
    from public.course_lessons l
    join public.youtube_video_links k
      on k.tenant_id = l.tenant_id
     and k.target_kind = 'lesson'
     and k.target_id = l.id
    join public.youtube_videos v
      on v.tenant_id = k.tenant_id
     and v.id = k.video_uuid
     and v.deleted_at is null
   where l.id = p_lesson
     and l.tenant_id = app.tenant_id()
     and l.deleted_at is null
     and (select app.course_lesson_access(p_lesson)) is null
$$;
--> statement-breakpoint
revoke all on function app.course_lesson_youtube(uuid) from public;--> statement-breakpoint
grant execute on function app.course_lesson_youtube(uuid) to authenticated;--> statement-breakpoint

create or replace function app.youtube_destination_card(p_kind text, p_target uuid)
returns table (video_id text, title text, unavailable boolean)
language sql stable security definer set search_path = '' as $$
  select v.video_id,
         v.title,
         v.unavailable_at is not null
    from public.youtube_video_links k
    join public.youtube_videos v
      on v.tenant_id = k.tenant_id
     and v.id = k.video_uuid
     and v.deleted_at is null
   where k.tenant_id = app.tenant_id()
     and p_kind in ('live', 'event')
     and k.target_kind = p_kind
     and k.target_id = p_target
$$;
--> statement-breakpoint
revoke all on function app.youtube_destination_card(text, uuid) from public;--> statement-breakpoint
grant execute on function app.youtube_destination_card(text, uuid) to authenticated;--> statement-breakpoint

create or replace function app.youtube_recheck_claim(p_video_id text, p_cooldown_seconds integer)
returns text
language sql volatile security definer set search_path = '' as $$
  update public.youtube_videos v
     set availability_checked_at = now()
   where v.tenant_id = app.tenant_id()
     and v.video_id = p_video_id
     and v.deleted_at is null
     and p_cooldown_seconds is not null
     and p_cooldown_seconds >= 0
     and (v.availability_checked_at is null
          or v.availability_checked_at < now() - make_interval(secs => p_cooldown_seconds))
  returning v.video_id
$$;
--> statement-breakpoint
revoke all on function app.youtube_recheck_claim(text, integer) from public;--> statement-breakpoint
grant execute on function app.youtube_recheck_claim(text, integer) to authenticated;--> statement-breakpoint

create or replace function app.youtube_availability_apply(p_video_id text, p_unavailable boolean)
returns boolean
language sql volatile security definer set search_path = '' as $$
  with touched as (
    update public.youtube_videos v
       set unavailable_at = case when p_unavailable then coalesce(v.unavailable_at, now()) else null end,
           availability_checked_at = now()
     where v.tenant_id = app.tenant_id()
       and v.video_id = p_video_id
       and v.deleted_at is null
       and p_unavailable is not null
    returning 1
  )
  select exists (select 1 from touched)
$$;
--> statement-breakpoint
revoke all on function app.youtube_availability_apply(text, boolean) from public;--> statement-breakpoint
grant execute on function app.youtube_availability_apply(text, boolean) to authenticated;
