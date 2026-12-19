// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HostedReelView, ShortReelView } from '@/lib/reels';
import { ReelOverlay, type ReelOverlayLabels, type ReelOverlayProps } from './ReelOverlay';

/**
 * One Short's actions (12.12-15, VID-27, D-1002, UI-D-1028).
 *
 * A Short's author, caption and actions live in a bar UNDER the YouTube player (phone) or in the
 * pager's existing slots BESIDE it (desktop with room): never in a layer over the player, and never
 * behind a double tap that does not exist for a Short. The heart in the bar is the only like path,
 * through the same engine and the same refusal toast the hosted Reels have. Strings are sentinels:
 * the real catalog is the host test's business.
 */

afterEach(() => {
  cleanup();
});

const LABELS: ReelOverlayLabels = {
  railAuthor: 'author-of {name}',
  captionMore: 'more-label',
  captionLess: 'less-label',
  like: 'like-label',
  unlike: 'unlike-label',
  comment: 'comment-label',
  share: 'share-label',
  likes: { one: '{count} like', other: '{count} likes' },
};

function hosted(): HostedReelView {
  return {
    id: 'hosted-1',
    caption: 'hosted caption',
    shareUrl: 'https://demo.example/post/hosted-1',
    author: { displayName: 'Hosted Author', profileHref: '/membros/h1', avatarUrl: null },
    community: null,
    likeCount: 0,
    commentCount: 0,
    viewerLiked: false,
    video: { assetId: 'asset-1', width: 1080, height: 1920 },
  };
}

function short(overrides: Partial<ShortReelView> = {}): ShortReelView {
  const { video: _video, ...base } = hosted();
  return {
    ...base,
    id: 'short-1',
    caption: 'short caption',
    author: { displayName: 'Short Author', profileHref: '/membros/s1', avatarUrl: null },
    community: { name: 'Community', href: '/comunidades/c1', ariaLabel: 'community-aria' },
    likeCount: 4,
    commentCount: 2,
    kind: 'short',
    short: { videoId: 'abcDEF123_-' },
    ...overrides,
  };
}

function props(over: Partial<ReelOverlayProps> = {}): ReelOverlayProps {
  return {
    view: short(),
    current: true,
    locale: 'pt-BR',
    labels: LABELS,
    onLike: vi.fn(async () => ({ ok: true, liked: true, likeCount: 5 }) as const),
    onUnlike: vi.fn(async () => ({ ok: true, liked: false, likeCount: 4 }) as const),
    onComment: vi.fn(),
    onShare: vi.fn(),
    onError: vi.fn(),
    bind: vi.fn(),
    ...over,
  };
}

function slotElement(): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('data-test-slot', '');
  document.body.appendChild(el);
  return el;
}

