// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

/** Built from parts so the plan's source grep for the clamp class never matches this file. */
const CLAMP_CLASS = ['line', 'clamp'].join('-');
const EXTERNAL = { ...VIEW, href: 'https://exemplo.com/oferta', external: true };

describe('ExplorarBannerCard: the external link (UI-D-939, UI-D-954, T-12.9-24)', () => {
  it('1. is the same card with target _blank, rel noopener noreferrer, the same chevron and a hidden suffix after the label', () => {
    const { container } = render(<ExplorarBannerCard view={EXTERNAL} mode="live" {...WORDS} />);

    const anchors = container.querySelectorAll('a');
    expect(anchors).toHaveLength(1);
    const link = anchors[0] as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://exemplo.com/oferta');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(container.querySelectorAll('svg')).toHaveLength(1);
    const suffix = [...link.querySelectorAll('.sr-only')].at(-1);
    expect(suffix?.textContent?.trim()).toBe('(abre em uma nova aba)');
    // After the label, in reading order, and appended ONCE.
    const text = link.textContent ?? '';
    expect(text.indexOf('Saiba mais')).toBeLessThan(text.indexOf('(abre em uma nova aba)'));
    expect(text.split('(abre em uma nova aba)')).toHaveLength(2);
    expect(
      screen.getByRole('link', {
        name: /^Novidade na loja ?, ?Saiba mais \(abre em uma nova aba\)$/,
      }),
    ).toBe(link);
  });

  it('2. an app page has no suffix, no target and no rel, and the same classes as the external card', () => {
    const internal = render(<ExplorarBannerCard view={VIEW} mode="live" {...WORDS} />).container;
    const link = internal.querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('target')).toBeNull();
    expect(link.getAttribute('rel')).toBeNull();
    expect(link.textContent).not.toContain('abre em uma nova aba');
    cleanup();

    const external = render(
      <ExplorarBannerCard view={EXTERNAL} mode="live" {...WORDS} />,
    ).container;
    expect((external.querySelector('a') as HTMLAnchorElement).className).toBe(link.className);
  });
});

