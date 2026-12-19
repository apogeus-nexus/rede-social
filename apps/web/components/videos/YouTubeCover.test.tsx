// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { YouTubeCover } from './YouTubeCover';

/**
 * 12.12-09 (VID-12, UI-D-1013; E2, E6): the shared cover. The source comes only from `youtubeCoverUrl`;
 * a failed `maxresdefault` falls to `mqdefault` once, and a second failure (or no usable id) is the dark
 * fill with the glyph and no image request.
 */
const ID = 'abcDEF123_-';

const saved = new Map<string, PropertyDescriptor | undefined>();
function forceImageState(complete: boolean, naturalWidth: number) {
  for (const [key, value] of [
    ['complete', complete],
    ['naturalWidth', naturalWidth],
  ] as const) {
    if (!saved.has(key))
      saved.set(key, Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, key));
    Object.defineProperty(HTMLImageElement.prototype, key, {
      configurable: true,
      get: () => value,
    });
  }
}

beforeEach(() => forceImageState(false, 0));
afterEach(() => {
  cleanup();
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(HTMLImageElement.prototype, key, descriptor);
    else delete (HTMLImageElement.prototype as unknown as Record<string, unknown>)[key];
  }
  saved.clear();
});

describe('YouTubeCover', () => {
  it('draws the mqdefault cover of the id as a decorative lazy image on a tertiary box', () => {
    const { container } = render(<YouTubeCover videoId={ID} />);
    const img = container.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(`https://i.ytimg.com/vi/${ID}/mqdefault.jpg`);
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('decoding')).toBe('async');
    expect((container.firstChild as HTMLElement).className).toContain('bg-bg-tertiary');
  });

  it('steps maxresdefault down to mqdefault once, then to the dark fill with the glyph', () => {
    const { container } = render(<YouTubeCover videoId={ID} size="maxresdefault" />);
    let img = container.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toContain('/maxresdefault.jpg');
    fireEvent.error(img);
    img = container.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toContain('/mqdefault.jpg');
    fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
    expect((container.firstChild as HTMLElement).className).toContain('bg-black');
    const glyph = container.querySelector('svg') as SVGElement;
    expect(glyph.getAttribute('aria-hidden')).toBe('true');
  });

  it('a failing mqdefault goes straight to the dark fill', () => {
    const { container } = render(<YouTubeCover videoId={ID} />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('an id that fails the rule draws the dark fill and requests nothing (10 and 12 characters, empty, blank)', () => {
    for (const bad of ['abcDEF123_', 'abcDEF123_-x', '', '   ']) {
      const { container, unmount } = render(<YouTubeCover videoId={bad} />);
      expect(container.querySelector('img'), bad).toBeNull();
      expect((container.firstChild as HTMLElement).className).toContain('bg-black');
      unmount();
    }
  });

  it('starts clean when the video changes after a failure', () => {
    const { container, rerender } = render(<YouTubeCover videoId={ID} />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    rerender(<YouTubeCover videoId="ZZZZZZZZZZZ" />);
    expect((container.querySelector('img') as HTMLImageElement).getAttribute('src')).toContain(
      '/ZZZZZZZZZZZ/',
    );
  });
});
