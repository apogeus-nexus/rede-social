// @vitest-environment happy-dom
import { ToastProvider } from '@rede-social/ui';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PostCard,
  type PostCardLabels,
  type PostCardProps,
  type PostCardView,
} from '../ui/PostCard';

/**
 * 12.10-06 Task 2: where the redirect row sits on the card and what it never does (REDIR-18, REDIR-19,
 * REDIR-20, REDIR-31; D-969, D-970, D-973, D-982). Sentinel ASCII strings, no pt-BR.
 */

MotionGlobalConfig.skipAnimations = true;
afterEach(cleanup);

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
  redirectNewTab: ' new-tab-sentinel',
};

const IMAGE = (n: number) => ({
  assetId: `0000000${n}-0000-4000-8000-000000000001`,
  variantWidths: [320, 640],
  alt: 'image-alt',
  label: `${n} of 2`,
  width: 1200,
  height: 800,
});

const ATTACHMENT = {
  assetId: '000000a1-0000-4000-8000-000000000001',
  filename: 'material.pdf',
  typeLabel: 'PDF',
  sizeLabel: '1,2 MB',
  downloadLabel: 'download-1',
};

const LINK_PREVIEW = {
  preview: {
    status: 'resolved' as const,
    url: 'https://example.com/a',
    hostname: 'example.com',
    title: 'preview-title',
    description: 'preview-description',
    provider: null,
    imageAssetId: null,
    imageVariantWidths: [],
  },
  ariaLabel: 'preview-aria',
};

const BUTTON = { label: 'Row label', href: '/loja', external: false };

type Media = PostCardView['media'];

const SHAPES: Record<string, { media: Media; band: boolean; selector: string }> = {
  'single photo': {
    media: { mediaKind: 'gallery', images: [IMAGE(1)], attachments: [] },
    band: true,
    selector: '[data-testid="post-gallery-slide"]',
  },
  carousel: {
    media: { mediaKind: 'gallery', images: [IMAGE(1), IMAGE(2)], attachments: [] },
    band: true,
    selector: '[data-testid="post-gallery-strip"]',
  },
  video: {
    media: {
      mediaKind: 'video',
      images: [],
      attachments: [],
      video: <div data-testid="video-element" />,
    },
    band: true,
    selector: '[data-testid="post-video"]',
  },
  'text only': {
    media: { mediaKind: 'none', images: [], attachments: [] },
    band: false,
    selector: '',
  },
  'link-preview only': {
    media: { mediaKind: 'none', images: [], attachments: [], linkPreview: LINK_PREVIEW },
    band: false,
    selector: '',
  },
  'attachment only': {
    media: { mediaKind: 'none', images: [], attachments: [ATTACHMENT] },
    band: false,
    selector: '',
  },
  'photo with attachments and a link card': {
    media: {
      mediaKind: 'gallery',
      images: [IMAGE(1)],
      attachments: [ATTACHMENT],
      linkPreview: LINK_PREVIEW,
    },
    band: true,
    selector: '[data-testid="post-gallery-slide"]',
  },
};

const SINGLE_PHOTO: Media = { mediaKind: 'gallery', images: [IMAGE(1)], attachments: [] };
const TEXT_ONLY: Media = { mediaKind: 'none', images: [], attachments: [] };

function post(overrides: Partial<PostCardView> = {}): PostCardView {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    caption: 'sample-caption',
    author: { displayName: 'author-name', profileHref: '/membros/m1', avatarUrl: null },
    createdAtIso: '2026-10-08T10:00:00.000Z',
    createdAtRelative: 'relative-time',
    createdAtAbsolute: 'absolute-time',
    community: null,
    shareUrl: null,
    edited: false,
    canManage: false,
    editHref: null,
    likeCount: 12,
    commentCount: 3,
    viewerLiked: false,
    ariaLabel: 'post-aria',
    media: SINGLE_PHOTO,
    ...overrides,
  };
}

function renderCard(overrides: Partial<PostCardProps> = {}) {
  const props: PostCardProps = {
    post: post(),
    captionTruncateAt: 200,
    locale: 'pt-BR',
    labels: LABELS,
    onLike: vi.fn(async () => ({ ok: true as const, liked: true, likeCount: 13 })),
    onUnlike: vi.fn(async () => ({ ok: true as const, liked: false, likeCount: 12 })),
    onOpenComments: vi.fn(),
    onShare: vi.fn(),
    onMore: vi.fn(),
    ...overrides,
  };
  render(
    <ToastProvider>
      <PostCard {...props} />
    </ToastProvider>,
  );
  return { props, article: screen.getByRole('article', { name: 'post-aria' }) };
}

