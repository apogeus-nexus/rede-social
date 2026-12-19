// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it } from 'vitest';
import { FeaturedVideoCard } from '@/components/videos/FeaturedVideoCard';
import { loadMessages } from '@/i18n/messages';
import type { FeaturedCardView } from '@/lib/videos-home-view';

/**
 * 12.12-14 (VID-31; D-997, D-1000; UI-D-1011 to UI-D-1013; E2): the featured card as a component. The look is held
 * through the DOM and the class fragments the UI-SPEC names; the cover and the unavailable pill are the real
 * plan 09 components over the real catalog.
 */

afterEach(cleanup);

const VIEW: FeaturedCardView = {
  href: '/videos/3f1c7a52-8a43-4d0b-9d5e-2f6a1b9c0d11',
  videoId: 'dQw4w9WgXcQ',
  title: 'Aula aberta de dezembro',
  description: 'Uma conversa sobre o ano que passou e o que vem pela frente',
  name: 'Assistir: Aula aberta de dezembro',
  unavailable: false,
};

function draw(view: FeaturedCardView = VIEW) {
  return render(
    <NextIntlClientProvider locale="pt-BR" messages={loadMessages()}>
      <FeaturedVideoCard view={view} region="Vídeo em destaque" eyebrow="Em destaque" />
    </NextIntlClientProvider>,
  );
}

