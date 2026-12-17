// @vitest-environment node

import { join } from 'node:path';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToReadableStream } from 'react-dom/server.browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';

/**
 * 12.11-05 (AJU-15, UI-D-1003, T-12.11-12): `/perfil/insights` decides by the session's own role on
 * the server, before any read; a member gets their own activity, the administrator the owner panel.
 */

const mocks = vi.hoisted(() => ({
  requireBootstrap: vi.fn(),
  getHostTenant: vi.fn(),
  getMemberActivity: vi.fn(),
  panel: vi.fn(),
}));
const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));

vi.mock('@/lib/bootstrap', () => ({ requireBootstrap: () => mocks.requireBootstrap() }));
vi.mock('@/lib/tenant-host', () => ({ getHostTenant: () => mocks.getHostTenant() }));
vi.mock('@/lib/dashboard', () => ({ getMemberActivity: () => mocks.getMemberActivity() }));
vi.mock('@/components/dashboard/OwnerPanelSection', () => ({
  OwnerPanelSection: (props: unknown) => {
    mocks.panel(props);
    return <i data-owner-panel-marker="" />;
  },
}));
vi.mock('@/components/profile/activity/ActivitySkeleton', () => ({ ActivitySkeleton: () => null }));
vi.mock('@/components/profile/ProfileSection', () => ({
  ProfileSection: ({ id, children }: { id: string; children: ReactNode }) => (
    <section data-profile-section={id}>{children}</section>
  ),
}));
vi.mock('../ProfileActivity', () => ({ ProfileActivity: () => <i data-activity-marker="" /> }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
  useRouter: () => ({ back: () => {}, push: () => {} }),
}));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { default: InsightsPage } = await import('./page');

const bootstrapFor = (role: string) => ({
  membership: { role },
  modules: [],
  permissions: [],
  tenant: { displayName: 'Ana Mentoria', timezone: 'America/Sao_Paulo', branding: {} },
});

async function html(query: Record<string, string> = {}): Promise<string> {
  const ui = await InsightsPage({ searchParams: Promise.resolve(query) });
  const stream = await renderToReadableStream(
    <NextIntlClientProvider locale="pt-BR" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
  await stream.allReady;
  return new Response(stream).text();
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.getHostTenant.mockResolvedValue({ mode: 'tenant', host: 'comunidade.exemplo.com.br' });
});

describe('/perfil/insights', () => {
  it('support_tenant gets not-found, with no read of the numbers', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('support_tenant'));
    await expect(html()).rejects.toThrow('NOT_FOUND');
    expect(mocks.getMemberActivity).not.toHaveBeenCalled();
    expect(mocks.panel).not.toHaveBeenCalled();
  });

  it('a member gets the Insights header, the back link and their own activity only', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('member'));
    const out = await html();
    expect(out).toContain('Insights');
    expect(out).toContain('Voltar');
    expect(out).toContain('data-profile-section="activity"');
    expect(out).toContain('data-activity-marker');
    expect(out).not.toContain('data-owner-panel-marker');
  });

  it('the administrator gets the owner panel with the query, and no member activity', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('admin_tenant'));
    const out = await html({ area: 'membros' });
    expect(out).toContain('data-owner-panel-marker');
    expect(out).not.toContain('data-activity-marker');
    expect(mocks.panel).toHaveBeenCalledWith(
      expect.objectContaining({ query: { area: 'membros' }, tenantName: 'Ana Mentoria' }),
    );
    expect(mocks.getMemberActivity).not.toHaveBeenCalled();
  });

  it('the platform host is sent to /inicio before the bootstrap is read', async () => {
    mocks.getHostTenant.mockResolvedValue({ mode: 'platform', host: 'app.exemplo.com.br' });
    await expect(html()).rejects.toThrow('REDIRECT /inicio');
    expect(mocks.requireBootstrap).not.toHaveBeenCalled();
  });
});
