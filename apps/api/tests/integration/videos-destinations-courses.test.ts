import { stopBoss } from '@rede-social/core/server/jobs/boss';
import { resetFakeVideoInternals } from '@rede-social/core/server/media/video/fake';
import { moduleFlags } from '@rede-social/core/server/modules/flags-cache';
import {
  type LearnCourse,
  type LearnLesson,
  type LearnLive,
  type LearnLivesPage,
  learnCourseSchema,
  learnLessonSchema,
  learnLiveSchema,
  learnLivesPageSchema,
  lessonDetailSchema,
  liveDetailSchema,
} from '@rede-social/module-courses/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildLearnFixture,
  FREE_LESSON_TITLE,
  type LearnFixture,
  learnRequest,
  removeLearnFixture,
} from './learn-fixture';
import { adminSql, HOSTS, SEED_PASSWORD, signInAs, withModuleEnabled } from './setup';

/**
 * Phase 12.12 plan 07 (VID-22, VID-23; D-992, D-993, D-994, D-1000): a lesson and a live recording are
 * served from a YouTube video of the library ONLY through their own gate, against the live local stack
 * and the real seed (rede-demo: store, courses and videos on; the member holds no entitlement).
 *
 * The facts proved here:
 *  - an OPEN lesson answers its card (`videoId`, `title`, never the library uuid and never a
 *    description); the PAID lesson is refused exactly as today (`403 lesson_locked`) and the refusal
 *    names neither the id nor the title; the admin's preview of the paid lesson carries the card;
 *  - the card follows its link, its video (soft delete), its availability flag and the module switch on
 *    the very next read; a link can never name another tenant's video; another tenant's lesson never
 *    answers this tenant's card;
 *  - the live: window, lock, recorded state, the recorded list and its keyset (second block);
 *  - progress and the admin edit reads (third block).
 *
 * Test ORDER is load-bearing (`fileParallelism: false`, declaration order). Every row this file adds
 * carries a YouTube id that starts with `p07` and a title or filename that starts with the prefix, and
 * the sweep removes them before and after.
 */

type Envelope = { error: { code: string; details?: Record<string, unknown> } };

const PREFIX_ALL = 'vdc07-';
const PREFIX = `${PREFIX_ALL}${Date.now()}`;
const DEMO_ADMIN = 'admin@rede-demo.local';
const DEMO_MEMBER = 'member@rede-demo.local';
const LAB_MEMBER = 'member@rede-lab.local';
/** A description that must never reach a member (D-998). */
const SECRET_DESCRIPTION = 'DESCRICAO-SECRETA-p07';

/** An 11-character YouTube id of this file: `p07` plus eight characters. */
const vid = (tag: string) => `p07${tag.padEnd(8, '0').slice(0, 8)}`;
const FREE_VID = vid('FreeLsn1');
const PAID_VID = vid('PaidLsn1');
const LAB_VID = vid('LabVid01');

const tokens = { admin: '', member: '', labMember: '' };
const restores: Array<() => Promise<void>> = [];
let fixture: LearnFixture;
let freeVideoUuid = '';
let paidVideoUuid = '';

const get = (path: string, token: string, host: string = HOSTS.demo) =>
  learnRequest('GET', path, token, host);

/** Inserts a library video through the admin lane of the test database and answers its uuid. */
async function insertVideo(
  tenantId: string,
  videoId: string,
  options: { title?: string; kind?: 'long' | 'short'; description?: string } = {},
): Promise<string> {
  const [row] = await adminSql<{ id: string }[]>`
    insert into public.youtube_videos
      (tenant_id, video_id, kind, title, description, in_section, created_by_user_id)
    select ${tenantId}::uuid, ${videoId}, ${options.kind ?? 'long'},
           ${options.title ?? `${PREFIX} video ${videoId}`}, ${options.description ?? SECRET_DESCRIPTION},
           false, m.user_id
      from public.memberships m
     where m.tenant_id = ${tenantId}::uuid and m.role = 'admin_tenant'
     order by m.joined_at
     fetch first 1 rows only
    returning id::text as id`;
  if (!row) throw new Error(`could not insert the library video ${videoId}`);
  return row.id;
}

async function linkVideo(
  tenantId: string,
  videoUuid: string,
  targetKind: 'lesson' | 'live' | 'event',
  targetId: string,
): Promise<void> {
  await adminSql`
    insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
    values (${tenantId}::uuid, ${videoUuid}::uuid, ${targetKind}, ${targetId}::uuid)`;
}

async function unlink(
  tenantId: string,
  targetKind: 'lesson' | 'live' | 'event',
  targetId: string,
): Promise<void> {
  await adminSql`
    delete from public.youtube_video_links
     where tenant_id = ${tenantId}::uuid and target_kind = ${targetKind}
       and target_id = ${targetId}::uuid`;
}

