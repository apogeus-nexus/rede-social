import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.11-03 (AJU-05; D-986, UI-D-983, UI-D-984, T-12.11-08): what is left of Explorar on `/inicio`.
 * The old address `?aba=explorar` redirects to `/explorar` before anything is read, forwarding `reel`
 * (encoded) and nothing else; Início itself draws no chip row and never asks for the banner.
 */

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  hostReads: vi.fn(),
  bootstrapReads: vi.fn(),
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
      permissions: ['social.participate'],
      tenant: { displayName: 'Rede Demo' },
      membership: { role: 'member' },
      modules: [{ key: 'social' }, { key: 'feed' }],
    };
  },
}));
vi.mock('@/lib/tenant-host', () => ({
  getHostTenant: async () => {
    mocks.hostReads();
    return { mode: 'tenant', host: 'rede-demo.test' };
  },
}));
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => mocks.apiFetch(...args) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/platform', () => ({ requirePlatformTenants: vi.fn() }));
vi.mock('@/lib/profile', () => ({ loadOwnProfile: async () => null }));
vi.mock('@/lib/registry', () => ({ homeSlotsFor: async () => [] }));
vi.mock('@/lib/feed-suggestions', () => ({ loadFeedSuggestions: async () => null }));
vi.mock('@/components/profile/ProfileNudgeOnArrival', () => ({
  ProfileNudgeOnArrival: () => null,
}));
vi.mock('@/components/feedback/NoticeToast', () => ({ NoticeToast: () => null }));

const { default: InicioPage } = await import('./page');

type Query = Record<string, string | string[] | undefined>;

async function open(query: Query) {
  try {
    const html = renderToStaticMarkup(await InicioPage({ searchParams: Promise.resolve(query) }));
    return { html, to: null };
  } catch (error) {
    if (error instanceof Redirected) return { html: null, to: error.to };
    throw error;
  }
}

beforeEach(() => {
  mocks.apiFetch.mockReset();
  mocks.hostReads.mockReset();
  mocks.bootstrapReads.mockReset();
});

describe('/inicio?aba=explorar redirects to /explorar, before any read', () => {
  it('goes to /explorar and reads nothing', async () => {
    expect((await open({ aba: 'explorar' })).to).toBe('/explorar');
    expect(mocks.hostReads).not.toHaveBeenCalled();
    expect(mocks.bootstrapReads).not.toHaveBeenCalled();
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it('forwards `reel` and nothing else', async () => {
    expect((await open({ aba: 'explorar', reel: 'x', evil: 'y' })).to).toBe('/explorar?reel=x');
  });

  it('encodes `reel`, so it cannot add a parameter or change the path', async () => {
    const reel = 'a&next=https://exemplo.com/#/..';

    const { to } = await open({ aba: 'explorar', reel });

    expect(to).toBe(`/explorar?reel=${encodeURIComponent(reel)}`);
    expect(new URL(to ?? '', 'http://app.test').pathname).toBe('/explorar');
    expect([...new URL(to ?? '', 'http://app.test').searchParams.keys()]).toEqual(['reel']);
  });

  it('drops a repeated `reel`', async () => {
    expect((await open({ aba: 'explorar', reel: ['a', 'b'] })).to).toBe('/explorar');
  });
});

describe('/inicio stays Início (UI-D-983)', () => {
  it.each<[string, Query]>([
    ['no query', {}],
    ['an unknown tab', { aba: 'xyz' }],
    ['a repeated tab', { aba: ['explorar', 'explorar'] }],
    ['a `reel` alone', { reel: 'x' }],
  ])('%s: no redirect, no chip row, no banner read', async (_name, query) => {
    const { html, to } = await open(query);

    expect(to).toBeNull();
    expect(html).toContain('<h1 class="sr-only">Início</h1>');
    expect(html).not.toContain('role="tablist"');
    expect(html).not.toContain('Explorar');
    expect(html).not.toContain('inicio-find-people');
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });
});
