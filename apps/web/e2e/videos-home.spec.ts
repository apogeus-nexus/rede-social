import { type Browser, devices, expect, type Page, test } from '@playwright/test';
import postgres from 'postgres';
import homeMessages from '../messages/pt-BR/videos.home.json' with { type: 'json' };
import { hosts, isRemote, login, SEED_PASSWORD, users } from './fixtures';

/**
 * Phase 12.12 - the shortcut row and the featured video card of Inicio, end to end on a phone (plan 12.12-14;
 * VID-30, VID-31, VID-38; D-996, D-997; UI-D-1006 to UI-D-1013). **WRITTEN, COMPILED AND LISTED, NEVER RUN BY AN
 * AGENT**: Playwright's browser install needs the owner's word (the local Chromium is 1223, Playwright 1.63 wants
 * 1243) and a phone cannot reach `*.localhost`, so the first real run is the owner's.
 *
 * It drives a `rede-lab` member opening Inicio and seeing the glyph-only row under the stories with the Videos pill
 * (named by the catalog) that opens `/videos`, the featured card named "Assistir: {title}" above the first post
 * whose tap opens the video page, the row absent from `/explorar`, and, once the video is taken out of the Section,
 * a next load with neither the Videos pill nor the card. Every sentence it asserts is read from the pt-BR
 * catalog: there is no pt-BR literal and no non-ASCII character in this file.
 *
 * **What it writes, and its recovery (T-12.12-84).** One row of `public.youtube_videos` for `rede-lab` (a
 * fictitious title carrying a per-run stamp, the video id `VIDEO_ID`, in the Section and featured). Because the
 * row must be the ONLY Section video of the tenant for the last case to mean anything, `beforeAll` first
 * remembers which lab rows are in the Section or featured and takes them out; `afterAll` deletes the run's row and
 * puts those flags back, so a clean run leaves the tenant as it found it. The Videos tables are normally empty on
 * the local stack, so the snapshot is normally empty too. If a run crashes before `afterAll`, the recovery is, on
 * the LOCAL stack only (never a hosted project): `delete from public.youtube_videos where video_id = 'e2ehome0001'`
 * and, if the lab had videos of its own, `update public.youtube_videos set in_section = true where tenant_id =
 * (select id from public.tenants where slug = 'rede-lab') and deleted_at is null and kind = 'long'` for the ones
 * that were in the Section.
 *
 * `serviceWorkers: 'block'` (the 03-05 lesson). The members are the SEEDED ones and nothing here changes them. The
 * cover is a made-up id, so YouTube's thumbnail fails and the card draws its dark fill: the spec asserts the
 * card, never the picture.
 */

test.skip(
  isRemote,
  'local stack only (the video row is written and restored through the admin connection)',
);
test.skip(({ isMobile }) => !isMobile, 'the row and the card are measured on a phone');
test.use({ serviceWorkers: 'block' });

/** The catalog is the source of copy - never a literal in a spec. */
const H = homeMessages.videos.home;

const RUN = Date.now().toString(36);
const TITLE = `Teste video home ${RUN}`;
const VIDEO_ID = 'e2ehome0001';
const LAB = 'rede-lab';
const CARD_NAME = H.featured.watch.replace('{title}', TITLE);

let client: ReturnType<typeof postgres> | null = null;
function sql() {
  client ??= postgres(
    process.env.PLAYWRIGHT_DB_URL ?? 'postgres://postgres:postgres@127.0.0.1:54322/postgres',
    { prepare: false, max: 1 },
  );
  return client;
}

type Remembered = { id: string; inSection: boolean; featured: boolean };
let remembered: Remembered[] = [];
let videoRowId = '';

async function labTenantId(): Promise<string> {
  const rows = await sql()`select id from public.tenants where slug = ${LAB}`;
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new Error(`no tenant ${LAB} on the local stack`);
  return id;
}

/** Remembers the lab rows that are in the Section or featured, then takes them out of both. */
async function stepAsideLabVideos(tenantId: string): Promise<void> {
  const rows = await sql()`
    select id::text as id, in_section, featured from public.youtube_videos
     where tenant_id = ${tenantId}::uuid and deleted_at is null and (in_section or featured)`;
  remembered = rows.map((row) => ({
    id: row.id as string,
    inSection: row.in_section as boolean,
    featured: row.featured as boolean,
  }));
  await sql()`
    update public.youtube_videos set featured = false, in_section = false
     where tenant_id = ${tenantId}::uuid and deleted_at is null and (in_section or featured)`;
}

/** Deletes the run's row and puts the remembered flags back. */
async function restoreLabVideos(): Promise<void> {
  const tenantId = await labTenantId();
  await sql()`delete from public.youtube_videos where tenant_id = ${tenantId}::uuid and video_id = ${VIDEO_ID}`;
  for (const row of remembered) {
    await sql()`
      update public.youtube_videos set in_section = ${row.inSection}, featured = ${row.featured}
       where id = ${row.id}::uuid`;
  }
  await client?.end();
  client = null;
}