describe('FeaturedVideoCard: one link around the whole card (UI-D-1011)', () => {
  it('1. is ONE anchor named "Assistir: {title}" pointing at the video page, wrapping a section named "Vídeo em destaque"', () => {
    draw();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    const link = screen.getByRole('link', { name: 'Assistir: Aula aberta de dezembro' });
    expect(link.getAttribute('href')).toBe(VIEW.href);
    expect(link.className).toContain('mx-3');
    expect(link.className).toContain('md:mx-0');
    expect(link.className).toContain('focus-visible:ring-2');
    const region = within(link).getByRole('region', { name: 'Vídeo em destaque' });
    expect(region.className).toContain('overflow-hidden');
    expect(region.className).toContain('rounded-2xl');
  });

  it('2. the photo box is a fixed 216px (h-54) holding the cover, a veil and the texts, in the planned look', () => {
    const { container } = draw();
    const box = container.querySelector('[data-featured-photo]') as HTMLElement;
    expect(box).not.toBeNull();
    expect(box.className.split(/\s+/)).toContain('h-54');
    expect(box.className).toContain('relative');
    expect(box.className).toContain('overflow-hidden');
    const veil = box.querySelector('[data-featured-veil]') as HTMLElement;
    expect(veil.getAttribute('aria-hidden')).toBe('true');
    expect(veil.className).toContain('from-black/85');
    expect(veil.className).toContain('via-black/45');
    expect(veil.className).toContain('to-black/10');
    const img = box.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg');
  });

  it('3. the eyebrow has a 16px MonitorPlay glyph and the white 12px uppercase words; the title clamps to two white lines', () => {
    const { container } = draw();
    const eyebrow = screen.getByText('Em destaque');
    expect(eyebrow.className).toContain('uppercase');
    expect(eyebrow.className).toContain('text-xs');
    expect(eyebrow.className).toContain('font-bold');
    expect(eyebrow.className).toContain('text-white/90');
    const glyph = eyebrow.parentElement?.querySelector('svg');
    expect(glyph?.getAttribute('width')).toBe('16');
    const title = screen.getByText('Aula aberta de dezembro', { selector: 'p, h2, h3, span' });
    for (const fragment of ['line-clamp-2', 'text-white', 'font-bold', 'text-base', 'md:text-xl']) {
      expect(title.className.split(/\s+/)).toContain(fragment);
    }
    expect(container.querySelector('[data-featured-photo] [data-featured-text]')).not.toBeNull();
  });

  it('4. the watch circle is a decorative span of 56px, white with black ink, never shrinking, with a filled Play of 24', () => {
    const { container } = draw();
    expect(container.querySelector('button')).toBeNull();
    const circle = container.querySelector('[data-featured-watch]') as HTMLElement;
    expect(circle.tagName).toBe('SPAN');
    expect(circle.getAttribute('aria-hidden')).toBe('true');
    for (const fragment of ['size-14', 'rounded-full', 'bg-white', 'text-black', 'shrink-0']) {
      expect(circle.className.split(/\s+/)).toContain(fragment);
    }
    const play = circle.querySelector('svg');
    expect(play?.getAttribute('width')).toBe('24');
    expect(play?.getAttribute('class')).toContain('fill-current');
    expect(play?.getAttribute('class')).toContain('ml-1');
  });

  it('5. with a description the block is drawn on the card surface, two lines, 14px secondary ink', () => {
    draw();
    const description = screen.getByText(VIEW.description as string);
    for (const fragment of ['line-clamp-2', 'text-sm', 'font-normal', 'text-text-secondary']) {
      expect(description.className.split(/\s+/)).toContain(fragment);
    }
    const block = description.closest('[data-featured-description]') as HTMLElement;
    expect(block.className).toContain('bg-card');
    expect(block.className).toContain('px-4');
    expect(block.className).toContain('py-3');
  });

  it('6. with no description there is no block and no extra padding (partial)', () => {
    const { container } = draw({ ...VIEW, description: null });
    expect(container.querySelector('[data-featured-description]')).toBeNull();
    expect(container.querySelector('.py-3')).toBeNull();
  });

  it('7. a flagged video keeps the card and the link, and the watch circle is replaced by the unavailable pill', () => {
    const { container } = draw({ ...VIEW, unavailable: true });
    expect(
      screen.getByRole('link', { name: 'Assistir: Aula aberta de dezembro' }).getAttribute('href'),
    ).toBe(VIEW.href);
    expect(container.querySelector('[data-featured-watch]')).toBeNull();
    const pill = screen.getByText('Indisponível no YouTube');
    expect(pill.className).toContain('bg-black/70');
    expect(pill.className).toContain('text-white');
    expect(container.querySelector('button')).toBeNull();
    expect(screen.getByText('Aula aberta de dezembro')).toBeTruthy();
  });

  it('8. when the thumbnail fails twice the box keeps a dark fill with the glyph, and the veil and white texts still draw', () => {
    const { container } = draw();
    const box = container.querySelector('[data-featured-photo]') as HTMLElement;
    fireEvent.error(box.querySelector('img') as HTMLImageElement);
    fireEvent.error(box.querySelector('img') as HTMLImageElement);
    expect(box.querySelector('img')).toBeNull();
    const fill = box.querySelector('.bg-black') as HTMLElement;
    expect(fill).not.toBeNull();
    expect(fill.querySelector('svg')?.getAttribute('width')).toBe('32');
    expect(box.querySelector('[data-featured-veil]')).not.toBeNull();
    expect(screen.getByText('Aula aberta de dezembro').className).toContain('text-white');
    expect(screen.getByText('Em destaque')).toBeTruthy();
  });

  it('9. long text and one character keep the same box geometry: the clamps and the 216px box do not depend on the words', () => {
    const longTitle = 'T'.repeat(200);
    const long = draw({ ...VIEW, title: longTitle, name: `Assistir: ${longTitle}` });
    const longBox = long.container.querySelector('[data-featured-photo]')?.className;
    const longTitleClass = screen.getByText(longTitle).className;
    cleanup();
    const short = draw({ ...VIEW, title: 'A', name: 'Assistir: A' });
    expect(short.container.querySelector('[data-featured-photo]')?.className).toBe(longBox);
    expect(screen.getByText('A', { selector: 'p, h2, h3, span' }).className).toBe(longTitleClass);
    expect(longTitleClass).toContain('min-w-0');
    expect(longTitleClass).toContain('break-words');
  });

  it('10. draws the title as plain text and builds no address of its own', () => {
    const { container } = draw({
      ...VIEW,
      title: '<b>negrito</b>',
      name: 'Assistir: <b>negrito</b>',
    });
    expect(container.querySelector('b')).toBeNull();
    expect(screen.getByText('<b>negrito</b>')).toBeTruthy();
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('a[href*="youtube"]')).toBeNull();
  });
});