/** Writes the `videos` module row of a seed tenant and drops the flag cache; the returned function restores it. */
async function setVideosModule(
  slug: 'rede-demo' | 'rede-lab',
  enabled: boolean,
): Promise<() => Promise<void>> {
  const [tenant] = await adminSql<{ id: string }[]>`
    select id::text as id from public.tenants where slug = ${slug}`;
  if (!tenant) throw new Error(`tenant ${slug} is not seeded`);
  const [previous] = await adminSql<{ enabled: boolean }[]>`
    select enabled from public.tenant_modules
     where tenant_id = ${tenant.id}::uuid and module_key = 'videos'`;
  const write = async (value: boolean) => {
    await adminSql`
      insert into public.tenant_modules (tenant_id, module_key, enabled)
      values (${tenant.id}::uuid, 'videos', ${value})
      on conflict (tenant_id, module_key) do update set enabled = ${value}, updated_at = now()`;
    moduleFlags.invalidate(tenant.id);
  };
  await write(enabled);
  return async () => {
    if (previous) await write(previous.enabled);
    else {
      await adminSql`
        delete from public.tenant_modules
         where tenant_id = ${tenant.id}::uuid and module_key = 'videos'`;
      moduleFlags.invalidate(tenant.id);
    }
  };
}

/**
 * Everything this file added, in foreign-key order: the products that link a live (and their grants),
 * the lives (a hosted replay points at a lesson), the fixture course, then the library videos (their
 * links cascade with them).
 */
async function sweep(): Promise<void> {
  const like = `${PREFIX_ALL}%`;
  await adminSql`
    delete from public.store_entitlements e
     using public.store_products p
     where e.product_id = p.id and p.name like ${like}`;
  await adminSql`delete from public.store_products where name like ${like}`;
  await adminSql`delete from public.course_lives where title like ${like}`;
  await removeLearnFixture(PREFIX_ALL);
  await adminSql`delete from public.youtube_videos where video_id like 'p07%'`;
}

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  [tokens.admin, tokens.member, tokens.labMember] = await Promise.all([
    signInAs(DEMO_ADMIN, SEED_PASSWORD),
    signInAs(DEMO_MEMBER, SEED_PASSWORD),
    signInAs(LAB_MEMBER, SEED_PASSWORD),
  ]);
  await sweep();
  restores.push(await withModuleEnabled('demo', 'store'));
  restores.push(await withModuleEnabled('demo', 'courses'));
  restores.push(await setVideosModule('rede-demo', true));
  fixture = await buildLearnFixture({
    prefix: PREFIX,
    adminToken: tokens.admin,
    host: 'demo',
    materials: false,
  });
  freeVideoUuid = await insertVideo(fixture.tenantId, FREE_VID, {
    title: `${PREFIX} aula aberta`,
  });
  paidVideoUuid = await insertVideo(fixture.tenantId, PAID_VID, {
    title: `${PREFIX} aula paga`,
  });
  await linkVideo(fixture.tenantId, freeVideoUuid, 'lesson', fixture.freeLessonId);
  await linkVideo(fixture.tenantId, paidVideoUuid, 'lesson', fixture.paidLessonId);
});

afterAll(async () => {
  await sweep();
  for (const restore of restores.reverse()) await restore();
  resetFakeVideoInternals();
  await stopBoss();
  await adminSql.end();
});

