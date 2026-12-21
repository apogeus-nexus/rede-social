import { expect, type Page, request, test } from '@playwright/test';
import googleMessages from '../messages/pt-BR/google.json' with { type: 'json' };
import loginMessages from '../messages/pt-BR/login.json' with { type: 'json' };
import {
  allowEmail,
  closeAdmin,
  consentCountForEmail,
  createMember,
  deleteUserByEmail,
  deleteUsersByEmailPrefix,
  disallowEmail,
  identityExistsForEmail,
  membershipForEmail,
} from './admin';
import { collectCspViolations } from './csp-collector';
import {
  expectTenantBrand,
  hosts,
  isRemote,
  login,
  SEED_PASSWORD,
  users,
  withoutProfileNudge,
} from './fixtures';
import { GOOGLE_STUB_URL } from './google-env';
import { withGateOn } from './payments';

/**
 * Phase 14, plan 08 (GOOG-15, D-1066, D-1067): the whole "Entrar com Google" round trip in a real browser,
 * against the stand-in provider the Playwright config starts (`google-env.ts`), the real web, the real API
 * and the local Supabase stack. Nothing here reaches Google: the stand-in plays the person's choices
 * (`queueStub`), the real code does everything else.
 *
 * Local stack only: the stand-in and the API's Google variables exist only in this run's own servers.
 * The page texts come from the shipped catalog, never from literals typed here. A secret is never
 * printed: cookies and addresses are read to assert on them and nothing is logged.
 */

test.describe.configure({ timeout: 120_000 });

const API = process.env.API_URL ?? 'http://127.0.0.1:8787';
const DEMO_HOST = new URL(hosts.demo).hostname;
const PREFIX = 'gg-e2e-';
const RUN = Date.now().toString(36);
const failedLine = googleMessages.google.failed;
const loginName = googleMessages.google.login;
const signupName = googleMessages.google.signup;

/** A throwaway address and Google subject for one case; never a seeded one. */
function person(label: string): { email: string; sub: string } {
  return {
    email: `${PREFIX}${RUN}-${label}@rede-demo.local`,
    sub: `stub-sub-${RUN}-${label}`,
  };
}

/** Removes everything a case may have left for one address (identity, membership, consents, access). */
async function forget(email: string): Promise<void> {
  await deleteUserByEmail(email);
  await disallowEmail(email);
}

type Scenario =
  | 'new'
  | 'existing'
  | 'unconfirmed'
  | 'unverified-email'
  | 'wrong-nonce'
  | 'cancelled';

/** Queues what the stand-in plays on the NEXT visit of the person to Google's screen. */
async function queueStub(
  scenario: Scenario,
  person: { email?: string; name?: string; sub?: string } = {},
): Promise<void> {
  const res = await fetch(`${GOOGLE_STUB_URL}/__next`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ scenario, ...person }),
  });
  expect(res.status, 'the stand-in accepts the queued scenario').toBe(204);
}

async function resetStub(): Promise<void> {
  const res = await fetch(`${GOOGLE_STUB_URL}/__reset`, { method: 'POST' });
  expect(res.status).toBe(204);
}

/** Every committed document of the tab, in order: the addresses its history would hold. */
function recordDocuments(page: Page): () => string[] {
  const seen: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) seen.push(frame.url());
  });
  return () => [...seen];
}

test.beforeAll(async () => {
  if (isRemote) return;
  // A reused API (`reuseExistingServer`) keeps the environment it was started with. If it was started
  // without the Google variables every case below would fail for a reason that has nothing to do with
  // the code, so say so in plain words instead of failing (or skipping) quietly.
  let enabled: unknown;
  try {
    const res = await fetch(`${API}/v1/public/tenants/by-host?host=${DEMO_HOST}`);
    enabled = ((await res.json()) as { googleEnabled?: unknown }).googleEnabled;
  } catch {
    throw new Error(`The API did not answer at ${API}. Start the local stack and run again.`);
  }
  if (enabled !== true) {
    throw new Error(
      'The API that is already running has Google OFF. Stop the API process that is running (the one on port 8787) and run the specs again: Playwright starts its own API with the stand-in Google.',
    );
  }
});

test.beforeAll(async () => {
  if (!isRemote) await deleteUsersByEmailPrefix(PREFIX);
});

test.afterEach(async () => {
  if (!isRemote) await resetStub();
});

test.afterAll(async () => {
  if (!isRemote) await deleteUsersByEmailPrefix(PREFIX);
  await closeAdmin();
});

