// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableIframePageLoading":true,"disableJavaScriptFileLoading":true}}
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

const recheck = vi.hoisted(() => vi.fn());
vi.mock('./recheck-action', () => ({ recheckYouTubeVideoAction: recheck }));

import { resetRecheckAsked, YouTubePlayer } from './YouTubePlayer';
import { resetYouTubeApi } from './youtube-api';

/**
 * 12.12-09 task 1 (VID-28, UI-D-1019, UI-D-1052): the embed-mode player. The cover is on screen first;
 * after the origin effect one frame on the privacy host mounts; its load removes the cover; an id that fails
 * the rule renders no frame and no image request.
 */
const ID = 'abcDEF123_-';

/** The window as the loader sees it, typed loosely so a case can plant any stand-in on it. */
type Win = { YT?: unknown; onYouTubeIframeAPIReady?: () => void };
const w = window as unknown as Win;

/** The fake `YT`: every `new YT.Player(iframe, { events })` is recorded so a case can fire its events. */
interface FakePlayer {
  iframe: HTMLIFrameElement;
  events: Record<string, (event: { data: number }) => void>;
  destroy: ReturnType<typeof vi.fn>;
}
let players: FakePlayer[] = [];
function installFakeYT() {
  players = [];
  class Player {
    mute = vi.fn();
    unMute = vi.fn();
    playVideo = vi.fn();
    pauseVideo = vi.fn();
    destroy = vi.fn();
    constructor(
      iframe: HTMLIFrameElement,
      options: { events: Record<string, (event: { data: number }) => void> },
    ) {
      players.push({ iframe, events: options.events, destroy: this.destroy });
    }
  }
  w.YT = { Player };
}

function setOnline(online: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
}

