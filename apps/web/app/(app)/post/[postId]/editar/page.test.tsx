import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.10-09 (REDIR-32, REDIR-34, T-12.10-43; D-967, D-973, D-980) - `/post/[postId]/editar`, the edit route.
 *
 * The page is an async server component, called directly with its collaborators mocked; the element it returns is
 * inspected for the props it hands to `ComposerForm`. What the page owns:
 *
 *  - the administrator branch reads the page options and hands them over together with the draft the post's own
 *    `redirectDraft` became (`initial.redirect`), so the screen opens pre-filled;
 *  - the member branch makes NO page read and hands over neither the options nor a draft (a member's post never
 *    carries a button);
 *  - every guard is unchanged: a miss, a non-author and a caller without the manage permission are `notFound()`.
 */

const mocks = vi.hoisted(() => ({
  permissions: [] as string[],
  loadPost: vi.fn(),
  loadRedirectPageOptions: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND');
  }),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

vi.mock('@/lib/bootstrap', () => ({
  requireBootstrap: async () => ({
    permissions: mocks.permissions,
    tenant: { displayName: 'Rede Lab', timezone: 'America/Sao_Paulo' },
    membership: { role: 'member' },
    modules: [],
  }),
}));
vi.mock('@/lib/feed', () => ({ loadPost: (...args: unknown[]) => mocks.loadPost(...args) }));
vi.mock('@/lib/redirect-pages', () => ({
  loadRedirectPageOptions: (...args: unknown[]) => mocks.loadRedirectPageOptions(...args),
}));
vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/env', () => ({
  env: {
    API_URL: 'http://api.test',
    PLATFORM_HOST: 'rede-social.test',
    NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
  },
}));
vi.mock('@/components/media/VideoPlayer', () => ({ VideoPlayer: () => null }));
vi.mock('@/lib/social-settings', () => ({
  socialMediaLimits: () => ({
    photoMaxBytes: 1024,
    photosPerPost: 4,
    video: { enabled: false, maxDurationSeconds: 60, maxBytes: 1024 },
  }),
}));
vi.mock('@/lib/tenant-host', () => ({ getHostTenant: async () => ({ mode: 'tenant' }) }));
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));
vi.mock('@/app/(app)/criar/ComposerForm', () => ({ ComposerForm: () => null }));
vi.mock('next/navigation', () => ({
  notFound: () => mocks.notFound(),
  redirect: (path: string) => mocks.redirect(path),
}));

const { default: EditPostPage } = await import('./page');

const POST_ID = '0e000000-0000-4000-8000-0000000000a1';
const ADMIN_PERMISSIONS = ['feed.post.manage', 'content.publish'];
const MEMBER_PERMISSIONS = ['feed.post.manage', 'social.participate'];
const PAGES = [{ key: 'loja', label: 'Loja', available: true }];
const DRAFT = {
  label: 'Saiba mais',
  destinationKind: 'link',
  pageKey: null,
  linkUrl: 'https://exemplo.com/oferta',
  pageAvailable: true,
};

function post(over: Record<string, unknown> = {}) {
  return {
    id: POST_ID,
    createdAt: '2026-12-01T12:00:00.000Z',
    editedAt: null,
    caption: 'Legenda salva',
    author: { membershipId: 'm1', displayName: 'Ana', avatarAssetId: null },
    likeCount: 0,
    commentCount: 0,
    viewerLiked: false,
    communityId: null,
    community: null,
    canManage: true,
    mediaKind: 'none',
    media: [],
    linkPreview: null,
    ...over,
  };
}

async function props() {
  const element = (await EditPostPage({
    params: Promise.resolve({ postId: POST_ID }),
  })) as ReactElement<Record<string, unknown>>;
  return element.props;
}

beforeEach(() => {
  mocks.permissions = ADMIN_PERMISSIONS;
  mocks.loadPost.mockReset();
  mocks.loadPost.mockResolvedValue({ status: 'ok', post: post() });
  mocks.loadRedirectPageOptions.mockReset();
  mocks.loadRedirectPageOptions.mockResolvedValue(PAGES);
  mocks.notFound.mockClear();
  mocks.redirect.mockClear();
});

describe('/post/[postId]/editar - the button (12.10-09)', () => {
  it('R1. the administrator branch passes the page options and the draft of the saved button', async () => {
    mocks.loadPost.mockResolvedValue({ status: 'ok', post: post({ redirectDraft: DRAFT }) });

    const p = await props();

    expect(mocks.loadRedirectPageOptions).toHaveBeenCalledTimes(1);
    expect(p.redirectPages).toEqual(PAGES);
    expect(p.memberLimits).toBeUndefined();
    expect((p.initial as { redirect: unknown }).redirect).toEqual({
      label: 'Saiba mais',
      kind: 'link',
      pageKey: null,
      linkUrl: 'https://exemplo.com/oferta',
      pageAvailable: true,
    });
  });

  it('R2. an administrator post with no button hands over the options and a null draft', async () => {
    const p = await props();

    expect(p.redirectPages).toEqual(PAGES);
    expect((p.initial as { redirect: unknown }).redirect).toBeNull();
  });

  it('R3. the member branch makes no page read and hands over no options and no draft', async () => {
    mocks.permissions = MEMBER_PERMISSIONS;
    // even a wire that (wrongly) carried a draft is read as it came; the member route still reads no pages
    const p = await props();

    expect(mocks.loadRedirectPageOptions).not.toHaveBeenCalled();
    expect(p).not.toHaveProperty('redirectPages');
    expect(p.memberLimits).toBeDefined();
    expect((p.initial as { redirect: unknown }).redirect).toBeNull();
  });

  it('R4. a non-author is still notFound and no page is read', async () => {
    mocks.loadPost.mockResolvedValue({ status: 'ok', post: post({ canManage: false }) });

    await expect(props()).rejects.toThrow('NOT_FOUND');
    expect(mocks.loadRedirectPageOptions).not.toHaveBeenCalled();
  });

  it('R5. a caller without the manage permission is notFound, and so are a miss and a follow-required read', async () => {
    mocks.permissions = ['content.publish'];
    await expect(props()).rejects.toThrow('NOT_FOUND');

    mocks.permissions = ADMIN_PERMISSIONS;
    mocks.loadPost.mockResolvedValue({ status: 'not-found' });
    await expect(props()).rejects.toThrow('NOT_FOUND');
    mocks.loadPost.mockResolvedValue({ status: 'follow-required' });
    await expect(props()).rejects.toThrow('NOT_FOUND');
    expect(mocks.loadRedirectPageOptions).not.toHaveBeenCalled();
  });

  it('R6. a transport error goes back to the post page and reads no page', async () => {
    mocks.loadPost.mockResolvedValue({ status: 'error' });

    await expect(props()).rejects.toThrow(`REDIRECT:/post/${POST_ID}`);
    expect(mocks.loadRedirectPageOptions).not.toHaveBeenCalled();
  });
});