describe('ReelOverlay — a Short in the bar under the player', () => {
  it('draws the author, the caption and the actions inside the bar slot and nothing outside it', () => {
    const bar = slotElement();
    const { container } = render(<ReelOverlay {...props({ bar })} />);
    expect(container.innerHTML).toBe('');
    const inside = within(bar);
    expect(inside.getByRole('link', { name: 'Short Author' }).getAttribute('href')).toBe(
      '/membros/s1',
    );
    expect(inside.getByText('short caption')).toBeTruthy();
    expect(inside.getByRole('button', { name: /like-label/ })).toBeTruthy();
    expect(inside.getByRole('button', { name: 'comment-label' })).toBeTruthy();
    expect(inside.getByRole('button', { name: 'share-label' })).toBeTruthy();
    // The bar holds no community chip: the strip is the author, the caption and the actions.
    expect(inside.queryByRole('link', { name: 'community-aria' })).toBeNull();
  });

  it('puts nothing absolutely positioned anywhere it draws, so nothing can sit over the player', () => {
    const bar = slotElement();
    render(<ReelOverlay {...props({ bar })} />);
    const positioned = [bar, ...bar.querySelectorAll('*')].filter((el) =>
      /(^|\s)(absolute|fixed)(\s|$)/.test(el.getAttribute('class') ?? ''),
    );
    // The "mais" gradient button is the only absolutely placed node, and it is INSIDE the caption text.
    for (const el of positioned) {
      expect(el.closest('[data-reel-caption-text], [data-reel-caption="bar"]')).not.toBeNull();
      expect(el.tagName).toBe('BUTTON');
    }
  });

  it('draws nothing until its slot exists, and nothing for a neighbour that has no slot', () => {
    const { container } = render(<ReelOverlay {...props({ bar: null })} />);
    expect(container.innerHTML).toBe('');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('registers no double-tap binder: a Short has no double tap', () => {
    const bind = vi.fn();
    render(<ReelOverlay {...props({ bar: slotElement(), bind })} />);
    for (const call of bind.mock.calls) expect(call[1]).toBeNull();
    cleanup();
    const hostedBind = vi.fn();
    render(<ReelOverlay {...props({ view: hosted(), bind: hostedBind })} />);
    expect(hostedBind).toHaveBeenCalledWith(
      'hosted-1',
      expect.objectContaining({ likeOnly: expect.any(Function) }),
    );
  });

  it('the heart is the like path: one request to like, one to unlike, from the same engine', async () => {
    const onLike = vi.fn(async () => ({ ok: true, liked: true, likeCount: 5 }) as const);
    const onUnlike = vi.fn(async () => ({ ok: true, liked: false, likeCount: 4 }) as const);
    const bar = slotElement();
    render(<ReelOverlay {...props({ bar, onLike, onUnlike })} />);
    fireEvent.click(within(bar).getByRole('button', { name: /like-label/ }));
    await waitFor(() => expect(onLike).toHaveBeenCalledWith('short-1'));
    expect(onUnlike).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(within(bar).getByRole('button', { name: /unlike-label/ })).toBeTruthy(),
    );
    fireEvent.click(within(bar).getByRole('button', { name: /unlike-label/ }));
    await waitFor(() => expect(onUnlike).toHaveBeenCalledWith('short-1'));
    expect(onLike).toHaveBeenCalledTimes(1);
  });

  it('a refused like reverts and raises the shipped refusal with its code', async () => {
    const onLike = vi.fn(async () => ({ ok: false, code: 'community_locked' }) as never);
    const onError = vi.fn();
    const bar = slotElement();
    render(<ReelOverlay {...props({ bar, onLike, onError })} />);
    fireEvent.click(within(bar).getByRole('button', { name: /like-label/ }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith('community_locked'));
    expect(within(bar).getByRole('button', { name: /like-label/ })).toBeTruthy();
  });

  it('comment and share reach the host with this post', () => {
    const onComment = vi.fn();
    const onShare = vi.fn();
    const bar = slotElement();
    render(<ReelOverlay {...props({ bar, onComment, onShare })} />);
    fireEvent.click(within(bar).getByRole('button', { name: 'comment-label' }));
    fireEvent.click(within(bar).getByRole('button', { name: 'share-label' }));
    expect(onComment).toHaveBeenCalledWith('short-1');
    expect(onShare).toHaveBeenCalledWith({
      postId: 'short-1',
      url: 'https://demo.example/post/hosted-1',
    });
  });

  it('a control the viewer may not use is not drawn in the bar', () => {
    const bar = slotElement();
    render(
      <ReelOverlay
        {...props({
          bar,
          view: short({ actions: { like: false, comment: true, share: false } }),
        })}
      />,
    );
    expect(within(bar).queryByRole('button', { name: /like-label/ })).toBeNull();
    expect(within(bar).queryByRole('button', { name: 'share-label' })).toBeNull();
    expect(within(bar).getByRole('button', { name: 'comment-label' })).toBeTruthy();
  });
});

describe('ReelOverlay — a Short on a desktop with room beside the player', () => {
  it("uses the pager's info and rail slots, the same blocks a hosted Reel has there, and no bar", () => {
    const info = slotElement();
    const rail = slotElement();
    const bar = slotElement();
    const { container } = render(
      <ReelOverlay {...props({ desktopInfo: info, desktopRail: rail })} />,
    );
    expect(container.innerHTML).toBe('');
    expect(info.querySelector('[data-reel-caption="side"]')).not.toBeNull();
    expect(rail.querySelector('[data-reel-rail="side"]')).not.toBeNull();
    expect(bar.innerHTML).toBe('');
    expect(within(info).getByRole('link', { name: 'Short Author' })).toBeTruthy();
    expect(within(rail).getByRole('button', { name: /like-label/ })).toBeTruthy();
  });
});
