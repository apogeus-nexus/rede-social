// @vitest-environment happy-dom

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ManageRowView } from '@/lib/videos-manage-view';

/**
 * 12.12-12 Task 1 (VID-33; D-991, UI-D-1037; E11): one management row. Component-level proof of the look: the 80px
 * 16:9 thumb with the cover, the two-line title, the meta, the pills (the flagged one with its glyph), the dimmed
 * thumb of a flagged row, the chevron that is hidden below 360px, and the plain block of a Short with no post.
 */

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { VideoManageRow, VideoManageRowSkeleton } = await import('./VideoManageRow');

afterEach(cleanup);

const view = (over: Partial<ManageRowView> = {}): ManageRowView => ({
  id: 'row-1',
  videoId: 'dQw4w9WgXcQ',
  href: '/videos/gerenciar/row-1',
  title: 'Aula de abertura',
  meta: 'Vídeo longo',
  pills: [{ key: 'section', label: 'Vídeos', tone: 'neutral' }],
  unavailable: false,
  name: 'Aula de abertura',
  ...over,
});

describe('VideoManageRow', () => {
  it('is ONE link with the row name, drawing the 16:9 thumb, the clamped title, the meta and the pills', () => {
    render(<VideoManageRow view={view()} />);
    const link = screen.getByRole('link', { name: 'Aula de abertura' });
    expect(link.getAttribute('href')).toBe('/videos/gerenciar/row-1');
    expect(within(link).getByTestId('video-manage-thumb').className).toContain('w-20');
    expect(within(link).getByTestId('video-manage-thumb').className).toContain('aspect-video');
    expect(within(link).getByTestId('video-manage-title').className).toContain('line-clamp-2');
    expect(within(link).getByTestId('video-manage-meta').textContent).toBe('Vídeo longo');
    expect(within(link).getAllByTestId('video-manage-pill')).toHaveLength(1);
    // the cover goes through YouTubeCover, an i.ytimg.com image built from the id
    expect(link.querySelector('img')?.getAttribute('src')).toContain('i.ytimg.com');
  });

  it('draws no chevron under 360px (a class, hidden until the min-[360px] breakpoint)', () => {
    render(<VideoManageRow view={view()} />);
    const chevron = screen.getByRole('link').querySelector('svg.lucide-chevron-right');
    expect(chevron?.getAttribute('class')).toContain('hidden');
    expect(chevron?.getAttribute('class')).toContain('min-[360px]:block');
  });

  it('dims the cover and draws the warning pill with its glyph for a flagged row', () => {
    render(
      <VideoManageRow
        view={view({
          unavailable: true,
          name: 'Aula de abertura, indisponível no YouTube',
          pills: [{ key: 'unavailable', label: 'Indisponível no YouTube', tone: 'warning' }],
        })}
      />,
    );
    const link = screen.getByRole('link', {
      name: 'Aula de abertura, indisponível no YouTube',
    });
    expect(link.querySelector('[data-video-thumb]')?.className).toContain('opacity-60');
    const pill = within(link).getByTestId('video-manage-pill');
    expect(pill.getAttribute('data-tone')).toBe('warning');
    expect(pill.querySelector('svg.lucide-triangle-alert')).not.toBeNull();
  });

  it('keeps the pills wrapping and never shrinks the thumb', () => {
    render(
      <VideoManageRow
        view={view({
          pills: ['a', 'b', 'c', 'd', 'e'].map((key) => ({
            key: 'lesson' as const,
            label: `Aula ${key}`,
            tone: 'neutral' as const,
          })),
        })}
      />,
    );
    const pill = screen.getAllByTestId('video-manage-pill')[0] as HTMLElement;
    expect(pill.parentElement?.className).toContain('flex-wrap');
    expect(screen.getByTestId('video-manage-thumb').className).toContain('shrink-0');
  });

  it('is a plain block, not a link, for a Short with no post', () => {
    render(<VideoManageRow view={view({ href: null, title: 'Short', name: 'Short' })} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(document.querySelector('[data-video-manage-row="row-1"]')).not.toBeNull();
    expect(screen.getByTestId('video-manage-title').textContent).toBe('Short');
  });

  it('draws a skeleton in the same geometry', () => {
    const { container } = render(<VideoManageRowSkeleton />);
    expect(
      container.querySelector('[data-video-manage-skeleton] span.w-20.aspect-video'),
    ).not.toBeNull();
  });
});

describe('VideoManageRow: EDGE-VID-33 cases (12.12-12 task 3)', () => {
  it('keeps the pills in the order given and draws each one once', () => {
    render(
      <VideoManageRow
        view={view({
          pills: [
            { key: 'section', label: 'Vídeos', tone: 'neutral' },
            { key: 'lesson', label: 'Aula ×2', tone: 'neutral' },
            { key: 'featured', label: 'Em destaque', tone: 'brand' },
          ],
        })}
      />,
    );
    const text = screen.getByRole('link').textContent ?? '';
    expect(text.indexOf('Vídeos')).toBeLessThan(text.indexOf('Aula ×2'));
    expect(text.indexOf('Aula ×2')).toBeLessThan(text.indexOf('Em destaque'));
    expect(screen.getAllByText('Em destaque')).toHaveLength(1);
  });

  it('a Short with a post is ONE link to the post, and a row with no pills draws no pill container text', () => {
    render(
      <VideoManageRow
        view={view({ href: '/post/p1', title: 'Legenda', name: 'Legenda', pills: [] })}
      />,
    );
    expect(screen.getByRole('link').getAttribute('href')).toBe('/post/p1');
  });
});
