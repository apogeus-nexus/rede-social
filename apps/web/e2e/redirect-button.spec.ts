import { fileURLToPath } from 'node:url';
import { type Browser, devices, expect, type Page, test } from '@playwright/test';
import postgres from 'postgres';
import feedMessages from '../messages/pt-BR/feed.json' with { type: 'json' };
import storyMessages from '../messages/pt-BR/stories.json' with { type: 'json' };
import { closeAdmin, deleteFeedPostsLike, deleteStoriesByCaptionPrefix } from './admin';
import { hosts, isRemote, login, SEED_PASSWORD, users } from './fixtures';
import { ensureWorker } from './worker';

/**
 * Phase 12.10 - the redirect button of posts and stories, end to end on a phone (plan 12.10-13; REDIR-39;
 * D-965, D-967, D-972, D-976, D-978; UIC-E1, UIC-E2). **WRITTEN, COMPILED AND LISTED, NEVER RUN BY AN AGENT**:
 * Playwright's browser install needs the owner's word (the local Chromium is 1223, Playwright 1.63 wants 1243)
 * and a phone cannot reach `*.localhost`, so the first real run is the owner's. The web plans of this phase were
 * gated on sketch 031 (approved provisionally by the owner on 2026-12-10); this spec asserts what that sketch drew.
 *
 * It drives the administrator of `rede-lab` publishing a text-only post with a button to an app page and
 * another with an external link through the real composer, a `rede-lab` member seeing the row under the caption
 * and tapping it (an app page opens in the same tab and does not also open the post; an external link opens a
 * new tab with `noopener` and `noreferrer`), the administrator removing the button from the edit screen, a
 * member's composer having no row that adds a button, and a story with a button published through the story
 * composer, seen by a member as the pill with the same attributes and paused by a tap, and marked in the
 * administrator's history. Every sentence it asserts is read from the pt-BR catalogs: there is no pt-BR literal
 * and no non-ASCII character in this file, and it never asserts a tap count, a view count or a raw path shown
 * to a member beyond the anchor's own `href`.
 *
 * **What it writes, and its recovery (T-12.10-37).** Posts whose caption starts with `POST_PREFIX` and stories
 * whose caption starts with `STORY_PREFIX` (plus the media asset of each story), all on `rede-lab`, each caption
 * carrying a per-run stamp. `beforeAll` and `afterAll` delete them by their prefix through the admin connection,
 * so a clean run leaves the tenant as it found it and a run that crashed is swept by the next one. By hand,
 * against the LOCAL stack only (never a hosted project): `delete from public.feed_posts where caption like
 * 'Teste botao redirect%'` and `delete from public.stories where caption like 'Story botao redirect%'`.
 * It writes nothing when the run is remote (it skips).
 *
 * `serviceWorkers: 'block'` (the 03-05 lesson). The external address is answered by a route handler inside the
 * browser context, so no request leaves the machine. The members are the SEEDED ones and nothing changes them.
 */

test.skip(
  isRemote,
  'local stack only (posts and stories are written and deleted through the admin connection)',
);
test.skip(({ isMobile }) => !isMobile, 'the row, the pill and the sheet are measured on a phone');
test.use({ serviceWorkers: 'block' });

/** The catalog is the source of copy - never a literal in a spec. */
const F = feedMessages.feed;
const R = F.composer.redirect;
const S = storyMessages.stories;
const SR = S.publish.redirect;

const RUN = Date.now().toString(36);
const POST_PREFIX = 'Teste botao redirect';
const STORY_PREFIX = 'Story botao redirect';
/** `rede-lab` keeps `feed`, `events`, `reels` and `social` on: the Eventos page is on for it. */
const PAGE_KEY = 'eventos';
const PAGE_PATH = '/eventos';
const EXTERNAL_URL = 'https://example.com/oferta-do-post';
const STORY_URL = 'https://example.com/oferta-do-story';
const PHOTO = fileURLToPath(new URL('./fixtures/post-a.jpg', import.meta.url));