describe('12.12-07 tracer: a lesson serves its YouTube card only through its own gate', () => {
  it('an open lesson answers the card: video id and title, no library uuid, no description', async () => {
    const res = await get(`/v1/courses/learn/lessons/${fixture.freeLessonId}`, tokens.member);
    expect(res.status).toBe(200);
    const raw = await res.text();
    const lesson: LearnLesson = learnLessonSchema.parse(JSON.parse(raw));
    expect(lesson.title).toBe(FREE_LESSON_TITLE);
    expect(lesson.youtube).toEqual({ videoId: FREE_VID, title: `${PREFIX} aula aberta` });
    expect(Object.keys(lesson.youtube ?? {}).sort()).toEqual(['title', 'videoId']);
    // The hosted video stays in the answer unchanged; the web decides which player (plan 13).
    expect(lesson.videoAssetId).toBe(fixture.freeVideoId);
    expect(lesson.videoStatus).toBe('ready');
    expect(raw).not.toContain(freeVideoUuid);
    expect(raw).not.toContain(SECRET_DESCRIPTION);
  });

  it('the PAID lesson is refused exactly as today and the refusal names neither the id nor the title', async () => {
    const res = await get(`/v1/courses/learn/lessons/${fixture.paidLessonId}`, tokens.member);
    expect(res.status).toBe(403);
    const raw = await res.text();
    const body = JSON.parse(raw) as Envelope;
    expect(body.error.code).toBe('FORBIDDEN');
    expect(body.error.details).toEqual({ courses: 'lesson_locked' });
    expect(raw).not.toContain(PAID_VID);
    expect(raw).not.toContain(`${PREFIX} aula paga`);
    expect(raw).not.toContain(paidVideoUuid);
    expect(raw).not.toContain('youtube');
  });

  it('the admin previewing the paid lesson gets its card (the positive control of the refusal)', async () => {
    const res = await get(`/v1/courses/learn/lessons/${fixture.paidLessonId}`, tokens.admin);
    expect(res.status).toBe(200);
    const lesson = learnLessonSchema.parse(await res.json());
    expect(lesson.youtube).toEqual({ videoId: PAID_VID, title: `${PREFIX} aula paga` });
  });

  it('a video flagged unavailable adds `unavailable: true` and clearing the flag removes it', async () => {
    await adminSql`
      update public.youtube_videos set unavailable_at = now() where id = ${freeVideoUuid}::uuid`;
    const flagged = await get(`/v1/courses/learn/lessons/${fixture.freeLessonId}`, tokens.member);
    expect(flagged.status).toBe(200);
    expect(learnLessonSchema.parse(await flagged.json()).youtube).toEqual({
      videoId: FREE_VID,
      title: `${PREFIX} aula aberta`,
      unavailable: true,
    });
    await adminSql`
      update public.youtube_videos set unavailable_at = null where id = ${freeVideoUuid}::uuid`;
    const cleared = await get(`/v1/courses/learn/lessons/${fixture.freeLessonId}`, tokens.member);
    expect(learnLessonSchema.parse(await cleared.json()).youtube).toEqual({
      videoId: FREE_VID,
      title: `${PREFIX} aula aberta`,
    });
  });

  it('a soft-deleted video and a removed link drop the key on the very next read, and both come back', async () => {
    const path = `/v1/courses/learn/lessons/${fixture.freeLessonId}`;
    await adminSql`
      update public.youtube_videos set deleted_at = now() where id = ${freeVideoUuid}::uuid`;
    const removed = await get(path, tokens.member);
    expect(removed.status).toBe(200);
    expect(await removed.json()).not.toHaveProperty('youtube');
    await adminSql`
      update public.youtube_videos set deleted_at = null where id = ${freeVideoUuid}::uuid`;
    expect(
      learnLessonSchema.parse(await (await get(path, tokens.member)).json()).youtube,
    ).toBeDefined();

    await unlink(fixture.tenantId, 'lesson', fixture.freeLessonId);
    const unlinked = await get(path, tokens.member);
    expect(unlinked.status).toBe(200);
    expect(await unlinked.json()).not.toHaveProperty('youtube');
    await linkVideo(fixture.tenantId, freeVideoUuid, 'lesson', fixture.freeLessonId);
    expect(
      learnLessonSchema.parse(await (await get(path, tokens.member)).json()).youtube,
    ).toBeDefined();
  });

  it('a link cannot name another tenant’s video, and another tenant’s lesson never answers this tenant’s card', async () => {
    const [lab] = await adminSql<{ id: string }[]>`
      select id::text as id from public.tenants where slug = 'rede-lab'`;
    if (!lab) throw new Error('rede-lab is not seeded');
    const labVideoUuid = await insertVideo(lab.id, LAB_VID);
    // The composite foreign key makes the tenant part of the reference (T-12.12-07).
    await expect(
      linkVideo(fixture.tenantId, labVideoUuid, 'lesson', crypto.randomUUID()),
    ).rejects.toMatchObject({ code: '23503' });

    // The lab member asks for demo's open lesson on the lab host: the bare 404, no card of either tenant.
    restores.push(await withModuleEnabled('lab', 'courses'));
    const res = await get(
      `/v1/courses/learn/lessons/${fixture.freeLessonId}`,
      tokens.labMember,
      HOSTS.lab,
    );
    expect(res.status).toBe(404);
    const raw = await res.text();
    expect(raw).not.toContain(FREE_VID);
    expect(raw).not.toContain(LAB_VID);
  });

  it('with the videos module off no card is requested and the key is absent; back on, it returns', async () => {
    const path = `/v1/courses/learn/lessons/${fixture.freeLessonId}`;
    const restore = await setVideosModule('rede-demo', false);
    try {
      const off = await get(path, tokens.member);
      expect(off.status).toBe(200);
      const raw = await off.text();
      expect(learnLessonSchema.parse(JSON.parse(raw)).youtube).toBeUndefined();
      expect(raw).not.toContain('youtube');
      expect(raw).not.toContain(FREE_VID);
    } finally {
      await restore();
    }
    const on = await get(path, tokens.member);
    expect(learnLessonSchema.parse(await on.json()).youtube?.videoId).toBe(FREE_VID);
  });
});

