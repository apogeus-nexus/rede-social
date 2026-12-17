import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.11-03 (AJU-05; D-986, UI-D-982..984): the `/explorar` page, its gate and its order. 12.9-05
 * (BANNER-24, BANNER-28, BANNER-29; UI-D-938, UI-D-941, UI-D-943): what it does with the Explorar
 * banner; those cases moved here with the page from `/inicio?aba=explorar`.
 *
 * The page is an async server component: it is called directly with its collaborators mocked and the
 * element it returns is rendered to static markup with the REAL pt-BR catalog. `ExplorarBody`, which
 * owns the stories row and the feed, is a stub of fixed markup (`data-testid="explorar-body"`; its
 * own empty and error cards have their suites). The banner read is the REAL `loadExplorarBanner`,
 * over a mocked transport, so a rejected request travels the real silent path.
 *
 * What the page owns:
 *  - the gate, on the server, BEFORE any read: the platform host and a viewer without Explorar go to
 *    `/inicio`;
 *  - order: screen-reader h1, "Encontrar pessoas" (a member's only), banner, then the
 *    stories-and-feed body; no header, no chip row;
 *  - the banner is awaited BEFORE the `Suspense`, so it is part of the first paint and outside the
 *    skeleton;
 *  - no banner or a failed read leaves the page without it.
 */

const mocks = vi.hoisted(() => ({
  permissions: ['social.participate'] as string[],
  modules: [{ key: 'social' }, { key: 'feed' }] as { key: string }[],
  hostMode: 'tenant' as 'tenant' | 'platform',
  apiFetch: vi.fn(),
  bootstrapReads: vi.fn(),
  feedFails: false,
}));

class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirect:${to}`);
  }
}
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Redirected(to);
  },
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
  requireBootstrap: async () => {
    mocks.bootstrapReads();
    return {
      permissions: mocks.permissions,
      tenant: { displayName: 'Rede Demo' },
      membership: { role: 'member' },
      modules: mocks.modules,
    };
  },
}));
vi.mock('@/lib/tenant-host', () => ({
  getHostTenant: async () => ({ mode: mocks.hostMode, host: 'rede-demo.test' }),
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
vi.mock('@/app/(app)/inicio/ExplorarBody', () => ({
  ExplorarBody: () =>
    mocks.feedFails ? (
      <div data-testid="explorar-body" data-feed-error />
    ) : (
      <div data-testid="explorar-body" />
    ),
}));

const { default: ExplorarPage } = await import('./page');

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

async function tree(): Promise<ReactElement<{ children?: unknown }>> {
  return (await ExplorarPage()) as ReactElement<{ children?: unknown }>;
}
async function render(): Promise<string> {
  return renderToStaticMarkup(await tree());
}
const redirectedTo = () =>
  render().then(
    () => null,
    (error: unknown) => (error instanceof Redirected ? error.to : Promise.reject(error)),
  );
const bannerCalls = () => mocks.apiFetch.mock.calls.filter(([path]) => path === BANNER_PATH);

const HEADING = '<h1 class="sr-only">Explorar</h1>';
/** A moderator's page with no banner, written out: the heading, the body, and nothing else. */
const BARE = `<div class="flex flex-col gap-3">${HEADING}<div data-testid="explorar-body"></div></div>`;

beforeEach(() => {
  mocks.permissions = ['social.participate'];
  mocks.modules = [{ key: 'social' }, { key: 'feed' }];
  mocks.hostMode = 'tenant';
  mocks.feedFails = false;
  mocks.bootstrapReads.mockReset();
  mocks.apiFetch.mockReset();
  respond(200, { banner: BANNER });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('/explorar: the server gate, before any read (D-986, UI-D-984, T-12.11-07)', () => {
  it('the platform host is sent to /inicio without reading anything', async () => {
    mocks.hostMode = 'platform';

    expect(await redirectedTo()).toBe('/inicio');
    expect(mocks.bootstrapReads).not.toHaveBeenCalled();
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it.each([
    ['support_tenant (neither permission)', ['chat.support.reply'], ['social', 'feed']],
    ['a member of a tenant with social off', ['social.participate'], ['feed']],
    ['a moderator of a tenant with social off', ['moderation.manage'], ['feed']],
  ])('%s is sent to /inicio and the API is never asked', async (_who, permissions, modules) => {
    mocks.permissions = permissions;
    mocks.modules = modules.map((key) => ({ key }));

    expect(await redirectedTo()).toBe('/inicio');
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it.each([['social.participate'], ['moderation.manage']])(
    'a viewer holding %s stays (positive control)',
    async (permission) => {
      mocks.permissions = [permission];

      expect(await redirectedTo()).toBeNull();
    },
  );
});

describe('/explorar: what it draws, top to bottom (UI-D-982, UI-D-983)', () => {
  it('a member sees the h1, "Encontrar pessoas", the banner and the stories-and-feed body, in order', async () => {
    const html = await render();

    const heading = html.indexOf(HEADING);
    const find = html.indexOf('data-testid="inicio-find-people"');
    const card = html.indexOf('href="/loja"');
    const body = html.indexOf('data-testid="explorar-body"');
    expect(heading).toBeGreaterThan(-1);
    expect(find).toBeGreaterThan(heading);
    expect(card).toBeGreaterThan(find);
    expect(body).toBeGreaterThan(card);
    // No PageHeader and no chip row.
    expect(html).not.toContain('<header');
    expect(html).not.toContain('role="tablist"');
  });

  it('the find row is right-aligned and keeps its two forms, the icon one named by the same words', async () => {
    const html = await render();

    expect(html).toContain('<div class="flex justify-end px-4 pt-3 md:px-0">');
    expect(html).toContain('data-testid="inicio-find-people-icon"');
    expect(html).toContain('aria-label="Encontrar pessoas"');
    expect(html.match(/href="\/membros"/g)).toHaveLength(2);
  });

  it('a moderator (no social.participate) gets no find row', async () => {
    mocks.permissions = ['moderation.manage'];

    const html = await render();

    expect(html).not.toContain('inicio-find-people');
    expect(html).not.toContain('href="/membros"');
    expect(html).toContain('data-testid="explorar-body"');
  });
});

describe('/explorar: the banner (UI-D-938)', () => {
  it('1. a viewer with Explorar sees the card with its words, read once', async () => {
    const html = await render();

    expect(html).toContain('Novidade na loja');
    expect(html).toContain('Saiba mais');
    expect(bannerCalls()).toHaveLength(1);
  });

  it('2. in the element tree the banner is awaited here, outside the Suspense', async () => {
    const root = await tree();
    const kids = (
      Array.isArray(root.props.children) ? root.props.children : [root.props.children]
    ).filter(
      (child: unknown) => child !== null && child !== false && child !== undefined,
    ) as ReactElement<{ className?: string }>[];

    // [h1, find row, banner wrapper, Suspense]: the banner is not the Suspense's child.
    expect(kids).toHaveLength(4);
    expect(kids[2]?.props.className).toBe('px-4 md:px-0');
    expect(String(kids[3]?.type)).toContain('suspense');
  });

  it('3. the wrapper adds the phone gutter and no width: px-4 on a phone, none from md', async () => {
    const html = await render();

    expect(html).toContain('<div class="px-4 md:px-0"><a ');
  });
});

describe('/explorar: an external banner (UI-D-939, UI-D-954)', () => {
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

describe('/explorar: no banner is the page without it (UI-D-941, BANNER-29)', () => {
  it('5. { banner: null } leaves no wrapper and no reserved space', async () => {
    respond(200, { banner: null });
    mocks.permissions = ['moderation.manage'];

    expect(await render()).toBe(BARE);
  });

  it.each([
    ['a rejected request', () => mocks.apiFetch.mockRejectedValue(new TypeError('down'))],
    ['a 404', () => respond(404, { error: { code: 'NOT_FOUND' } })],
    ['a 500', () => respond(500, { error: { code: 'INTERNAL' } })],
    ['a malformed body', () => respond(200, 'not json')],
    ['a body with an extra key', () => respond(200, { banner: { ...BANNER, enabled: true } })],
  ])('6. %s: the page does not throw and renders without the card', async (_name, arrange) => {
    arrange();
    mocks.permissions = ['moderation.manage'];

    expect(await render()).toBe(BARE);
    expect(console.error).toHaveBeenCalledWith('explorar_banner_failed', expect.anything());
  });

  it('7. positive control: the same page with a banner shows the card', async () => {
    mocks.permissions = ['moderation.manage'];

    expect(await render()).not.toBe(BARE);
    expect(await render()).toContain('href="/loja"');
  });
});

describe('/explorar: the banner and the feed are independent (UI-D-941)', () => {
  it('8. the feed showing its own error card leaves the banner above it', async () => {
    mocks.feedFails = true;

    const html = await render();

    expect(html.indexOf('href="/loja"')).toBeGreaterThan(-1);
    expect(html.indexOf('href="/loja"')).toBeLessThan(html.indexOf('data-feed-error'));
  });

  it('9. a failed banner read leaves the feed body in place', async () => {
    mocks.apiFetch.mockRejectedValue(new TypeError('down'));

    expect(await render()).toContain('data-testid="explorar-body"');
  });
});
