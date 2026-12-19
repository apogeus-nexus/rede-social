// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-13 task 2 (VID-24; D-992, D-994, A-UI-12, UI-D-1034, UI-D-1050; T-12.12-80): the event page's "Vídeo do evento"
 * section. Rendered from the RSC itself over the REAL catalog; the plan 09 player is a probe, so what is under test is
 * the section, the mode and the title under the box.
 */

const { messages } = await vi.hoisted(async () => {
  const { loadMessages } = await import('@/i18n/messages');
  const { join } = await import('node:path');
  return { messages: loadMessages(join(process.cwd(), 'messages', 'pt-BR')) };
});

vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as 'videos' }),
  };
});

const player = vi.hoisted(() => vi.fn());
vi.mock('@/components/videos/YouTubePlayer', () => ({
  YouTubePlayer: (props: Record<string, unknown>) => {
    player(props);
    return <div data-testid="youtube-player-probe" />;
  },
}));

const { EventVideo } = await import('./EventVideo');

async function draw(
  card: { videoId: string; title?: string; unavailable?: true },
  title = 'Encontro anual',
) {
  const element = (await EventVideo({ card, eventTitle: title })) as ReactElement;
  return render(element);
}
const props = () => (player.mock.calls.at(0) ?? [{}])[0] as Record<string, unknown>;

beforeEach(() => player.mockClear());
afterEach(cleanup);

describe('EventVideo (VID-24, UI-D-1034)', () => {
  it('1. a labelled section "Vídeo do evento" with the facade player in a 16:9 box and the title under it', async () => {
    await draw({ videoId: 'dQw4w9WgXcQ', title: 'Abertura do encontro' });
    const section = screen.getByRole('region', { name: 'Vídeo do evento' });
    expect(section).toBeTruthy();
    expect(within(section).getByRole('heading', { name: 'Vídeo do evento' })).toBeTruthy();
    expect(player).toHaveBeenCalledTimes(1);
    expect(props()).toMatchObject({
      mode: 'facade',
      videoId: 'dQw4w9WgXcQ',
      title: 'Abertura do encontro',
      unavailable: false,
      aspectClassName: 'aspect-video',
      coverSize: 'maxresdefault',
    });
    expect(props().autoplay).toBeUndefined();
    const heading = within(section).getByText('Abertura do encontro');
    expect(heading.className).toContain('text-sm');
    expect(heading.className).toContain('font-bold');
    expect(heading.className).toContain('[overflow-wrap:anywhere]');
    expect(heading.className).not.toMatch(/truncate|line-clamp/);
  });

  it('2. the section title uses the group variant of the shared title', async () => {
    await draw({ videoId: 'dQw4w9WgXcQ' });
    const title = screen.getByRole('heading', { name: 'Vídeo do evento' });
    expect(title.className).toContain('text-sm');
    expect(title.className).toContain('font-bold');
  });

  it('3. a card with no title names the frame and the line under it after the event', async () => {
    await draw({ videoId: 'dQw4w9WgXcQ' }, 'Encontro anual');
    expect(props().title).toBe('Encontro anual');
    expect(screen.getAllByText('Encontro anual').length).toBeGreaterThan(0);
  });

  it('4. a flagged video draws the player with its unavailable flag and the title; nothing else is removed', async () => {
    await draw({ videoId: 'dQw4w9WgXcQ', title: 'Abertura', unavailable: true });
    expect(props()).toMatchObject({ unavailable: true, mode: 'facade' });
    expect(screen.getByText('Abertura')).toBeTruthy();
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('5. the title is plain text, never HTML', async () => {
    await draw({ videoId: 'dQw4w9WgXcQ', title: '<img src=x onerror=alert(1)> 🎉' });
    expect(screen.getByText('<img src=x onerror=alert(1)> 🎉')).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
  });
});
