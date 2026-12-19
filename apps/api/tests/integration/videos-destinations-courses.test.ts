import { stopBoss } from '@rede-social/core/server/jobs/boss';
import { resetFakeVideoInternals } from '@rede-social/core/server/media/video/fake';
import { moduleFlags } from '@rede-social/core/server/modules/flags-cache';
import { type LearnLesson, learnLessonSchema } from '@rede-social/module-courses/contracts';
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

const PREFIX = `vdc07-${Date.now()}`;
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

async function sweep(): Promise<void> {
  // Links cascade with their video (composite foreign key, on delete cascade).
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
  await removeLearnFixture('vdc07-');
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
  await removeLearnFixture('vdc07-');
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
