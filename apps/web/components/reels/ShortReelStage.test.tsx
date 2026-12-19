// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableIframePageLoading":true,"disableJavaScriptFileLoading":true}}
import { act, cleanup, fireEvent, render } from '@testing-library/react';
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
vi.mock('@/components/videos/recheck-action', () => ({ recheckYouTubeVideoAction: recheck }));

import { resetActivePlayer } from '@/components/videos/active-player';
import { resetYouTubeApi } from '@/components/videos/youtube-api';
import { resetShortRecheckAsked, ShortReelStage } from './ShortReelStage';

/**
 * 12.12-15 task 2 (VID-27; D-999, D-1000, D-1002; T-12.12-86 to T-12.12-90): the media of a Short's
 * Reels page. The current page mounts ONE frame from the plan 09 builder (loop on, no autoplay
 * parameter), mutes and plays it on the API's ready event and keeps the cover until PLAYING; a
 * neighbour draws the cover only; a flagged or failing Short draws the block.
 */
const ID = 'abcDEF123_-';
const OTHER_ID = 'zzzDEF123_-';
const SENTENCE = 'Vídeo indisponível no YouTube';

type Win = { YT?: unknown; onYouTubeIframeAPIReady?: () => void };
const w = window as unknown as Win;

interface FakePlayer {
  iframe: HTMLIFrameElement;
  events: Record<string, (event: { data: number }) => void>;
  mute: ReturnType<typeof vi.fn>;
  playVideo: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  order: string[];
}
let players: FakePlayer[] = [];
function installFakeYT() {
  players = [];
  class Player {
    order: string[] = [];
    mute = vi.fn(() => this.order.push('mute'));
    unMute = vi.fn();
    playVideo = vi.fn(() => this.order.push('play'));
    pauseVideo = vi.fn();
    destroy = vi.fn();
    constructor(
      iframe: HTMLIFrameElement,
      options: { events: Record<string, (event: { data: number }) => void> },
    ) {
      players.push({
        iframe,
        events: options.events,
        mute: this.mute,
        playVideo: this.playVideo,
        destroy: this.destroy,
        order: this.order,
      });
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
  resetShortRecheckAsked();
  resetActivePlayer();
  resetYouTubeApi();
  w.YT = undefined;
  w.onYouTubeIframeAPIReady = undefined;
  setOnline(true);
  installFakeYT();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const props = (over: Partial<Parameters<typeof ShortReelStage>[0]> = {}) => ({
  postId: 'p1',
  short: { videoId: ID },
  current: true,
  title: 'Dica rápida',
  ...over,
});

/** Loads the frame the way a browser does and lets the attach promise settle. */
async function loadFrame(container: HTMLElement) {
  const frame = container.querySelector('iframe') as HTMLIFrameElement;
  await act(async () => {
    fireEvent.load(frame);
  });
  return frame;
}

async function fire(event: 'onReady' | 'onStateChange' | 'onError', data = 0, index = -1) {
  const player = players.at(index);
  await act(async () => {
    player?.events[event]?.({ data });
  });
}

describe('ShortReelStage: a neighbour draws the cover only', () => {
  it('with current false: the cover, no iframe, no script, no player API', () => {
    const appended = vi.spyOn(document.head, 'appendChild');
    const { container } = render(<ShortReelStage {...props({ current: false })} />);
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('img')?.getAttribute('src')).toContain('i.ytimg.com');
    expect(appended).not.toHaveBeenCalled();
    expect(players).toHaveLength(0);
  });
});

describe('ShortReelStage: the current page plays muted and looping', () => {
  it('mounts ONE iframe from the builder: privacy host, loop on, no autoplay parameter', () => {
    const { container } = render(<ShortReelStage {...props()} />);
    const frames = container.querySelectorAll('iframe');
    expect(frames).toHaveLength(1);
    const src = frames[0]?.getAttribute('src') ?? '';
    expect(src.startsWith(`https://www.youtube-nocookie.com/embed/${ID}?`)).toBe(true);
    const query = new URL(src).searchParams;
    expect(query.get('loop')).toBe('1');
    expect(query.get('playlist')).toBe(ID);
    expect(query.has('autoplay')).toBe(false);
    expect(query.get('enablejsapi')).toBe('1');
    expect(frames[0]?.getAttribute('title')).toBe('Dica rápida');
  });

  it("on the API's ready event mutes THEN plays", async () => {
    const { container } = render(<ShortReelStage {...props()} />);
    await loadFrame(container);
    expect(players).toHaveLength(1);
    expect(players[0]?.mute).not.toHaveBeenCalled();
    await fire('onReady');
    expect(players[0]?.order).toEqual(['mute', 'play']);
  });

  it('the cover stays UNDER a transparent frame until the API reports PLAYING, then goes', async () => {
    const { container } = render(<ShortReelStage {...props()} />);
    const frame = await loadFrame(container);
    expect(container.querySelector('img')).not.toBeNull();
    expect(frame.className).toContain('opacity-0');
    expect(container.querySelector('[data-short-stage]')?.getAttribute('data-state')).toBe(
      'loading',
    );
    // The cover comes BEFORE the frame in the document: it is never in front of the player.
    const box = container.querySelector('[data-short-stage]') as HTMLElement;
    const children = [...box.children];
    expect(children.indexOf(frame)).toBeGreaterThan(
      children.indexOf(box.querySelector('div') as Element),
    );

    await fire('onStateChange', 3); // buffering
    expect(container.querySelector('img')).not.toBeNull();
    await fire('onStateChange', 1); // playing
    expect(container.querySelector('img')).toBeNull();
    expect(frame.className).not.toContain('opacity-0');
    expect(container.querySelector('[data-short-stage]')?.getAttribute('data-state')).toBe(
      'playing',
    );
  });

  it('draws nothing but the cover and the frame in its box (no button, no handler-bearing layer)', async () => {
    const { container } = render(<ShortReelStage {...props()} />);
    await loadFrame(container);
    expect(container.querySelector('button')).toBeNull();
    const box = container.querySelector('[data-short-stage]') as HTMLElement;
    for (const element of [box, ...box.querySelectorAll('*')]) {
      const key = Object.keys(element).find((name) => name.startsWith('__reactProps'));
      const reactProps = key ? ((element as unknown as Record<string, object>)[key] ?? {}) : {};
      const handlers = Object.keys(reactProps).filter((name) => /^on[A-Z]/.test(name));
      // The only handlers are the cover image's error step and the frame's own load.
      for (const name of handlers) expect(['onError', 'onLoad']).toContain(name);
    }
  });
});

describe('ShortReelStage: leaving, the registry and one frame at a time', () => {
  it('current false destroys the controller and removes the frame', async () => {
    const { container, rerender } = render(<ShortReelStage {...props()} />);
    await loadFrame(container);
    expect(players).toHaveLength(1);
    rerender(<ShortReelStage {...props({ current: false })} />);
    expect(players[0]?.destroy).toHaveBeenCalledTimes(1);
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('img')).not.toBeNull();
  });

  it('an unmount destroys the controller and frees the registry for the next page', async () => {
    const first = render(<ShortReelStage {...props({ postId: 'a' })} />);
    await loadFrame(first.container);
    first.unmount();
    expect(players[0]?.destroy).toHaveBeenCalledTimes(1);
    const second = render(
      <ShortReelStage {...props({ postId: 'b', short: { videoId: OTHER_ID } })} />,
    );
    expect(second.container.querySelectorAll('iframe')).toHaveLength(1);
  });

  it('two stages that become current one after the other leave exactly ONE iframe mounted', async () => {
    const one = render(<ShortReelStage {...props({ postId: 'a', current: true })} />);
    const two = render(
      <ShortReelStage {...props({ postId: 'b', short: { videoId: OTHER_ID }, current: false })} />,
    );
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    // The second becomes current, the first leaves, in one act (a swipe).
    await act(async () => {
      one.rerender(<ShortReelStage {...props({ postId: 'a', current: false })} />);
      two.rerender(
        <ShortReelStage {...props({ postId: 'b', short: { videoId: OTHER_ID }, current: true })} />,
      );
    });
    const frames = document.querySelectorAll('iframe');
    expect(frames).toHaveLength(1);
    expect(frames[0]?.getAttribute('src')).toContain(OTHER_ID);
  });
});

describe('ShortReelStage: flagged, invalid and failing Shorts', () => {
  it('a flagged Short draws the block and mounts no iframe and calls no player API', () => {
    const appended = vi.spyOn(document.head, 'appendChild');
    const { container, getByText } = render(
      <ShortReelStage {...props({ short: { videoId: ID, unavailable: true } })} />,
    );
    expect(getByText(SENTENCE)).toBeTruthy();
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('button')).toBeNull();
    expect(appended).not.toHaveBeenCalled();
    expect(players).toHaveLength(0);
  });

  it('a malformed id draws the block and builds no address and no image', () => {
    const { container, getByText } = render(
      <ShortReelStage {...props({ short: { videoId: 'x' } })} />,
    );
    expect(getByText(SENTENCE)).toBeTruthy();
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
  });

  it.each([100, 101, 150])(
    'code %i draws the block, asks the server once and offers one retry',
    async (code) => {
      const { container, getByText, queryByText } = render(<ShortReelStage {...props()} />);
      await loadFrame(container);
      await fire('onError', code);
      expect(getByText(SENTENCE)).toBeTruthy();
      expect(container.querySelector('iframe')).toBeNull();
      expect(recheck).toHaveBeenCalledTimes(1);
      expect(recheck).toHaveBeenCalledWith(ID);
      // The retry remounts the frame; an error again ends in the block with no retry left.
      await act(async () => {
        fireEvent.click(getByText('Tentar de novo'));
      });
      await loadFrame(container);
      await fire('onError', code);
      expect(getByText(SENTENCE)).toBeTruthy();
      expect(queryByText('Tentar de novo')).toBeNull();
      expect(recheck).toHaveBeenCalledTimes(1); // one ask per id per page load
    },
  );

  it('a code mapped retry (5) remounts once and then draws the block with no retry', async () => {
    const { container, getByText, queryByText } = render(<ShortReelStage {...props()} />);
    await loadFrame(container);
    await fire('onError', 5);
    // Remounted once: a fresh frame, no block yet.
    expect(container.querySelectorAll('iframe')).toHaveLength(1);
    expect(queryByText(SENTENCE)).toBeNull();
    await loadFrame(container);
    await fire('onError', 5);
    expect(getByText(SENTENCE)).toBeTruthy();
    expect(queryByText('Tentar de novo')).toBeNull();
    expect(recheck).not.toHaveBeenCalled();
  });

  it('a code mapped invalid (2) logs the shape only and never the id', async () => {
    const { container } = render(<ShortReelStage {...props()} />);
    await loadFrame(container);
    await fire('onError', 2);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain('"code":2');
    expect(logged).not.toContain(ID);
    expect(recheck).not.toHaveBeenCalled();
  });

  it('offline never blames the video: the offline block and no server ask', async () => {
    const { container, getByText } = render(<ShortReelStage {...props()} />);
    await loadFrame(container);
    setOnline(false);
    await fire('onError', 150);
    expect(getByText('Sem conexão')).toBeTruthy();
    expect(recheck).not.toHaveBeenCalled();
  });

  it('calls onError once per error block with the post id', async () => {
    const onError = vi.fn();
    const { container } = render(<ShortReelStage {...props({ onError })} />);
    await loadFrame(container);
    await fire('onError', 100);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith('p1');
  });
});
