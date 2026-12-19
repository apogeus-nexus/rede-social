// @vitest-environment node

import { join } from 'node:path';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';

/**
 * 12.12-12 Task 1 (VID-33; D-991, UI-D-1035, UI-D-1036; T-12.12-69): the list page answers `notFound()` on the platform
 * host, without the module and without `videos.manage`; otherwise it draws the header (title, back to Configurações)
 * and hands the list the first page as finished row views, or the error flag when the page could not be read.
 */

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
const mocks = vi.hoisted(() => ({
  mode: 'tenant' as 'tenant' | 'platform',
  permissions: ['videos.manage'] as string[],
  modules: [{ key: 'videos' }] as { key: string }[],
  page: null as unknown,
}));

class NotFound extends Error {}
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new NotFound('notFound');
  },
}));
vi.mock('@/lib/tenant-host', () => ({
  getHostTenant: async () => ({ mode: mocks.mode, host: 'comunidade.exemplo.com.br' }),
}));
vi.mock('@/lib/bootstrap', () => ({
  requireBootstrap: async () => ({ permissions: mocks.permissions, modules: mocks.modules }),
}));
vi.mock('@/lib/videos-manage', () => ({ loadManageVideosPage: async () => mocks.page }));
vi.mock('./actions', () => ({ loadMoreManageAction: vi.fn(), refreshManageAction: vi.fn() }));
vi.mock('./ManageList', () => ({ ManageList: () => null }));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

const { default: Page } = await import('./page');

const UUID = '00000000-0000-4000-8000-000000000001';
const PAGE = {
  items: [
    {
      id: UUID,
      videoId: 'dQw4w9WgXcQ',
      kind: 'long',
      title: 'Aula',
      inSection: true,
      featured: false,
      links: { lesson: 0, live: 0, event: 0 },
    },
  ],
  nextCursor: 'c1',
};

beforeEach(() => {
  mocks.mode = 'tenant';
  mocks.permissions = ['videos.manage'];
  mocks.modules = [{ key: 'videos' }];
  mocks.page = PAGE;
});

describe('/videos/gerenciar: the gate', () => {
  it('answers notFound() on the platform host', async () => {
    mocks.mode = 'platform';
    await expect(Page()).rejects.toBeInstanceOf(NotFound);
  });

  it.each([
    ['a member', []],
    ['support_tenant', ['moderation.manage']],
    ['an admin of other modules', ['tenant.manage', 'feed.post.create']],
  ])('answers notFound() for %s', async (_who, permissions) => {
    mocks.permissions = permissions;
    await expect(Page()).rejects.toBeInstanceOf(NotFound);
  });

  it('answers notFound() when the bootstrap does not list the videos module', async () => {
    mocks.modules = [{ key: 'feed' }];
    await expect(Page()).rejects.toBeInstanceOf(NotFound);
  });
});

describe('/videos/gerenciar: the screen', () => {
  const parts = async () => {
    const tree = (await Page()) as ReactElement;
    const children = (tree.props as { children: ReactElement[] }).children;
    return {
      tree,
      header: children[0] as ReactElement<{ title: string; backHref: string; backLabel: string }>,
      list: children[1] as ReactElement<{
        initialItems: { id: string; href: string }[];
        initialCursor: string | null;
        initialError: boolean;
      }>,
    };
  };

  it('draws the header with the back link to Configurações in the 680px column', async () => {
    const { tree, header } = await parts();
    expect((tree.props as { className: string }).className).toContain('max-w-[680px]');
    expect(header.props).toMatchObject({
      title: 'Vídeos do YouTube',
      backHref: '/configuracoes',
      backLabel: 'Voltar',
    });
  });

  it('hands the list the first page as finished row views, in the API order', async () => {
    const { list } = await parts();
    expect(list.props.initialError).toBe(false);
    expect(list.props.initialCursor).toBe('c1');
    expect(list.props.initialItems).toMatchObject([
      { id: UUID, href: `/videos/gerenciar/${UUID}`, title: 'Aula' },
    ]);
  });

  it('flags the error state when the first page could not be read', async () => {
    mocks.page = null;
    const { list } = await parts();
    expect(list.props.initialError).toBe(true);
    expect(list.props.initialItems).toEqual([]);
  });
});
