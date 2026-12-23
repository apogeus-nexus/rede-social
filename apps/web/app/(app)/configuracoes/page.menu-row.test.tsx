// @vitest-environment node

import { join } from 'node:path';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';

/**
 * 15-05 (MENU-04, MENU-05; D-1084, UI-D-1088, UI-D-1089): the "Menu do app" row of Configurações is drawn at every
 * width (the `md:hidden` class went), only for a holder of `tenant.manage` (the composed permission, never a role),
 * never on the platform host, between Marca and Membros. Its own file so the shipped settings tests keep their mocks.
 * Vitest loads no Tailwind CSS, so the width itself is proven by the e2e row, not here.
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

const ROW = 'data-settings-row="menu"';
const ADDRESS = 'href="/configuracoes/menu"';

const bootstrapFor = (role: string, permissions: string[]) => ({
  membership: { role },
  permissions,
  modules: [],
  tenant: { displayName: 'Ana Mentoria' },
});

/** The opening tag of the element that carries the row's data attribute. */
function wrapperTag(out: string): string {
  const at = out.indexOf(ROW);
  const start = out.lastIndexOf('<', at);
  return out.slice(start, out.indexOf('>', at) + 1);
}

beforeEach(() => {
  mocks.requireBootstrap.mockReset();
  mocks.mode = 'tenant';
});

describe('/configuracoes: the Menu do app row at every width (D-1084, UI-D-1088)', () => {
  it('is present for a holder of tenant.manage: the wrapper, the address and the label', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('admin_tenant', ['tenant.manage']));
    const out = await html();
    expect(out).toContain(ROW);
    expect(out).toContain(ADDRESS);
    expect(out).toContain('Menu do app');
  });

  it('draws the wrapper with no hidden or md:hidden class, the same markup a phone gets', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('admin_tenant', ['tenant.manage']));
    const tag = wrapperTag(await html());
    const classAttr = /class="([^"]*)"/.exec(tag)?.[1] ?? '';
    const tokens = classAttr.split(/\s+/).filter(Boolean);
    expect(tokens).not.toContain('hidden');
    expect(tokens).not.toContain('md:hidden');
  });

  it.each([
    ['member', []],
    ['support_tenant', []],
    ['admin_tenant', ['members.manage']],
  ])('is absent for a %s without tenant.manage', async (role, permissions) => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor(role, permissions));
    const out = await html();
    expect(out).not.toContain(ROW);
    expect(out).not.toContain('/configuracoes/menu');
  });

  it('is absent on the platform host', async () => {
    mocks.mode = 'platform';
    const out = await html();
    expect(out).not.toContain(ROW);
    expect(out).not.toContain('/configuracoes/menu');
    expect(out).not.toContain('Menu do app');
  });

  it('keeps its place: Marca, then Menu do app, then Membros', async () => {
    mocks.requireBootstrap.mockResolvedValue(
      bootstrapFor('admin_tenant', ['tenant.manage', 'members.manage']),
    );
    const out = await html();
    const marca = out.indexOf('href="/configuracoes/marca"');
    const menu = out.indexOf('href="/configuracoes/menu"');
    const membros = out.indexOf('href="/configuracoes/membros"');
    expect(marca).toBeGreaterThan(-1);
    expect(menu).toBeGreaterThan(marca);
    expect(membros).toBeGreaterThan(menu);
  });

  it('reads its label from the catalog and its address as an exact string', () => {
    const app = messages.app as { settings: { rows: { menu: string } } };
    expect(app.settings.rows.menu).toBe('Menu do app');
    expect('/configuracoes/menu').toBe('/configuracoes/menu');
  });
});

describe('the screen keeps its two copy lines on a computer (UI-D-1089)', () => {
  const menu = (messages.admin as { menu: { intro: string; scope: string } }).menu;

  it('says the computer keeps the same menu', () => {
    expect(menu.intro).toBe(
      'Escolha o que aparece na barra de baixo e no topo do app no celular. No computador, o menu continua o mesmo.',
    );
    expect(menu.intro).toContain('No computador, o menu continua o mesmo.');
  });

  it('says it is valid on the phone only, for every member', () => {
    expect(menu.scope).toBe('Vale só no celular. Todos os membros veem este menu.');
  });
});
