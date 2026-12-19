import { expect, type Locator, type Page, test } from '@playwright/test';
import postgres from 'postgres';
import reelsMessages from '../messages/pt-BR/reels.json' with { type: 'json' };
import { hosts, isRemote, login, SEED_PASSWORD, users } from './fixtures';

/**
 * Phase 12.12 - a YouTube Short in Reels, end to end on a phone (plan 12.12-15; VID-27; D-1002, UI-D-1028 to
 * UI-D-1030). **WRITTEN, COMPILED AND LISTED, NEVER RUN BY AN AGENT**: Playwright's browser install needs the
 * owner's word (the local Chromium is 1223, Playwright 1.63 wants 1243) and a phone cannot reach `*.localhost`, so
 * the first real run is the owner's. It is also NOT registered in `e2e/affected-map.json` yet: plan 12.12-16
 * registers every spec of the phase in one edit.
 *
 * The rule it proves is the YouTube embed rule of the owner's approved frame (B-strict): NOTHING is drawn in front
 * of any part of the player. A `rede-lab` member opens Reels where the newest page is a Short; the spec checks that
 * nine points of the iframe's rectangle (the four corners, the four edge midpoints and the centre, each moved one
 * pixel inside) are hit-tested to the iframe itself with `document.elementFromPoint`, that the bar UNDER the box
 * holds the author and the actions, that the heart is a toggle (like, then unlike), that a swipe that starts in the
 * bar still pages, and that none of the hosted chrome (the app's sound button, the play badge, the spinner) exists
 * for a Short. Every name it reads comes from the pt-BR catalog or from an ARIA state: there is no pt-BR literal and
 * no non-ASCII character in this file.
 *
 * **What it writes, and its recovery.** One row of `public.youtube_videos` (kind `short`, the video id `VIDEO_ID`)
 * and one `public.feed_posts` row (`media_kind = 'youtube'`, a caption that starts with `PREFIX`) for `rede-lab`,
 * authored by the lab administrator, newest in the tenant so it is the FIRST Reel. `afterAll` deletes both. If a
 * run crashes before `afterAll`, the recovery is, on the LOCAL stack only (never a hosted project): `delete from
 * public.feed_posts where caption like 'Teste videos reels%'` and then `delete from public.youtube_videos where
 * video_id = 'e2ereel0001'`. The cases need the Videos module on for `rede-lab` (a tenant with it off does not list
 * a Short in Reels); the spec changes no tenant flag.
 *
 * **The network is stubbed.** YouTube's embed page, its iframe API script and its thumbnails are answered by
 * `page.route` with an empty page, an empty script and a 404, so no case depends on the internet and the iframe
 * stays loading: the spec asserts the page the app built, never a decode. `serviceWorkers: 'block'` (the 03-05
 * lesson).
 */

test.skip(
  isRemote,
  'local stack only (the Short post is written and removed through the admin connection)',
);
test.skip(({ isMobile }) => !isMobile, 'a Short is measured on a phone');
test.use({ serviceWorkers: 'block' });

/** The catalog is the source of copy - never a literal in a spec. */
const R = reelsMessages.reels;

const LAB = 'rede-lab';
const PREFIX = 'Teste videos reels';
const CAPTION = `${PREFIX} legenda do Short`;
const VIDEO_ID = 'e2ereel0001';

let client: ReturnType<typeof postgres> | null = null;
function sql() {
  client ??= postgres(
    process.env.PLAYWRIGHT_DB_URL ?? 'postgres://postgres:postgres@127.0.0.1:54322/postgres',
    { prepare: false, max: 1 },
  );
  return client;
}

/** Writes the run's Short as the lab administrator: the video row, then the post that points at it. */
async function insertShortPost(): Promise<void> {
  await deleteShortPost();
  const videos = await sql()`
    insert into public.youtube_videos (tenant_id, video_id, kind, title, created_by_user_id)
    select t.id, ${VIDEO_ID}, 'short', '', u.id
      from public.tenants t, public.users u
     where t.slug = ${LAB} and u.email = ${users.labAdmin}
    returning id::text as id, tenant_id::text as tenant_id, created_by_user_id::text as author_id`;
  const row = videos[0];
  if (!row) throw new Error(`could not insert the Short video for ${LAB}`);
  await sql()`
    insert into public.feed_posts (tenant_id, author_user_id, caption, media_kind, youtube_video_id)
    values (${row.tenant_id as string}::uuid, ${row.author_id as string}::uuid, ${CAPTION}, 'youtube', ${row.id as string}::uuid)`;
}

async function deleteShortPost(): Promise<void> {
  await sql()`delete from public.feed_posts where caption like ${`${PREFIX}%`}`;
  await sql()`delete from public.youtube_videos where video_id = ${VIDEO_ID}`;
}

