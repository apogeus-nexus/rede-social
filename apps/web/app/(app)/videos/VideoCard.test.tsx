// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-10 Task 1 (VID-32; D-998, UI-D-1015, UI-D-1016; T-12.12-56): one anchor to the page of the video holding
 * the cover, the 40px play circle, the title and, only when there is one, the description; a flagged card is dimmed,
 * wears the pill and stays a link.
 */
vi.mock('next-intl', async (importActual) => {
  const actual = await importActual<typeof import('next-intl')>();
  const { loadMessages } = await import('@/i18n/messages');
  const t = actual.createTranslator({
    locale: 'pt-BR',
    messages: loadMessages(),
    namespace: 'videos.player',
  }) as unknown as (key: string, values?: Record<string, unknown>) => string;
  return { ...actual, useTranslations: () => t };
});

import type { VideoCardView } from '@/lib/videos-view';
import { VideoCard } from './VideoCard';

afterEach(cleanup);

const ID = '0e000000-0000-4000-8000-000000000001';
const VIEW: VideoCardView = {
  id: ID,
  href: `/videos/${ID}`,
  videoId: 'abcDEF123_-',
  title: 'Aula aberta',
  description: 'Uma conversa sobre a comunidade',
  unavailable: false,
  name: 'Aula aberta',
};

describe('VideoCard', () => {
  it('is ONE link to the video page, named by the title', () => {
    const { container } = render(<VideoCard view={VIEW} />);
    expect(container.querySelectorAll('a')).toHaveLength(1);
    const link = screen.getByRole('link', { name: 'Aula aberta' });
    expect(link.getAttribute('href')).toBe(`/videos/${ID}`);
  });

  it('draws the 16:9 thumb with the mqdefault cover, the 40px circle and a hidden 18px play glyph', () => {
    const { container } = render(<VideoCard view={VIEW} />);
    const thumb = container.querySelector('a > div') as HTMLElement;
    for (const klass of ['aspect-video', 'rounded-xl', 'bg-bg-tertiary']) {
      expect(thumb.className).toContain(klass);
    }
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      'https://i.ytimg.com/vi/abcDEF123_-/mqdefault.jpg',
    );
    const circle = container.querySelector('[data-video-play]') as HTMLElement;
    expect(circle.getAttribute('aria-hidden')).toBe('true');
    for (const klass of ['h-10', 'w-10', 'rounded-full', 'bg-black/55']) {
      expect(circle.className).toContain(klass);
    }
    const glyph = circle.querySelector('svg') as SVGElement;
    expect(glyph.getAttribute('aria-hidden')).toBe('true');
    expect(glyph.getAttribute('width')).toBe('18');
    expect(container.querySelector('[data-video-thumb]')?.className).not.toContain('opacity-60');
  });

  it('title 14/700 and description 12/400, both clamped at two lines, 8px and 4px below', () => {
    const { container } = render(<VideoCard view={VIEW} />);
    const title = container.querySelector('[data-video-title]') as HTMLElement;
    for (const klass of ['text-sm', 'font-bold', 'text-text', 'line-clamp-2', 'mt-2']) {
      expect(title.className).toContain(klass);
    }
    const description = container.querySelector('[data-video-description]') as HTMLElement;
    for (const klass of ['text-xs', 'font-normal', 'text-text-secondary', 'line-clamp-2', 'mt-1']) {
      expect(description.className).toContain(klass);
    }
    expect(description.textContent).toBe('Uma conversa sobre a comunidade');
  });

  it('with no description the node is absent', () => {
    const { container } = render(<VideoCard view={{ ...VIEW, description: null }} />);
    expect(container.querySelector('[data-video-description]')).toBeNull();
  });

  it('a flagged card dims the thumb, swaps the circle for the pill and stays a link', () => {
    const flagged = { ...VIEW, unavailable: true, name: 'Aula aberta, indisponível no YouTube' };
    const { container } = render(<VideoCard view={flagged} />);
    expect(container.querySelector('[data-video-thumb]')?.className).toContain('opacity-60');
    expect(container.querySelector('[data-video-play]')).toBeNull();
    const pill = screen.getByText('Indisponível no YouTube');
    expect(pill.className).toContain('bg-black/70');
    expect(pill.className).toContain('bottom-2');
    expect(pill.className).toContain('left-2');
    const link = screen.getByRole('link', { name: 'Aula aberta, indisponível no YouTube' });
    expect(link.getAttribute('href')).toBe(`/videos/${ID}`);
  });

  it('renders a title with markup, quotes and emoji as text (T-12.12-56)', () => {
    const title = 'Ele disse "oi" <b>x</b> 🎉';
    const { container } = render(<VideoCard view={{ ...VIEW, title, name: title }} />);
    expect(container.querySelector('[data-video-title]')?.textContent).toBe(title);
    expect(container.querySelector('b')).toBeNull();
  });

  it('an id that fails the rule renders no image request (the cover gate)', () => {
    const { container } = render(<VideoCard view={{ ...VIEW, videoId: 'curto' }} />);
    expect(container.querySelector('img')).toBeNull();
  });
});
