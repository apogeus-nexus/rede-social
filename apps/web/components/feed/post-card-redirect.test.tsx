// @vitest-environment happy-dom
import type { FeedPost } from '@rede-social/module-feed/contracts';
import { PostCard, type PostCardLabels } from '@rede-social/module-feed/ui';
import { ToastProvider } from '@rede-social/ui';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { createTranslator } from 'next-intl';
import type { getTranslations } from 'next-intl/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import { postCardView } from '@/lib/feed-view';

/**
 * 12.10-06 tracer (REDIR-18, REDIR-19, REDIR-20; D-969, D-970, D-971, D-972): a `FeedPost` wire
 * object that carries the admin's button goes through the host's `postCardView` into the module's
 * `PostCard`, and the DOM shows ONE anchor with the right href under the media band and before the
 * caption. Sentinel strings for the module's labels, the real mapping for everything else.
 */

vi.mock('@/lib/env', () => ({
  env: {
    API_URL: 'http://api.test',
    PLATFORM_HOST: 'rede-social.test',
    NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
  },
}));

vi.mock('@/components/media/VideoPlayer', () => ({ VideoPlayer: () => null }));

MotionGlobalConfig.skipAnimations = true;
afterEach(cleanup);

type Translator = Awaited<ReturnType<typeof getTranslations>>;

const tf = createTranslator({
  locale: 'pt-BR',
  messages: loadMessages(),
  namespace: 'feed',
} as never) as unknown as Translator;

const NOW = Date.parse('2026-10-13T12:00:00.000Z');
const NEW_TAB = ' new-tab-sentinel';

const LABELS: PostCardLabels = {
  more: 'more-label',
  like: 'like-label',
  unlike: 'unlike-label',
  comment: 'comment-label',
  share: 'share-label',
  moreOptions: 'more-options-label',
  likes: { one: '{count}-like', other: '{count}-likes' },
  comments: { one: '{count}-comment', other: '{count}-comments' },
  edited: 'edited-label',
  media: { carousel: 'carousel-label', attachmentError: 'attachment-error' },
  redirectNewTab: NEW_TAB,
};

function wirePost(overrides: Partial<FeedPost> = {}): FeedPost {
  return {
    id: '0e000000-0000-4000-8000-0000000000a1',
    createdAt: '2026-10-12T22:00:00.000Z',
    editedAt: null,
    caption: 'caption-text',
    author: {
      membershipId: '0e000000-0000-4000-8000-0000000000b1',
      displayName: 'Ana Souza',
      avatarAssetId: null,
    },
    likeCount: 0,
    commentCount: 0,
    viewerLiked: false,
    communityId: null,
    community: null,
    canManage: false,
    mediaKind: 'gallery',
    media: [
      {
        assetId: '0e000000-0000-4000-8000-0000000000c1',
        kind: 'image',
        position: 0,
        status: 'ready',
        width: 1200,
        height: 800,
        mime: 'image/jpeg',
        bytes: 1000,
        filename: null,
        variantWidths: [320, 640],
      },
    ],
    linkPreview: null,
    ...overrides,
  } as FeedPost;
}

function renderWire(post: FeedPost) {
  const view = postCardView(post, NOW, tf, null, 'America/Sao_Paulo');
  render(
    <ToastProvider>
      <PostCard
        post={view}
        captionTruncateAt={200}
        locale="pt-BR"
        labels={LABELS}
        onLike={vi.fn(async () => ({ ok: true as const, liked: true, likeCount: 1 }))}
        onUnlike={vi.fn(async () => ({ ok: true as const, liked: false, likeCount: 0 }))}
      />
    </ToastProvider>,
  );
  return screen.getByRole('article');
}

describe('12.10-06 tracer: the member sees the admin button under the photo', () => {
  it('REDIR-18/19: an app-page button is one anchor with the path as href, same tab', () => {
    const article = renderWire(
      wirePost({ redirect: { label: 'Ver a loja', href: '/loja', external: false } }),
    );
    const link = within(article).getByRole('link', { name: 'Ver a loja' });
    expect(link.getAttribute('href')).toBe('/loja');
    expect(link.hasAttribute('target')).toBe(false);
  });

  it('REDIR-19: an external button opens a new tab with noopener noreferrer and the hidden suffix', () => {
    const article = renderWire(
      wirePost({
        redirect: { label: 'Saiba mais', href: 'https://example.com/x', external: true },
      }),
    );
    const link = within(article).getByRole('link', { name: /^Saiba mais/ });
    expect(link.getAttribute('href')).toBe('https://example.com/x');
    expect(link.getAttribute('target')).toBe('_blank');
    const rel = link.getAttribute('rel') ?? '';
    expect(rel).toContain('noopener');
    expect(rel).toContain('noreferrer');
    expect(link.textContent?.endsWith(NEW_TAB)).toBe(true);
  });

  it('REDIR-20: with a band the row comes after the image and before the caption', () => {
    const article = renderWire(
      wirePost({ redirect: { label: 'Ver a loja', href: '/loja', external: false } }),
    );
    const band = article.querySelector('[data-testid="post-gallery-slide"]') as HTMLElement;
    const row = within(article).getByRole('link', { name: 'Ver a loja' });
    const caption = within(article).getByText('caption-text');
    expect(band.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('REDIR-31: a post without the key draws no row', () => {
    const article = renderWire(wirePost());
    expect(article.querySelector('[data-testid="post-redirect-row"]')).toBeNull();
    expect(within(article).queryAllByRole('link', { name: /Ver a loja/ })).toHaveLength(0);
  });
});