/** Document-order index of a node, so "A before B" is one comparison. */
function order(article: HTMLElement, node: Element): number {
  return Array.from(article.querySelectorAll('*')).indexOf(node);
}

describe('PostCard redirect row placement matrix (REDIR-20, D-970)', () => {
  it.each(Object.entries(SHAPES))('6. %s', (_name, shape) => {
    const { article } = renderCard({ post: post({ media: shape.media, redirect: BUTTON }) });
    const header = within(article).getByRole('link', { name: 'author-name' });
    const row = article.querySelector('[data-testid="post-redirect-row"]') as HTMLElement;
    const caption = within(article).getByText('sample-caption');
    const actions = within(article).getByRole('button', { name: 'like-label' });
    expect(row).not.toBeNull();

    const attachments = article.querySelector('[data-testid="post-attachments"]');
    const linkCard = article.querySelector('[data-testid="post-link-preview"]');
    const tail = [attachments, linkCard].filter((n): n is Element => n !== null);

    const sequence: Element[] = [header];
    if (shape.band) {
      sequence.push(article.querySelector(shape.selector) as Element, row, ...tail, caption);
    } else {
      sequence.push(...tail, caption, row);
    }
    sequence.push(actions);
    const indexes = sequence.map((n) => order(article, n));
    expect(indexes.every((i) => i >= 0)).toBe(true);
    expect([...indexes].sort((a, b) => a - b)).toEqual(indexes);

    // The 12 px wrapper (`pt-3`) belongs to the no-band row only.
    const wrap = article.querySelector('[data-testid="post-redirect-row-wrap"]');
    if (shape.band) {
      expect(wrap).toBeNull();
    } else {
      expect(wrap?.classList.contains('pt-3')).toBe(true);
      expect(wrap?.contains(row)).toBe(true);
    }
  });
});

describe('PostCard redirect row never reaches a card handler (REDIR-19, D-982)', () => {
  it('7. a click and a double click on the row call no like, comments or video-open handler', () => {
    const onOpenVideo = vi.fn();
    const stop = (event: Event) => event.preventDefault();
    document.addEventListener('click', stop);
    const { props, article } = renderCard({
      post: post({ redirect: BUTTON }),
      onOpenVideo,
    });
    const row = article.querySelector('[data-testid="post-redirect-row"]') as HTMLElement;
    fireEvent.click(row);
    fireEvent.click(row);
    fireEvent.doubleClick(row);
    document.removeEventListener('click', stop);
    expect(props.onLike).not.toHaveBeenCalled();
    expect(props.onUnlike).not.toHaveBeenCalled();
    expect(props.onOpenComments).not.toHaveBeenCalled();
    expect(onOpenVideo).not.toHaveBeenCalled();

    // Outside the double-tap wrapper (the image slide is inside it, the row is not).
    const slide = article.querySelector('[data-testid="post-gallery-slide"]') as HTMLElement;
    expect(slide.closest('.select-none')).not.toBeNull();
    expect(row.closest('.select-none')).toBeNull();
    // No counter, no dismiss control inside the row.
    expect(row.querySelectorAll('button')).toHaveLength(0);
  });
});

describe('PostCard without a button (REDIR-31, D-973)', () => {
  it('8. draws no row node, no wrapper and no divider', () => {
    const { article } = renderCard();
    expect(article.querySelector('[data-testid="post-redirect-row"]')).toBeNull();
    expect(article.querySelector('[data-testid="post-redirect-row-wrap"]')).toBeNull();
    expect(article.querySelector('.border-y')).toBeNull();
  });

  it('8. a no-band card without a button gains no node either', () => {
    const { article } = renderCard({ post: post({ media: TEXT_ONLY }) });
    expect(article.querySelector('[data-testid="post-redirect-row-wrap"]')).toBeNull();
    expect(article.querySelector('.border-y')).toBeNull();
  });

  it('8. the read-only sample of a locked community shows the row like any other readable part', () => {
    const { article } = renderCard({ readOnly: true, post: post({ redirect: BUTTON }) });
    const row = within(article).getByRole('link', { name: 'Row label' });
    expect(row.getAttribute('href')).toBe('/loja');
    const meta = article.querySelector('[data-post-meta]') as HTMLElement;
    expect(order(article, row)).toBeLessThan(order(article, meta));
  });
});
