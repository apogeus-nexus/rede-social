// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import { YouTubeLinkedRow, type YouTubeLinkedRowProps } from './YouTubeLinkedRow';

/**
 * 12.12-13 task 3 (VID-22, VID-23, VID-24; A-UI-7, D-991, UI-D-1032, UI-D-1034, UI-D-1037; T-12.12-76, T-12.12-78): the
 * read-only linked-video row of the lesson, live and event forms, over the REAL `videos.blocks` catalog and the real
 * plan 09 cover.
 */

afterEach(cleanup);

const ID = '3f1c7a52-8a43-4d0b-9d5e-2f6a1b9c0d11';
const CARD = { id: ID, videoId: 'dQw4w9WgXcQ', title: 'Aula aberta de dezembro' };

function draw(props: YouTubeLinkedRowProps) {
  return render(
    <NextIntlClientProvider locale="pt-BR" messages={loadMessages()}>
      <YouTubeLinkedRow {...props} />
    </NextIntlClientProvider>,
  );
}

describe('YouTubeLinkedRow, thumb variant (UI-D-1032)', () => {
  it('1. draws the 80px 16:9 cover, the two-line title, the label, the manage link and the helper', () => {
    draw({ card: CARD, variant: 'thumb' });
    const row = document.querySelector('[data-youtube-linked]') as HTMLElement;
    expect(row.getAttribute('data-variant')).toBe('thumb');
    const thumb = row.querySelector('[data-youtube-linked-thumb]') as HTMLElement;
    expect(thumb.className).toContain('w-20');
    expect(thumb.className).toContain('aspect-video');
    expect(thumb.className).toContain('shrink-0');
    const img = thumb.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('src')).toContain('i.ytimg.com');
    expect(img.getAttribute('src')).toContain('mqdefault');
    const title = within(row).getByText('Aula aberta de dezembro');
    expect(title.className).toContain('text-sm');
    expect(title.className).toContain('font-bold');
    expect(title.className).toContain('line-clamp-2');
    expect(title.className).toContain('[overflow-wrap:anywhere]');
    expect(within(row).getByText('Vídeo do YouTube')).toBeTruthy();
    expect(within(row).getByText('Para trocar, tire este vínculo na tela do vídeo.')).toBeTruthy();
    const link = within(row).getByRole('link', { name: 'Gerenciar em Vídeos' });
    expect(link.getAttribute('href')).toBe(`/videos/gerenciar/${ID}`);
    expect(link.getAttribute('target')).toBeNull();
    expect(link.className).toContain('min-h-11');
  });

  it('2. the warning pill only when flagged, with the warning tone', () => {
    draw({ card: CARD, variant: 'thumb' });
    expect(screen.queryByText('Indisponível no YouTube')).toBeNull();
    cleanup();
    draw({ card: { ...CARD, unavailable: true }, variant: 'thumb' });
    const pill = screen.getByText('Indisponível no YouTube');
    expect(pill.className).toContain('text-warning');
  });

  it('3. a malformed id draws no link and does not crash; the rest of the row stays', () => {
    draw({ card: { ...CARD, id: 'not-a-uuid' }, variant: 'thumb' });
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Aula aberta de dezembro')).toBeTruthy();
  });

  it('4. a card with no title uses the fallback and, without one, draws no title line; the title is plain text', () => {
    draw({ card: { id: ID, videoId: 'dQw4w9WgXcQ' }, variant: 'thumb', fallbackTitle: 'Aula 3' });
    expect(screen.getByText('Aula 3')).toBeTruthy();
    cleanup();
    draw({
      card: { ...CARD, title: '<img src=x onerror=alert(1)> 🎉' },
      variant: 'thumb',
    });
    expect(screen.getByText('<img src=x onerror=alert(1)> 🎉')).toBeTruthy();
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });
});

describe('YouTubeLinkedRow, line variant (UI-D-1034)', () => {
  it('5. one read-only line "Vídeo do YouTube: {title}" with the manage link after it', () => {
    draw({ card: CARD, variant: 'line' });
    const row = document.querySelector('[data-youtube-linked]') as HTMLElement;
    expect(row.getAttribute('data-variant')).toBe('line');
    expect(row.textContent).toContain('Vídeo do YouTube: Aula aberta de dezembro');
    expect(row.querySelector('img')).toBeNull();
    const link = within(row).getByRole('link', { name: 'Gerenciar em Vídeos' });
    expect(link.getAttribute('href')).toBe(`/videos/gerenciar/${ID}`);
    expect(row.textContent?.indexOf('Vídeo do YouTube: Aula') ?? -1).toBeLessThan(
      row.textContent?.indexOf('Gerenciar em Vídeos') ?? -1,
    );
  });

  it('6. with no title the label stands alone; with a malformed id there is no link', () => {
    draw({ card: { id: ID, videoId: 'dQw4w9WgXcQ' }, variant: 'line' });
    const row = document.querySelector('[data-youtube-linked]') as HTMLElement;
    expect(row.textContent).toContain('Vídeo do YouTube');
    expect(row.textContent).not.toContain('Vídeo do YouTube:');
    cleanup();
    draw({ card: { ...CARD, id: 'nope' }, variant: 'line' });
    expect(screen.queryByRole('link')).toBeNull();
  });
});
