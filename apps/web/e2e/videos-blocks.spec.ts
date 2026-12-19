import { expect, type Page, test } from '@playwright/test';
import postgres from 'postgres';
import coursesMemberMessages from '../messages/pt-BR/courses.member.json' with { type: 'json' };
import blocksMessages from '../messages/pt-BR/videos.blocks.json' with { type: 'json' };
import playerMessages from '../messages/pt-BR/videos.player.json' with { type: 'json' };
import {
  type CoursesTenant,
  closeCoursesAdmin,
  courseModules,
  createCourse,
  createCoursesTenant,
  createLesson,
  createLive,
  deleteCoursesTenant,
  setCourseStatus,
} from './courses-admin';
import { closeCoursesMember } from './courses-member';
import { closeEventsAdmin, insertEvent } from './events-admin';
import { isRemote, login, SEED_PASSWORD } from './fixtures';

/**
 * Phase 12.12 - the YouTube video on a lesson, an ended live and an event, and the read-only line on the three
 * admin forms, end to end (plan 12.12-13; VID-22, VID-23, VID-24; D-991, D-993, D-994, D-1000; A-UI-9, A-UI-12).
 * **WRITTEN, COMPILED AND LISTED, NEVER RUN BY AN AGENT**: Playwright's browser install needs the owner's word
 * (the local Chromium is 1223, Playwright 1.63 wants 1243) and YouTube is stubbed here, so the first real run is
 * the owner's, and the real YouTube iframe in the three places is a ledger row of plan 12.12-16.
 *
 * It drives a member on a throwaway tenant: an open lesson linked to a library video shows its frame in the
 * lesson's own stage, writes no progress and still concludes through "Marcar como concluida"; a lesson linked to a
 * flagged video shows the unavailable sentence and the same button still works; an ended live linked to a video
 * (no replay lesson) swaps its cover for the frame on the tap; an event shows the video section, the facade and,
 * after the tap, the frame. The administrator sees the read-only line, with the manage link, on the lesson form.
 * Every sentence it asserts is read from the pt-BR catalogs: there is no pt-BR literal and no non-ASCII
 * character in this file.
 *
 * **What it writes, and its recovery (T-12.12-84).** A tenant `e2e-vb-<project>` (modules courses, events, videos)
 * with an administrator and a member, one published course with two lessons, one ended live, one event, two
 * rows of `public.youtube_videos` (fictitious titles carrying a per-run stamp, video ids `e2eblock001` and
 * `e2eblock002`, the second flagged unavailable) and their `youtube_video_links`. `afterAll` deletes the tenant,
 * and the library rows and links go with it (their tenant key cascades). If a run crashes before `afterAll`, the
 * recovery is, on the LOCAL stack only (never a hosted project): delete the tenant `e2e-vb-<project>` (the next
 * run does it first: `createCoursesTenant` is idempotent).
 *
 * YouTube is stubbed with `page.route` (the frame, its API script and the covers answer a blank page), so no
 * request leaves the machine. `serviceWorkers: 'block'` (the 03-05 lesson).
 */

