import { expect, type Page, test } from '@playwright/test';
import postgres from 'postgres';
import formMessages from '../messages/pt-BR/admin.videosForm.json' with { type: 'json' };
import manageMessages from '../messages/pt-BR/admin.videosManage.json' with { type: 'json' };
import appMessages from '../messages/pt-BR/app.videosRow.json' with { type: 'json' };
import profileMessages from '../messages/pt-BR/profile.json' with { type: 'json' };
import { createMember } from './admin';
import {
  type CoursesTenant,
  closeCoursesAdmin,
  courseModules,
  createCourse,
  createCoursesTenant,
  createLesson,
  deleteCoursesTenant,
  linkCourseProduct,
} from './courses-admin';
import { isRemote, login, SEED_PASSWORD } from './fixtures';
import { untilHydrated } from './hydration';
import { closeStoreAdmin, createProduct } from './store-admin';

/**
 * Phase 12.12 - the administrator's journeys through the YouTube videos library (plan 12.12-16; VID-36, VID-39;
 * D-994, D-1000, D-1001). **WRITTEN, COMPILED AND LISTED, NEVER RUN BY AN AGENT**: Playwright's browser install
 * needs the owner's word (the local Chromium is 1223, Playwright 1.63 wants 1243). YouTube is never reached: the
 * library rows are written through the admin connection, so the import by link (which makes the local API read
 * YouTube over the network) is a row of the ledger (12.12-MANUAL-PROOFS.md), not a step here.
 *
 * The four ways in: the row of Configuracoes, the row of the profile menu, the button on the `/videos` header; and
 * `/criar` has none (a video is not a post). The edit screen: change the title, turn the lesson destination on,
 * pick a lesson of a course that is sold (the notice that the YouTube video is as public as it is on YouTube
 * shows), save and see the toast, then read the rows back. Removal goes through the confirmation dialog: the toast,
 * the links gone, the row soft-deleted. A member and a support user get the framework's own not-found on
 * `/videos/gerenciar`. Every sentence it asserts is read from the pt-BR catalogs: there is no pt-BR literal and no
 * non-ASCII character in this file.
 *
 * **What it writes, and its recovery (T-12.12-93).** One throwaway tenant `e2e-va-<project>` (an administrator, a
 * member, a support user, modules courses and videos), one published course with one lesson, one product that sells
 * the course, and one library video, all with fictitious names that carry a per-run stamp. Nothing of `rede-demo` or
 * `rede-lab` is touched. `afterAll` deletes the tenant (the library, the links, the course and the product go with
 * it: their tenant key cascades) and the users by the `@<slug>.local` suffix. If a run crashes before `afterAll`,
 * the recovery is, on the LOCAL stack only (never a hosted project): delete the tenant `e2e-va-<project>` (the next
 * run does it first: `createCoursesTenant` is idempotent).
 *
 * `serviceWorkers: 'block'` (the 03-05 lesson).
 */

