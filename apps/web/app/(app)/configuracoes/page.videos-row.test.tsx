// @vitest-environment node

import { join } from 'node:path';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';

/**
 * 12.12-12 (VID-33; D-991, UI-D-1035; T-12.12-69): the settings page's "Vídeos do YouTube" row sits in the
 * Administração group right after "Banner do Explorar", only for a holder of `videos.manage` while the `videos`
 * module is listed (the composed permission, never a role), and never on the platform host. Its own file so the
 * shipped settings tests keep their mocks untouched.
 */

const mocks = vi.hoisted(() => ({
  requireBootstrap: vi.fn(),
  mode: 'tenant' as 'tenant' | 'platform',
}));
const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));

vi.mock('@/lib/bootstrap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/bootstrap')>()),
  requireBootstrap: () => mocks.requireBootstrap(),
}));
vi.mock('@/lib/tenant-host', () => ({
  getHostTenant: async () => ({ mode: mocks.mode, host: 'comunidade.exemplo.com.br' }),
  TENANT_SLUG_COOKIE: 'tenant_slug',
}));
vi.mock('@/lib/platform', () => ({ requirePlatformTenants: vi.fn() }));
vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_VAPID_PUBLIC_KEY: undefined } }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('../actions', () => ({ logout: vi.fn(), setTheme: vi.fn() }));
vi.mock('@/components/push/PushControls', () => ({ PushSettingRow: () => null }));
vi.mock('@/components/shell/LogoutForm', () => ({
  LogoutForm: ({ children }: { children: ReactNode }) => <form>{children}</form>,
}));
vi.mock('./ActionToast', () => ({ ActionToast: () => null }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

const { default: SettingsPage } = await import('./page');

async function html(): Promise<string> {
  const ui = await SettingsPage({ searchParams: Promise.resolve({}) });
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="pt-BR" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
}

const ROW = 'href="/videos/gerenciar"';

const VIDEOS = { key: 'videos' };
const bootstrapFor = (role: string, permissions: string[], modules: { key: string }[]) => ({
  membership: { role },
  permissions,
  modules,
  tenant: { displayName: 'Ana Mentoria' },
});

beforeEach(() => {
  mocks.requireBootstrap.mockReset();
  mocks.mode = 'tenant';
});

describe('/configuracoes: the Vídeos do YouTube row (UI-D-1035)', () => {
  it('is present for an admin holding videos.manage with the module on, glyph included', async () => {
    mocks.requireBootstrap.mockResolvedValue(
      bootstrapFor('admin_tenant', ['videos.manage'], [VIDEOS]),
    );
    const out = await html();
    expect(out).toContain(ROW);
    expect(out).toContain('Vídeos do YouTube');
    expect(out).toContain('lucide-monitor-play');
  });

  it('sits right after Banner do Explorar and before Formulário de perfil', async () => {
    mocks.requireBootstrap.mockResolvedValue(
      bootstrapFor(
        'admin_tenant',
        ['videos.manage', 'social.banner.manage', 'profile_form.manage'],
        [VIDEOS, { key: 'social' }],
      ),
    );
    const out = await html();
    const banner = out.indexOf('href="/configuracoes/banner-do-explorar"');
    const row = out.indexOf(ROW);
    const form = out.indexOf('href="/configuracoes/formulario-de-perfil"');
    expect(banner).toBeGreaterThan(-1);
    expect(row).toBeGreaterThan(banner);
    expect(form).toBeGreaterThan(row);
  });

  it('draws the Administração group for such a viewer even when no other row would show', async () => {
    mocks.requireBootstrap.mockResolvedValue(
      bootstrapFor('support_tenant', ['videos.manage'], [VIDEOS]),
    );
    const out = await html();
    expect(out).toContain('Administração');
    expect(out).toContain(ROW);
  });

  it.each([
    ['admin_tenant without the permission', 'admin_tenant', [], [VIDEOS]],
    ['a member', 'member', [], [VIDEOS]],
    ['support_tenant without the permission', 'support_tenant', [], [VIDEOS]],
    ['an admin with the permission but the module off', 'admin_tenant', ['videos.manage'], []],
  ])('is absent from the DOM for %s', async (_name, role, permissions, modules) => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor(role, permissions, modules));
    const out = await html();
    expect(out).not.toContain(ROW);
    expect(out).not.toContain('Vídeos do YouTube');
  });

  it('is absent on the platform host', async () => {
    mocks.mode = 'platform';
    const out = await html();
    expect(out).not.toContain(ROW);
  });
});