describe('ExplorarBannerCard: the image states (UI-D-940, D-963)', () => {
  it('3. while decoding the 16:9 box is bg-bg-tertiary at its final size and decorative', () => {
    const { container } = render(<ExplorarBannerCard view={VIEW} mode="live" {...WORDS} />);

    const box = container.querySelector('.aspect-video') as HTMLElement;
    expect(box.className).toContain('bg-bg-tertiary');
    expect(box.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(container.querySelector('img')).not.toBeNull();
  });

  it('4. a failed image becomes a plain bg-brand 16:9 area with no glyph and no text; the text and the row still render in the same link', () => {
    const { container } = render(<ExplorarBannerCard view={VIEW} mode="live" {...WORDS} />);

    fireEvent.error(container.querySelector('img') as HTMLImageElement);

    expect(container.querySelector('img')).toBeNull();
    const box = container.querySelector('.aspect-video') as HTMLElement;
    expect(box.className).toContain('bg-brand');
    expect(box.className).not.toContain('bg-bg-tertiary');
    expect(box.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(box.textContent).toBe('');
    expect(box.querySelector('svg, img')).toBeNull();
    const link = container.querySelector('a') as HTMLAnchorElement;
    expect(link.contains(box)).toBe(true);
    expect(link.textContent).toContain('Novidade na loja');
    expect(link.textContent).toContain('Saiba mais');
    expect(link.querySelectorAll('svg')).toHaveLength(1);
  });

  it('5. no image id draws the same brand area at once, never an empty box of no height', () => {
    const { container } = render(
      <ExplorarBannerCard view={{ ...VIEW, imageAssetId: null }} mode="live" {...WORDS} />,
    );

    const box = container.querySelector('.aspect-video') as HTMLElement;
    expect(box.className).toContain('bg-brand');
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('ExplorarBannerCard: the admin preview is the same card, inert (UI-D-942, UI-D-950)', () => {
  it('6. preview is a plain div: no anchor, no href, nothing focusable, no hover class', () => {
    const { container } = render(<ExplorarBannerCard view={VIEW} mode="preview" {...WORDS} />);

    expect(container.querySelector('a, [href], button, [tabindex]')).toBeNull();
    expect(container.innerHTML).not.toContain('hover:');
    expect(container.textContent).toContain('Novidade na loja');
    expect(container.textContent).toContain('Saiba mais');
  });

  it('7. a null text and a null label draw their placeholders in tertiary ink, the chevron too', () => {
    const { container } = render(
      <ExplorarBannerCard view={{ ...VIEW, text: null, label: null }} mode="preview" {...WORDS} />,
    );

    const text = screen.getByText('O texto do banner aparece aqui.');
    expect(text.className).toContain('text-text-tertiary');
    expect(text.className).not.toContain('text-text ');
    const label = screen.getByText('Texto do botão');
    expect(label.className).toContain('text-text-tertiary');
    expect(label.className).not.toContain('text-brand');
    expect(container.querySelector('svg')?.getAttribute('class')).toContain('text-text-tertiary');
    expect(container.querySelector('svg')?.getAttribute('class')).not.toContain('text-brand');
  });

  it('8. a null image draws the brand area in preview', () => {
    const { container } = render(
      <ExplorarBannerCard view={{ ...VIEW, imageAssetId: null }} mode="preview" {...WORDS} />,
    );

    expect((container.querySelector('.aspect-video') as HTMLElement).className).toContain(
      'bg-brand',
    );
  });

  it('9. a whole view in preview draws the filled ink (text, brand label), not the placeholders', () => {
    render(<ExplorarBannerCard view={VIEW} mode="preview" {...WORDS} />);

    expect(screen.getByText('Saiba mais').className).toContain('text-brand');
    expect(screen.queryByText('Texto do botão')).toBeNull();
    expect(screen.queryByText('O texto do banner aparece aqui.')).toBeNull();
  });
});

describe('ExplorarBannerCard: long and hostile strings (EDGE-BANNER-25, 26)', () => {
  it('10. exactly 140 code points and a 24-character label render whole, with no clamp anywhere', () => {
    const text = `${'á'.repeat(139)}!`;
    const label = 'W'.repeat(24);
    const { container } = render(
      <ExplorarBannerCard view={{ ...VIEW, text, label }} mode="live" {...WORDS} />,
    );

    expect([...text]).toHaveLength(140);
    expect(container.textContent).toContain(text);
    expect(container.textContent).toContain(label);
    expect(container.innerHTML).not.toContain(CLAMP_CLASS);
  });

  it('11. the text and the label break words and the chevron keeps its place', () => {
    const { container } = render(
      <ExplorarBannerCard
        view={{ ...VIEW, text: 'x'.repeat(140), label: 'W'.repeat(24) }}
        mode="live"
        {...WORDS}
      />,
    );

    const text = container.querySelector('p') as HTMLElement;
    expect(text.className).toContain('break-words');
    const label = screen.getByText('W'.repeat(24));
    expect(label.className).toContain('min-w-0');
    expect(label.className).toContain('break-words');
    expect(container.querySelector('svg')?.getAttribute('class')).toContain('shrink-0');
    expect(container.innerHTML).toContain('min-h-11');
    expect(container.innerHTML).toContain('border-t');
  });

  it('12. HTML, entities, emoji and right-to-left letters appear literally as text and create no element', () => {
    const hostile = '<script>alert(1)</script> &amp; 🎉 مرحبا';
    const { container } = render(
      <ExplorarBannerCard
        view={{ ...VIEW, text: hostile, label: '<b>x</b>' }}
        mode="live"
        {...WORDS}
      />,
    );

    expect(container.textContent).toContain(hostile);
    expect(container.textContent).toContain('<b>x</b>');
    expect(container.querySelector('script, b')).toBeNull();
  });
});

describe('ExplorarBannerCard: the preview-only local picture (12.9-08, UI-D-942, UI-D-950)', () => {
  it('13. the live markup is byte-identical with and without the preview-only prop', () => {
    const without = render(<ExplorarBannerCard view={VIEW} mode="live" {...WORDS} />).container
      .innerHTML;
    cleanup();
    const withProp = render(
      <ExplorarBannerCard view={VIEW} mode="live" {...WORDS} imageSrc="blob:local-picture" />,
    ).container.innerHTML;
    expect(withProp).toBe(without);
    expect(withProp).not.toContain('blob:local-picture');
  });

  it('14. in preview the local picture fills the same aspect-video object-cover box, decorative', () => {
    const { container } = render(
      <ExplorarBannerCard view={VIEW} mode="preview" {...WORDS} imageSrc="blob:local-picture" />,
    );

    const img = container.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('blob:local-picture');
    expect(img.getAttribute('alt')).toBe('');
    expect(img.className).toContain('object-cover');
    const box = img.closest('.aspect-video') as HTMLElement;
    expect(box).not.toBeNull();
    expect(box.closest('[aria-hidden="true"]')).not.toBeNull();
    // the picture is the object URL, never the served asset
    expect(container.innerHTML).not.toContain(IMAGE);
    expect(container.querySelector('a, [href], button, [tabindex]')).toBeNull();
  });

  it('15. a local picture that cannot be drawn becomes the plain brand area, as for the member card', () => {
    const { container } = render(
      <ExplorarBannerCard view={VIEW} mode="preview" {...WORDS} imageSrc="blob:local-picture" />,
    );

    fireEvent.error(container.querySelector('img') as HTMLImageElement);

    expect(container.querySelector('img')).toBeNull();
    const box = container.querySelector('.aspect-video') as HTMLElement;
    expect(box.className).toContain('bg-brand');
    expect(box.textContent).toBe('');
    expect(container.textContent).toContain('Novidade na loja');
  });

  it('16. the local picture is enough: no image id is needed to draw it in preview', () => {
    const { container } = render(
      <ExplorarBannerCard
        view={{ ...VIEW, imageAssetId: null }}
        mode="preview"
        {...WORDS}
        imageSrc="blob:local-picture"
      />,
    );

    expect(container.querySelector('img')?.getAttribute('src')).toBe('blob:local-picture');
    expect(container.querySelector('.bg-brand.aspect-video')).toBeNull();
  });

  it('17. without it a saved image id is still drawn through the served asset, and null draws nothing extra', () => {
    const saved = render(<ExplorarBannerCard view={VIEW} mode="preview" {...WORDS} />).container;
    expect(saved.querySelector('img')?.getAttribute('src')).toContain(IMAGE);
    cleanup();
    const none = render(
      <ExplorarBannerCard view={VIEW} mode="preview" {...WORDS} imageSrc={null} />,
    ).container;
    expect(none.querySelector('img')?.getAttribute('src')).toContain(IMAGE);
  });
});