test.describe('Google sign-in against the stand-in', () => {
  test.skip(isRemote, 'local stack only: the stand-in Google exists only in this run');

  test('an existing member signs in with the Google link and lands on /inicio with no ticket left behind', async ({
    page,
    context,
  }) => {
    await withoutProfileNudge(page);
    const documents = recordDocuments(page);
    // The seeded member is signed in only: a confirmed account is the same account and nothing is written.
    await queueStub('existing', {
      email: users.demoMember,
      name: 'Nome do Google',
      sub: `stub-sub-e2e-${crypto.randomUUID().slice(0, 8)}`,
    });

    await page.goto('/entrar');
    const link = page.getByRole('link', { name: googleMessages.google.login });
    await expect(link).toBeVisible();

    await link.click();

    await expect(page).toHaveURL(`${hosts.demo}/inicio`, { timeout: 30_000 });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Início');
    await expectTenantBrand(page, 'Rede Demo');

    const cookies = await context.cookies();
    const session = cookies.filter((c) => c.name.startsWith('sb-'));
    expect(session.length).toBeGreaterThan(0);
    for (const cookie of session) expect(cookie.httpOnly, `${cookie.name} httpOnly`).toBe(true);
    expect(
      cookies.find((c) => c.name === 'google_bind'),
      'the bind cookie is spent',
    ).toBeUndefined();

    // No ticket and no token in the final address nor in any document the tab committed.
    expect(new URL(page.url()).search).toBe('');
    for (const address of documents()) {
      expect(address).not.toMatch(/ticket=|token_hash=/);
    }
  });
  test('a new person lands on Participar with the Google name, joins with both consents and lands on /inicio', async ({
    page,
  }) => {
    const { email, sub } = person('new');
    try {
      // The local access hooks refuse a token for an e-mail with no usable access, so the address is
      // released first (the tenant's gate is off, so this is the hooks' rule and not the product's).
      await allowEmail(email);
      await withoutProfileNudge(page);
      await queueStub('new', { email, name: 'Maria do Google', sub });

      await page.goto('/entrar');
      await page.getByRole('link', { name: loginName }).click();

      await expect(page).toHaveURL(`${hosts.demo}/participar`, { timeout: 30_000 });
      await expect(page.locator('#name')).toHaveValue('Maria do Google');
      // Google proved who the person is, nothing more: no membership and no consent exist yet (D-1058).
      expect(await membershipForEmail(email)).toBeNull();
      expect(await consentCountForEmail(email)).toBe(0);

      await page.locator('#acceptRules').check();
      await page.locator('#acceptTerms').check();
      await page.getByRole('button', { name: 'Participar', exact: true }).click();

      await expect(page).toHaveURL(`${hosts.demo}/inicio`, { timeout: 30_000 });
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Início', {
        timeout: 20_000,
      });
      expect(await membershipForEmail(email)).toEqual({ role: 'member', status: 'active' });
      expect(await consentCountForEmail(email)).toBe(2);
    } finally {
      await forget(email);
    }
  });

  for (const origem of ['entrar', 'cadastro'] as const) {
    for (const scenario of ['cancelled', 'wrong-nonce', 'unverified-email'] as const) {
      test(`${scenario} from /${origem} ends on the same page with the one failure line and no account`, async ({
        page,
      }) => {
        const { email, sub } = person(`${scenario}-${origem}`);
        try {
          await withoutProfileNudge(page);
          await queueStub(scenario, { email, name: 'Pessoa de Teste', sub });

          await page.goto(`/${origem}`);
          await page
            .getByRole('link', { name: origem === 'entrar' ? loginName : signupName })
            .click();

          await expect(page).toHaveURL(`${hosts.demo}/${origem}?erro=google`, {
            timeout: 30_000,
          });
          // `p[role=alert]`: Next's route announcer is also role=alert.
          await expect(page.locator('p[role="alert"]')).toHaveCount(1);
          await expect(page.locator('p[role="alert"]')).toHaveText(failedLine);
          // The way to try again is still there: the Google link and the e-mail field.
          await expect(
            page.getByRole('link', { name: origem === 'entrar' ? loginName : signupName }),
          ).toBeVisible();
          await expect(page.locator('#email')).toBeEnabled();

          expect(await identityExistsForEmail(email), 'no account was created').toBe(false);
          const cookies = await page.context().cookies();
          expect(cookies.filter((c) => c.name.startsWith('sb-'))).toHaveLength(0);
        } finally {
          await forget(email);
        }
      });
    }
  }

  test('the access gate refuses a person with no active access and lets one with access in', async ({
    page,
  }) => {
    const refused = person('gate-no');
    const allowed = person('gate-yes');
    try {
      await withGateOn('rede-demo', async () => {
        await withoutProfileNudge(page);
        // No active access: the existing notice on the page the person started from, and no account.
        await queueStub('new', { email: refused.email, name: 'Sem Acesso', sub: refused.sub });
        await page.goto('/entrar');
        await page.getByRole('link', { name: loginName }).click();
        await expect(page).toHaveURL(`${hosts.demo}/entrar?erro=nao-liberado`, {
          timeout: 30_000,
        });
        await expect(page.locator('[role="alert"]').filter({ hasText: 'Seu acesso' })).toHaveText(
          loginMessages.login.notAllowed,
        );
        expect(await identityExistsForEmail(refused.email), 'no account was created').toBe(false);

        // An active access: the same trip ends signed in (a new person goes on to Participar).
        await allowEmail(allowed.email);
        await queueStub('new', { email: allowed.email, name: 'Com Acesso', sub: allowed.sub });
        await page.goto('/entrar');
        await page.getByRole('link', { name: loginName }).click();
        await expect(page).toHaveURL(`${hosts.demo}/participar`, { timeout: 30_000 });
        expect(await identityExistsForEmail(allowed.email)).toBe(true);
      });
    } finally {
      await forget(refused.email);
      await forget(allowed.email);
    }
  });

  test('the concluir address is useless a second time, in a fresh browser and in the same one', async ({
    browser,
  }) => {
    const { email, sub } = person('replay');
    const context = await browser.newContext();
    try {
      await createMember(email, SEED_PASSWORD, 'rede-demo');
      const page = await context.newPage();
      await withoutProfileNudge(page);
      let concluir: string | undefined;
      page.on('request', (r) => {
        if (new URL(r.url()).pathname === '/auth/google/concluir') concluir ??= r.url();
      });
      await queueStub('existing', { email, name: 'Quem Volta', sub });

      await page.goto(`${hosts.demo}/entrar`);
      await page.getByRole('link', { name: loginName }).click();
      await expect(page).toHaveURL(`${hosts.demo}/inicio`, { timeout: 30_000 });
      expect(concluir, 'the trip went through the concluir address').toBeDefined();

      // A fresh browser has no bind cookie: the address alone signs nobody in.
      const fresh = await browser.newContext();
      try {
        const other = await fresh.newPage();
        await other.goto(concluir as string);
        await expect(other).toHaveURL(`${hosts.demo}/entrar?erro=google`, { timeout: 30_000 });
        await expect(other.locator('p[role="alert"]')).toHaveText(failedLine);
        const cookies = await fresh.cookies();
        expect(cookies.filter((c) => c.name.startsWith('sb-'))).toHaveLength(0);
      } finally {
        await fresh.close();
      }

      // The same browser: the bind cookie was spent by the first trip, so the second one fails too.
      const again = await context.newPage();
      await again.goto(concluir as string);
      await expect(again.locator('p[role="alert"]')).toHaveText(failedLine);
    } finally {
      await context.close();
      await forget(email);
    }
  });

  test('the start answer hands the browser a host-only HttpOnly bind cookie and the stand-in address', async () => {
    // Node's resolver does not special-case `*.localhost`: the loopback address carries the host header.
    const api = await request.newContext({
      baseURL: 'http://127.0.0.1:3000',
      extraHTTPHeaders: { host: new URL(hosts.demo).host },
    });
    try {
      const res = await api.get('/auth/google?origem=entrar', { maxRedirects: 0 });
      expect(res.status()).toBe(303);
      expect(res.headers().location ?? '').toMatch(
        new RegExp(`^${GOOGLE_STUB_URL.replace(/[.]/g, '\\.')}/authorize\\?`),
      );
      const bind = res
        .headersArray()
        .filter((h) => h.name.toLowerCase() === 'set-cookie')
        .flatMap((h) => h.value.split('\n'))
        .find((v) => v.startsWith('google_bind='));
      expect(bind, 'the start answer sets the bind cookie').toBeDefined();
      expect(bind).toMatch(/;\s*HttpOnly/i);
      expect(bind).toMatch(/;\s*Path=\/auth\/google(;|$)/i);
      expect(bind).toMatch(/;\s*SameSite=Lax/i);
      expect(bind).not.toMatch(/;\s*Domain=/i);
    } finally {
      await api.dispose();
    }
  });

  test('the platform host shows no Google link and the tenant sign-up shows it above the form', async ({
    page,
  }) => {
    await page.goto(`${hosts.platform}/entrar`);
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.getByRole('link', { name: loginName })).toHaveCount(0);
    await expect(page.getByRole('link', { name: signupName })).toHaveCount(0);

    await page.goto(`${hosts.demo}/cadastro`);
    const link = page.getByRole('link', { name: signupName });
    await expect(link).toBeVisible();
    const linkBox = await link.boundingBox();
    const formBox = await page.locator('#name').boundingBox();
    expect(linkBox && formBox && linkBox.y < formBox.y, 'the link sits above the form').toBe(true);
  });

  test('the whole round trip of an existing member breaks no content security policy', async ({
    page,
  }) => {
    await withoutProfileNudge(page);
    const violations = await collectCspViolations(page);
    await queueStub('existing', {
      email: users.demoMember,
      name: 'Nome do Google',
      sub: `stub-sub-csp-${RUN}`,
    });

    await page.goto('/entrar');
    await page.getByRole('link', { name: loginName }).click();
    await expect(page).toHaveURL(`${hosts.demo}/inicio`, { timeout: 30_000 });
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Início');
    expect(violations()).toEqual([]);
  });

  test('the password login still works in the same page that now carries the Google link', async ({
    page,
  }) => {
    await page.goto('/entrar');
    await expect(page.getByRole('link', { name: loginName })).toBeVisible();
    await login(page, users.demoMember, SEED_PASSWORD);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Início');
    await expectTenantBrand(page, 'Rede Demo');
  });
});
