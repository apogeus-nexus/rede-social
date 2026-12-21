import { expect, type Page, test } from '@playwright/test';
import googleMessages from '../messages/pt-BR/google.json' with { type: 'json' };
import { closeAdmin } from './admin';
import { expectTenantBrand, hosts, isRemote, users, withoutProfileNudge } from './fixtures';
import { GOOGLE_STUB_URL } from './google-env';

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

test.afterEach(async () => {
  if (!isRemote) await resetStub();
});

test.afterAll(async () => {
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
});
