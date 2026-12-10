// @vitest-environment node

import { join } from 'node:path';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';

/**
 * 12.9-06 Task 1 (D-955, D-956, UI-D-952, BANNER-30, EDGE-BANNER-30; T-12.9-28): the admin screen's page answers
 * `notFound()` on the platform host, for any viewer without `social.banner.manage` and for a 403 `FORBIDDEN`, follows
 * the shipped `(app)` navigation for a session or membership refusal, throws every other failure into the route error
 * screen, and hands the form the view and the nav catalog's own page words.
 */

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
const mocks = vi.hoisted(() => ({
  mode: 'tenant' as 'tenant' | 'platform',
  permissions: ['social.banner.manage'] as string[],
  apiFetch: vi.fn(),
}));

class NotFound extends Error {}
class Redirected extends Error {}
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new NotFound('notFound');
  },
  redirect: (path: string) => {
    throw new Redirected(path);
  },
}));
vi.mock('@/lib/tenant-host', () => ({
  getHostTenant: async () => ({ mode: mocks.mode, host: 'comunidade.exemplo.com.br' }),
}));
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => mocks.apiFetch(...args) }));
vi.mock('@/lib/bootstrap', () => {
  class ApiClientError extends Error {
    constructor(
      public readonly status: number,
      public readonly code: string,
      public readonly details?: Record<string, unknown>,
    ) {
      super(`API ${status} ${code}`);
    }
  }
  return {
    ApiClientError,
    requireBootstrap: async () => ({ permissions: mocks.permissions }),
    bootstrapRedirectPath: (error: { code: string }) =>
      error.code === 'MEMBERSHIP_BLOCKED' ? '/auth/blocked' : null,
  };
});
vi.mock('./actions', () => ({
  saveExplorarBannerAction: vi.fn(),
  setExplorarBannerEnabledAction: vi.fn(),
}));
vi.mock('./BannerForm', () => ({ BannerForm: () => null }));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

const { default: Page } = await import('./page');

const VIEW = {
  enabled: false,
  showing: false,
  reason: null,
  pages: [
    { key: 'loja', available: true },
    { key: 'eventos', available: false },
  ],
  content: {
    imageAssetId: '0b000000-0000-4000-8000-000000000001',
    text: 'Novidade na loja',
    label: 'Saiba mais',
    destinationKind: 'page',
    pageKey: 'loja',
    linkUrl: null,
  },
};

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const refused = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code } }), { status });

type FormProps = { view: typeof VIEW; pageLabels: Record<string, string>; action: unknown };
const formProps = (tree: ReactElement): FormProps => {
  const children = (tree.props as { children: ReactElement[] }).children;
  return (children[1] as ReactElement<FormProps>).props;
};

beforeEach(() => {
  mocks.mode = 'tenant';
  mocks.permissions = ['social.banner.manage'];
  mocks.apiFetch.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('/configuracoes/banner-do-explorar: the gate and the loader', () => {
  it('answers notFound() on the platform host and reads nothing', async () => {
    mocks.mode = 'platform';
    await expect(Page()).rejects.toBeInstanceOf(NotFound);
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it.each([
    ['a member', []],
    ['a moderator', ['moderation.manage', 'members.manage']],
    ['support_tenant', ['moderation.manage']],
    ['an admin without the permission', ['tenant.manage']],
  ])('answers notFound() for %s and reads nothing', async (_who, permissions) => {
    mocks.permissions = permissions;
    await expect(Page()).rejects.toBeInstanceOf(NotFound);
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it('answers notFound() when the API says 403 FORBIDDEN (the permission was lost since the bootstrap)', async () => {
    mocks.apiFetch.mockResolvedValue(refused(403, 'FORBIDDEN'));
    await expect(Page()).rejects.toBeInstanceOf(NotFound);
  });

  it('follows the shipped navigation for a membership refusal, outside the try block', async () => {
    mocks.apiFetch.mockImplementation(async () => refused(403, 'MEMBERSHIP_BLOCKED'));
    const error = await Page().catch((e) => e);
    expect(error).toBeInstanceOf(Redirected);
    expect(error.message).toBe('/auth/blocked');
  });

  it.each([
    ['a 500', () => refused(500, 'INTERNAL')],
    ['a malformed body', () => ok({ nope: true })],
  ])('throws %s into the route error screen, never notFound', async (_what, make) => {
    mocks.apiFetch.mockImplementation(async () => make());
    const error = await Page().catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(NotFound);
    expect(error).not.toBeInstanceOf(Redirected);
  });

  it('a rejected request is a render error too', async () => {
    mocks.apiFetch.mockRejectedValue(new Error('network'));
    await expect(Page()).rejects.toMatchObject({ message: 'network' });
  });

  it('hands the form the view and the nav catalog words of every page in the closed list', async () => {
    mocks.apiFetch.mockResolvedValue(ok(VIEW));
    const props = formProps((await Page()) as ReactElement);
    expect(mocks.apiFetch).toHaveBeenCalledWith('/v1/social/admin/explorar-banner');
    expect(props.view).toEqual(VIEW);
    expect(props.pageLabels).toEqual({
      loja: 'Loja',
      eventos: 'Eventos',
      cursos: 'Cursos',
      comunidades: 'Comunidades',
      reels: 'Reels',
    });
    expect(typeof props.action).toBe('function');
  });
});