test.skip(isRemote, 'local stack only (the rows are written through the admin connection)');
test.use({ serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial', timeout: 120_000 });

/** The catalogs are the source of copy - never a literal in a spec. */
const F = formMessages.admin.videosForm;
const M = manageMessages.admin.videosManage;
const MENU = profileMessages.profile.menu;
const SETTINGS_ROW = appMessages.app.settings.rows.videos;

const RUN = Date.now().toString(36);
const VIDEO_TITLE = `Teste videos ${RUN} da biblioteca`;
const NEW_TITLE = `Teste videos ${RUN} renomeado`;
const COURSE_TITLE = `Curso videos ${RUN}`;
const LESSON_TITLE = `Aula videos ${RUN}`;
const VIDEO_ID = 'e2evida0001';

let client: ReturnType<typeof postgres> | null = null;
function sql() {
  client ??= postgres(
    process.env.PLAYWRIGHT_DB_URL ?? 'postgres://postgres:postgres@127.0.0.1:54322/postgres',
    { prepare: false, max: 2 },
  );
  return client;
}

let tenant: CoursesTenant;
let supportEmail = '';
let videoRowId = '';
let lessonId = '';

/** The library row as the database holds it. */
async function readVideo(): Promise<{
  title: string;
  deleted: boolean;
  links: number;
  lessonLinks: number;
} | null> {
  const rows = await sql()`
    select v.title, v.deleted_at is not null as deleted,
           (select count(*)::int from public.youtube_video_links l where l.video_uuid = v.id) as links,
           (select count(*)::int from public.youtube_video_links l
             where l.video_uuid = v.id and l.target_kind = 'lesson'
               and l.target_id = ${lessonId}::uuid) as lesson_links
      from public.youtube_videos v
     where v.id = ${videoRowId}::uuid`;
  const row = rows[0];
  if (!row) return null;
  return {
    title: row.title as string,
    deleted: row.deleted as boolean,
    links: row.links as number,
    lessonLinks: row.lesson_links as number,
  };
}

/** Opens the profile menu of `/perfil` (the hero's one button) and returns its sheet. */
async function openProfileMenu(page: Page) {
  const button = page.locator('main [data-profile-hero]').getByRole('button', {
    name: MENU.open,
  });
  await untilHydrated(button);
  await button.click();
  return page.getByRole('dialog', { name: MENU.title });
}

test.describe('12.12 the administrator manages the YouTube videos', () => {
  test.beforeAll(async ({ browser: _browser }, testInfo) => {
    tenant = await createCoursesTenant(`e2e-va-${testInfo.project.name}`, SEED_PASSWORD, [
      'videos',
    ]);
    supportEmail = `suporte@${tenant.slug}.local`;
    await createMember(supportEmail, SEED_PASSWORD, tenant.slug, 'support_tenant');

    // A published course that is sold, with one lesson that is not free: the lesson is gated.
    const courseId = await createCourse({
      tenantSlug: tenant.slug,
      title: COURSE_TITLE,
      status: 'published',
      modules: 1,
      lessonsPerModule: 0,
    });
    const modules = await courseModules(courseId);
    const moduleId = modules[0]?.id;
    if (!moduleId) throw new Error('the course has no module');
    const lesson = await createLesson({
      tenantSlug: tenant.slug,
      courseId,
      moduleId,
      title: LESSON_TITLE,
      isFree: false,
    });
    lessonId = lesson.id;
    const productId = await createProduct({
      tenantSlug: tenant.slug,
      name: `Produto videos ${RUN}`,
      priceCents: 9_900,
    });
    await linkCourseProduct(courseId, productId);

    // One library video in the Section, as the administrator.
    const rows = await sql()`
      insert into public.youtube_videos
        (tenant_id, video_id, kind, title, description, in_section, featured, created_by_user_id)
      select ${tenant.tenantId}::uuid, ${VIDEO_ID}, 'long', ${VIDEO_TITLE}, '', true, false, m.user_id
        from public.memberships m
       where m.tenant_id = ${tenant.tenantId}::uuid and m.role = 'admin_tenant'
         and m.deleted_at is null
       order by m.joined_at
       fetch first 1 rows only
      returning id::text as id`;
    videoRowId = (rows[0]?.id as string | undefined) ?? '';
    if (!videoRowId) throw new Error('could not insert the library video');
  });

  test.afterAll(async () => {
    if (tenant) await deleteCoursesTenant(tenant.slug);
    await client?.end();
    client = null;
    await closeStoreAdmin();
    await closeCoursesAdmin();
  });

  test('the administrator reaches the library from Configuracoes, the profile menu and the Videos header, and the composer has none', async ({
    page,
  }) => {
    await login(page, tenant.adminEmail, SEED_PASSWORD, tenant.origin);

    await page.goto(`${tenant.origin}/configuracoes`);
    await page.getByRole('link', { name: SETTINGS_ROW }).click();
    await expect(page).toHaveURL(/\/videos\/gerenciar$/);
    await expect(page.getByTestId('videos-manage-list')).toBeVisible();

    await page.goto(`${tenant.origin}/perfil`);
    const menu = await openProfileMenu(page);
    await expect(menu.locator('[data-profile-menu-row="videos"]')).toHaveAttribute(
      'href',
      '/videos/gerenciar',
    );

    await page.goto(`${tenant.origin}/videos`);
    await page.getByRole('link', { name: M.headerButton }).click();
    await expect(page).toHaveURL(/\/videos\/gerenciar$/);

    // A video is not a post: the composer offers no way in.
    await page.goto(`${tenant.origin}/criar`);
    await expect(page.locator('a[href*="/videos"]')).toHaveCount(0);
  });

  test('the edit screen changes the title, adds a lesson of a sold course with the public notice, and saves', async ({
    page,
  }) => {
    await login(page, tenant.adminEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/videos/gerenciar/${videoRowId}`);

    const title = page.getByLabel(F.title.label);
    await expect(title).toHaveValue(VIDEO_TITLE);
    await untilHydrated(title);
    await title.fill(NEW_TITLE);

    await page.getByRole('switch', { name: F.destinations.lesson.label }).click();
    await page.getByRole('button', { name: F.destinations.lesson.add }).click();
    await page.getByRole('radio', { name: new RegExp(`${COURSE_TITLE}.*${LESSON_TITLE}`) }).click();

    // The lesson is behind a sale: the notice says the video is as public as it is on YouTube.
    await expect(page.getByRole('status').filter({ hasText: F.gated.notice })).toBeVisible();

    await page.getByRole('button', { name: M.edit.save }).click();
    await expect(page.getByText(M.toast.saved)).toBeVisible();

    await expect(async () => {
      const saved = await readVideo();
      expect(saved?.title).toBe(NEW_TITLE);
      expect(saved?.lessonLinks).toBe(1);
    }).toPass({ timeout: 15_000 });
  });

  test('removing the video goes through the confirmation, unlinks it and soft-deletes the row', async ({
    page,
  }) => {
    await login(page, tenant.adminEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/videos/gerenciar/${videoRowId}`);
    await untilHydrated(page.getByLabel(F.title.label));

    await page.getByRole('button', { name: M.remove.button }).click();
    const dialog = page.getByRole('dialog', { name: M.remove.title });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: M.remove.confirm }).click();
    await expect(page.getByText(M.toast.removed)).toBeVisible();

    await expect(async () => {
      const removed = await readVideo();
      expect(removed?.deleted).toBe(true);
      expect(removed?.links).toBe(0);
    }).toPass({ timeout: 15_000 });

    // The library no longer lists it.
    await page.goto(`${tenant.origin}/videos/gerenciar`);
    await expect(page.getByTestId('videos-manage-list').or(page.getByRole('main'))).toBeVisible();
    await expect(page.locator(`[data-video-manage-row="${videoRowId}"]`)).toHaveCount(0);
  });

  test('a member and a support user get the framework not-found on the library', async ({
    page,
  }) => {
    await login(page, tenant.memberEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/videos/gerenciar`);
    await expect(page.getByText('404', { exact: true })).toBeVisible();
    await expect(page.getByTestId('videos-manage-list')).toHaveCount(0);
    await page.context().clearCookies();

    await login(page, supportEmail, SEED_PASSWORD, tenant.origin);
    await page.goto(`${tenant.origin}/videos/gerenciar`);
    await expect(page.getByText('404', { exact: true })).toBeVisible();
    await expect(page.getByTestId('videos-manage-list')).toHaveCount(0);
  });
});