test.skip(isRemote, 'local stack only (the rows are written through the admin connection)');
test.use({ serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial', timeout: 120_000 });

/** The catalogs are the source of copy - never a literal in a spec. */
const B = blocksMessages.videos.blocks;
const P = playerMessages.videos.player;
const M = coursesMemberMessages.courses.member;

const RUN = Date.now().toString(36);
const OK_TITLE = `Teste bloco ${RUN} a`;
const FLAGGED_TITLE = `Teste bloco ${RUN} b`;
const OK_VIDEO_ID = 'e2eblock001';
const FLAGGED_VIDEO_ID = 'e2eblock002';
const FRAME_HOST = 'youtube-nocookie.com';

let client: ReturnType<typeof postgres> | null = null;
function sql() {
  client ??= postgres(
    process.env.PLAYWRIGHT_DB_URL ?? 'postgres://postgres:postgres@127.0.0.1:54322/postgres',
    { prepare: false, max: 1 },
  );
  return client;
}

let tenant: CoursesTenant;
let courseId = '';
let okLessonId = '';
let flaggedLessonId = '';
let liveId = '';
let eventId = '';
let okVideoRowId = '';

/** Inserts one library video as the tenant's first administrator; a flagged one carries `unavailable_at`. */
async function insertVideo(
  tenantId: string,
  videoId: string,
  title: string,
  flagged: boolean,
): Promise<string> {
  const rows = await sql()`
    insert into public.youtube_videos
      (tenant_id, video_id, kind, title, description, in_section, featured, unavailable_at,
       created_by_user_id)
    select ${tenantId}::uuid, ${videoId}, 'long', ${title}, ${RUN}, false, false,
           ${flagged ? sql()`now()` : null}, m.user_id
      from public.memberships m
     where m.tenant_id = ${tenantId}::uuid and m.role = 'admin_tenant' and m.deleted_at is null
     order by m.joined_at
     fetch first 1 rows only
    returning id::text as id`;
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new Error(`could not insert the library video ${videoId}`);
  return id;
}

async function linkVideo(
  tenantId: string,
  videoUuid: string,
  kind: 'lesson' | 'live' | 'event',
  targetId: string,
): Promise<void> {
  await sql()`
    insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
    values (${tenantId}::uuid, ${videoUuid}::uuid, ${kind}, ${targetId}::uuid)`;
}

/** Answers every YouTube host with a blank page, and records the frame requests and any progress write. */
async function stubYouTube(page: Page): Promise<{ frames: string[]; progress: string[] }> {
  const seen = { frames: [] as string[], progress: [] as string[] };
  await page.route(/youtube-nocookie\.com|youtube\.com|ytimg\.com/, (route) => {
    const url = route.request().url();
    if (url.includes(FRAME_HOST)) seen.frames.push(url);
    if (url.endsWith('iframe_api')) {
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
    }
    if (url.includes('ytimg.com')) {
      return route.fulfill({ status: 404, contentType: 'text/plain', body: '' });
    }
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' });
  });
  page.on('request', (request) => {
    if (/\/progress/.test(request.url())) seen.progress.push(request.url());
  });
  return seen;
}

test.describe('12.12 the YouTube video on a lesson, a live and an event', () => {
  test.beforeAll(async ({ browser: _browser }, testInfo) => {
    tenant = await createCoursesTenant(`e2e-vb-${testInfo.project.name}`, SEED_PASSWORD, [
      'events',
      'videos',
    ]);
    courseId = await createCourse({
      tenantSlug: tenant.slug,
      title: `Curso ${RUN}`,
      status: 'draft',
      modules: 1,
      lessonsPerModule: 0,
    });
    const [module] = await courseModules(courseId);
    if (!module) throw new Error('no module on the e2e course');
    const first = await createLesson({
      tenantSlug: tenant.slug,
      courseId,
      moduleId: module.id,
      title: `Aula ${RUN} a`,
    });
    const second = await createLesson({
      tenantSlug: tenant.slug,
      courseId,
      moduleId: module.id,
      title: `Aula ${RUN} b`,
    });
    okLessonId = first.id;
    flaggedLessonId = second.id;
    await setCourseStatus(courseId, 'published');

    liveId = await createLive({
      tenantSlug: tenant.slug,
      title: `Live ${RUN}`,
      startsAt: new Date(Date.now() - 5 * 60 * 60_000).toISOString(),
      durationMin: 60,
    });
    eventId = await insertEvent(tenant.tenantId, {
      title: `Evento ${RUN}`,
      startsInMinutes: 120,
      endsInMinutes: 180,
    });

    okVideoRowId = await insertVideo(tenant.tenantId, OK_VIDEO_ID, OK_TITLE, false);
    const flaggedRowId = await insertVideo(tenant.tenantId, FLAGGED_VIDEO_ID, FLAGGED_TITLE, true);
    await linkVideo(tenant.tenantId, okVideoRowId, 'lesson', okLessonId);
    await linkVideo(tenant.tenantId, flaggedRowId, 'lesson', flaggedLessonId);
    // The live and the event show the open video twice over: one library row may serve several targets.
    const liveVideo = await insertVideo(tenant.tenantId, 'e2eblock003', `${OK_TITLE} live`, false);
    const eventVideo = await insertVideo(
      tenant.tenantId,
      'e2eblock004',
      `${OK_TITLE} evento`,
      false,
    );
    await linkVideo(tenant.tenantId, liveVideo, 'live', liveId);
    await linkVideo(tenant.tenantId, eventVideo, 'event', eventId);
  });

  test.afterAll(async () => {
    if (tenant) await deleteCoursesTenant(tenant.slug);
    await client?.end();
    client = null;
    await closeCoursesMember();
    await closeCoursesAdmin();
    await closeEventsAdmin();
  });

  test('an open lesson plays its YouTube video in the stage, writes no progress and still concludes', async ({
    page,
  }) => {
    const seen = await stubYouTube(page);
    await login(page, tenant.memberEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/cursos/${courseId}/aulas/${okLessonId}`);

    const stage = page.getByTestId('member-lesson-stage');
    await expect(stage).toHaveAttribute('data-source', 'youtube');
    const frame = stage.locator('iframe');
    await expect(frame).toHaveCount(1);
    await expect(frame).toHaveAttribute('src', new RegExp(`${FRAME_HOST}/embed/${OK_VIDEO_ID}`));
    await expect(frame).toHaveAttribute('title', OK_TITLE);

    // Nothing is written on the player's behalf: no position, no beacon (D-993).
    expect(seen.progress).toEqual([]);

    // The lesson rule is unchanged: the member concludes it by hand.
    const complete = page.getByRole('button', { name: M.player.complete });
    await expect(complete).toBeVisible();
    await complete.click();
    await expect(page.getByRole('button', { name: M.player.complete })).toHaveCount(0);
    expect(seen.progress).toEqual([]);
  });

  test('a lesson whose video is flagged shows the unavailable sentence, and the button still works', async ({
    page,
  }) => {
    const seen = await stubYouTube(page);
    await login(page, tenant.memberEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/cursos/${courseId}/aulas/${flaggedLessonId}`);

    const stage = page.getByTestId('member-lesson-stage');
    await expect(stage.getByText(P.unavailable.title)).toBeVisible();
    await expect(stage.getByText(P.unavailable.body)).toBeVisible();
    // A flagged video never asks YouTube for a frame.
    await expect(stage.locator('iframe')).toHaveCount(0);
    expect(seen.frames).toEqual([]);

    const complete = page.getByRole('button', { name: M.player.complete });
    await expect(complete).toBeVisible();
    await complete.click();
    await expect(page.getByRole('button', { name: M.player.complete })).toHaveCount(0);
  });

  test('an ended live with a YouTube video swaps its cover for the frame on the tap', async ({
    page,
  }) => {
    const seen = await stubYouTube(page);
    await login(page, tenant.memberEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/cursos/lives/${liveId}`);

    const watch = page.getByRole('button', { name: M.live.watchReplay });
    await expect(watch).toBeVisible();
    // Before the tap: the cover only, no frame requested.
    expect(seen.frames).toEqual([]);
    await watch.click();

    const player = page.getByTestId('live-replay-player');
    await expect(player).toHaveAttribute('data-source', 'youtube');
    const frame = player.locator('iframe');
    await expect(frame).toHaveCount(1);
    await expect(frame).toHaveAttribute('src', /autoplay=1/);
    await expect(frame).toHaveAttribute('src', new RegExp(`${FRAME_HOST}/embed/e2eblock003`));
  });

  test('an event shows its video section, the facade, and the frame after the tap', async ({
    page,
  }) => {
    const seen = await stubYouTube(page);
    await login(page, tenant.memberEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/eventos/${eventId}`);

    const section = page.getByTestId('event-video');
    await expect(section.getByRole('heading', { name: B.event.title })).toBeVisible();
    // The facade asks YouTube for nothing until the tap.
    expect(seen.frames).toEqual([]);
    await section
      .getByRole('button', { name: P.facade.play.replace('{title}', `${OK_TITLE} evento`) })
      .click();
    await expect(section.locator('iframe')).toHaveCount(1);
    await expect(section.locator('iframe')).toHaveAttribute(
      'src',
      new RegExp(`${FRAME_HOST}/embed/e2eblock004`),
    );
  });

  test('the administrator sees the read-only YouTube line and the manage link on the lesson form', async ({
    page,
  }) => {
    await stubYouTube(page);
    await login(page, tenant.adminEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/cursos/${courseId}/aulas/${okLessonId}`);

    const linked = page.locator('[data-youtube-linked]');
    await expect(linked).toBeVisible();
    await expect(linked.getByText(OK_TITLE)).toBeVisible();
    await expect(linked.getByText(B.linked.helper)).toBeVisible();
    const manage = linked.getByRole('link', { name: B.linked.manage });
    await expect(manage).toHaveAttribute('href', `/videos/gerenciar/${okVideoRowId}`);
  });
});
