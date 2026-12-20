import { expect, type Locator, type Page, test } from '@playwright/test';
import postgres from 'postgres';
import homeMessages from '../messages/pt-BR/videos.home.json' with { type: 'json' };
import memberMessages from '../messages/pt-BR/videos.member.json' with { type: 'json' };
import playerMessages from '../messages/pt-BR/videos.player.json' with { type: 'json' };
import {
  type CoursesTenant,
  closeCoursesAdmin,
  createCoursesTenant,
  deleteCoursesTenant,
  setModuleEnabled,
} from './courses-admin';
import { isRemote, login, SEED_PASSWORD } from './fixtures';

/**
 * Phase 12.12 - the member's journeys through the YouTube videos, end to end (plan 12.12-16; VID-39; D-994, D-995,
 * D-998, D-1001). **WRITTEN, COMPILED AND LISTED, NEVER RUN BY AN AGENT**: Playwright's browser install needs the
 * owner's word (the local Chromium is 1223, Playwright 1.63 wants 1243) and a phone cannot reach `*.localhost`, so
 * the first real run is the owner's. YouTube is stubbed here with `page.route`, so no run needs the internet.
 *
 * `/videos` lists the Section videos newest first with the unavailable one dimmed and pilled and a destination-only
 * video absent; `/videos/{id}` plays the frame (the stubbed embed), shows the title and the expandable
 * description; the page of a flagged video shows the unavailable sentence with no frame; a Short in the feed shows
 * the 4:5 facade with its pill and loads the frame only after the tap, leaving one frame when a second is tapped; a
 * member of one tenant cannot open the video of another by its id (the bare not-found); and with the `videos`
 * module off `/videos` is not-found, the Inicio pill is absent and a published Short keeps showing as a post. The
 * import by link is NOT here: it makes the local API read YouTube over the network, so it is a row of the ledger
 * (12.12-MANUAL-PROOFS.md). Every sentence it asserts is read from the pt-BR catalogs: there is no pt-BR literal
 * and no non-ASCII character in this file. A page that does not exist is recognised by the framework's own "404".
 *
 * **What it writes, and its recovery (T-12.12-93).** Two throwaway tenants `e2e-vm-<project>` (the one under test:
 * an administrator, a member, modules feed and videos) and `e2e-vm2-<project>` (the other tenant), a few rows of
 * `public.youtube_videos` for them with fictitious titles that carry a per-run stamp, and the Shorts posts of the
 * second journey. Nothing of `rede-demo` or `rede-lab` is touched. `afterAll` deletes the posts, then both tenants
 * (the library rows go with the tenant: their tenant key cascades). If a run crashes before `afterAll`, the
 * recovery is, on the LOCAL stack only (never a hosted project): delete the tenants `e2e-vm-<project>` and
 * `e2e-vm2-<project>` (the next run does it first: `createCoursesTenant` is idempotent).
 *
 * `serviceWorkers: 'block'` (the 03-05 lesson).
 */