/** The label is the run stamp (ASCII, 24 characters at most), so it needs no literal. */
const LABEL = RUN;
const captionOf = (suffix: string) => `${POST_PREFIX} ${RUN} ${suffix}`;
const storyCaption = `${STORY_PREFIX} ${RUN}`;

let client: ReturnType<typeof postgres> | null = null;
function sql() {
  client ??= postgres(
    process.env.PLAYWRIGHT_DB_URL ?? 'postgres://postgres:postgres@127.0.0.1:54322/postgres',
    { prepare: false, max: 1 },
  );
  return client;
}

/** Everything this file wrote, by prefix. Safe to run twice. */
async function sweep(): Promise<void> {
  await deleteFeedPostsLike(POST_PREFIX);
  await deleteStoriesByCaptionPrefix(STORY_PREFIX);
}

/** The phone project's own preset, for the second and third browser contexts of a case. */
const PHONE = { ...devices['iPhone 14'], serviceWorkers: 'block' as const };

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cardFor = (page: Page, caption: string) =>
  page.getByRole('article').filter({ hasText: caption });
const rowOf = (card: ReturnType<typeof cardFor>) => card.getByTestId('post-redirect-row');

/** Opens Inicio as `email` of `origin` in its own context (the administrator keeps its session), runs `check`. */
async function asMember(
  browser: Browser,
  origin: string,
  email: string,
  check: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext(PHONE);
  try {
    // The external address answers from inside the context: nothing leaves the machine.
    await context.route('https://example.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<title>ok</title>' }),
    );
    const page = await context.newPage();
    await login(page, email, SEED_PASSWORD, origin);
    await check(page);
  } finally {
    await context.close();
  }
}

