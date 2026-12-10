import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.9-05 (BANNER-24, BANNER-28, BANNER-29; UI-D-938, UI-D-941, UI-D-943): what `/inicio?aba=explorar`
 * does with the Explorar banner.
 *
 * The page is an async server component: it is called directly with its collaborators mocked and the
 * element it returns is rendered to static markup with the REAL pt-BR catalog. Three collaborators
 * are stubs of fixed markup so the ORDER and the SHAPE are what is asserted: the chip row
 * (`data-testid="chips"`), and `ExplorarBody`, which owns the stories row and the feed, drawn as
 * `data-testid="explorar-body"` (its own empty and error cards have their suites). The banner read
 * is the REAL `loadExplorarBanner`, over a mocked transport, so a rejected request travels the real
 * silent path.
 *
 * What the page owns:
 *  - order: chip row, banner, then the stories-and-feed body; the chip row stays the first child
 *    after the screen-reader heading and the banner is the only node between it and the body;
 *  - the banner is awaited BEFORE the `Suspense`, so it is part of the first paint and the skeleton
 *    is never edited (`ExplorarSkeleton.tsx` and `ExplorarBody.tsx` are untouched);
 *  - no banner, a failed read, a viewer without Explorar and the Início tab leave today's markup and
 *    the last two never even ask the API.
 */

const mocks = vi.hoisted(() => ({
  permissions: ['social.participate'] as string[],
  modules: [{ key: 'social' }, { key: 'feed' }] as { key: string }[],
  apiFetch: vi.fn(),
  feedFails: false,
}));

vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const { join } = await import('node:path');
  const { loadMessages } = await import('@/i18n/messages');
  const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});
vi.mock('@/lib/bootstrap', () => ({
  requireBootstrap: async () => ({
    permissions: mocks.permissions,
    tenant: { displayName: 'Rede Demo' },
    membership: { role: 'member' },
    modules: mocks.modules,
  }),
}));
vi.mock('@/lib/tenant-host', () => ({
  getHostTenant: async () => ({ mode: 'tenant', host: 'rede-demo.test' }),
}));
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => mocks.apiFetch(...args) }));
vi.mock('@/lib/env', () => ({
  env: {
    API_URL: 'http://api.test',
    PLATFORM_HOST: 'rede-social.test',
    NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
  },
}));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/platform', () => ({ requirePlatformTenants: vi.fn() }));
vi.mock('@/lib/profile', () => ({ loadOwnProfile: async () => null }));
vi.mock('@/lib/registry', () => ({ homeSlotsFor: async () => [] }));
vi.mock('@/lib/feed-suggestions', () => ({ loadFeedSuggestions: async () => null }));
vi.mock('@/components/profile/ProfileNudgeOnArrival', () => ({
  ProfileNudgeOnArrival: () => null,
}));
vi.mock('@/components/feedback/NoticeToast', () => ({ NoticeToast: () => null }));
vi.mock('./InicioTabs', () => ({
  InicioTabs: () => <nav data-testid="chips" />,
}));
vi.mock('./ExplorarBody', () => ({
  ExplorarBody: () =>
    mocks.feedFails ? (
      <div data-testid="explorar-body" data-feed-error />
    ) : (
      <div data-testid="explorar-body" />
    ),
}));

const { default: InicioPage } = await import('./page');

const IMAGE = '0e000000-0000-4000-8000-000000000001';
const BANNER = {
  imageAssetId: IMAGE,
  text: 'Novidade na loja',
  label: 'Saiba mais',
  href: '/loja',
  external: false,
};
const BANNER_PATH = '/v1/social/explorar-banner';

function answer(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}
/** Every call gets its OWN `Response`: a body can be read once, and a test may render twice. */
function respond(status: number, body: unknown) {
  mocks.apiFetch.mockImplementation(async () => answer(status, body));
}

async function tree(aba?: string): Promise<ReactElement<{ children?: unknown }>> {
  return (await InicioPage({
    searchParams: Promise.resolve(aba ? { aba } : {}),
  })) as ReactElement<{ children?: unknown }>;
}
async function render(aba = 'explorar'): Promise<string> {
  return renderToStaticMarkup(await tree(aba));
}
const bannerCalls = () => mocks.apiFetch.mock.calls.filter(([path]) => path === BANNER_PATH);

/** Today's Explorar column, written out: the heading, the chip row, the body, and nothing else. */
const TODAY =
  '<div class="flex flex-col gap-3"><h1 class="sr-only">Início</h1><nav data-testid="chips"></nav><div data-testid="explorar-body"></div></div>';