/** YouTube answers nothing real: an empty embed page, an empty API script, no thumbnails. */
async function stubYouTube(page: Page): Promise<void> {
  await page.route('**/www.youtube-nocookie.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><title>stub</title><body style="margin:0;background:#222"></body>',
    }),
  );
  await page.route('**/www.youtube.com/iframe_api', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }),
  );
  await page.route('**/i.ytimg.com/**', (route) => route.fulfill({ status: 404, body: '' }));
}

const stage = (page: Page): Locator => page.getByRole('region', { name: R.region });
const currentPage = (page: Page): Locator => page.locator('[data-reel-page]:not([inert])');
const playerBox = (page: Page): Locator => currentPage(page).locator('[data-reel-short-box]');
const iframeOf = (page: Page): Locator => playerBox(page).locator('iframe');
const barOf = (page: Page): Locator => currentPage(page).locator('[data-reels-bar-slot]');

/** Signs the lab member in and opens Reels: the Short is the newest post, so it is the first page. */
async function openReels(page: Page): Promise<void> {
  await stubYouTube(page);
  await login(page, users.labMember, SEED_PASSWORD, hosts.lab);
  await page.goto(`${hosts.lab}/reels`);
  await expect(stage(page)).toBeVisible();
  await expect(playerBox(page)).toBeVisible();
  await expect(iframeOf(page)).toBeVisible();
}

/** A vertical drag with the pointer: the pager listens to pointer events, which a click cannot express. */
async function drag(page: Page, from: { x: number; y: number }, dy: number): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + dy / 2, { steps: 4 });
  await page.mouse.move(from.x, from.y + dy, { steps: 4 });
  await page.mouse.up();
}

test.describe.configure({ mode: 'serial' });

test.describe('12.12 Reels - a YouTube Short, B-strict', () => {
  test.beforeAll(async () => {
    await insertShortPost();
  });

  test.afterAll(async () => {
    await deleteShortPost();
    await client?.end();
    client = null;
  });

  test('nothing is in front of the player: nine points of its rectangle hit the iframe itself', async ({
    page,
  }) => {
    await openReels(page);
    const box = await iframeOf(page).boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;

    const left = box.x + 1;
    const right = box.x + box.width - 2;
    const top = box.y + 1;
    const bottom = box.y + box.height - 2;
    const midX = box.x + box.width / 2;
    const midY = box.y + box.height / 2;
    const points = [
      [left, top],
      [midX, top],
      [right, top],
      [left, midY],
      [midX, midY],
      [right, midY],
      [left, bottom],
      [midX, bottom],
      [right, bottom],
    ] as const;

    for (const [x, y] of points) {
      const hit = await page.evaluate(
        ([px, py]) => {
          const element = document.elementFromPoint(px as number, py as number);
          return element
            ? { tag: element.tagName, inBox: element.closest('[data-reel-short-box]') !== null }
            : null;
        },
        [x, y],
      );
      expect(hit, `point ${x},${y}`).toEqual({ tag: 'IFRAME', inBox: true });
    }
  });

  test('the bar under the box holds the author and the actions, and the heart likes then unlikes', async ({
    page,
  }) => {
    await openReels(page);
    const bar = barOf(page);
    await expect(bar).toBeVisible();

    // The bar starts at the box's bottom edge: under the player, never over it.
    const boxRect = await playerBox(page).boundingBox();
    const barRect = await bar.boundingBox();
    expect(boxRect && barRect && barRect.y >= boxRect.y + boxRect.height - 1).toBe(true);

    await expect(bar.getByRole('link').first()).toHaveAttribute('href', /^\/membros\//);
    await expect(bar.getByText(CAPTION)).toBeVisible();

    const heart = bar.locator('button[aria-pressed]');
    await expect(heart).toHaveAttribute('aria-pressed', 'false');
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed', 'true');
    await heart.click();
    await expect(heart).toHaveAttribute('aria-pressed', 'false');
  });

  test('none of the hosted chrome exists for a Short: no sound button, no play badge, no spinner', async ({
    page,
  }) => {
    await openReels(page);
    await expect(stage(page).locator('[data-video-sound]')).toHaveCount(0);
    await expect(page.getByTestId('reels-play-badge')).toHaveCount(0);
    await expect(page.getByTestId('reels-spinner')).toHaveCount(0);
    // The page's one veil and its tap surface are not drawn over the player either.
    await expect(
      currentPage(page).locator('[data-reel-short-box] ~ span[aria-hidden]'),
    ).toHaveCount(0);
  });

  test('a swipe that starts in the bar still pages to the next Reel', async ({ page }) => {
    await openReels(page);
    const before = await page.getByTestId('reels-position').textContent();
    const bar = await barOf(page).boundingBox();
    expect(bar).not.toBeNull();
    if (!bar) return;

    await drag(page, { x: bar.x + bar.width / 2, y: bar.y + 12 }, -140);
    await expect(page.getByTestId('reels-position')).not.toHaveText(before ?? '');
  });
});
