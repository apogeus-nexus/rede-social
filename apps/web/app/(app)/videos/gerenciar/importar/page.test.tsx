// @vitest-environment node

import { join } from 'node:path';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';

/**
 * 12.12-11 Task 1 (VID-33; D-991, UI-D-1035; T-12.12-63): the import page answers `notFound()` on the platform host,
 * for a bootstrap without the `videos` module and for any viewer without `videos.manage`; otherwise it draws the
 * header with its back link and the form.
 */

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
const mocks = vi.hoisted(() => ({
  mode: 'tenant' as 'tenant' | 'platform',
  permissions: ['videos.manage'] as string[],
  modules: [{ key: 'videos' }] as { key: string }[],
  communities: [] as unknown[],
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
  requireBootstrap: async () => ({
    permissions: mocks.permissions,
    modules: mocks.modules,
  }),
}));
vi.mock('@/lib/communities', () => ({ listAllCommunities: async () => mocks.communities }));
vi.mock('./actions', () => ({
  readYouTubeLinkAction: vi.fn(),
  importLongVideoAction: vi.fn(),
  publishShortAction: vi.fn(),
}));
vi.mock('../targets-action', () => ({ loadTargetsAction: vi.fn() }));
vi.mock('./ImportForm', () => ({ ImportForm: () => null }));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

const { default: Page } = await import('./page');

beforeEach(() => {
  mocks.mode = 'tenant';
  mocks.permissions = ['videos.manage'];
  mocks.modules = [{ key: 'videos' }];
  mocks.communities = [];
});

describe('/videos/gerenciar/importar: the gate', () => {
  it('answers notFound() on the platform host', async () => {
    mocks.mode = 'platform';
    await expect(Page()).rejects.toBeInstanceOf(NotFound);
  });

  it.each([
    ['a member', []],
    ['support_tenant', ['moderation.manage']],
    ['an admin of another module', ['tenant.manage', 'feed.post.create']],
  ])('answers notFound() for %s', async (_who, permissions) => {
    mocks.permissions = permissions;
    await expect(Page()).rejects.toBeInstanceOf(NotFound);
  });

  it('answers notFound() when the bootstrap does not list the videos module', async () => {
    mocks.modules = [{ key: 'feed' }];
    await expect(Page()).rejects.toBeInstanceOf(NotFound);
  });

  it('draws the header with the back link to the list and the form', async () => {
    const tree = (await Page()) as ReactElement;
    const children = (tree.props as { children: ReactElement[] }).children;
    const header = children[0] as ReactElement<{
      title: string;
      backHref: string;
      backLabel: string;
    }>;
    expect(header.props).toMatchObject({
      title: 'Importar do YouTube',
      backHref: '/videos/gerenciar',
      backLabel: 'Voltar',
    });
    const form = children[1] as ReactElement<{ readAction: unknown; importAction: unknown }>;
    expect(typeof form.props.readAction).toBe('function');
    expect(typeof form.props.importAction).toBe('function');
  });

  type FormProps = { canShort: boolean; communities: { id: string; name: string }[] | null };
  const formProps = async (): Promise<FormProps> => {
    const tree = (await Page()) as ReactElement;
    const children = (tree.props as { children: ReactElement[] }).children;
    return (children[1] as ReactElement<FormProps>).props;
  };
  const community = (id: string, post: boolean) => ({
    id,
    name: `Comunidade ${id}`,
    coverAssetId: null,
    coverVariantWidths: [],
    viewer: { actions: { post } },
  });

  it('offers the Short option only with feed.post.create', async () => {
    expect((await formProps()).canShort).toBe(false);
    mocks.permissions = ['videos.manage', 'feed.post.create'];
    expect((await formProps()).canShort).toBe(true);
  });

  it('passes no community list without the communities module, and the postable ones with it', async () => {
    mocks.permissions = ['videos.manage', 'feed.post.create'];
    mocks.communities = [community('a', true), community('b', false)];
    expect((await formProps()).communities).toBeNull();
    mocks.modules = [{ key: 'videos' }, { key: 'communities' }];
    expect((await formProps()).communities).toEqual([
      { id: 'a', name: 'Comunidade a', coverAssetId: null, coverVariantWidths: [] },
    ]);
    mocks.communities = [community('b', false)];
    expect((await formProps()).communities).toBeNull();
  });

  it('reads no communities for a viewer who cannot publish a Short', async () => {
    mocks.modules = [{ key: 'videos' }, { key: 'communities' }];
    mocks.communities = [community('a', true)];
    expect((await formProps()).communities).toBeNull();
  });
});
