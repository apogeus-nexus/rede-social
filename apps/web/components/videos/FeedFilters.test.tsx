// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FeedFilters } from '@/components/videos/FeedFilters';
import type { FilterPill } from '@/lib/videos-home-view';

/**
 * 12.12-14 (VID-30; D-996; UI-D-1007; E1): the row as a component. The look is held through the DOM and the class
 * fragments the UI-SPEC names; the pills arrive finished, so no catalog is needed here.
 */

afterEach(cleanup);

const ALL: FilterPill[] = [
  { key: 'all', href: '/inicio', label: 'Tudo', current: true },
  { key: 'courses', href: '/area-membros/cursos', label: 'Cursos', current: false },
  { key: 'videos', href: '/videos', label: 'Vídeos', current: false },
  { key: 'events', href: '/eventos', label: 'Eventos', current: false },
  { key: 'lives', href: '/area-membros/lives', label: 'Lives', current: false },
];

function row(pills: FilterPill[] = ALL) {
  render(<FeedFilters pills={pills} label="Conteúdos" />);
  return screen.getByRole('navigation', { name: 'Conteúdos' });
}

describe('FeedFilters (UI-D-1006, UI-D-1007)', () => {
  it('1. is a nav named by the label, holding a list of equal cells with one link each, in the given order', () => {
    const nav = row();
    expect(nav.className).toContain('px-3');
    expect(nav.className).toContain('md:px-0');
    const list = within(nav).getByRole('list');
    expect(list.className).toContain('flex');
    expect(list.className).toContain('gap-2');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    for (const item of items) {
      expect(item.className).toContain('min-w-0');
      expect(item.className).toContain('flex-1');
    }
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.getAttribute('aria-label')),
    ).toEqual(['Tudo', 'Cursos', 'Vídeos', 'Eventos', 'Lives']);
  });

  it('2. every link points where the view says and is 48px tall, a round bordered cell', () => {
    const nav = row();
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(ALL.map((pill) => pill.href));
    for (const link of links) {
      for (const fragment of ['grid', 'h-12', 'place-items-center', 'rounded-full', 'border']) {
        expect(link.className.split(/\s+/)).toContain(fragment);
      }
    }
  });

  it('3. a glyph of 22 with stroke 1.9 and NO visible text: the name lives only in the aria-label', () => {
    const nav = row();
    for (const link of within(nav).getAllByRole('link')) {
      expect(link.textContent).toBe('');
      const svg = link.querySelector('svg');
      expect(svg?.getAttribute('width')).toBe('22');
      expect(svg?.getAttribute('height')).toBe('22');
      expect(svg?.getAttribute('stroke-width')).toBe('1.9');
    }
  });

  it('4. only the current one carries aria-current and the filled button tokens; the others the outline tokens', () => {
    const nav = row();
    const [current, ...others] = within(nav).getAllByRole('link');
    expect(current?.getAttribute('aria-current')).toBe('page');
    expect(current?.className).toContain('bg-button');
    expect(current?.className).toContain('text-on-button');
    expect(current?.className).toContain('border-transparent');
    for (const link of others) {
      expect(link.hasAttribute('aria-current')).toBe(false);
      expect(link.className).toContain('bg-card');
      expect(link.className).toContain('text-text');
      expect(link.className).toContain('border-border');
      expect(link.className).toContain('hover:bg-card-hover');
      expect(link.className).not.toContain('bg-button');
    }
  });

  it('5. the focus ring is on every link and the current glyph is drawn filled', () => {
    const nav = row();
    const links = within(nav).getAllByRole('link');
    for (const link of links) {
      expect(link.className).toContain('focus-visible:ring-2');
      expect(link.className).toContain('focus-visible:ring-text');
      expect(link.className).toContain('focus-visible:ring-offset-2');
    }
    expect(links[0]?.querySelector('span')?.className).toContain('fill-current');
    expect(links[1]?.querySelector('span')?.className ?? '').not.toContain('fill-current');
  });

  it('6. two to five cells keep the same markup per cell (EDGE-VID-38 adjacency)', () => {
    for (const count of [2, 3, 4, 5]) {
      cleanup();
      const nav = row(ALL.slice(0, count));
      expect(within(nav).getAllByRole('listitem')).toHaveLength(count);
      expect(within(nav).getAllByRole('link')).toHaveLength(count);
    }
  });

  it('7. draws no hook-driven or client-only machinery: no button, no input, no image', () => {
    const nav = row();
    expect(nav.querySelector('button, input, img, [role="button"]')).toBeNull();
  });
});
