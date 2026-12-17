import { fileURLToPath } from 'node:url';
import { type Browser, devices, expect, type Page, test } from '@playwright/test';
import postgres from 'postgres';
import bannerMessages from '../messages/pt-BR/admin.explorarBanner.json' with { type: 'json' };
import appMessages from '../messages/pt-BR/app.json' with { type: 'json' };
import feedMessages from '../messages/pt-BR/feed.json' with { type: 'json' };
import socialMessages from '../messages/pt-BR/social.json' with { type: 'json' };
import { hosts, isRemote, login, SEED_PASSWORD, users } from './fixtures';

/**
 * Phase 12.9 - the Explorar banner, end to end on a phone (plan 12.9-08; BANNER-41; D-946, D-950, D-952,
 * D-953, D-957, D-958, D-964; UIC-E1..E5). **WRITTEN, COMPILED AND LISTED, NEVER RUN BY AN AGENT**: Playwright's
 * browser install needs the owner's word (the local Chromium is 1223, Playwright 1.63 wants 1243) and a phone
 * cannot reach `*.localhost`, so the first real run is the owner's.
 *
 * It drives the admin of `rede-lab` configuring the banner from Configuracoes (an image from the shared
 * fixture, a text, a button label, an app page), turning it on, a lab member seeing it as the FIRST block after
 * "Encontrar pessoas" in Explorar (`/explorar` since 12.11-03) and tapping it into the app page in the same tab, the admin switching the destination
 * to an external link (a new tab, `rel="noopener noreferrer"`), a member of the OTHER tenant never seeing it, and
 * the switch off removing it. Every sentence it asserts is read from the pt-BR catalogs: there is no pt-BR
 * literal in this file.
 *
 * **What it writes, and its recovery (T-12.9-40).** One row of `public.social_explorar_banner` for `rede-lab`
 * and one uploaded cover asset. `beforeAll` snapshots the lab's banner row (normally none: the seed writes no
 * banner); `afterAll` deletes the row and puts the snapshot back, so a clean run leaves the tenant as it found
 * it. The uploaded `media_assets` row stays (a banner row that pointed at it is gone): to remove it by hand run
 * `delete from public.media_assets where tenant_id = (select id from public.tenants where slug = 'rede-lab')
 * and purpose = 'cover' and created_at > '<start of the run>'`. If a run crashes before `afterAll`, the
 * recovery is `delete from public.social_explorar_banner where tenant_id = (select id from public.tenants
 * where slug = 'rede-lab')` against the local stack (never a hosted project).
 *
 * `serviceWorkers: 'block'` (the 03-05 lesson). The members of the two tenants are the SEEDED ones and
 * nothing here changes them.
 */

test.skip(
  isRemote,
  'local stack only (the banner row is read and restored through the admin connection)',
);
test.skip(({ isMobile }) => !isMobile, 'the card and the admin screen are measured on a phone');
test.use({ serviceWorkers: 'block' });

/** The catalog is the source of copy - never a literal in a spec. */
const B = bannerMessages.admin.explorarBanner;
const ROW = appMessages.app.settings.rows.explorarBanner;
const NEW_TAB = socialMessages.social.explore.banner.newTab;
const F = feedMessages.feed;

/** The banner's parts: the text and the label are typed by the spec, so they carry a per-run stamp. */
const RUN = Date.now().toString(36);
const TEXT = `Teste banner ${RUN}`;
const LABEL = B.label.placeholder;
/** `rede-lab` keeps `feed`, `events`, `reels` and `social` on: the Eventos page is on for it. */
const PAGE_KEY = 'eventos';
const PAGE_PATH = /\/eventos$/;
const EXTERNAL_URL = 'https://example.com/oferta';
const IMAGE = fileURLToPath(new URL('./fixtures/post-a.jpg', import.meta.url));
const LAB = 'rede-lab';

let client: ReturnType<typeof postgres> | null = null;
function sql() {
  client ??= postgres(
    process.env.PLAYWRIGHT_DB_URL ?? 'postgres://postgres:postgres@127.0.0.1:54322/postgres',
    { prepare: false, max: 1 },
  );
  return client;
}

type BannerRow = Record<string, unknown>;
let snapshot: BannerRow | null = null;

async function labTenantId(): Promise<string> {
  const rows = await sql()`select id from public.tenants where slug = ${LAB}`;
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new Error(`no tenant ${LAB} on the local stack`);
  return id;
}

/** Remembers the lab's banner row (normally none) so the run can put it back. */
async function snapshotBanner(): Promise<void> {
  const rows = await sql()`
    select * from public.social_explorar_banner
     where tenant_id = (select id from public.tenants where slug = ${LAB})`;
  snapshot = (rows[0] as BannerRow | undefined) ?? null;
}

/** Deletes whatever the run wrote and restores the snapshot, if there was one. */
async function restoreBanner(): Promise<void> {
  const tenantId = await labTenantId();
  await sql()`delete from public.social_explorar_banner where tenant_id = ${tenantId}::uuid`;
  if (snapshot) {
    const s = snapshot;
    await sql()`
      insert into public.social_explorar_banner
        (tenant_id, enabled, image_asset_id, text, action_label, destination_kind, page_key, link_url)
      values
        (${tenantId}::uuid, ${s.enabled as boolean}, ${s.image_asset_id as string | null},
         ${s.text as string | null}, ${s.action_label as string | null},
         ${s.destination_kind as string | null}, ${s.page_key as string | null},
         ${s.link_url as string | null})`;
  }
  await client?.end();
  client = null;
}

/** The phone project's own preset, for the second and third browser contexts of a case. */
const PHONE = { ...devices['iPhone 14'], serviceWorkers: 'block' as const };