/** Inserts the run's video (in the Section and featured) as the lab's first administrator. */
async function insertRunVideo(tenantId: string): Promise<void> {
  await sql()`delete from public.youtube_videos where tenant_id = ${tenantId}::uuid and video_id = ${VIDEO_ID}`;
  const rows = await sql()`
    insert into public.youtube_videos
      (tenant_id, video_id, kind, title, description, in_section, featured, created_by_user_id)
    select ${tenantId}::uuid, ${VIDEO_ID}, 'long', ${TITLE}, ${RUN}, true, true, m.user_id
      from public.memberships m
     where m.tenant_id = ${tenantId}::uuid and m.role = 'admin_tenant'
     order by m.joined_at
     fetch first 1 rows only
    returning id::text as id`;
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new Error('could not insert the run video for the lab');
  videoRowId = id;
}

/** The phone project's own preset, for the browser contexts of a case. */
const PHONE = { ...devices['iPhone 14'], serviceWorkers: 'block' as const };

/** Opens `path` of `origin` as `email` in its own context, runs `check`, closes. */
async function asMember(
  browser: Browser,
  origin: string,
  email: string,
  path: string,
  check: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext(PHONE);
  try {
    const page = await context.newPage();
    await login(page, email, SEED_PASSWORD, origin);
    await page.goto(`${origin}${path}`);
    await check(page);
  } finally {
    await context.close();
  }
}

const rowOf = (page: Page) => page.getByRole('navigation', { name: H.filters.label });
const cardOf = (page: Page) => page.getByRole('link', { name: CARD_NAME, exact: true });

test.describe.configure({ mode: 'serial' });

test.describe('12.12 Inicio - the shortcut row and the featured video card', () => {
  test.beforeAll(async () => {
    const tenantId = await labTenantId();
    await stepAsideLabVideos(tenantId);
    await insertRunVideo(tenantId);
  });

  test.afterAll(async () => {
    await restoreLabVideos();
  });

  test('a lab member sees the glyph-only row under the stories, and the Videos pill opens the section', async ({
    browser,
  }) => {
    await asMember(browser, hosts.lab, users.labMember, '/inicio', async (page) => {
      const row = rowOf(page);
      await expect(row).toBeVisible();
      // Glyph only: the names live in the links' accessible names, never as visible text.
      await expect(row.getByRole('link', { name: H.filters.all })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(row.getByRole('link', { name: H.filters.all })).toHaveText('');
      const videos = row.getByRole('link', { name: H.filters.videos });
      await expect(videos).toBeVisible();
      await expect(videos).toHaveAttribute('href', '/videos');

      // 44px hit area on both axes, whatever the number of cells.
      const box = await videos.boundingBox();
      expect(box && box.height >= 44 && box.width >= 44).toBe(true);

      // The row is the first block under the stories band: above the card and above the first post.
      const rowBox = await row.boundingBox();
      const firstPost = page.locator('article').first();
      if ((await firstPost.count()) > 0) {
        const postBox = await firstPost.boundingBox();
        expect(rowBox && postBox && rowBox.y < postBox.y).toBe(true);
      }

      await videos.click();
      await expect(page).toHaveURL(/\/videos$/);
    });
  });

  test('the featured card sits between the row and the first post, and a tap opens the video page', async ({
    browser,
  }) => {
    await asMember(browser, hosts.lab, users.labMember, '/inicio', async (page) => {
      const card = cardOf(page);
      await expect(card).toBeVisible();
      await expect(card).toHaveAttribute('href', `/videos/${videoRowId}`);
      await expect(page.getByRole('region', { name: H.featured.region })).toBeVisible();
      await expect(page.getByText(H.featured.eyebrow, { exact: true })).toBeVisible();

      const rowBox = await rowOf(page).boundingBox();
      const cardBox = await card.boundingBox();
      expect(rowBox && cardBox && cardBox.y >= rowBox.y + rowBox.height).toBe(true);
      const firstPost = page.locator('article').first();
      if ((await firstPost.count()) > 0) {
        const postBox = await firstPost.boundingBox();
        expect(cardBox && postBox && cardBox.y < postBox.y).toBe(true);
      }

      await card.click();
      await expect(page).toHaveURL(new RegExp(`/videos/${videoRowId}$`));
    });
  });

  test('the row is not drawn on Explorar', async ({ browser }) => {
    await asMember(browser, hosts.lab, users.labMember, '/explorar', async (page) => {
      await expect(page.getByRole('region').first()).toBeVisible();
      await expect(rowOf(page)).toHaveCount(0);
      await expect(cardOf(page)).toHaveCount(0);
    });
  });

  test('with the video taken out of the Section the next load shows neither the Videos pill nor the card', async ({
    browser,
  }) => {
    await sql()`
      update public.youtube_videos set featured = false, in_section = false
       where id = ${videoRowId}::uuid`;
    await asMember(browser, hosts.lab, users.labMember, '/inicio', async (page) => {
      await expect(page.locator('main')).toBeVisible();
      await expect(cardOf(page)).toHaveCount(0);
      await expect(page.getByRole('region', { name: H.featured.region })).toHaveCount(0);
      // The Videos pill is gone; the other pills follow their own gates, so the row may still exist.
      await expect(rowOf(page).getByRole('link', { name: H.filters.videos })).toHaveCount(0);
    });
  });
});
