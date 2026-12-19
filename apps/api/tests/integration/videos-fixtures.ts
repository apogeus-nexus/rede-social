import { moduleFlags } from '@rede-social/core/server/modules/flags-cache';
import { adminSql, api, HOSTS } from './setup';

/**
 * Phase 12.12 plan 05: the small shared helpers of the three integration files that prove the import, the
 * destinations and the member routes (`videos-destinations`, `videos-member`). Everything writes through the owner
 * connection (`adminSql`) so the file under test is the only thing that exercises the API. Every row a file adds
 * carries a prefix of its own, and its sweep removes the rows by that prefix before and after.
 */

export type Envelope = { error: { code: string; details?: Record<string, unknown> } };

/** One request with a Bearer token on a tenant host; `body` is sent as JSON. */
export const videosCall = (
  method: string,
  path: string,
  token: string | null,
  body?: unknown,
  host: string = HOSTS.demo,
) =>
  api.request(path, {
    method,
    headers: {
      'x-tenant-host': host,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

export const envelopeOf = async (res: Response) => ((await res.json()) as Envelope).error;

/** The id of a tenant by slug. */
export async function tenantIdOf(slug: 'rede-demo' | 'rede-lab'): Promise<string> {
  const [row] = await adminSql<{ id: string }[]>`
    select id::text as id from public.tenants where slug = ${slug}`;
  if (!row) throw new Error(`tenant ${slug} is not seeded`);
  return row.id;
}

/** Writes the `videos` module row of a seed tenant, drops the flag cache and answers the function that puts it back. */
export async function setVideosModule(
  tenantId: string,
  enabled: boolean,
): Promise<() => Promise<void>> {
  const [previous] = await adminSql<{ enabled: boolean }[]>`
    select enabled from public.tenant_modules
     where tenant_id = ${tenantId}::uuid and module_key = 'videos'`;
  const write = async (value: boolean) => {
    await adminSql`
      insert into public.tenant_modules (tenant_id, module_key, enabled)
      values (${tenantId}::uuid, 'videos', ${value})
      on conflict (tenant_id, module_key) do update set enabled = ${value}, updated_at = now()`;
    moduleFlags.invalidate(tenantId);
  };
  await write(enabled);
  return async () => {
    if (previous) await write(previous.enabled);
    else {
      await adminSql`
        delete from public.tenant_modules
         where tenant_id = ${tenantId}::uuid and module_key = 'videos'`;
      moduleFlags.invalidate(tenantId);
    }
  };
}

export type InsertVideoOptions = {
  kind?: 'long' | 'short';
  title?: string;
  description?: string;
  inSection?: boolean;
  featured?: boolean;
  /** An ISO instant for `created_at`; a far-future one sorts the row to the top of every list. */
  createdAt?: string;
  deleted?: boolean;
  unavailable?: boolean;
};

/** Inserts a library video through the owner connection and answers its uuid. */
export async function insertLibraryVideo(
  tenantId: string,
  videoId: string,
  options: InsertVideoOptions = {},
): Promise<string> {
  const kind = options.kind ?? 'long';
  const [row] = await adminSql<{ id: string }[]>`
    insert into public.youtube_videos
      (tenant_id, video_id, kind, title, description, in_section, featured, created_by_user_id)
    select ${tenantId}::uuid, ${videoId}, ${kind},
           ${options.title ?? (kind === 'long' ? `Vídeo ${videoId}` : '')},
           ${options.description ?? ''},
           ${kind === 'long' && (options.inSection ?? false)},
           ${kind === 'long' && (options.featured ?? false)}, m.user_id
      from public.memberships m
     where m.tenant_id = ${tenantId}::uuid and m.role = 'admin_tenant'
     order by m.joined_at
     fetch first 1 rows only
    returning id::text as id`;
  if (!row) throw new Error(`could not insert the library video ${videoId}`);
  if (options.createdAt || options.deleted || options.unavailable) {
    await adminSql`
      update public.youtube_videos
         set created_at = coalesce(${options.createdAt ?? null}::timestamptz, created_at),
             deleted_at = case when ${options.deleted === true} then now() else null end,
             featured = case when ${options.deleted === true} then false else featured end,
             unavailable_at = case when ${options.unavailable === true} then now() else null end
       where id = ${row.id}::uuid`;
  }
  return row.id;
}

export type CourseKit = { courseId: string; moduleId: string };

/** A course and one module of a tenant, inserted through the owner connection (draft status, no store link). */
export async function insertCourseKit(tenantId: string, title: string): Promise<CourseKit> {
  const [course] = await adminSql<{ id: string }[]>`
    insert into public.courses (tenant_id, created_by_user_id, title, instructor_name)
    select ${tenantId}::uuid, m.user_id, ${title}, 'Prof. Teste'
      from public.memberships m
     where m.tenant_id = ${tenantId}::uuid and m.role = 'admin_tenant'
     order by m.joined_at
     fetch first 1 rows only
    returning id::text as id`;
  if (!course) throw new Error('could not insert the course');
  const [module] = await adminSql<{ id: string }[]>`
    insert into public.course_modules (tenant_id, course_id, title, position)
    values (${tenantId}::uuid, ${course.id}::uuid, ${`${title} módulo`}, 1)
    returning id::text as id`;
  if (!module) throw new Error('could not insert the module');
  return { courseId: course.id, moduleId: module.id };
}

/** A lesson with no hosted video; `isFree` makes it an open lesson. */
export async function insertLesson(
  tenantId: string,
  kit: CourseKit,
  title: string,
  options: { isFree?: boolean; deleted?: boolean } = {},
): Promise<string> {
  const [row] = await adminSql<{ id: string }[]>`
    insert into public.course_lessons
      (tenant_id, course_id, module_id, title, is_free, position, deleted_at)
    values (${tenantId}::uuid, ${kit.courseId}::uuid, ${kit.moduleId}::uuid, ${title},
            ${options.isFree ?? false}, 1, ${options.deleted ? new Date().toISOString() : null}::timestamptz)
    returning id::text as id`;
  if (!row) throw new Error('could not insert the lesson');
  return row.id;
}

/** A live of a tenant starting `hours` from now (negative: already over). */
export async function insertLive(tenantId: string, title: string, hours = 48): Promise<string> {
  const [row] = await adminSql<{ id: string }[]>`
    insert into public.course_lives
      (tenant_id, created_by_user_id, title, starts_at, duration_min, external_url)
    select ${tenantId}::uuid, m.user_id, ${title},
           now() + make_interval(hours => ${hours}), 60, 'https://example.test/live'
      from public.memberships m
     where m.tenant_id = ${tenantId}::uuid and m.role = 'admin_tenant'
     order by m.joined_at
     fetch first 1 rows only
    returning id::text as id`;
  if (!row) throw new Error('could not insert the live');
  return row.id;
}

export async function linkRows(
  videoUuid: string,
): Promise<Array<{ kind: string; target: string }>> {
  return adminSql<{ kind: string; target: string }[]>`
    select target_kind as kind, target_id::text as target
      from public.youtube_video_links where video_uuid = ${videoUuid}::uuid
     order by target_kind, target_id`;
}

export async function videoRow(id: string) {
  const [row] = await adminSql<
    {
      in_section: boolean;
      featured: boolean;
      deleted_at: string | null;
      unavailable_at: string | null;
      availability_checked_at: string | null;
      title: string;
    }[]
  >`
    select in_section, featured, deleted_at::text as deleted_at, unavailable_at::text as unavailable_at,
           availability_checked_at::text as availability_checked_at, title
      from public.youtube_videos where id = ${id}::uuid`;
  return row;
}