beforeEach(() => {
  recheck.mockReset();
  recheck.mockResolvedValue({ ok: true });
  resetRecheckAsked();
  resetYouTubeApi();
  w.YT = undefined;
  w.onYouTubeIframeAPIReady = undefined;
  setOnline(true);
  players = [];
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('YouTubePlayer (embed mode)', () => {
  it('mounts one privacy-host frame with the title, lazy loading and the allow list, and drops the cover on load', () => {
    const { container } = render(<YouTubePlayer videoId={ID} title="Aula 1" />);
    const frames = container.querySelectorAll('iframe');
    expect(frames).toHaveLength(1);
    const frame = frames[0] as HTMLIFrameElement;
    expect(
      frame.getAttribute('src')?.startsWith(`https://www.youtube-nocookie.com/embed/${ID}?`),
    ).toBe(true);
    expect(frame.getAttribute('src')).toContain(
      `origin=${encodeURIComponent(window.location.origin)}`,
    );
    expect(frame.getAttribute('title')).toBe('Aula 1');
    expect(frame.getAttribute('loading')).toBe('lazy');
    expect(frame.getAttribute('allow')).toBe('encrypted-media; picture-in-picture; fullscreen');
    expect(frame.hasAttribute('allowfullscreen')).toBe(true);
    expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(container.querySelector('img')).not.toBeNull();
    act(() => {
      fireEvent.load(frame);
    });
    expect(container.querySelector('img')).toBeNull();
  });

  it('adds autoplay to the address and the allow list only when the host asked', () => {
    const { container } = render(<YouTubePlayer videoId={ID} title="x" autoplay />);
    const frame = container.querySelector('iframe') as HTMLIFrameElement;
    expect(frame.getAttribute('src')).toContain('autoplay=1');
    expect(frame.getAttribute('allow')).toContain('autoplay');
  });

  it('draws the cover on bg-black at the 16:9 box before the frame exists (server render shows no frame)', async () => {
    const { renderToString } = await import('react-dom/server');
    const html = renderToString(<YouTubePlayer videoId={ID} title="x" />);
    expect(html).not.toContain('<iframe');
    expect(html).toContain('aspect-video');
    expect(html).toContain('bg-black');
  });

  it('an id that fails the rule renders no frame and no image, only the dark fill', () => {
    const { container } = render(<YouTubePlayer videoId="abc" title="x" />);
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });
});

const SENTENCE = 'Vídeo indisponível no YouTube';

/** Loads the frame the way a browser does and lets the attach promise settle. */
async function loadFrame(container: HTMLElement) {
  const frame = container.querySelector('iframe') as HTMLIFrameElement;
  await act(async () => {
    fireEvent.load(frame);
  });
  return frame;
}

async function fireError(code: number, index = players.length - 1) {
  await act(async () => {
    players[index]?.events.onError?.({ data: code });
  });
}

describe('YouTubePlayer: errors, the unavailable state and one retry (task 2)', () => {
  it('attaches the API once per mounted frame, after its load', async () => {
    installFakeYT();
    const { container } = render(<YouTubePlayer videoId={ID} title="x" />);
    expect(players).toHaveLength(0);
    const frame = await loadFrame(container);
    expect(players).toHaveLength(1);
    expect(players[0]?.iframe).toBe(frame);
  });

  it('onError(100) replaces the frame with the polite slot and asks the server once with the id', async () => {
    installFakeYT();
    const onUnavailable = vi.fn();
    const { container } = render(
      <YouTubePlayer videoId={ID} title="x" onUnavailable={onUnavailable} />,
    );
    await loadFrame(container);
    await fireError(100);
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    expect(screen.getByText(SENTENCE)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    expect(recheck).toHaveBeenCalledTimes(1);
    expect(recheck).toHaveBeenCalledWith(ID);
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  it('a second 101 for the same id on another player does not ask again', async () => {
    installFakeYT();
    const first = render(<YouTubePlayer videoId={ID} title="a" />);
    await loadFrame(first.container);
    await fireError(100);
    const second = render(<YouTubePlayer videoId={ID} title="b" />);
    await loadFrame(second.container);
    await fireError(101);
    expect(recheck).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText(SENTENCE)).toHaveLength(2);
  });

  it('150 asks the server too; another id asks separately', async () => {
    installFakeYT();
    const first = render(<YouTubePlayer videoId={ID} title="a" />);
    await loadFrame(first.container);
    await fireError(150);
    const second = render(<YouTubePlayer videoId="ZZZZZZZZZZZ" title="b" />);
    await loadFrame(second.container);
    await fireError(100);
    expect(recheck.mock.calls.map((call) => call[0])).toEqual([ID, 'ZZZZZZZZZZZ']);
  });

  it('onError(5) remounts once with no server call; the second 5 leaves the local state with no call', async () => {
    installFakeYT();
    const { container } = render(<YouTubePlayer videoId={ID} title="x" />);
    const firstFrame = await loadFrame(container);
    await fireError(5);
    const secondFrame = container.querySelector('iframe') as HTMLIFrameElement;
    expect(secondFrame).not.toBeNull();
    expect(secondFrame).not.toBe(firstFrame);
    expect(recheck).not.toHaveBeenCalled();
    await loadFrame(container);
    await fireError(5);
    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.getByText(SENTENCE)).toBeTruthy();
    expect(recheck).not.toHaveBeenCalled();
  });

  it('onError(2) logs only the code, shows the state and asks nothing', async () => {
    installFakeYT();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render(<YouTubePlayer videoId={ID} title="Meu título secreto" />);
    await loadFrame(container);
    await fireError(2);
    expect(log).toHaveBeenCalledWith('youtube.player.invalid_parameter', { code: 2 });
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).not.toContain(ID);
    expect(logged).not.toContain('secreto');
    expect(screen.getByText(SENTENCE)).toBeTruthy();
    expect(recheck).not.toHaveBeenCalled();
  });

  it('the retry button remounts the frame once; a second failure leaves the state without the button', async () => {
    installFakeYT();
    const { container } = render(<YouTubePlayer videoId={ID} title="x" />);
    await loadFrame(container);
    await fireError(100);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(container.querySelector('iframe')).not.toBeNull();
    expect(screen.queryByText(SENTENCE)).toBeNull();
    await loadFrame(container);
    await fireError(100);
    expect(screen.getByText(SENTENCE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
    expect(recheck).toHaveBeenCalledTimes(1);
  });

  it('destroys the controller of a frame when it is replaced and when the player unmounts', async () => {
    installFakeYT();
    const { container, unmount } = render(<YouTubePlayer videoId={ID} title="x" />);
    await loadFrame(container);
    await fireError(5);
    expect(players[0]?.destroy).toHaveBeenCalledTimes(1);
    await loadFrame(container);
    unmount();
    expect(players[1]?.destroy).toHaveBeenCalledTimes(1);
  });

  it('a failed API script leaves the frame playing (no error detection, no state change)', async () => {
    const { container } = render(<YouTubePlayer videoId={ID} title="x" />);
    await loadFrame(container);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(container.querySelector('iframe')).not.toBeNull();
    expect(screen.queryByText(SENTENCE)).toBeNull();
  });
});

describe('YouTubePlayer: offline and the server flag (task 2)', () => {
  it('offline: an error shows "Sem conexão", never the sentence, and never asks the server', async () => {
    installFakeYT();
    const { container } = render(<YouTubePlayer videoId={ID} title="x" />);
    await loadFrame(container);
    setOnline(false);
    await fireError(100);
    expect(screen.getByText('Sem conexão')).toBeTruthy();
    expect(screen.queryByText(SENTENCE)).toBeNull();
    expect(recheck).not.toHaveBeenCalled();
    setOnline(true);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(container.querySelector('iframe')).not.toBeNull();
  });

  it('after one retry that errors again the button is gone', async () => {
    installFakeYT();
    const { container } = render(<YouTubePlayer videoId={ID} title="x" />);
    await loadFrame(container);
    setOnline(false);
    await fireError(150);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await loadFrame(container);
    await fireError(150);
    expect(screen.getByText('Sem conexão')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
    expect(recheck).not.toHaveBeenCalled();
  });

  it('a frame that never loads while the device is offline shows "Sem conexão" after the load timeout', async () => {
    vi.useFakeTimers();
    try {
      setOnline(false);
      const { container } = render(<YouTubePlayer videoId={ID} title="x" />);
      expect(container.querySelector('iframe')).not.toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8000);
      });
      expect(screen.getByText('Sem conexão')).toBeTruthy();
      expect(recheck).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a frame that never loads while online stays a frame (the network is fine)', async () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<YouTubePlayer videoId={ID} title="x" />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8000);
      });
      expect(container.querySelector('iframe')).not.toBeNull();
      expect(screen.queryByText('Sem conexão')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('unavailable true mounts no frame, loads no script and shows the static slot', async () => {
    const append = vi.spyOn(document.head, 'appendChild');
    const { container } = render(<YouTubePlayer videoId={ID} title="x" unavailable />);
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText(SENTENCE)).toBeTruthy();
    expect(container.querySelector('[role]')).toBeNull();
    expect(container.querySelector('button')).toBeNull();
    expect(append).not.toHaveBeenCalled();
    expect(recheck).not.toHaveBeenCalled();
  });
});

/** The frames and script elements in the document, whatever the number of players. */
const frames = () => document.querySelectorAll('iframe');
const apiScripts = () =>
  [...document.querySelectorAll('script')].filter((node) => node.src.includes('iframe_api'));

describe('YouTubePlayer: the facade (task 3)', () => {
  it('draws one button named "Reproduzir {title}", the cover, the 48px circle and the badge, and NO frame and NO script before the tap', () => {
    const append = vi.spyOn(document.head, 'appendChild');
    const { container } = render(
      <YouTubePlayer videoId={ID} title="Receita de bolo" mode="facade" badge="short" />,
    );
    expect(frames()).toHaveLength(0);
    expect(apiScripts()).toHaveLength(0);
    expect(append).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.getAttribute('aria-label')).toBe('Reproduzir Receita de bolo');
    expect(container.querySelector('img')).not.toBeNull();
    const circle = container.querySelector('button > span:last-child') as HTMLElement;
    expect(circle.className).toContain('h-12');
    expect(circle.className).toContain('w-12');
    expect(circle.className).toContain('bg-black/55');
    expect(circle.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(circle.querySelector('svg')?.getAttribute('width')).toBe('20');
    const badge = screen.getByText('Short');
    expect(badge.className).toContain('bg-black/70');
    expect(badge.className).toContain('text-white');
  });

  it('an empty or whitespace title names the facade with "Reproduzir Short"', () => {
    for (const blank of ['', '   ', '\n\t']) {
      const { unmount } = render(<YouTubePlayer videoId={ID} title={blank} mode="facade" />);
      expect(screen.getByRole('button').getAttribute('aria-label')).toBe('Reproduzir Short');
      unmount();
    }
  });

  it('a tap mounts the frame with autoplay in the address and the allow list, and moves focus to the box', async () => {
    const onPlayStart = vi.fn();
    const { container } = render(
      <YouTubePlayer videoId={ID} title="x" mode="facade" onPlayStart={onPlayStart} />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button'));
    });
    const frame = container.querySelector('iframe') as HTMLIFrameElement;
    expect(frame).not.toBeNull();
    expect(frame.getAttribute('src')).toContain('autoplay=1');
    expect(frame.getAttribute('allow')).toContain('autoplay');
    expect(screen.queryByRole('button')).toBeNull();
    expect(onPlayStart).toHaveBeenCalledTimes(1);
    const box = container.firstChild as HTMLElement;
    expect(box.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(box);
  });

  it('a server-flagged facade has no tap target: the slot by default, the cover with the pill as a variant', () => {
    const slot = render(<YouTubePlayer videoId={ID} title="x" mode="facade" unavailable />);
    expect(screen.getByText(SENTENCE)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(frames()).toHaveLength(0);
    slot.unmount();

    const pill = render(
      <YouTubePlayer videoId={ID} title="x" mode="facade" unavailable unavailableVariant="pill" />,
    );
    expect(screen.getByText('Indisponível no YouTube')).toBeTruthy();
    expect(screen.queryByText(SENTENCE)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(pill.container.querySelector('.opacity-60')).not.toBeNull();
    expect(frames()).toHaveLength(0);
  });

  it('two facades: tapping the first then the second leaves one frame and the first back at its facade', async () => {
    render(
      <>
        <YouTubePlayer videoId={ID} title="Um" mode="facade" />
        <YouTubePlayer videoId="ZZZZZZZZZZZ" title="Dois" mode="facade" />
      </>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reproduzir Um' }));
    });
    expect(frames()).toHaveLength(1);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reproduzir Dois' }));
    });
    expect(frames()).toHaveLength(1);
    expect(frames()[0]?.getAttribute('src')).toContain('ZZZZZZZZZZZ');
    expect(screen.getByRole('button', { name: 'Reproduzir Um' })).toBeTruthy();
  });

  it('two taps in one act leave exactly the last one mounted', async () => {
    render(
      <>
        <YouTubePlayer videoId={ID} title="Um" mode="facade" />
        <YouTubePlayer videoId="ZZZZZZZZZZZ" title="Dois" mode="facade" />
      </>,
    );
    const first = screen.getByRole('button', { name: 'Reproduzir Um' });
    const second = screen.getByRole('button', { name: 'Reproduzir Dois' });
    await act(async () => {
      fireEvent.click(first);
      fireEvent.click(second);
    });
    expect(frames()).toHaveLength(1);
    expect(frames()[0]?.getAttribute('src')).toContain('ZZZZZZZZZZZ');
    expect(screen.getByRole('button', { name: 'Reproduzir Um' })).toBeTruthy();
  });

  it('unmounting the first after the second is active does not unmount the second', async () => {
    // Keys keep each instance's identity across the rerender, so only the first one goes away.
    const view = render(
      <>
        <YouTubePlayer key="a" videoId={ID} title="Um" mode="facade" />
        <YouTubePlayer key="b" videoId="ZZZZZZZZZZZ" title="Dois" mode="facade" />
      </>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reproduzir Um' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reproduzir Dois' }));
    });
    view.rerender(
      // biome-ignore lint/complexity/noUselessFragments: the fragment keeps the root's shape so the keyed child keeps its state
      <>
        <YouTubePlayer key="b" videoId="ZZZZZZZZZZZ" title="Dois" mode="facade" />
      </>,
    );
    expect(frames()).toHaveLength(1);
    expect(frames()[0]?.getAttribute('src')).toContain('ZZZZZZZZZZZ');
  });

  it('a facade that lost the slot forgets its local error state', async () => {
    installFakeYT();
    render(
      <>
        <YouTubePlayer videoId={ID} title="Um" mode="facade" />
        <YouTubePlayer videoId="ZZZZZZZZZZZ" title="Dois" mode="facade" />
      </>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reproduzir Um' }));
    });
    await loadFrame(document.body);
    await fireError(100);
    expect(screen.getByText(SENTENCE)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reproduzir Dois' }));
    });
    expect(screen.queryByText(SENTENCE)).toBeNull();
    expect(screen.getByRole('button', { name: 'Reproduzir Um' })).toBeTruthy();
  });

  it('two players mounting in one tick append ONE script element and attach two controllers', async () => {
    // The script is owned by the test: appended nowhere, so only the loader's own call count matters.
    const append = vi
      .spyOn(document.head, 'appendChild')
      .mockImplementation(<T extends Node>(node: T): T => node);
    const view = render(
      <>
        <YouTubePlayer videoId={ID} title="Um" />
        <YouTubePlayer videoId="ZZZZZZZZZZZ" title="Dois" />
      </>,
    );
    const both = [...frames()];
    expect(both).toHaveLength(2);
    await act(async () => {
      for (const frame of both) fireEvent.load(frame);
    });
    const scripts = append.mock.calls.filter(([node]) => node instanceof HTMLScriptElement);
    expect(scripts).toHaveLength(1);
    const script = scripts[0]?.[0] as HTMLScriptElement | undefined;
    expect(script?.src).toBe('https://www.youtube.com/iframe_api');
    expect(players).toHaveLength(0);
    installFakeYT();
    await act(async () => {
      w.onYouTubeIframeAPIReady?.();
    });
    expect(players).toHaveLength(2);
    view.unmount();
  });

  it('reduced motion: no transition class on the facade swap lacks its motion-reduce guard', () => {
    const { container } = render(<YouTubePlayer videoId={ID} title="x" mode="facade" />);
    const animated = container.querySelectorAll('[class*="transition"]');
    expect(animated.length).toBeGreaterThan(0);
    for (const node of animated) {
      expect(node.className).toContain('motion-reduce:transition-none');
    }
  });
});