describe('12.12-07 outline label: a lesson that plays a YouTube video is not read as a practice lesson', () => {
  const lessons = { linked: '', plain: '', lockedLinked: '' };

  async function createLesson(title: string, isFree: boolean): Promise<string> {
    const res = await learnRequest(
      'POST',
      `/v1/courses/modules/${fixture.moduleId}/lessons`,
      tokens.admin,
      HOSTS.demo,
      { title, isFree },
    );
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: string }).id;
  }

  async function courseRead(token = tokens.member): Promise<LearnCourse> {
    const res = await get(`/v1/courses/learn/courses/${fixture.courseId}`, token);
    expect(res.status).toBe(200);
    return learnCourseSchema.parse(await res.json());
  }

  const lessonRow = (course: LearnCourse, id: string) =>
    course.modules.flatMap((module) => module.lessons).find((lesson) => lesson.id === id);

  it('reads hasVideo true for an open lesson with a YouTube link and no hosted video, false for one with neither', async () => {
    lessons.linked = await createLesson(`${PREFIX} aula so youtube`, true);
    lessons.plain = await createLesson(`${PREFIX} aula pratica`, true);
    lessons.lockedLinked = await createLesson(`${PREFIX} aula paga so youtube`, false);
    await linkVideo(
      fixture.tenantId,
      await insertVideo(fixture.tenantId, vid('Practic1')),
      'lesson',
      lessons.linked,
    );
    await linkVideo(
      fixture.tenantId,
      await insertVideo(fixture.tenantId, vid('Practic2')),
      'lesson',
      lessons.lockedLinked,
    );

    const course = await courseRead();
    const linked = lessonRow(course, lessons.linked);
    expect(linked?.lockReason).toBeNull();
    expect(linked?.hasVideo).toBe(true);
    // No duration is invented for a YouTube video (D-998).
    expect(linked?.durationSeconds).toBeNull();
    expect(lessonRow(course, lessons.plain)?.hasVideo).toBe(false);
    // The hosted lessons keep their label, locked or not.
    expect(lessonRow(course, fixture.freeLessonId)?.hasVideo).toBe(true);
    expect(lessonRow(course, fixture.paidLessonId)?.hasVideo).toBe(true);
    // A locked lesson's YouTube video is NOT announced: nothing leaves before its own gate passes.
    const lockedLinked = lessonRow(course, lessons.lockedLinked);
    expect(lockedLinked?.lockReason).toBe('purchase');
    expect(lockedLinked?.hasVideo).toBe(false);
  });

  it('the same label reaches the module’s lesson rows on the lesson page, and the lesson answers its card without a hosted video', async () => {
    const res = await get(`/v1/courses/learn/lessons/${lessons.linked}`, tokens.member);
    expect(res.status).toBe(200);
    const lesson = learnLessonSchema.parse(await res.json());
    expect(lesson.videoAssetId).toBeNull();
    expect(lesson.youtube?.videoId).toBe(vid('Practic1'));
    const rows = new Map(lesson.moduleLessons.map((row) => [row.id, row.hasVideo]));
    expect(rows.get(lessons.linked)).toBe(true);
    expect(rows.get(lessons.plain)).toBe(false);
  });

  it('with the videos module off the label falls back to the hosted video only and the answer is the old one', async () => {
    const restore = await setVideosModule('rede-demo', false);
    try {
      const course = await courseRead();
      expect(lessonRow(course, lessons.linked)?.hasVideo).toBe(false);
      expect(lessonRow(course, fixture.freeLessonId)?.hasVideo).toBe(true);
    } finally {
      await restore();
    }
    expect(lessonRow(await courseRead(), lessons.linked)?.hasVideo).toBe(true);
  });
});

// ── The live recording ─────────────────────────────────────────────────────────────────────────────

/** The room link a live carries: distinctive, so a leak is a plain substring search. */
const roomUrl = (label: string) => `https://meet.example.com/${PREFIX}-${label}`;
const LIVE_CARD_KEYS = [
  'id',
  'title',
  'coverAssetId',
  'startsAt',
  'durationMin',
  'endsAt',
  'status',
  'locked',
  'hasReplay',
].sort();

/** A live of rede-demo written by the admin connection, its start at `startsAt` (an exact instant). */
async function sqlLive(
  label: string,
  input: {
    startsAt: Date;
    durationMin?: number;
    cancelled?: boolean;
    replayLessonId?: string | null;
  },
): Promise<string> {
  const [row] = await adminSql<{ id: string }[]>`
    insert into public.course_lives
           (tenant_id, created_by_user_id, title, starts_at, duration_min, external_url,
            replay_lesson_id, cancelled_at)
    select m.tenant_id, m.user_id, ${`${PREFIX} live ${label}`}, ${input.startsAt.toISOString()}::timestamptz,
           ${input.durationMin ?? 60}, ${roomUrl(label)}, ${input.replayLessonId ?? null}::uuid,
           case when ${input.cancelled ?? false} then now() end
      from public.memberships m join public.tenants t on t.id = m.tenant_id
     where t.slug = 'rede-demo' and m.role = 'admin_tenant'
     order by m.joined_at
     fetch first 1 rows only
    returning id::text as id`;
  if (!row) throw new Error(`could not seed the live ${label}`);
  return row.id;
}

/** `minutes` from the real clock, rounded to the second (so two lives can share an exact instant). */
const inMinutes = (minutes: number): Date => {
  const at = new Date(Date.now() + minutes * 60_000);
  at.setMilliseconds(0);
  return at;
};

async function agenda(query = '', token = tokens.member): Promise<LearnLivesPage> {
  const res = await get(`/v1/courses/learn/lives${query}`, token);
  expect(res.status).toBe(200);
  const raw = await res.text();
  expect(raw).not.toContain('meet.example.com');
  const page = learnLivesPageSchema.parse(JSON.parse(raw));
  // A card never grows a key: the YouTube card lives on the live page only.
  for (const card of [...page.upcoming, ...page.recorded]) {
    expect(Object.keys(card).sort()).toEqual(LIVE_CARD_KEYS);
  }
  return page;
}