test.skip(isRemote, 'local stack only (the rows are written through the admin connection)');
test.use({ serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial', timeout: 120_000 });

/** The catalogs are the source of copy - never a literal in a spec. */
const V = memberMessages.videos.member;
const P = playerMessages.videos.player;
const H = homeMessages.videos.home;

const RUN = Date.now().toString(36);
const OK_TITLE = `Teste videos ${RUN} aberto`;
const FLAGGED_TITLE = `Teste videos ${RUN} indisponivel`;
const DEST_ONLY_TITLE = `Teste videos ${RUN} so numa aula`;
const OK_VIDEO_ID = 'e2evidm0001';
const FLAGGED_VIDEO_ID = 'e2evidm0002';
const DEST_ONLY_VIDEO_ID = 'e2evidm0003';
const OTHER_TENANT_VIDEO_ID = 'e2evidmb001';
const SHORT_NEW_ID = 'e2evidms001';
const SHORT_OLD_ID = 'e2evidms002';
const SHORT_NEW_CAPTION = `Short ${RUN} novo`;
const SHORT_OLD_CAPTION = `Short ${RUN} antigo`;
const FRAME_HOST = 'youtube-nocookie.com';
/** Long enough to overflow four lines on a phone, so the expand control exists. */
const LONG_DESCRIPTION = Array.from(
  { length: 40 },
  (_, i) => `Frase ${i + 1} da descricao de teste ${RUN}.`,
).join(' ');

let client: ReturnType<typeof postgres> | null = null;
function sql() {
  client ??= postgres(
    process.env.PLAYWRIGHT_DB_URL ?? 'postgres://postgres:postgres@127.0.0.1:54322/postgres',
    { prepare: false, max: 2 },
  );
  return client;
}

let tenant: CoursesTenant;
let otherTenant: CoursesTenant;
let okRowId = '';
let flaggedRowId = '';
let otherTenantRowId = '';

type VideoFixture = {
  videoId: string;
  title: string;
  description?: string;
  inSection: boolean;
  flagged?: boolean;
  /** Back-dates created_at so the newest-first order is deterministic. */
  minutesAgo: number;
};

/** Inserts one long library video as the tenant's first administrator. Returns the row id. */
async function insertVideo(tenantId: string, v: VideoFixture): Promise<string> {
  const stamp = new Date(Date.now() - v.minutesAgo * 60_000).toISOString();
  const rows = await sql()`
    insert into public.youtube_videos
      (tenant_id, video_id, kind, title, description, in_section, featured, unavailable_at,
       created_by_user_id, created_at, updated_at)
    select ${tenantId}::uuid, ${v.videoId}, 'long', ${v.title}, ${v.description ?? ''},
           ${v.inSection}, false, ${v.flagged ? stamp : null}::timestamptz, m.user_id,
           ${stamp}::timestamptz, ${stamp}::timestamptz
      from public.memberships m
     where m.tenant_id = ${tenantId}::uuid and m.role = 'admin_tenant' and m.deleted_at is null
     order by m.joined_at
     fetch first 1 rows only
    returning id::text as id`;
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new Error(`could not insert the library video ${v.videoId}`);
  return id;
}

/** Publishes one Short of the tenant: its library row (kind short) and the post that points at it. */
async function insertShortPost(
  tenantId: string,
  videoId: string,
  caption: string,
  minutesAgo: number,
): Promise<void> {
  const stamp = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const rows = await sql()`
    insert into public.youtube_videos
      (tenant_id, video_id, kind, title, created_by_user_id, created_at, updated_at)
    select ${tenantId}::uuid, ${videoId}, 'short', '', m.user_id, ${stamp}::timestamptz,
           ${stamp}::timestamptz
      from public.memberships m
     where m.tenant_id = ${tenantId}::uuid and m.role = 'admin_tenant' and m.deleted_at is null
     order by m.joined_at
     fetch first 1 rows only
    returning id::text as id, created_by_user_id::text as author_id`;
  const row = rows[0];
  if (!row) throw new Error(`could not insert the Short ${videoId}`);
  await sql()`
    insert into public.feed_posts
      (tenant_id, author_user_id, caption, media_kind, youtube_video_id, created_at)
    values (${tenantId}::uuid, ${row.author_id as string}::uuid, ${caption}, 'youtube',
            ${row.id as string}::uuid, ${stamp}::timestamptz)`;
}

/** The framework's own not-found answer: the "404" mark of its default page, and none of `absent`. */
async function expectNotFound(page: Page, absent: Locator[]): Promise<void> {
  await expect(page.getByText('404', { exact: true })).toBeVisible();
  for (const locator of absent) await expect(locator).toHaveCount(0);
}

/** Answers every YouTube host with a blank page and records the frame requests. */
async function stubYouTube(page: Page): Promise<{ frames: string[] }> {
  const seen = { frames: [] as string[] };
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
  return seen;
}

test.describe('12.12 the member sees the YouTube videos', () => {
  test.beforeAll(async ({ browser: _browser }, testInfo) => {
    tenant = await createCoursesTenant(`e2e-vm-${testInfo.project.name}`, SEED_PASSWORD, [
      'feed',
      'videos',
    ]);
    okRowId = await insertVideo(tenant.tenantId, {
      videoId: OK_VIDEO_ID,
      title: OK_TITLE,
      description: LONG_DESCRIPTION,
      inSection: true,
      minutesAgo: 30,
    });
    flaggedRowId = await insertVideo(tenant.tenantId, {
      videoId: FLAGGED_VIDEO_ID,
      title: FLAGGED_TITLE,
      inSection: true,
      flagged: true,
      minutesAgo: 10,
    });
    await insertVideo(tenant.tenantId, {
      videoId: DEST_ONLY_VIDEO_ID,
      title: DEST_ONLY_TITLE,
      inSection: false,
      minutesAgo: 5,
    });
    await insertShortPost(tenant.tenantId, SHORT_OLD_ID, SHORT_OLD_CAPTION, 20);
    await insertShortPost(tenant.tenantId, SHORT_NEW_ID, SHORT_NEW_CAPTION, 2);

    // The other tenant, with one video in its own Section.
    otherTenant = await createCoursesTenant(`e2e-vm2-${testInfo.project.name}`, SEED_PASSWORD, [
      'videos',
    ]);
    otherTenantRowId = await insertVideo(otherTenant.tenantId, {
      videoId: OTHER_TENANT_VIDEO_ID,
      title: `Teste videos ${RUN} de outra comunidade`,
      inSection: true,
      minutesAgo: 15,
    });
  });

  test.afterAll(async () => {
    if (tenant) {
      await sql()`delete from public.feed_posts where tenant_id = ${tenant.tenantId}::uuid`;
      await deleteCoursesTenant(tenant.slug);
    }
    if (otherTenant) await deleteCoursesTenant(otherTenant.slug);
    await client?.end();
    client = null;
    await closeCoursesAdmin();
  });

  test('the list shows the Section videos newest first, the unavailable one dimmed and pilled, no destination-only video', async ({
    page,
  }) => {
    await stubYouTube(page);
    await login(page, tenant.memberEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/videos`);

    const grid = page.getByTestId('videos-grid');
    await expect(grid).toBeVisible();
    const cards = grid.locator('[data-video-card]');
    await expect(cards).toHaveCount(2);
    // Newest first: the flagged one was made later than the open one.
    await expect(cards.nth(0)).toHaveAttribute('data-video-card', flaggedRowId);
    await expect(cards.nth(1)).toHaveAttribute('data-video-card', okRowId);

    // The unavailable card keeps its link, is dimmed and carries the pill; its name says so.
    const flagged = grid.getByRole('link', {
      name: V.card.nameUnavailable.replace('{title}', FLAGGED_TITLE),
    });
    await expect(flagged).toBeVisible();
    await expect(flagged.getByText(P.pill.unavailable)).toBeVisible();
    await expect(flagged.locator('[data-video-thumb]')).toHaveClass(/opacity-60/);

    // The open card has the play circle and no pill.
    const open = grid.getByRole('link', { name: OK_TITLE, exact: true });
    await expect(open.locator('[data-video-play]')).toHaveCount(1);
    await expect(open.getByText(P.pill.unavailable)).toHaveCount(0);

    // A video that is only a destination (not in the Section) is not listed.
    await expect(page.getByText(DEST_ONLY_TITLE)).toHaveCount(0);
  });

  test('the page of a video plays the stubbed frame, shows the title and expands the description', async ({
    page,
  }) => {
    const seen = await stubYouTube(page);
    await login(page, tenant.memberEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/videos`);
    await page.getByRole('link', { name: OK_TITLE, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/videos/${okRowId}$`));

    await expect(page.getByRole('heading', { level: 1, name: OK_TITLE })).toBeVisible();
    const frame = page.locator('iframe');
    await expect(frame).toHaveCount(1);
    await expect(frame).toHaveAttribute('src', new RegExp(`${FRAME_HOST}/embed/${OK_VIDEO_ID}`));
    expect(seen.frames.length).toBeGreaterThan(0);

    // The description clamps at four lines and expands on the control, and folds back.
    const more = page.getByRole('button', { name: V.page.more });
    await expect(more).toBeVisible();
    await more.click();
    await expect(page.getByRole('button', { name: V.page.less })).toBeVisible();
    await page.getByRole('button', { name: V.page.less }).click();
    await expect(page.getByRole('button', { name: V.page.more })).toBeVisible();
  });

  test('the page of an unavailable video says so and mounts no frame', async ({ page }) => {
    const seen = await stubYouTube(page);
    await login(page, tenant.memberEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/videos/${flaggedRowId}`);

    await expect(page.getByRole('heading', { level: 1, name: FLAGGED_TITLE })).toBeVisible();
    await expect(page.getByText(P.unavailable.title)).toBeVisible();
    await expect(page.getByText(P.unavailable.body)).toBeVisible();
    // A flagged video never asks YouTube for a frame.
    await expect(page.locator('iframe')).toHaveCount(0);
    expect(seen.frames).toEqual([]);
  });

  test('a Short in the feed shows the 4:5 facade with its pill, loads the frame only after the tap and keeps one frame', async ({
    page,
  }) => {
    const seen = await stubYouTube(page);
    await login(page, tenant.memberEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/inicio`);

    const newest = page.getByRole('button', {
      name: P.facade.play.replace('{title}', SHORT_NEW_CAPTION),
    });
    const oldest = page.getByRole('button', {
      name: P.facade.play.replace('{title}', SHORT_OLD_CAPTION),
    });
    await expect(newest).toBeVisible();
    await expect(oldest).toBeVisible();
    // The pill and the 4:5 box; nothing was asked of YouTube yet.
    await expect(newest.getByText(P.badge.short)).toBeVisible();
    const box = await newest.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.height / box.width).toBeCloseTo(1.25, 1);
    await expect(page.locator('iframe')).toHaveCount(0);
    expect(seen.frames).toEqual([]);

    // The tap loads the frame (stubbed) of that Short only.
    await newest.click();
    await expect(page.locator('iframe')).toHaveCount(1);
    await expect(page.locator('iframe')).toHaveAttribute(
      'src',
      new RegExp(`${FRAME_HOST}/embed/${SHORT_NEW_ID}`),
    );

    // Tapping another Short leaves exactly one frame in the document: the one just tapped.
    await oldest.click();
    await expect(page.locator('iframe')).toHaveCount(1);
    await expect(page.locator('iframe')).toHaveAttribute(
      'src',
      new RegExp(`${FRAME_HOST}/embed/${SHORT_OLD_ID}`),
    );
  });

  test('a member cannot open the video of another community by its id: the bare not-found', async ({
    page,
  }) => {
    await stubYouTube(page);
    await login(page, tenant.memberEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/videos/${otherTenantRowId}`);
    await expectNotFound(page, [
      page.locator('iframe'),
      page.getByText(`Teste videos ${RUN} de outra comunidade`),
    ]);
    // A video of this tenant that is only a destination is no video page either (D-994).
    const rows = await sql()`
      select id::text as id from public.youtube_videos
       where tenant_id = ${tenant.tenantId}::uuid and video_id = ${DEST_ONLY_VIDEO_ID}`;
    const destOnlyId = rows[0]?.id as string | undefined;
    expect(destOnlyId).toBeTruthy();
    await page.goto(`${tenant.origin}/videos/${destOnlyId}`);
    await expectNotFound(page, [page.locator('iframe'), page.getByText(DEST_ONLY_TITLE)]);
  });

  test('with the module off /videos is not-found, the Inicio pill is gone and a published Short still shows as a post', async ({
    page,
  }) => {
    await stubYouTube(page);
    await login(page, tenant.memberEmail, SEED_PASSWORD, tenant.origin);
    try {
      await setModuleEnabled(tenant.slug, 'videos', false);
      // The API reads the module flag through a short cache: the screen follows within a minute.
      await expect(async () => {
        await page.goto(`${tenant.origin}/videos`);
        await expect(page.getByText('404', { exact: true })).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 90_000, intervals: [3_000] });
      await expect(page.getByTestId('videos-grid')).toHaveCount(0);

      await page.goto(`${tenant.origin}/inicio`);
      await expect(page.getByRole('link', { name: H.filters.videos, exact: true })).toHaveCount(0);
      // The Short is a post of the feed: it keeps showing, as a post, after the module is turned off.
      await expect(
        page.getByRole('button', { name: P.facade.play.replace('{title}', SHORT_NEW_CAPTION) }),
      ).toBeVisible();
    } finally {
      await setModuleEnabled(tenant.slug, 'videos', true);
    }
  });
});
