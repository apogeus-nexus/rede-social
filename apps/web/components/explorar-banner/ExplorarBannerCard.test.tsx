// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExplorarBannerCard } from './ExplorarBannerCard';

/**
 * 12.9-05 (UI-D-938, UI-D-939, UI-D-942): the member's card. Task 1 pins the live, app-page card:
 * ONE anchor around image, text and action row, the text and the label as React text, the chevron
 * and the image decorative. Task 2's cases (external, image failure, preview, wrapping) follow.
 */

const IMAGE = '0e000000-0000-4000-8000-000000000001';
const WORDS = {
  newTabLabel: '(abre em uma nova aba)',
  textPlaceholder: 'O texto do banner aparece aqui.',
  labelPlaceholder: 'Texto do botão',
};
/**
 * The accessible name is "{text}, {label}": the comma is a screen-reader-only separator after the text. The
 * regexes below tolerate the one space happy-dom's name computation puts around an inline element; a
 * browser joins the same nodes without it.
 */
const VIEW = {
  imageAssetId: IMAGE,
  text: 'Novidade na loja',
  label: 'Saiba mais',
  href: '/loja',
  external: false,
};

/**
 * happy-dom reports an `<img>` as complete with no natural width, which `MediaImage` reads as a
 * failed fetch. The cases force the in-flight state (`complete: false`) so the decoding box and the
 * loaded image can be asserted, and fire a real `error` event for the failure (the same override
 * `packages/core/tests/media-image.test.tsx` makes). Saved and restored, never deleted.
 */
const savedDescriptors = new Map<string, PropertyDescriptor | undefined>();
function forceImageState(complete: boolean, naturalWidth: number) {
  for (const [key, value] of [
    ['complete', complete],
    ['naturalWidth', naturalWidth],
  ] as const) {
    if (!savedDescriptors.has(key))
      savedDescriptors.set(key, Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, key));
    Object.defineProperty(HTMLImageElement.prototype, key, {
      configurable: true,
      get: () => value,
    });
  }
}

beforeEach(() => forceImageState(false, 0));
afterEach(() => {
  cleanup();
  for (const [key, descriptor] of savedDescriptors) {
    if (descriptor) Object.defineProperty(HTMLImageElement.prototype, key, descriptor);
    else delete (HTMLImageElement.prototype as unknown as Record<string, unknown>)[key];
  }
  savedDescriptors.clear();
});

describe('ExplorarBannerCard: the live card for an app page (BANNER-25, BANNER-26)', () => {
  it('1. is ONE anchor with the right href, in the same tab, and holds no other interactive node', () => {
    const { container } = render(<ExplorarBannerCard view={VIEW} mode="live" {...WORDS} />);

    const anchors = container.querySelectorAll('a');
    expect(anchors).toHaveLength(1);
    expect(anchors[0]?.getAttribute('href')).toBe('/loja');
    expect(anchors[0]?.getAttribute('target')).toBeNull();
    expect(container.querySelectorAll('button, input, select, textarea, [tabindex]')).toHaveLength(
      0,
    );
  });

  it('2. the text and the label are text inside the anchor, in that order, and the name starts with the text', () => {
    render(<ExplorarBannerCard view={VIEW} mode="live" {...WORDS} />);

    const link = screen.getByRole('link', { name: /^Novidade na loja ?, ?Saiba mais$/ });
    expect(link.textContent).toContain('Novidade na loja');
    expect(link.textContent).toContain('Saiba mais');
    expect((link.textContent ?? '').indexOf('Novidade')).toBeLessThan(
      (link.textContent ?? '').indexOf('Saiba'),
    );
  });

  it('3. the chevron is aria-hidden and the image is decorative (empty alt), loaded eagerly, 16:9', () => {
    const { container } = render(<ExplorarBannerCard view={VIEW} mode="live" {...WORDS} />);

    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    const img = container.querySelector('img');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('loading')).toBe('eager');
    expect(img?.getAttribute('sizes')).toBe('(min-width: 768px) 680px, calc(100vw - 32px)');
    expect(img?.getAttribute('src')).toContain(IMAGE);
    expect(container.querySelector('.aspect-video')).not.toBeNull();
  });

  it('4. shows no URL, no path, no heading, no landmark and no control of its own', () => {
    const { container } = render(<ExplorarBannerCard view={VIEW} mode="live" {...WORDS} />);

    expect(container.textContent).not.toContain('/loja');
    expect(
      container.querySelector('h1, h2, h3, h4, h5, h6, [role="banner"], [role="region"]'),
    ).toBeNull();
  });
});