async function livePage(
  liveId: string,
  token = tokens.member,
): Promise<{ live: LearnLive; raw: string }> {
  const res = await get(`/v1/courses/learn/lives/${liveId}`, token);
  expect(res.status).toBe(200);
  const raw = await res.text();
  return { live: learnLiveSchema.parse(JSON.parse(raw)), raw };
}

async function recordedIds(token = tokens.member): Promise<string[]> {
  const ids: string[] = [];
  let query = '';
  for (let page = 0; page < 5; page += 1) {
    const result = await agenda(query, token);
    ids.push(...result.recorded.map((card) => card.id));
    if (!result.nextCursor) break;
    query = `?cursor=${encodeURIComponent(result.nextCursor)}`;
  }
  return ids;
}

type ParkedLive = {
  id: string;
  starts_at: string;
  cancelled_at: string | null;
  replay_lesson_id: string | null;
};

describe('12.12-07 live recording: window, lock, recorded state and the recorded list', () => {
  const ids = {
    youtubeOnly: '',
    both: '',
    inWindow: '',
    before: '',
    cancelled: '',
    locked: '',
  };
  const titles = { youtubeOnly: `${PREFIX} gravacao A`, both: `${PREFIX} gravacao B` };
  let parked: ParkedLive[] = [];
  let lockedProductId = '';
  const liveVid = (tag: string) => vid(`Live${tag}`);
  let videoUuids: Record<string, string> = {};

  beforeAll(async () => {
    // Lives of rede-demo that existed before (other files' residue) leave the agenda, then come back.
    parked = await adminSql<ParkedLive[]>`
      select v.id::text as id, v.starts_at::text as starts_at, v.cancelled_at::text as cancelled_at,
             v.replay_lesson_id::text as replay_lesson_id
        from public.course_lives v join public.tenants t on t.id = v.tenant_id
       where t.slug = 'rede-demo'`;
    if (parked.length > 0) {
      await adminSql`
        update public.course_lives
           set cancelled_at = now() - interval '30 days', starts_at = now() - interval '30 days'
         where id = any (${parked.map((live) => live.id)}::uuid[])`;
    }
  });

  afterAll(async () => {
    // The outer afterAll sweeps the products, lives and fixture; only the parked lives come back here.
    for (const live of parked) {
      await adminSql`
        update public.course_lives
           set starts_at = ${live.starts_at}::timestamptz,
               cancelled_at = ${live.cancelled_at}::timestamptz,
               replay_lesson_id = ${live.replay_lesson_id}::uuid
         where id = ${live.id}::uuid`;
    }
  });

  it('a live that has ended, linked to YouTube and with no replay lesson, is a recorded live with its card', async () => {
    videoUuids = {
      A: await insertVideo(fixture.tenantId, liveVid('A'), { title: titles.youtubeOnly }),
      B: await insertVideo(fixture.tenantId, liveVid('B'), { title: titles.both }),
    };
    ids.youtubeOnly = await sqlLive('A', { startsAt: inMinutes(-180) });
    await linkVideo(fixture.tenantId, videoUuids.A ?? '', 'live', ids.youtubeOnly);

    const { live, raw } = await livePage(ids.youtubeOnly);
    expect(live.status).toBe('recorded');
    expect(live.state).toBe('replay');
    expect(live.replay).toBeNull();
    expect(live.hasReplay).toBe(true);
    expect(live.youtube).toEqual({ videoId: liveVid('A'), title: titles.youtubeOnly });
    // The room link never leaves after the window, and the library uuid never leaves at all.
    expect(live.joinUrl).toBeNull();
    expect(raw).not.toContain('meet.example.com');
    expect(raw).not.toContain(videoUuids.A ?? 'never');
    expect(raw).not.toContain(SECRET_DESCRIPTION);

    const page = await agenda();
    const card = page.recorded.find((entry) => entry.id === ids.youtubeOnly);
    expect(card?.hasReplay).toBe(true);
    expect(card?.status).toBe('recorded');
  });

  it('with a YouTube link AND a replay lesson both are returned: `replay` keeps its meaning', async () => {
    ids.both = await sqlLive('B', {
      startsAt: inMinutes(-200),
      replayLessonId: fixture.freeLessonId,
    });
    await linkVideo(fixture.tenantId, videoUuids.B ?? '', 'live', ids.both);
    const { live } = await livePage(ids.both);
    expect(live.state).toBe('replay');
    expect(live.replay?.lessonId).toBe(fixture.freeLessonId);
    expect(live.youtube?.videoId).toBe(liveVid('B'));
  });

  it('a live in its window, before it, or cancelled answers no card and is not in the recorded list', async () => {
    ids.inWindow = await sqlLive('janela', { startsAt: inMinutes(-10) });
    ids.before = await sqlLive('antes', { startsAt: inMinutes(120) });
    ids.cancelled = await sqlLive('cancelada', { startsAt: inMinutes(-240), cancelled: true });
    for (const id of [ids.inWindow, ids.before, ids.cancelled]) {
      await linkVideo(fixture.tenantId, videoUuids.A ?? '', 'live', id);
    }

    const inWindow = await livePage(ids.inWindow);
    expect(inWindow.live.state).toBe('open');
    expect(inWindow.live.youtube).toBeUndefined();
    const before = await livePage(ids.before);
    expect(before.live.state).toBe('before');
    expect(before.live.youtube).toBeUndefined();
    const cancelled = await livePage(ids.cancelled);
    expect(cancelled.live.state).toBe('cancelled');
    expect(cancelled.live.youtube).toBeUndefined();
    for (const { raw } of [inWindow, before, cancelled]) {
      expect(raw).not.toContain(liveVid('A'));
      expect(raw).not.toContain(titles.youtubeOnly);
    }

    const listed = await recordedIds();
    for (const id of [ids.inWindow, ids.before, ids.cancelled]) expect(listed).not.toContain(id);
    // A live that has not ended and has a link is listed under "upcoming" as before, not as a recording.
    const first = await agenda();
    expect(first.upcoming.map((card) => card.id)).toContain(ids.before);
  });

  it('a locked live answers the locked state, no card and no id; the staff and then a holder read the card', async () => {
    const videoUuid = await insertVideo(fixture.tenantId, liveVid('L'), {
      title: `${PREFIX} gravacao paga`,
    });
    ids.locked = await sqlLive('bloqueada', { startsAt: inMinutes(-300) });
    await linkVideo(fixture.tenantId, videoUuid, 'live', ids.locked);
    const created = await learnRequest('POST', '/v1/store/products', tokens.admin, HOSTS.demo, {
      name: `${PREFIX} produto live`,
      priceCents: 990,
      liveIds: [ids.locked],
    });
    expect(created.status).toBe(201);
    lockedProductId = ((await created.json()) as { id: string }).id;

    const { live, raw } = await livePage(ids.locked);
    expect(live.state).toBe('locked');
    expect(live.locked).toBe(true);
    expect(live.youtube).toBeUndefined();
    expect(raw).not.toContain(liveVid('L'));
    expect(raw).not.toContain(`${PREFIX} gravacao paga`);
    expect(raw).not.toContain(videoUuid);
    // The list shows the flag exactly as it does for a locked live with a hosted replay (D-992).
    const card = (await agenda()).recorded.find((entry) => entry.id === ids.locked);
    expect(card?.locked).toBe(true);
    expect(card?.hasReplay).toBe(true);

    // Positive control 1: the admin (staff are never locked) reads the card.
    const staff = await livePage(ids.locked, tokens.admin);
    expect(staff.live.youtube?.videoId).toBe(liveVid('L'));
  });

  it('removing the link returns the live to `ended`, and the card and the list follow', async () => {
    await unlink(fixture.tenantId, 'live', ids.youtubeOnly);
    const { live } = await livePage(ids.youtubeOnly);
    expect(live.state).toBe('ended');
    expect(live.youtube).toBeUndefined();
    expect(live.hasReplay).toBe(false);
    expect(await recordedIds()).not.toContain(ids.youtubeOnly);
    await linkVideo(fixture.tenantId, videoUuids.A ?? '', 'live', ids.youtubeOnly);
    expect((await livePage(ids.youtubeOnly)).live.state).toBe('replay');
  });

  it('with the videos module off the live behaves as before the link existed', async () => {
    const restore = await setVideosModule('rede-demo', false);
    try {
      const { live, raw } = await livePage(ids.youtubeOnly);
      expect(live.state).toBe('ended');
      expect(live.hasReplay).toBe(false);
      expect(raw).not.toContain('youtube');
      expect(raw).not.toContain(liveVid('A'));
      const listed = await recordedIds();
      expect(listed).not.toContain(ids.youtubeOnly);
      // A hosted replay still lists with the module off.
      expect(listed).toContain(ids.both);
    } finally {
      await restore();
    }
    expect(await recordedIds()).toContain(ids.youtubeOnly);
  });

  it('the recorded list pages a YouTube-only and a hosted-replay mix by starts_at desc, id desc, without a repeat or a gap', async () => {
    // 12 YouTube-only and 12 hosted-replay lives, in pairs that share an exact start (the id breaks the tie).
    for (let i = 1; i <= 12; i += 1) {
      const startsAt = inMinutes(-(400 + i * 5));
      const youtubeOnly = await sqlLive(`yt-${i}`, { startsAt });
      await linkVideo(fixture.tenantId, videoUuids.A ?? '', 'live', youtubeOnly);
      await sqlLive(`hosted-${i}`, { startsAt, replayLessonId: fixture.freeLessonId });
    }
    const oracle = await adminSql<{ id: string }[]>`
      select v.id::text as id
        from public.course_lives v
       where v.title like ${`${PREFIX_ALL}%`}
         and v.cancelled_at is null
         and v.starts_at + make_interval(mins => v.duration_min) <= now()
         and (v.replay_lesson_id is not null
              or exists (select 1 from public.youtube_video_links k
                          where k.tenant_id = v.tenant_id and k.target_kind = 'live'
                            and k.target_id = v.id))
       order by v.starts_at desc, v.id desc`;
    expect(oracle.length).toBeGreaterThan(20);

    const first = await agenda();
    expect(first.recorded).toHaveLength(20);
    expect(first.nextCursor).not.toBeNull();
    const second = await agenda(`?cursor=${encodeURIComponent(first.nextCursor ?? '')}`);
    expect(second.upcoming).toEqual([]);
    const paged = [...first.recorded, ...second.recorded].map((card) => card.id);
    expect(paged).toEqual(oracle.map((row) => row.id));
    expect(new Set(paged).size).toBe(paged.length);
    expect(second.nextCursor).toBeNull();
  });

  it('a holder of the live’s product reads the locked live’s card (positive control 2)', async () => {
    const [membership] = await adminSql<{ id: string }[]>`
      select m.id::text as id
        from public.memberships m join public.users u on u.id = m.user_id
       where m.tenant_id = ${fixture.tenantId}::uuid and u.email = ${DEMO_MEMBER}`;
    if (!membership) throw new Error('the seed member has no membership');
    const grant = await learnRequest(
      'POST',
      `/v1/store/products/${lockedProductId}/grants`,
      tokens.admin,
      HOSTS.demo,
      { membershipId: membership.id },
    );
    expect(grant.status).toBe(200);
    const { live } = await livePage(ids.locked);
    expect(live.state).toBe('replay');
    expect(live.youtube?.videoId).toBe(liveVid('L'));
  });
});

