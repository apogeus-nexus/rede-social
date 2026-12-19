import { youtubeReadLimiter } from '@rede-social/core/server/youtube/limits';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildLearnFixture, type LearnFixture, removeLearnFixture } from './learn-fixture';
import { adminSql, HOSTS, SEED_PASSWORD, signInAs, withModuleEnabled } from './setup';
import {
  envelopeOf,
  insertCourseKit,
  insertLesson,
  insertLibraryVideo,
  insertLive,
  linkRows,
  setVideosModule,
  tenantIdOf,
  videoRow,
  videosCall,
} from './videos-fixtures';
import { installYoutubeFetch } from './youtube-fetch';

/**
 * Phase 12.12 plan 05 (VID-13, VID-17, VID-18; D-989, D-992, D-994, D-997; T-12.12-26, T-12.12-27) against the live
 * local stack and the real seed (rede-demo: store, courses, events and videos on): the import of a long video with
 * its destinations, the whole-set destinations write and its labelled read, the `gated` and `hasVideo` facts, the
 * picker and the featured rule.
 *
 * The real YouTube is NEVER called: `installYoutubeFetch()` answers oEmbed for `www.youtube.com` only. Every library
 * row this file adds carries a video id that starts with `d05`, every other row a title that starts with `vd05-`;
 * the sweep removes them before and after. Test ORDER is load-bearing (`fileParallelism: false`, declaration order).
 */

const PREFIX = 'vd05-';
const DEMO_ADMIN = 'admin@rede-demo.local';
const DEMO_MEMBER = 'member@rede-demo.local';
const LAB_ADMIN = 'admin@rede-lab.local';

/** An 11-character YouTube id of this file: `d05` plus eight characters. */
const vid = (tag: string) => `d05${tag.padEnd(8, '0').slice(0, 8)}`;

const tokens = { admin: '', member: '', labAdmin: '' };
const tenantIds = { demo: '', lab: '' };
const restores: Array<() => Promise<void>> = [];
let youtube: ReturnType<typeof installYoutubeFetch>;
let fixture: LearnFixture;

const call = (method: string, path: string, token: string | null, body?: unknown) =>
  videosCall(method, path, token, body, HOSTS.demo);

const places = (
  over: Partial<Record<'section' | 'lessons' | 'lives' | 'events', unknown>> = {},
) => ({
  section: false,
  lessons: [] as string[],
  lives: [] as string[],
  events: [] as string[],
  ...over,
});

const importBody = (
  videoId: string,
  destinations: unknown,
  over: Record<string, unknown> = {},
) => ({
  videoId,
  title: `${PREFIX}${videoId}`,
  destinations,
  ...over,
});

const doImport = (body: unknown, token: string | null = tokens.admin) =>
  call('POST', '/v1/videos/manage', token, body);

type View = {
  section: boolean;
  featured: boolean;
  items: Array<{
    kind: string;
    id: string;
    title: string;
    context?: string;
    startsAt?: string;
    gated: boolean;
    hasVideo?: true;
  }>;
};

const putDestinations = (id: string, body: unknown, token: string | null = tokens.admin) =>
  call('PUT', `/v1/videos/manage/${id}/destinations`, token, body);
const getDestinations = (id: string, token: string | null = tokens.admin) =>
  call('GET', `/v1/videos/manage/${id}/destinations`, token);

const videosOfFile = async () =>
  adminSql<{ id: string; video_id: string; kind: string; in_section: boolean }[]>`
    select id::text as id, video_id, kind, in_section from public.youtube_videos
     where video_id like 'd05%' and deleted_at is null order by video_id`;

async function sweep(): Promise<void> {
  await adminSql`
    delete from public.youtube_video_links
     where video_uuid in (select id from public.youtube_videos where video_id like 'd05%')`;
  await adminSql`delete from public.youtube_videos where video_id like 'd05%'`;
  await adminSql`
    delete from public.store_entitlements e
     using public.store_products p
     where e.product_id = p.id and p.name like ${`${PREFIX}%`}`;
  await adminSql`delete from public.store_products where name like ${`${PREFIX}%`}`;
  await adminSql`delete from public.course_lives where title like ${`${PREFIX}%`}`;
  await adminSql`
    delete from public.payment_products
     where event_id in (select id from public.events where title like ${`${PREFIX}%`})`;
  await adminSql`
    delete from platform.payment_product_routes where external_product_id like ${`${PREFIX}%`}`;
  await adminSql`delete from public.events where title like ${`${PREFIX}%`}`;
  await removeLearnFixture(PREFIX);
  await adminSql`delete from public.courses where title like ${`${PREFIX}%`}`;
}