describe('YouTubePlayer: titles, encodings and the empty id (task 3)', () => {
  const TRICKY = 'Ele disse "oi" <b>negrito</b> 🎉 é fim';

  it('a title with a quote, markup, an emoji and a combining mark is read back unchanged from the frame title and the facade name', async () => {
    const embed = render(<YouTubePlayer videoId={ID} title={TRICKY} />);
    expect(embed.container.querySelector('iframe')?.getAttribute('title')).toBe(TRICKY);
    expect(embed.container.querySelector('b')).toBeNull();
    embed.unmount();

    const facade = render(<YouTubePlayer videoId={ID} title={TRICKY} mode="facade" />);
    expect(screen.getByRole('button').getAttribute('aria-label')).toBe(`Reproduzir ${TRICKY}`);
    expect(facade.container.querySelector('b')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button'));
    });
    expect(facade.container.querySelector('iframe')?.getAttribute('title')).toBe(TRICKY);
    expect(facade.container.querySelector('b')).toBeNull();
  });

  it('an empty or whitespace title never leaves the frame untitled', () => {
    for (const blank of ['', '   ']) {
      const { container, unmount } = render(<YouTubePlayer videoId={ID} title={blank} />);
      expect(container.querySelector('iframe')?.getAttribute('title')).toBe('Reproduzir Short');
      unmount();
    }
  });

  it('a facade with an id that fails the rule draws the dark fill and, after a tap, no frame', async () => {
    const { container } = render(<YouTubePlayer videoId="  " title="x" mode="facade" />);
    expect(container.querySelector('img')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button'));
    });
    expect(frames()).toHaveLength(0);
  });
});
