import { expect, type Page, test } from '@playwright/test';
import postgres from 'postgres';
import memberMessages from '../messages/pt-BR/videos.member.json' with { type: 'json' };
import playerMessages from '../messages/pt-BR/videos.player.json' with { type: 'json' };
import {
  type CoursesTenant,
  closeCoursesAdmin,
  createCoursesTenant,
  deleteCoursesTenant,
} from './courses-admin';
import { isRemote, login, SEED_PASSWORD } from './fixtures';

/**
 * Phase 12.12 - the member's journeys through the YouTube videos, end to end (plan 12.12-16; VID-39; D-994, D-995,
 * D-998, D-1001). **WRITTEN, COMPILED AND LISTED, NEVER RUN BY AN AGENT**: Playwright's browser install needs the
 * owner's word (the local Chromium is 1223, Playwright 1.63 wants 1243) and a phone cannot reach `*.localhost`, so
 * the first real run is the owner's. YouTube is stubbed here with `page.route`, so no run needs the internet.
 *
 * This file holds the member's list and video page journey: `/videos` lists the Section videos newest first with
 * the unavailable one dimmed and pilled and a destination-only video absent; `/videos/{id}` plays the frame (the
 * stubbed embed), shows the title and the expandable description; the page of a flagged video shows the
 * unavailable sentence with no frame. The import by link is NOT here: it makes the local API read YouTube over the
 * network, so it is a row of the ledger (12.12-MANUAL-PROOFS.md). Every sentence it asserts is read from the pt-BR
 * catalogs: there is no pt-BR literal and no non-ASCII character in this file.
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

const RUN = Date.now().toString(36);
const OK_TITLE = `Teste videos ${RUN} aberto`;
const FLAGGED_TITLE = `Teste videos ${RUN} indisponivel`;
const DEST_ONLY_TITLE = `Teste videos ${RUN} so numa aula`;
const OK_VIDEO_ID = 'e2evidm0001';
const FLAGGED_VIDEO_ID = 'e2evidm0002';
const DEST_ONLY_VIDEO_ID = 'e2evidm0003';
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
let okRowId = '';
let flaggedRowId = '';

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
  });

  test.afterAll(async () => {
    if (tenant) {
      await sql()`delete from public.feed_posts where tenant_id = ${tenant.tenantId}::uuid`;
      await deleteCoursesTenant(tenant.slug);
    }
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
});