/** An online event through the admin API (three days out), answering its id. */
async function createEvent(suffix: string): Promise<string> {
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + 3 * 86_400_000));
  const res = await call('POST', '/v1/events', tokens.admin, {
    title: `${PREFIX}${suffix}`,
    format: 'online',
    meetingUrl: 'https://example.test/sala',
    start: { date, time: '19:00' },
    end: { date, time: '21:00' },
  });
  expect(res.status, await res.clone().text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  [tokens.admin, tokens.member, tokens.labAdmin] = await Promise.all([
    signInAs(DEMO_ADMIN, SEED_PASSWORD),
    signInAs(DEMO_MEMBER, SEED_PASSWORD),
    signInAs(LAB_ADMIN, SEED_PASSWORD),
  ]);
  tenantIds.demo = await tenantIdOf('rede-demo');
  tenantIds.lab = await tenantIdOf('rede-lab');
  youtube = installYoutubeFetch();
  await sweep();
  restores.push(await withModuleEnabled('demo', 'store'));
  restores.push(await withModuleEnabled('demo', 'courses'));
  restores.push(await setVideosModule(tenantIds.demo, true));
  restores.push(await setVideosModule(tenantIds.lab, true));
});

beforeEach(() => {
  youtubeReadLimiter.reset();
  youtube.state.oembed.clear();
  youtube.state.shorts.clear();
  youtube.state.defaultOembed = 200;
  youtube.state.defaultShorts = 303;
  youtube.state.calls.length = 0;
});

afterAll(async () => {
  await sweep();
  for (const restore of restores.reverse()) await restore();
  youtube.restore();
  await adminSql.end();
});