/** The administrator opens the composer, types a stamped caption and the button, and publishes. Returns the post id. */
async function publishPostWithButton(
  page: Page,
  caption: string,
  destination: { kind: 'page'; key: string } | { kind: 'link'; url: string },
): Promise<string> {
  await page.goto(`${hosts.lab}/criar`);
  await expect(
    page.getByRole('heading', { name: F.composer.createTitle, exact: true }),
  ).toBeVisible();
  await page.locator('#composer-caption').fill(caption);
  await page.getByTestId('composer-add-redirect').click();
  await page.getByLabel(R.label, { exact: true }).fill(LABEL);
  if (destination.kind === 'page') {
    await page.getByRole('button', { name: R.destination.page, exact: true }).click();
    await page.getByLabel(R.destination.pageLabel, { exact: true }).selectOption(destination.key);
  } else {
    await page.getByRole('button', { name: R.destination.link, exact: true }).click();
    await page.getByLabel(R.destination.linkLabel, { exact: true }).fill(destination.url);
  }
  const publish = page.getByRole('button', { name: F.composer.publish, exact: true });
  await expect(publish).toBeEnabled();
  await publish.click();
  await expect(page).toHaveURL(/\/post\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const id = page.url().split('/post/')[1];
  if (!id) throw new Error('the published post has no id in its address');
  return id;
}

test.describe.configure({ mode: 'serial' });

test.describe('12.10 redirect button - added by the administrator, seen and tapped by the members', () => {
  test.beforeAll(async () => {
    await sweep();
  });

  test.afterAll(async () => {
    await sweep();
    await client?.end();
    client = null;
    await closeAdmin();
  });

  test('the administrator publishes a post with an app page button and a member taps it in the same tab', async ({
    page,
    browser,
  }) => {
    await login(page, users.labAdmin, SEED_PASSWORD, hosts.lab);
    const caption = captionOf('pagina');
    await publishPostWithButton(page, caption, { kind: 'page', key: PAGE_KEY });

    await asMember(browser, hosts.lab, users.labMember, async (member) => {
      const card = cardFor(member, caption);
      await expect(card).toBeVisible();
      const row = rowOf(card);
      await expect(row).toBeVisible();
      await expect(row).toContainText(LABEL);
      // D-965: the row sits AFTER the caption of a text-only post.
      const captionBox = await card.getByText(caption).boundingBox();
      const rowBox = await row.boundingBox();
      expect(captionBox && rowBox && rowBox.y >= captionBox.y + captionBox.height).toBe(true);
      // D-967: an app page is a plain anchor to the page's path and opens in the same tab.
      await expect(row).toHaveAttribute('href', PAGE_PATH);
      await expect(row).not.toHaveAttribute('target', /.+/);

      await row.click();
      await expect(member).toHaveURL(new RegExp(`${escapeRegExp(PAGE_PATH)}$`));
      // The tap on the row did not also open the post.
      expect(member.url()).not.toContain('/post/');
    });
  });

  let linkPostId = '';

  test('a post with an external link opens a new tab with rel noopener noreferrer', async ({
    page,
    browser,
  }) => {
    await login(page, users.labAdmin, SEED_PASSWORD, hosts.lab);
    const caption = captionOf('link');
    linkPostId = await publishPostWithButton(page, caption, { kind: 'link', url: EXTERNAL_URL });

    await asMember(browser, hosts.lab, users.labMember, async (member) => {
      const card = cardFor(member, caption);
      const row = rowOf(card);
      await expect(row).toBeVisible();
      await expect(row).toHaveAttribute('href', EXTERNAL_URL);
      await expect(row).toHaveAttribute('target', '_blank');
      await expect(row).toHaveAttribute('rel', /\bnoopener\b/);
      await expect(row).toHaveAttribute('rel', /\bnoreferrer\b/);
      await expect(row).toHaveAccessibleName(
        new RegExp(`${escapeRegExp(F.card.redirectNewTab.trim())}$`),
      );

      const opened = member.context().waitForEvent('page');
      await row.click();
      const popup = await opened;
      // Only the address is asserted: the page itself is answered by the context's route.
      await popup.waitForURL(/example\.com\/oferta-do-post/, { waitUntil: 'commit' });
      // The member's own tab stays where it was and the post did not open.
      expect(member.url()).not.toContain('/post/');
    });
  });

  test('the administrator removes the button from the edit screen and the member card loses the row', async ({
    page,
    browser,
  }) => {
    expect(linkPostId, 'the previous case published the post to edit').not.toBe('');
    await login(page, users.labAdmin, SEED_PASSWORD, hosts.lab);
    await page.goto(`${hosts.lab}/post/${linkPostId}/editar`);
    // The block opens pre-filled from the saved button.
    await expect(page.getByLabel(R.label, { exact: true })).toHaveValue(LABEL);
    await page.getByRole('button', { name: R.remove, exact: true }).click();
    await expect(page.getByText(R.removed, { exact: true })).toBeAttached();
    await expect(page.getByTestId('composer-add-redirect')).toBeVisible();
    await page.getByRole('button', { name: F.composer.save, exact: true }).click();
    await expect(page).toHaveURL(/\/post\/[0-9a-f-]{36}$/, { timeout: 30_000 });
    await expect(page.getByRole('status').filter({ hasText: F.toasts.saved })).toBeVisible();

    await asMember(browser, hosts.lab, users.labMember, async (member) => {
      const card = cardFor(member, captionOf('link'));
      await expect(card).toBeVisible();
      await expect(rowOf(card)).toHaveCount(0);
      // A button-only change still marks the post as edited (the API's rule).
      await expect(card).toContainText(F.meta.edited);
    });
  });

  test('a member composer has no row that adds a button', async ({ browser }) => {
    await asMember(browser, hosts.lab, users.labMember, async (member) => {
      await member.goto(`${hosts.lab}/criar`);
      await member.waitForLoadState('domcontentloaded');
      if (member.url().endsWith('/criar')) {
        await expect(member.locator('#composer-caption')).toBeVisible();
      }
      await expect(member.getByTestId('composer-add-redirect')).toHaveCount(0);
      await expect(member.getByText(R.add, { exact: true })).toHaveCount(0);
    });
  });

  test('a story with a button: the member sees the pill and a tap pauses it, the history marks it', async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    const stopWorker = await ensureWorker();
    try {
      await login(page, users.labAdmin, SEED_PASSWORD, hosts.lab);
      await page.goto(`${hosts.lab}/stories/publicar`);
      await page.locator('#story-photo-input').setInputFiles(PHOTO);
      // The caption field appears once the upload has an asset id.
      const field = page.getByLabel(S.publish.captionLabel);
      await expect(field).toBeVisible({ timeout: 30_000 });
      await field.fill(storyCaption);

      // The "Botao" row opens the sheet; it holds the label and the https address, and "Concluir" applies them.
      const storyRow = page.locator('[data-story-redirect]');
      await storyRow.click();
      const sheet = page.getByRole('dialog', { name: SR.sheet.title });
      await expect(sheet).toBeVisible();
      await sheet.getByLabel(SR.sheet.label, { exact: true }).fill(LABEL);
      await sheet.getByLabel(SR.sheet.linkLabel, { exact: true }).fill(STORY_URL);
      await sheet.getByRole('button', { name: SR.sheet.done, exact: true }).click();
      await expect(sheet).toBeHidden();
      await expect(page.locator('[data-story-redirect-value]')).toHaveText(LABEL);

      await page.getByRole('button', { name: S.publish.submit, exact: true }).click();
      await expect(page).toHaveURL(/\/inicio$/);

      // The story id and its readiness are the WORKER's: the asset is `processing` until the ladder is derived.
      let storyId = '';
      await expect
        .poll(
          async () => {
            const rows = await sql()<{ id: string }[]>`
              select s.id
                from public.stories s
                join public.media_assets a on a.id = s.media_asset_id
               where s.caption = ${storyCaption} and s.deleted_at is null and a.status = 'ready'`;
            storyId = rows[0]?.id ?? '';
            return storyId;
          },
          { timeout: 90_000 },
        )
        .not.toBe('');

      await asMember(browser, hosts.lab, users.labMember, async (member) => {
        await member.goto(`${hosts.lab}/stories/${storyId}`);
        const dialog = member.getByRole('dialog', { name: S.viewer.dialog });
        await expect(dialog).toBeVisible();
        const pill = dialog.getByTestId('story-redirect-pill');
        await expect(pill).toBeVisible();
        await expect(pill).toContainText(LABEL);
        await expect(pill).toHaveAttribute('href', STORY_URL);
        await expect(pill).toHaveAttribute('target', '_blank');
        await expect(pill).toHaveAttribute('rel', /\bnoopener\b/);
        await expect(pill).toHaveAttribute('rel', /\bnoreferrer\b/);
        await expect(dialog).toHaveAttribute('data-paused', 'false');

        const opened = member.context().waitForEvent('page');
        await pill.click();
        const popup = await opened;
        await popup.waitForURL(/example\.com\/oferta-do-story/, { waitUntil: 'commit' });
        // D-976: the tap pauses the story while the member is away.
        await expect(dialog).toHaveAttribute('data-paused', 'true');
      });

      // D-978: the administrator's history marks the story that carries a button.
      await page.goto(`${hosts.lab}/stories/meus`);
      const historyRow = page
        .locator('[data-story-history-row]')
        .filter({ hasText: storyCaption })
        .first();
      await expect(historyRow).toBeVisible();
      await expect(historyRow.getByTestId('story-history-redirect')).toHaveText(
        S.history.hasRedirect,
      );

      // The product's own delete takes the story out of the history; the sweep removes the rows.
      await historyRow.click();
      await page
        .getByRole('dialog', { name: S.history.menu.title })
        .getByText(S.history.menu.delete)
        .click();
      const confirmation = page.getByRole('dialog', { name: S.history.confirmDelete.title });
      await confirmation
        .getByRole('button', { name: S.history.confirmDelete.confirm })
        .dispatchEvent('click');
      await expect(page.getByText(S.history.toasts.deleted, { exact: true })).toBeVisible();
    } finally {
      await stopWorker();
    }
  });
});
