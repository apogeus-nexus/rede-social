// @vitest-environment node

import { join } from 'node:path';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';

/**
 * 12.12-12 Task 2 (VID-33; D-991, D-992, UI-D-1046, UI-D-1048; T-12.12-69, T-12.12-70): the edit page answers
 * `notFound()` for a non-uuid id (no request at all), an unknown, a foreign or a removed id, without the module and
 * without `videos.manage`; a Short redirects to its post (or is `notFound()` with no post); a long video draws the
 * header with the back link to the list and the form with the item and its CURRENT destinations.
 */

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
const mocks = vi.hoisted(() => ({
  mode: 'tenant' as 'tenant' | 'platform',
  permissions: ['videos.manage'] as string[],
  modules: [{ key: 'videos' }] as { key: string }[],
  video: { status: 'not_found' } as unknown,
  destinations: { status: 'not_found' } as unknown,
  loadVideo: vi.fn(),
  loadDestinations: vi.fn(),
}));

class NotFound extends Error {}
class Redirected extends Error {
  constructor(readonly path: string) {
    super(path);
  }
}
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
vi.mock('@/lib/bootstrap', () => ({
  requireBootstrap: async () => ({ permissions: mocks.permissions, modules: mocks.modules }),
}));
vi.mock('@/lib/videos-manage', () => ({
  loadManageVideo: (...args: unknown[]) => mocks.loadVideo(...args),
  loadManageDestinations: (...args: unknown[]) => mocks.loadDestinations(...args),
}));
vi.mock('../targets-action', () => ({ loadTargetsAction: vi.fn() }));
vi.mock('./actions', () => ({
  saveVideoAction: vi.fn(),
  recheckVideoAction: vi.fn(),
  deleteVideoAction: vi.fn(),
}));
vi.mock('./EditForm', () => ({ EditForm: () => null }));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

const { default: Page } = await import('./page');

const ID = '00000000-0000-4000-8000-000000000001';
const POST = '00000000-0000-4000-8000-0000000000aa';
const ITEM = {
  id: ID,
  videoId: 'dQw4w9WgXcQ',
  kind: 'long',
  title: 'Aula',
  inSection: true,
  featured: false,
  links: { lesson: 0, live: 0, event: 0 },
  description: '',
  linkRows: [],
};
const VIEW = { section: true, featured: false, items: [] };
const params = (videoId: string) => ({ params: Promise.resolve({ videoId }) });

beforeEach(() => {
  mocks.mode = 'tenant';
  mocks.permissions = ['videos.manage'];
  mocks.modules = [{ key: 'videos' }];
  mocks.loadVideo.mockReset();
  mocks.loadDestinations.mockReset();
  mocks.loadVideo.mockResolvedValue({ status: 'ok', video: ITEM });
  mocks.loadDestinations.mockResolvedValue({ status: 'ok', view: VIEW });
});

describe('/videos/gerenciar/{id}: the gate', () => {
  it('answers notFound() on the platform host', async () => {
    mocks.mode = 'platform';
    await expect(Page(params(ID))).rejects.toBeInstanceOf(NotFound);
  });

  it.each([
    ['a member', []],
    ['support_tenant', ['moderation.manage']],
  ])('answers notFound() for %s with no request', async (_who, permissions) => {
    mocks.permissions = permissions;
    await expect(Page(params(ID))).rejects.toBeInstanceOf(NotFound);
    expect(mocks.loadVideo).not.toHaveBeenCalled();
  });

  it('answers notFound() when the module is not listed', async () => {
    mocks.modules = [{ key: 'feed' }];
    await expect(Page(params(ID))).rejects.toBeInstanceOf(NotFound);
    expect(mocks.loadVideo).not.toHaveBeenCalled();
  });
});

describe('/videos/gerenciar/{id}: the id', () => {
  it.each(['nope', '123', `${ID}x`, '../../etc', ''])(
    'answers notFound() for the non-uuid %j with no request',
    async (videoId) => {
      await expect(Page(params(videoId))).rejects.toBeInstanceOf(NotFound);
      expect(mocks.loadVideo).not.toHaveBeenCalled();
      expect(mocks.loadDestinations).not.toHaveBeenCalled();
    },
  );

  it('answers notFound() for an unknown, a foreign or a removed id (the API 404)', async () => {
    mocks.loadVideo.mockResolvedValue({ status: 'not_found' });
    await expect(Page(params(ID))).rejects.toBeInstanceOf(NotFound);
  });

  it('answers notFound() when the destinations read says the video is gone', async () => {
    mocks.loadDestinations.mockResolvedValue({ status: 'not_found' });
    await expect(Page(params(ID))).rejects.toBeInstanceOf(NotFound);
  });
});

describe('/videos/gerenciar/{id}: a Short', () => {
  it('redirects to the post (a Short is edited as a post)', async () => {
    mocks.loadVideo.mockResolvedValue({
      status: 'ok',
      video: { ...ITEM, kind: 'short', postId: POST },
    });
    await expect(Page(params(ID))).rejects.toMatchObject({ path: `/post/${POST}` });
    expect(mocks.loadDestinations).not.toHaveBeenCalled();
  });

  it('answers notFound() when the Short has no post', async () => {
    mocks.loadVideo.mockResolvedValue({ status: 'ok', video: { ...ITEM, kind: 'short' } });
    await expect(Page(params(ID))).rejects.toBeInstanceOf(NotFound);
  });
});

describe('/videos/gerenciar/{id}: a long video', () => {
  it('draws the header with the back link to the list and the form with the item and its destinations', async () => {
    const tree = (await Page(params(ID))) as ReactElement;
    expect((tree.props as { className: string }).className).toContain('max-w-[680px]');
    const children = (tree.props as { children: ReactElement[] }).children;
    const header = children[0] as ReactElement<{
      title: string;
      backHref: string;
      backLabel: string;
    }>;
    expect(header.props).toMatchObject({
      title: 'Vídeos do YouTube',
      backHref: '/videos/gerenciar',
      backLabel: 'Voltar',
    });
    const form = children[1] as ReactElement<{
      item: unknown;
      destinations: unknown;
      saveAction: unknown;
      recheckAction: unknown;
      deleteAction: unknown;
      loadTargets: unknown;
    }>;
    expect(form.props.item).toEqual(ITEM);
    expect(form.props.destinations).toEqual(VIEW);
    expect(typeof form.props.saveAction).toBe('function');
    expect(typeof form.props.recheckAction).toBe('function');
    expect(typeof form.props.deleteAction).toBe('function');
    expect(typeof form.props.loadTargets).toBe('function');
    expect(mocks.loadVideo).toHaveBeenCalledWith(ID);
  });
});
