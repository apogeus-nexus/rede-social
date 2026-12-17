// @vitest-environment happy-dom

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
