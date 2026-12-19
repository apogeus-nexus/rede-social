// @vitest-environment node

import { join } from 'node:path';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';

/**
 * 12.12-10 Task 1 (VID-32, VID-37; D-995, D-998, UI-D-1014, UI-D-1051): the list page answers `notFound()` for a
 * bootstrap without the `videos` module and otherwise draws the header "Vídeos" with the back link to `/inicio`
 * and the list. The header's `trailing` slot stays empty (plan 12 owns it).
 */

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
const mocks = vi.hoisted(() => ({
  modules: [{ key: 'videos' }] as { key: string }[],
  permissions: [] as string[],
  page: null as null | { items: unknown[]; nextCursor: string | null },
  loadVideosPage: vi.fn(),
}));

class NotFound extends Error {}
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new NotFound('notFound');
  },
}));
vi.mock('@/lib/bootstrap', () => ({
  requireBootstrap: async () => ({
    modules: mocks.modules,
    permissions: mocks.permissions,
    tenant: { displayName: 'Rede Demo' },
  }),
}));
vi.mock('@/lib/videos', () => ({
  loadVideosPage: (...args: unknown[]) => {
    mocks.loadVideosPage(...args);
    return Promise.resolve(mocks.page);
  },
}));
vi.mock('./VideosList', () => ({ VideosList: () => null }));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

const { default: Page } = await import('./page');

const ID = '0e000000-0000-4000-8000-000000000001';

beforeEach(() => {
  mocks.modules = [{ key: 'videos' }];
  mocks.permissions = [];
  mocks.page = { items: [], nextCursor: null };
  mocks.loadVideosPage.mockReset();
});

function parts(tree: ReactElement) {
  const children = (tree.props as { children: ReactElement[] }).children;
  return {
    header: children[0] as ReactElement<Record<string, unknown>>,
    list: children[1] as ReactElement<Record<string, unknown>>,
  };
}

describe('/videos: the gate and the header', () => {
  it('answers notFound() when the bootstrap does not list the videos module, with no read', async () => {
    mocks.modules = [{ key: 'feed' }];
    await expect(Page()).rejects.toBeInstanceOf(NotFound);
    expect(mocks.loadVideosPage).not.toHaveBeenCalled();
  });

  it('draws the title "Vídeos" with the back link to /inicio and nothing in the trailing slot', async () => {
    const { header } = parts((await Page()) as ReactElement);
    expect(header.props).toMatchObject({
      title: 'Vídeos',
      backHref: '/inicio',
      backLabel: 'Voltar',
    });
    expect(header.props.trailing).toBeUndefined();
  });
});

describe('/videos: the "Gerenciar vídeos" header button (12.12-12, VID-19)', () => {
  it('is drawn in the trailing slot only for a viewer holding videos.manage, as a 44px link to the list', async () => {
    mocks.permissions = ['videos.manage'];
    const { header } = parts((await Page()) as ReactElement);
    const trailing = header.props.trailing as ReactElement<Record<string, unknown>>;
    expect(trailing).toBeTruthy();
    expect(trailing.props.href).toBe('/videos/gerenciar');
    expect(trailing.props['aria-label']).toBe('Gerenciar vídeos');
    expect(String(trailing.props.className)).toContain('size-11');
  });

  it('is not drawn for a viewer without the permission', async () => {
    mocks.permissions = ['videos.read'];
    const { header } = parts((await Page()) as ReactElement);
    expect(header.props.trailing).toBeUndefined();
  });
});

describe('/videos: the list', () => {
  it('hands the list the finished card views of page one, the cursor and the tenant name', async () => {
    mocks.page = {
      items: [{ id: ID, videoId: 'abcDEF123_-', title: 'Aula', unavailable: true }],
      nextCursor: 'c2',
    };
    const { list } = parts((await Page()) as ReactElement);
    expect(mocks.loadVideosPage).toHaveBeenCalledWith({});
    expect(list.props).toMatchObject({
      initialCursor: 'c2',
      initialError: false,
      tenantName: 'Rede Demo',
      canManage: false,
    });
    expect(list.props.initialItems).toEqual([
      {
        id: ID,
        href: `/videos/${ID}`,
        videoId: 'abcDEF123_-',
        title: 'Aula',
        description: null,
        unavailable: true,
        name: 'Aula, indisponível no YouTube',
      },
    ]);
  });

  it('a failed first read is initialError with no items', async () => {
    mocks.page = null;
    const { list } = parts((await Page()) as ReactElement);
    expect(list.props).toMatchObject({ initialItems: [], initialCursor: null, initialError: true });
  });

  it('canManage is true only for a viewer holding videos.manage', async () => {
    mocks.permissions = ['videos.manage'];
    const { list } = parts((await Page()) as ReactElement);
    expect(list.props.canManage).toBe(true);
  });
});