// ── The progress rule and the admin edit reads ─────────────────────────────────────────────────────

describe('12.12-07 progress: a YouTube lesson completes only by the member’s button (D-993)', () => {
  const progress = (body: unknown, token = tokens.member) =>
    learnRequest(
      'PUT',
      `/v1/courses/learn/lessons/${fixture.freeLessonId}/progress`,
      token,
      HOSTS.demo,
      body,
    );

  const stored = async (email: string) => {
    const [row] = await adminSql<{ last_position_seconds: number; completed_at: string | null }[]>`
      select p.last_position_seconds, p.completed_at::text as completed_at
        from public.course_lesson_progress p join public.users u on u.id = p.user_id
       where p.lesson_id = ${fixture.freeLessonId}::uuid and u.email = ${email}`;
    return row;
  };

  const resetProgress = async () => {
    await adminSql`
      delete from public.course_lesson_progress where lesson_id = ${fixture.freeLessonId}::uuid`;
  };

  it('a reported position is clamped to zero and never completes the lesson, however large', async () => {
    await resetProgress();
    // The lesson holds a ready 600 s hosted video AND the YouTube link: the card wins (no duration).
    const card = learnLessonSchema.parse(
      await (await get(`/v1/courses/learn/lessons/${fixture.freeLessonId}`, tokens.member)).json(),
    );
    expect(card.youtube?.videoId).toBe(FREE_VID);
    expect(card.durationSeconds).toBe(600);

    for (const positionSeconds of [9999, 570, 600]) {
      const res = await progress({ positionSeconds });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ completedAt: null, lastPositionSeconds: 0 });
    }
    const row = await stored(DEMO_MEMBER);
    expect(row?.last_position_seconds).toBe(0);
    expect(row?.completed_at).toBeNull();
  });

  it('`completed: true` completes it, and a later position never reverts or moves the completion', async () => {
    const done = await progress({ completed: true });
    expect(done.status).toBe(200);
    const first = (await done.json()) as {
      completedAt: string | null;
      lastPositionSeconds: number;
    };
    expect(first.completedAt).not.toBeNull();
    expect(first.lastPositionSeconds).toBe(0);

    const later = await progress({ positionSeconds: 5 });
    expect(later.status).toBe(200);
    expect(((await later.json()) as { completedAt: string | null }).completedAt).toBe(
      first.completedAt,
    );
    expect((await stored(DEMO_MEMBER))?.completed_at).not.toBeNull();
  });

  it('a lesson WITHOUT a card and with a ready hosted video completes at 90 percent exactly as before', async () => {
    await resetProgress();
    await unlink(fixture.tenantId, 'lesson', fixture.freeLessonId);
    try {
      const res = await progress({ positionSeconds: 9999 });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        completedAt: string | null;
        lastPositionSeconds: number;
      };
      expect(body.completedAt).not.toBeNull();
      expect(body.lastPositionSeconds).toBe(600);
    } finally {
      await linkVideo(fixture.tenantId, freeVideoUuid, 'lesson', fixture.freeLessonId);
      await resetProgress();
    }
  });

  it('with the videos module off the old rule applies even while the link row exists', async () => {
    const restore = await setVideosModule('rede-demo', false);
    try {
      const res = await progress({ positionSeconds: 9999 });
      expect(res.status).toBe(200);
      expect(((await res.json()) as { completedAt: string | null }).completedAt).not.toBeNull();
    } finally {
      await restore();
      await resetProgress();
    }
  });

  it('admin_tenant still writes nothing (204)', async () => {
    const res = await progress({ completed: true }, tokens.admin);
    expect(res.status).toBe(204);
    expect(await stored(DEMO_ADMIN)).toBeUndefined();
  });
});