describe('12.12-05 tracer: an admin imports a long video into the Section', () => {
  it('a Section import answers 201 and the row is a long video in the Section with its importer and an availability stamp', async () => {
    const id = vid('Import01');
    const res = await doImport(
      importBody(id, places({ section: true }), { description: '  Uma descrição  ' }),
    );
    expect(res.status, await res.clone().text()).toBe(201);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      videoId: id,
      kind: 'long',
      title: `${PREFIX}${id}`,
      description: 'Uma descrição',
      inSection: true,
      featured: false,
      links: { lesson: 0, live: 0, event: 0 },
    });
    const [row] = await adminSql<
      {
        kind: string;
        in_section: boolean;
        availability_checked_at: string | null;
        by_admin: boolean;
        unavailable_at: string | null;
      }[]
    >`
      select v.kind, v.in_section, v.availability_checked_at::text as availability_checked_at,
             v.unavailable_at::text as unavailable_at,
             exists (select 1 from public.memberships m
                      where m.user_id = v.created_by_user_id and m.tenant_id = v.tenant_id
                        and m.role = 'admin_tenant') as by_admin
        from public.youtube_videos v where v.video_id = ${id} and v.deleted_at is null`;
    expect(row?.kind).toBe('long');
    expect(row?.in_section).toBe(true);
    expect(row?.by_admin).toBe(true);
    expect(row?.availability_checked_at).not.toBeNull();
    expect(row?.unavailable_at).toBeNull();
  });

  it('oEmbed 404 and 401 refuse the import with the reason and write no row; 503 imports', async () => {
    const gone = vid('Import02');
    youtube.state.oembed.set(gone, 404);
    const notFound = await doImport(importBody(gone, places({ section: true })));
    expect(notFound.status).toBe(400);
    expect((await envelopeOf(notFound)).details).toEqual({ videos: 'not_found' });

    const locked = vid('Import03');
    youtube.state.oembed.set(locked, 401);
    const off = await doImport(importBody(locked, places({ section: true })));
    expect(off.status).toBe(400);
    expect((await envelopeOf(off)).details).toEqual({ videos: 'embedding_off' });
    expect(await videosOfFile()).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ video_id: gone })]),
    );
    expect((await videosOfFile()).map((row) => row.video_id)).not.toContain(locked);

    // `could_not_read` lets the import proceed and stamps nothing.
    const flaky = vid('Import04');
    youtube.state.oembed.set(flaky, 503);
    const ok = await doImport(importBody(flaky, places({ section: true })));
    expect(ok.status).toBe(201);
    const [row] = await adminSql<{ at: string | null; un: string | null }[]>`
      select availability_checked_at::text as at, unavailable_at::text as un
        from public.youtube_videos where video_id = ${flaky} and deleted_at is null`;
    expect(row?.at).toBeNull();
    expect(row?.un).toBeNull();
  });

  it('the same id twice answers already_imported and leaves one row', async () => {
    const id = vid('Import05');
    expect((await doImport(importBody(id, places({ section: true })))).status).toBe(201);
    const second = await doImport(importBody(id, places({ section: true })));
    expect(second.status).toBe(409);
    expect((await envelopeOf(second)).code).toBe('CONFLICT');
    expect(
      (await envelopeOf(await doImport(importBody(id, places({ section: true }))))).details,
    ).toEqual({ videos: 'already_imported' });
    expect((await videosOfFile()).filter((row) => row.video_id === id)).toHaveLength(1);
  });

  it('two simultaneous imports of one id end with one 201 and one 409', async () => {
    const id = vid('Import06');
    const body = importBody(id, places({ section: true }));
    const results = await Promise.all([doImport(body), doImport(body)]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect((await videosOfFile()).filter((row) => row.video_id === id)).toHaveLength(1);
  });

  it('refusals: no destination, a missing list, a 101-code-point title, extra keys', async () => {
    const id = vid('Import07');
    const none = await doImport(importBody(id, places()));
    expect(none.status).toBe(400);
    expect((await envelopeOf(none)).details).toEqual({ videos: 'no_destination' });

    // A list that is omitted is refused by the strict schema.
    const omitted = await doImport(importBody(id, { section: true, lessons: [], lives: [] }));
    expect(omitted.status).toBe(400);

    const long = await doImport(
      importBody(id, places({ section: true }), { title: '😀'.repeat(101) }),
    );
    expect(long.status).toBe(400);
    expect((await envelopeOf(long)).details).toEqual({ videos: 'too_long' });
    // 100 emoji are 100 code points and pass.
    const edge = vid('Import08');
    expect(
      (await doImport(importBody(edge, places({ section: true }), { title: '😀'.repeat(100) })))
        .status,
    ).toBe(201);

    for (const extra of [{ kind: 'long' }, { featured: true }, { inSection: true }]) {
      const res = await doImport(importBody(id, places({ section: true }), extra));
      expect(res.status, JSON.stringify(extra)).toBe(400);
    }
    const badId = await doImport(importBody('curto', places({ section: true })));
    expect(badId.status).toBe(400);
    expect((await videosOfFile()).map((row) => row.video_id)).not.toContain(id);
  });

  it('a failure after the library insert (an unknown lesson id) leaves no row at all', async () => {
    const id = vid('Import09');
    const res = await doImport(
      importBody(id, places({ section: true, lessons: [crypto.randomUUID()] })),
    );
    expect(res.status).toBe(400);
    expect((await envelopeOf(res)).details).toEqual({ videos: 'unknown_target' });
    expect((await videosOfFile()).map((row) => row.video_id)).not.toContain(id);
  });

  it('only an admin imports: a member is 403 with any body and nothing is written', async () => {
    const id = vid('Import10');
    expect((await doImport(importBody(id, places({ section: true })), tokens.member)).status).toBe(
      403,
    );
    expect((await doImport({}, tokens.member)).status).toBe(403);
    expect((await doImport(importBody(id, places({ section: true })), null)).status).toBe(401);
    expect((await videosOfFile()).map((row) => row.video_id)).not.toContain(id);
  });
});