beforeEach(() => {
  mocks.permissions = ['social.participate'];
  mocks.modules = [{ key: 'social' }, { key: 'feed' }];
  mocks.feedFails = false;
  mocks.apiFetch.mockReset();
  respond(200, { banner: BANNER });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('/inicio?aba=explorar: the banner (UI-D-938)', () => {
  it('1. a viewer with Explorar sees the card between the chip row and the stories-and-feed body', async () => {
    const html = await render();

    const chips = html.indexOf('data-testid="chips"');
    const card = html.indexOf('href="/loja"');
    const body = html.indexOf('data-testid="explorar-body"');
    expect(chips).toBeGreaterThan(-1);
    expect(card).toBeGreaterThan(chips);
    expect(body).toBeGreaterThan(card);
    expect(html).toContain('Novidade na loja');
    expect(html).toContain('Saiba mais');
    expect(bannerCalls()).toHaveLength(1);
  });

  it('2. in the element tree the banner wrapper is the only node between the chip row and the Suspense', async () => {
    const root = await tree('explorar');
    const kids = (
      Array.isArray(root.props.children) ? root.props.children : [root.props.children]
    ).filter(
      (child: unknown) => child !== null && child !== false && child !== undefined,
    ) as ReactElement<{ className?: string }>[];

    // [h1, chips, banner wrapper, Suspense]: the chip row is still the first child after the heading,
    // and the banner is awaited here, OUTSIDE the Suspense (it is not the Suspense's child).
    expect(kids).toHaveLength(4);
    expect(kids[1]?.props).toBeDefined();
    expect(kids[2]?.props.className).toBe('px-4 md:px-0');
    expect(String(kids[3]?.type)).toContain('suspense');
  });

  it('3. the wrapper adds the phone gutter and no width: px-4 on a phone, none from md', async () => {
    const html = await render();

    expect(html).toContain('<div class="px-4 md:px-0"><a ');
  });
});

describe('/inicio?aba=explorar: an external banner (UI-D-939, UI-D-954)', () => {
  it('4. a link outside the app is the same card, opening in a new tab with the hidden suffix from the catalog', async () => {
    respond(200, { banner: { ...BANNER, href: 'https://exemplo.com/oferta', external: true } });

    const html = await render();

    expect(html).toContain('href="https://exemplo.com/oferta"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('(abre em uma nova aba)');
    // The app-page card carries no suffix: the positive control beside it.
    respond(200, { banner: BANNER });
    expect(await render()).not.toContain('abre em uma nova aba');
  });
});

describe("/inicio?aba=explorar: no banner is today's page (UI-D-941, BANNER-29)", () => {
  it("5. { banner: null } leaves exactly today's markup, byte for byte", async () => {
    respond(200, { banner: null });

    expect(await render()).toBe(TODAY);
  });

  it.each([
    ['a rejected request', () => mocks.apiFetch.mockRejectedValue(new TypeError('down'))],
    ['a 404', () => respond(404, { error: { code: 'NOT_FOUND' } })],
    ['a 500', () => respond(500, { error: { code: 'INTERNAL' } })],
    ['a malformed body', () => respond(200, 'not json')],
    ['a body with an extra key', () => respond(200, { banner: { ...BANNER, enabled: true } })],
  ])("6. %s: the page does not throw and renders today's markup", async (_name, arrange) => {
    arrange();

    expect(await render()).toBe(TODAY);
    expect(console.error).toHaveBeenCalledWith('explorar_banner_failed', expect.anything());
  });

  it('7. positive control: the same page with a banner shows the card', async () => {
    expect(await render()).not.toBe(TODAY);
    expect(await render()).toContain('href="/loja"');
  });

  it('8. a viewer without Explorar (support_tenant, social off) never asks for the banner and sees none', async () => {
    mocks.permissions = ['support.chat.reply'];
    const supportHtml = await render();
    mocks.permissions = ['social.participate'];
    mocks.modules = [{ key: 'feed' }];
    const socialOffHtml = await render();

    expect(bannerCalls()).toHaveLength(0);
    for (const html of [supportHtml, socialOffHtml]) {
      expect(html).not.toContain('href="/loja"');
      expect(html).not.toContain('data-testid="chips"');
    }
  });

  it('9. the Início tab never asks for the banner', async () => {
    const html = await render('inicio');

    expect(bannerCalls()).toHaveLength(0);
    expect(html).not.toContain('href="/loja"');
  });
});

describe('/inicio?aba=explorar: the banner and the feed are independent (UI-D-941)', () => {
  it('10. the feed showing its own error card leaves the banner above it', async () => {
    mocks.feedFails = true;

    const html = await render();

    expect(html.indexOf('href="/loja"')).toBeGreaterThan(-1);
    expect(html.indexOf('href="/loja"')).toBeLessThan(html.indexOf('data-feed-error'));
  });

  it('11. a failed banner read leaves the feed body in place', async () => {
    mocks.apiFetch.mockRejectedValue(new TypeError('down'));

    expect(await render()).toContain('data-testid="explorar-body"');
  });
});