/**
 * Opens `/explorar` as `email` of `origin` in its own context (the admin keeps its session), runs
 * `check`, closes. A tenant without `social` lands on Início, which carries the same feed region.
 */
async function asMember(
  browser: Browser,
  origin: string,
  email: string,
  check: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext(PHONE);
  try {
    const page = await context.newPage();
    await login(page, email, SEED_PASSWORD, origin);
    await page.goto(`${origin}/explorar`);
    await expect(page.getByRole('region', { name: F.region })).toBeVisible();
    await check(page);
  } finally {
    await context.close();
  }
}

const bannerLink = (page: Page) =>
  page.getByRole('link', { name: new RegExp(TEXT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) });

test.describe.configure({ mode: 'serial' });

test.describe('12.9 Explorar banner - configured by the admin, seen first in Explorar by the members', () => {
  test.beforeAll(async () => {
    await snapshotBanner();
    // Start from no banner: the spec asserts the whole story from nothing.
    const tenantId = await labTenantId();
    await sql()`delete from public.social_explorar_banner where tenant_id = ${tenantId}::uuid`;
  });

  test.afterAll(async () => {
    await restoreBanner();
  });

  test('the admin opens the row, fills the image, the text, the label and a page, saves and turns it on', async ({
    page,
  }) => {
    await login(page, users.labAdmin, SEED_PASSWORD, hosts.lab);
    await page.goto(`${hosts.lab}/configuracoes`);
    await page.getByRole('link', { name: ROW }).click();
    await expect(page).toHaveURL(/\/configuracoes\/banner-do-explorar$/);

    // Never configured: the switch cannot be turned on yet and says why; the preview is the empty slot.
    const switchEl = page.getByRole('switch', { name: B.switch.label });
    await expect(switchEl).toBeDisabled();
    await expect(page.getByText(B.status.incomplete)).toBeVisible();
    const preview = page.getByRole('group', { name: B.preview.group });
    await expect(preview.getByText(B.preview.emptyTitle)).toBeVisible();

    await page.locator('input[type="file"]').setInputFiles(IMAGE);
    await page.getByLabel(B.text.label, { exact: true }).fill(TEXT);
    // The Prévia follows the draft before anything is saved, and is inert.
    await expect(preview.getByText(TEXT)).toBeVisible();
    await expect(preview.locator('a, button, [tabindex]')).toHaveCount(0);
    await page.getByLabel(B.label.label, { exact: true }).fill(LABEL);
    await page.getByLabel(B.destination.pageLabel, { exact: true }).selectOption(PAGE_KEY);

    // Save waits for the upload to finish processing (the worker derives the variants).
    const save = page.getByRole('button', { name: B.save });
    await expect(save).toBeEnabled({ timeout: 90_000 });
    await save.click();
    await expect(page.getByText(B.toast.saved)).toBeVisible();

    await expect(switchEl).toBeEnabled();
    await switchEl.click();
    await expect(page.getByText(B.toast.on)).toBeVisible();
    await expect(page.getByText(B.status.on)).toBeVisible();
  });

  test('a lab member sees it first in Explorar, after the find row, and an app page opens in the same tab', async ({
    browser,
  }) => {
    await asMember(browser, hosts.lab, users.labMember, async (page) => {
      const link = bannerLink(page);
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', PAGE_PATH);
      await expect(link).not.toHaveAttribute('target', /.+/);
      // The first block after "Encontrar pessoas": below it, above the first post.
      const find = await page.getByTestId('inicio-find-people').boundingBox();
      const card = await link.boundingBox();
      const posts = page.locator('article');
      const firstPost = (await posts.count()) > 0 ? await posts.first().boundingBox() : null;
      expect(find && card && card.y >= find.y + find.height).toBe(true);
      if (card && firstPost) expect(card.y).toBeLessThan(firstPost.y);

      await link.click();
      await expect(page).toHaveURL(PAGE_PATH);
    });
  });

  test('with an external link the card opens a new tab with rel noopener noreferrer', async ({
    page,
    browser,
  }) => {
    await login(page, users.labAdmin, SEED_PASSWORD, hosts.lab);
    await page.goto(`${hosts.lab}/configuracoes/banner-do-explorar`);
    await page.getByRole('button', { name: B.destination.link }).click();
    await page.getByLabel(B.destination.linkLabel, { exact: true }).fill(EXTERNAL_URL);
    const save = page.getByRole('button', { name: B.save });
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page.getByText(B.toast.saved)).toBeVisible();

    await asMember(browser, hosts.lab, users.labMember, async (member) => {
      const link = bannerLink(member);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(link).toContainText(NEW_TAB);
      const popup = member.context().waitForEvent('page');
      await link.click();
      expect((await popup).url()).toContain('example.com');
      // the member's own tab stays on Explorar
      await expect(member).toHaveURL(/\/explorar$/);
    });
  });

  test('a member of the other tenant never sees the banner', async ({ browser }) => {
    await asMember(browser, hosts.demo, users.demoMember, async (page) => {
      await expect(bannerLink(page)).toHaveCount(0);
      await expect(page.getByText(TEXT)).toHaveCount(0);
    });
  });

  test('turning the switch off removes the card from Explorar', async ({ page, browser }) => {
    await login(page, users.labAdmin, SEED_PASSWORD, hosts.lab);
    await page.goto(`${hosts.lab}/configuracoes/banner-do-explorar`);
    await page.getByRole('switch', { name: B.switch.label }).click();
    await expect(page.getByText(B.toast.off)).toBeVisible();
    await expect(page.getByText(B.status.off)).toBeVisible();

    await asMember(browser, hosts.lab, users.labMember, async (member) => {
      await expect(bannerLink(member)).toHaveCount(0);
      await expect(member.getByText(TEXT)).toHaveCount(0);
    });
  });
});
