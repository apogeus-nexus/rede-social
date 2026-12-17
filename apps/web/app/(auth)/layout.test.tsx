import { resolveBranding } from '@rede-social/contracts/branding';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Quick 261217-ody — the public layout renders the background only for a tenant host that saved one;
 * with none (and on platform, generic and failed-lookup hosts) the markup is today's.
 */

const state = vi.hoisted(() => ({ brand: null as unknown }));

vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: string) => (key: string) => `${namespace}.${key}`,
}));
vi.mock('@/lib/host-brand', () => ({ getHostBrand: async () => state.brand }));

const { default: AuthLayout } = await import('./layout');

const YOUTUBE = { type: 'youtube', videoId: 'abcDEF123_-' } as const;
/** Today's `<main>` classes, exactly. */
const PLAIN_MAIN =
  'class="flex min-h-[var(--screen-h)] flex-col items-center justify-center bg-bg p-4"';

function brand(mode: 'tenant' | 'platform' | 'generic', raw: unknown, found = true) {
  return {
    mode,
    host: 'acme.example',
    displayName: mode === 'tenant' ? 'Acme' : null,
    tenant: mode === 'tenant' && found ? { displayName: 'Acme' } : null,
    branding: resolveBranding(raw),
  };
}

const render = async () =>
  renderToStaticMarkup(await AuthLayout({ children: <form data-testid="form" /> }));

beforeEach(() => {
  state.brand = brand('tenant', {});
});

describe('(auth) layout background', () => {
  it('a tenant with a saved background renders it behind the content, on an isolated main', async () => {
    state.brand = brand('tenant', { loginBackground: YOUTUBE });
    const html = await render();
    expect(html).toContain('relative isolate flex');
    expect(html).toContain('youtube-nocookie.com/embed/abcDEF123_-');
    expect(html).toContain('title="common.backgroundVideo"');
    expect(html.indexOf('<iframe')).toBeLessThan(html.indexOf('data-testid="form"'));
  });

  it.each([
    ['a tenant with none', () => brand('tenant', {})],
    ['the platform host', () => brand('platform', {})],
    ['a generic host', () => brand('generic', {})],
    ['a failed lookup on a tenant host', () => brand('tenant', {}, false)],
    ['a non-tenant brand carrying one', () => brand('generic', { loginBackground: YOUTUBE })],
  ])('%s renders today’s main and no background', async (_label, build) => {
    state.brand = build();
    const html = await render();
    expect(html).toContain(PLAIN_MAIN);
    expect(html).not.toContain('<iframe');
    expect(html).not.toContain('<video');
    expect(html).not.toContain('isolate');
  });
});
