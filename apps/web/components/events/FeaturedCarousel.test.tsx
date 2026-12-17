// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeaturedSlideView } from '@/lib/events-view';

/** The featured carousel of `/eventos` (12.11-08), with the REAL `events.json` words. */
const catalog = await vi.hoisted(async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const file = join(process.cwd(), 'messages', 'pt-BR', 'events.json');
  return JSON.parse(readFileSync(file, 'utf8')).events.featured as Record<string, string>;
});

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    (catalog[key.replace('featured.', '')] ?? key).replace(/\{(\w+)\}/g, (_, name: string) =>
      String(values?.[name] ?? ''),
    ),
}));

const { FeaturedCarousel } = await import('./FeaturedCarousel');

const slide = (id: string, overrides: Partial<FeaturedSlideView> = {}): FeaturedSlideView => ({
  id,
  href: `/eventos/${id}`,
  title: `Evento ${id}`,
  category: 'Workshop',
  place: 'Sede',
  badge: { kind: 'date', label: '12 OUT', time: '19h' },
  value: 'Gratuito',
  cta: 'Garantir minha vaga',
  coverAssetId: null,
  coverVariantWidths: [],
  coverAlt: `Capa ${id}`,
  ariaLabel: `Evento ${id}, gratuito`,
  ...overrides,
});

afterEach(cleanup);

describe('FeaturedCarousel: the slide (UI-D-996)', () => {
  it('each slide is one link to the event, the call to action a span inside it', () => {
    render(
      <FeaturedCarousel slides={[slide('a', { note: 'Vagas esgotadas', tag: 'Em breve' })]} />,
    );
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/eventos/a');
    expect(link.getAttribute('aria-label')).toBe('Evento a, gratuito, Garantir minha vaga');
    expect(within(link).getByText('Garantir minha vaga').tagName).toBe('SPAN');
    expect(link.querySelector('button, a')).toBeNull();
    for (const text of [
      'Workshop',
      'Evento a',
      'Sede',
      'Gratuito',
      'Vagas esgotadas',
      'Em breve',
    ]) {
      expect(within(link).getByText(text)).toBeTruthy();
    }
    expect(link.querySelector('[data-geometry="banner"]')).not.toBeNull();
  });
});

describe('FeaturedCarousel: movement, stop rules and ARIA (UI-D-997)', () => {
  const three = [slide('a'), slide('b'), slide('c')];
  const scrollTo = vi.fn();
  let reduced = false;

  beforeEach(() => {
    reduced = false;
    scrollTo.mockReset();
    vi.useFakeTimers();
    HTMLElement.prototype.scrollTo = scrollTo;
    window.matchMedia = ((media: string) => ({
      matches: reduced && media.includes('reduced-motion'),
      media,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    cleanup();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });

  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const region = () => screen.getByRole('region', { name: 'Eventos em destaque' });
  const dot = (n: number) => screen.getByRole('button', { name: `Ir para o destaque ${n} de 3` });
  const current = () => [1, 2, 3].find((n) => dot(n).getAttribute('aria-current') === 'true');
  const button = (name: string) => screen.getByRole('button', { name });

  it('advances at 5000 ms, not before, and wraps after the last slide', () => {
    render(<FeaturedCarousel slides={three} />);
    const track = region().firstElementChild as HTMLElement;
    Object.defineProperty(track, 'clientWidth', { value: 360 });
    wait(4999);
    expect(current()).toBe(1);
    wait(1);
    expect(current()).toBe(2);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 360, behavior: 'smooth' });
    wait(5000);
    wait(5000);
    expect(current()).toBe(1);
  });

  it('pause persists after hover and focus leave; play resumes', () => {
    render(<FeaturedCarousel slides={three} />);
    fireEvent.click(button('Pausar destaques'));
    fireEvent.pointerEnter(region(), { pointerType: 'mouse' });
    fireEvent.pointerLeave(region(), { pointerType: 'mouse' });
    wait(20000);
    expect(current()).toBe(1);
    fireEvent.click(button('Retomar destaques'));
    wait(5000);
    expect(current()).toBe(2);
  });

  it('stops while hovered, touched or focused by keyboard, and resumes on leave', () => {
    render(<FeaturedCarousel slides={three} />);
    const link = region().querySelector('a') as HTMLAnchorElement;
    const stops = [
      [
        () => fireEvent.pointerEnter(region(), { pointerType: 'mouse' }),
        () => fireEvent.pointerLeave(region(), { pointerType: 'mouse' }),
      ],
      [() => fireEvent.touchStart(region()), () => fireEvent.touchEnd(region())],
      [() => fireEvent.focus(link), () => fireEvent.blur(link)],
    ] as const;
    link.matches = (() => true) as unknown as typeof link.matches;
    for (const [enter, leave] of stops) {
      const before = current();
      enter();
      wait(20000);
      expect(current()).toBe(before);
      leave();
      wait(5000);
      expect(current()).not.toBe(before);
    }
  });

  it('a focus that came from a tap or a click does not stop it', () => {
    render(<FeaturedCarousel slides={three} />);
    const pause = button('Pausar destaques');
    pause.matches = (() => false) as unknown as typeof pause.matches;
    fireEvent.focus(pause);
    wait(5000);
    expect(current()).toBe(2);
  });

  it('follows the viewer’s swipe; a dot scrolls to its slide', () => {
    render(<FeaturedCarousel slides={three} />);
    const track = region().firstElementChild as HTMLElement;
    Object.defineProperty(track, 'clientWidth', { value: 360 });
    track.scrollLeft = 720;
    fireEvent.scroll(track);
    expect(current()).toBe(3);
    fireEvent.click(dot(2));
    expect(current()).toBe(2);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 360, behavior: 'smooth' });
    // The smooth scroll passes by the old slide: the dot does not flicker back.
    fireEvent.scroll(track);
    expect(current()).toBe(2);
  });

  it('reduced motion: no auto advance and no pause button; the dots still work', () => {
    reduced = true;
    render(<FeaturedCarousel slides={three} />);
    wait(20000);
    expect(current()).toBe(1);
    expect(screen.queryByRole('button', { name: 'Pausar destaques' })).toBeNull();
    fireEvent.click(dot(3));
    expect(current()).toBe(3);
  });

  it('a single slide has no dot, no button and no timer', () => {
    render(<FeaturedCarousel slides={[slide('a')]} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('announces the region as a carousel and each slide as "{index} de {total}"', () => {
    render(<FeaturedCarousel slides={three} />);
    expect(region().getAttribute('aria-roledescription')).toBe('carrossel');
    const groups = within(region()).getAllByRole('group');
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      '1 de 3',
      '2 de 3',
      '3 de 3',
    ]);
    expect(groups[0]?.getAttribute('aria-roledescription')).toBe('destaque');
  });
});