describe('12.12-07 admin edit reads: the library video of a lesson or a live, read-only', () => {
  let liveId = '';
  let sharedUuid = '';

  const adminLesson = (token = tokens.admin) =>
    get(`/v1/courses/lessons/${fixture.freeLessonId}`, token);
  const adminLive = (token = tokens.admin) => get(`/v1/courses/lives/${liveId}`, token);

  it('the lesson detail and the live detail carry `youtube.id` equal to the library row', async () => {
    const [video] = await adminSql<{ id: string }[]>`
      select id::text as id from public.youtube_videos
       where tenant_id = ${fixture.tenantId}::uuid and video_id = ${FREE_VID}`;
    sharedUuid = video?.id ?? '';
    expect(sharedUuid).toBe(freeVideoUuid);
    liveId = await sqlLive('admin-read', { startsAt: inMinutes(-500) });
    await linkVideo(fixture.tenantId, sharedUuid, 'live', liveId);

    const lesson = lessonDetailSchema.parse(await (await adminLesson()).json());
    expect(lesson.youtube).toEqual({
      id: sharedUuid,
      videoId: FREE_VID,
      title: `${PREFIX} aula aberta`,
    });
    const live = liveDetailSchema.parse(await (await adminLive()).json());
    expect(live.youtube).toEqual({
      id: sharedUuid,
      videoId: FREE_VID,
      title: `${PREFIX} aula aberta`,
    });
  });

  it('a member never receives the key or the library id from any member route or admin route', async () => {
    const raws = await Promise.all([
      get(`/v1/courses/learn/lessons/${fixture.freeLessonId}`, tokens.member).then((r) => r.text()),
      get(`/v1/courses/learn/courses/${fixture.courseId}`, tokens.member).then((r) => r.text()),
      get(`/v1/courses/learn/lives/${liveId}`, tokens.member).then((r) => r.text()),
      get('/v1/courses/learn/lives', tokens.member).then((r) => r.text()),
    ]);
    for (const raw of raws) expect(raw).not.toContain(sharedUuid);
    // The learn lesson and live carry the member shape: no `id` inside the card.
    const lesson = JSON.parse(raws[0] ?? '{}') as { youtube?: Record<string, unknown> };
    expect(Object.keys(lesson.youtube ?? {})).not.toContain('id');
    // The admin reads themselves refuse a member.
    const refused = await adminLesson(tokens.member);
    expect(refused.status).toBe(403);
    expect(await refused.text()).not.toContain(sharedUuid);
  });

  it('a PATCH of the lesson or the live with a `youtube` key answers 400 and changes nothing', async () => {
    const youtube = { id: sharedUuid, videoId: PAID_VID };
    const lesson = await learnRequest(
      'PATCH',
      `/v1/courses/lessons/${fixture.freeLessonId}`,
      tokens.admin,
      HOSTS.demo,
      { youtube },
    );
    expect(lesson.status).toBe(400);
    const lessonWithTitle = await learnRequest(
      'PATCH',
      `/v1/courses/lessons/${fixture.freeLessonId}`,
      tokens.admin,
      HOSTS.demo,
      { title: 'novo titulo', youtube },
    );
    expect(lessonWithTitle.status).toBe(400);
    const live = await learnRequest(
      'PATCH',
      `/v1/courses/lives/${liveId}`,
      tokens.admin,
      HOSTS.demo,
      { youtube },
    );
    expect(live.status).toBe(400);
    const [link] = await adminSql<{ video_uuid: string }[]>`
      select video_uuid::text as video_uuid from public.youtube_video_links
       where target_kind = 'lesson' and target_id = ${fixture.freeLessonId}::uuid`;
    expect(link?.video_uuid).toBe(sharedUuid);
    const [unchanged] = await adminSql<{ title: string }[]>`
      select title from public.course_lessons where id = ${fixture.freeLessonId}::uuid`;
    expect(unchanged?.title).toBe(FREE_LESSON_TITLE);
  });

  it('a removed library video drops the key from both admin reads, and so does a module that is off', async () => {
    await adminSql`
      update public.youtube_videos set deleted_at = now() where id = ${sharedUuid}::uuid`;
    expect(lessonDetailSchema.parse(await (await adminLesson()).json()).youtube).toBeUndefined();
    expect(liveDetailSchema.parse(await (await adminLive()).json()).youtube).toBeUndefined();
    await adminSql`update public.youtube_videos set deleted_at = null where id = ${sharedUuid}::uuid`;
    expect(lessonDetailSchema.parse(await (await adminLesson()).json()).youtube).toBeDefined();

    const restore = await setVideosModule('rede-demo', false);
    try {
      const lesson = await (await adminLesson()).text();
      const live = await (await adminLive()).text();
      expect(lesson).not.toContain('youtube');
      expect(live).not.toContain('youtube');
    } finally {
      await restore();
    }
    expect(liveDetailSchema.parse(await (await adminLive()).json()).youtube).toBeDefined();
  });
});