describe('12.12-05 task 2: destinations, gated, hasVideo, the picker and featuring', () => {
  let kit: Awaited<ReturnType<typeof insertCourseKit>>;
  let paidLesson = '';
  let freeLesson = '';
  let plainLesson = '';
  let linkedLive = '';
  let freeLive = '';
  let paidEvent = '';
  let freeEvent = '';

  beforeAll(async () => {
    fixture = await buildLearnFixture({
      prefix: `${PREFIX}${Date.now()}`,
      adminToken: tokens.admin,
      host: 'demo',
      materials: false,
    });
    // The fixture's course is linked to a store product: its paid lesson is gated, its free one is not, and both
    // hold a hosted video. One more paid lesson of the same course holds no video at all.
    paidLesson = fixture.paidLessonId;
    freeLesson = fixture.freeLessonId;
    plainLesson = await insertLesson(
      tenantIds.demo,
      { courseId: fixture.courseId, moduleId: fixture.moduleId },
      `${PREFIX}aula sem video`,
    );
    // A course with no store link: nothing in it is gated.
    kit = await insertCourseKit(tenantIds.demo, `${PREFIX}curso solto`);
    linkedLive = await insertLive(tenantIds.demo, `${PREFIX}live paga`);
    freeLive = await insertLive(tenantIds.demo, `${PREFIX}live aberta`, 72);
    const product = await call('POST', '/v1/store/products', tokens.admin, {
      name: `${PREFIX}produto da live`,
      priceCents: 990,
      liveIds: [linkedLive],
    });
    expect(product.status, await product.clone().text()).toBe(201);
    paidEvent = await createEvent('evento pago');
    freeEvent = await createEvent('evento livre');
    const externalId = `${PREFIX}ev-${crypto.randomUUID()}`;
    await adminSql`
      insert into public.payment_products
             (tenant_id, provider, kind, external_product_id, checkout_url, event_id)
      values (${tenantIds.demo}::uuid, 'fake', 'event', ${externalId},
              'https://pay.example.test/checkout', ${paidEvent}::uuid)`;
    await adminSql`
      insert into platform.payment_product_routes (provider, external_product_id, tenant_id)
      values ('fake', ${externalId}, ${tenantIds.demo}::uuid) on conflict do nothing`;
  });

  const newVideo = (tag: string, over: Parameters<typeof insertLibraryVideo>[2] = {}) =>
    insertLibraryVideo(tenantIds.demo, vid(tag), { title: `${PREFIX}${tag}`, ...over });

  it('PUT writes the whole set and answers the labelled places with gated and hasVideo', async () => {
    const id = await newVideo('Dest0001', { inSection: false });
    const unlinkedLesson = await insertLesson(tenantIds.demo, kit, `${PREFIX}aula solta`);
    const res = await putDestinations(id, {
      section: true,
      lessons: [paidLesson, freeLesson, plainLesson, unlinkedLesson],
      lives: [linkedLive, freeLive],
      events: [paidEvent, freeEvent],
      featured: false,
    });
    expect(res.status, await res.clone().text()).toBe(200);
    const view = (await res.json()) as View;
    expect(view.section).toBe(true);
    expect(view.featured).toBe(false);
    const by = (kind: string, target: string) =>
      view.items.find((i) => i.kind === kind && i.id === target);

    // A paid lesson of a store-linked course is gated; the open lesson of the same course is not; a lesson of an
    // unlinked course is not.
    expect(by('lesson', paidLesson)?.gated).toBe(true);
    expect(by('lesson', plainLesson)?.gated).toBe(true);
    expect(by('lesson', freeLesson)?.gated).toBe(false);
    expect(by('lesson', unlinkedLesson)?.gated).toBe(false);
    // The label carries the course title; the fixtures' hosted videos make `hasVideo` true, the plain lesson has none.
    expect(by('lesson', paidLesson)?.context).toContain(PREFIX);
    expect(by('lesson', paidLesson)?.hasVideo).toBe(true);
    expect(by('lesson', freeLesson)?.hasVideo).toBe(true);
    expect(by('lesson', plainLesson)).not.toHaveProperty('hasVideo');
    // Lives and events.
    expect(by('live', linkedLive)?.gated).toBe(true);
    expect(by('live', freeLive)?.gated).toBe(false);
    expect(by('live', linkedLive)?.startsAt).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    expect(by('event', paidEvent)?.gated).toBe(true);
    expect(by('event', freeEvent)?.gated).toBe(false);
    expect(by('event', paidEvent)?.startsAt).toMatch(/Z$/);
    expect(view.items).toHaveLength(8);
    // Order: kind, then title, then id.
    const kinds = view.items.map((i) => i.kind);
    expect(kinds).toEqual(
      [...kinds].sort(
        (a, b) => ['lesson', 'live', 'event'].indexOf(a) - ['lesson', 'live', 'event'].indexOf(b),
      ),
    );
    for (const kind of ['lesson', 'live', 'event']) {
      const titles = view.items.filter((i) => i.kind === kind).map((i) => i.title);
      expect(titles).toEqual([...titles].sort());
    }
    // Two reads answer identically, and the GET is the same labelled shape.
    const again = await (await getDestinations(id)).json();
    expect(again).toEqual(view);
    expect((await videoRow(id))?.in_section).toBe(true);
  });

  it('repeated ids collapse to one link, and the wrong kind, a foreign id and an unknown id are one and the same 400', async () => {
    const id = await newVideo('Dest0002');
    const ok = await putDestinations(id, {
      ...places({ lessons: [plainLesson, plainLesson, plainLesson.toUpperCase()] }),
      featured: false,
    });
    expect(ok.status, await ok.clone().text()).toBe(200);
    expect(await linkRows(id)).toEqual([{ kind: 'lesson', target: plainLesson }]);

    const labKit = await insertCourseKit(tenantIds.lab, `${PREFIX}curso lab`);
    const labLesson = await insertLesson(tenantIds.lab, labKit, `${PREFIX}aula lab`);
    const wrongKinds = [
      { lives: [plainLesson] }, // a lesson id under lives
      { events: [linkedLive] }, // a live id under events
      { lessons: [labLesson] }, // another tenant's lesson
      { lessons: [crypto.randomUUID()] }, // an unknown id
      { events: [plainLesson] },
    ];
    const bodies: string[] = [];
    for (const wrong of wrongKinds) {
      const res = await putDestinations(id, {
        ...places({ section: true, ...wrong }),
        featured: false,
      });
      expect(res.status, JSON.stringify(wrong)).toBe(400);
      const text = await res.text();
      expect((JSON.parse(text) as { error: { details: unknown } }).error.details).toEqual({
        videos: 'unknown_target',
      });
      bodies.push(text.replace(/"requestId":"[^"]*"/, ''));
    }
    // The route is no oracle: the answers are byte-identical.
    expect(new Set(bodies).size).toBe(1);
    // Nothing changed.
    expect(await linkRows(id)).toEqual([{ kind: 'lesson', target: plainLesson }]);
    expect((await videoRow(id))?.in_section).toBe(false);
    await adminSql`delete from public.courses where id = ${labKit.courseId}::uuid`;
  });

  it('the empty set and a missing key are refused; the way to remove a video is DELETE', async () => {
    const id = await newVideo('Dest0003', { inSection: true });
    await putDestinations(id, { ...places({ section: true }), featured: false });
    const empty = await putDestinations(id, { ...places(), featured: false });
    expect(empty.status).toBe(400);
    expect((await envelopeOf(empty)).details).toEqual({ videos: 'no_destination' });
    const missing = await putDestinations(id, {
      section: true,
      lessons: [],
      lives: [],
      featured: false,
    });
    expect(missing.status).toBe(400);
    const noFeatured = await putDestinations(id, places({ section: true }));
    expect(noFeatured.status).toBe(400);
    expect((await videoRow(id))?.in_section).toBe(true);
  });

  it('the whole-set replace drops a link whose target was deleted and moves a target from another video', async () => {
    const a = await newVideo('Dest0004');
    const b = await newVideo('Dest0005');
    const gone = await insertLesson(tenantIds.demo, kit, `${PREFIX}aula que some`);
    const keep = await insertLesson(tenantIds.demo, kit, `${PREFIX}aula que fica`);
    const second = await insertLesson(tenantIds.demo, kit, `${PREFIX}aula segunda`);
    expect(
      (await putDestinations(a, { ...places({ lessons: [gone, keep, second] }), featured: false }))
        .status,
    ).toBe(200);
    // The target is removed meanwhile: the read leaves the orphan out, the next whole write drops it.
    await adminSql`update public.course_lessons set deleted_at = now() where id = ${gone}::uuid`;
    const view = (await (await getDestinations(a)).json()) as View;
    expect(view.items.map((i) => i.id).sort()).toEqual([keep, second].sort());
    expect(
      (await putDestinations(a, { ...places({ lessons: [keep, second] }), featured: false }))
        .status,
    ).toBe(200);
    expect((await linkRows(a)).map((r) => r.target).sort()).toEqual([keep, second].sort());

    // A removed target cannot be named again.
    const removed = await putDestinations(a, { ...places({ lessons: [gone] }), featured: false });
    expect(removed.status).toBe(400);

    // B takes `keep` from A: A keeps `second`.
    const moved = await putDestinations(b, { ...places({ lessons: [keep] }), featured: false });
    expect(moved.status).toBe(200);
    expect(await linkRows(b)).toEqual([{ kind: 'lesson', target: keep }]);
    expect(await linkRows(a)).toEqual([{ kind: 'lesson', target: second }]);
    // The destination that already holds another library video says so in the picker.
    const pick = await call(
      'GET',
      `/v1/videos/manage/targets?kind=lesson&q=${encodeURIComponent(`${PREFIX}aula que fica`)}`,
      tokens.admin,
    );
    expect(
      ((await pick.json()) as { items: Array<{ id: string; hasVideo?: true }> }).items,
    ).toEqual([expect.objectContaining({ id: keep, hasVideo: true })]);
  });

  it('featuring: one video at a time, only while in the Section, cleared when the Section goes off', async () => {
    const a = await newVideo('Feat0001', { inSection: true });
    const b = await newVideo('Feat0002', { inSection: true });
    const featuredNow = async () =>
      (
        await adminSql<{ id: string }[]>`
          select id::text as id from public.youtube_videos
           where tenant_id = ${tenantIds.demo}::uuid and featured and deleted_at is null`
      ).map((r) => r.id);
    // Clean slate for the tenant's featured row (the seed may hold none).
    await adminSql`update public.youtube_videos set featured = false where tenant_id = ${tenantIds.demo}::uuid and featured`;

    const featA = await putDestinations(a, { ...places({ section: true }), featured: true });
    expect(featA.status, await featA.clone().text()).toBe(200);
    expect(((await featA.json()) as View).featured).toBe(true);
    expect(await featuredNow()).toEqual([a]);
    expect(
      (await putDestinations(b, { ...places({ section: true }), featured: true })).status,
    ).toBe(200);
    expect(await featuredNow()).toEqual([b]);

    // Featured while not in the Section is refused and changes nothing.
    const refused = await putDestinations(a, {
      ...places({ lessons: [plainLesson] }),
      featured: true,
    });
    expect(refused.status).toBe(400);
    expect((await envelopeOf(refused)).details).toEqual({ videos: 'featured_needs_section' });
    expect(await featuredNow()).toEqual([b]);

    // Turning the Section off on B clears featured in the same write.
    const off = await putDestinations(b, {
      ...places({ lessons: [plainLesson] }),
      featured: false,
    });
    expect(off.status).toBe(200);
    expect(await featuredNow()).toEqual([]);
    expect((await videoRow(b))?.in_section).toBe(false);

    // Simultaneous feature calls (eight videos at once) end with exactly one featured row, every one answering 200:
    // the tenant advisory lock serialises them and no 23505 reaches a caller.
    const crowd = await Promise.all(
      ['Feat0003', 'Feat0004', 'Feat0005', 'Feat0006', 'Feat0007', 'Feat0008'].map((tag) =>
        newVideo(tag, { inSection: true }),
      ),
    );
    const results = await Promise.all(
      [a, b, ...crowd].map((target) =>
        putDestinations(target, { ...places({ section: true }), featured: true }),
      ),
    );
    expect(results.map((res) => res.status)).toEqual(results.map(() => 200));
    expect(await featuredNow()).toHaveLength(1);
  });

  it('a Short is refused short_uses_post and is never featured; an unknown or removed id is the bare 404', async () => {
    const short = await newVideo('Shrt0001', { kind: 'short' });
    const res = await putDestinations(short, { ...places({ section: true }), featured: false });
    expect(res.status).toBe(409);
    expect((await envelopeOf(res)).details).toEqual({ videos: 'short_uses_post' });
    expect((await videoRow(short))?.in_section).toBe(false);

    const removed = await newVideo('Rmvd0001', { deleted: true });
    for (const missing of [removed, crypto.randomUUID()]) {
      for (const result of [
        await putDestinations(missing, { ...places({ section: true }), featured: false }),
        await getDestinations(missing),
      ]) {
        expect(result.status).toBe(404);
        expect(Object.hasOwn(await envelopeOf(result), 'details')).toBe(false);
      }
    }
  });

  it('the picker lists only the tenant’s live targets, filters by q, caps at 30 and never lists another tenant’s target', async () => {
    const labKit = await insertCourseKit(tenantIds.lab, `${PREFIX}curso lab 2`);
    const labLesson = await insertLesson(tenantIds.lab, labKit, `${PREFIX}pick aula lab`);
    const wanted = await insertLesson(tenantIds.demo, kit, `${PREFIX}pick Aula Alvo`);
    const removed = await insertLesson(tenantIds.demo, kit, `${PREFIX}pick aula removida`, {
      deleted: true,
    });
    const pick = async (query: string) =>
      (await (await call('GET', `/v1/videos/manage/targets?${query}`, tokens.admin)).json()) as {
        items: Array<{ id: string; title: string; gated: boolean }>;
      };

    const hit = await pick(`kind=lesson&q=${encodeURIComponent('PICK aula')}`);
    const ids = hit.items.map((i) => i.id);
    expect(ids).toContain(wanted);
    expect(ids).not.toContain(labLesson);
    expect(ids).not.toContain(removed);
    // A substring, not only a prefix, and case-insensitive.
    expect(
      (await pick(`kind=lesson&q=${encodeURIComponent('alvo')}`)).items.map((i) => i.id),
    ).toEqual([wanted]);

    // The cap: 35 lessons, a limit of 100 answers 30.
    await adminSql`
      insert into public.course_lessons (tenant_id, course_id, module_id, title, position)
      select ${tenantIds.demo}::uuid, ${kit.courseId}::uuid, ${kit.moduleId}::uuid,
             ${`${PREFIX}massa `} || g, 1
        from generate_series(1, 35) g`;
    const big = await pick(`kind=lesson&q=${encodeURIComponent(`${PREFIX}massa`)}&limit=100`);
    expect(big.items).toHaveLength(30);
    expect(
      (await pick(`kind=lesson&q=${encodeURIComponent(`${PREFIX}massa`)}&limit=5`)).items,
    ).toHaveLength(5);
    // The three kinds answer their own tables; a lesson id never appears under `live`.
    const lives = await pick(`kind=live&q=${encodeURIComponent(PREFIX)}`);
    expect(lives.items.map((i) => i.id).sort()).toEqual([linkedLive, freeLive].sort());
    expect(lives.items.find((i) => i.id === linkedLive)?.gated).toBe(true);
    const events = await pick(`kind=event&q=${encodeURIComponent(PREFIX)}`);
    expect(events.items.map((i) => i.id).sort()).toEqual([paidEvent, freeEvent].sort());
    // A missing or unknown kind and an unknown key are refused.
    expect((await call('GET', '/v1/videos/manage/targets', tokens.admin)).status).toBe(400);
    expect((await call('GET', '/v1/videos/manage/targets?kind=course', tokens.admin)).status).toBe(
      400,
    );
    expect(
      (await call('GET', '/v1/videos/manage/targets?kind=lesson&x=1', tokens.admin)).status,
    ).toBe(400);
    await adminSql`delete from public.courses where id = ${labKit.courseId}::uuid`;
  });

  it('the staff routes added here answer the lab admin only on the lab host and never reach YouTube', async () => {
    const labVideo = await insertLibraryVideo(tenantIds.lab, vid('LabDest01'), {
      title: `${PREFIX}lab`,
    });
    const own = await videosCall(
      'GET',
      `/v1/videos/manage/${labVideo}/destinations`,
      tokens.labAdmin,
      undefined,
      HOSTS.lab,
    );
    expect(own.status).toBe(200);
    // The demo admin on the demo host does not see the lab video.
    expect((await getDestinations(labVideo)).status).toBe(404);
    expect(youtube.state.calls).toHaveLength(0);
  });
});
