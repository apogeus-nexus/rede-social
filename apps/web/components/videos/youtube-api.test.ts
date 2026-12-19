// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  attachPlayer,
  loadYouTubeApi,
  mapYouTubeError,
  resetYouTubeApi,
  YOUTUBE_API_TIMEOUT_MS,
  YOUTUBE_IFRAME_API_SRC,
} from './youtube-api';

/**
 * 12.12-09 task 2 (VID-28, D-1000; T-12.12-51): the lazy IFrame API loader, the error mapping and the
 * attachment. The script is never really fetched: `document.head.appendChild` is spied so the test owns
 * the element and fires its `error` event or the global ready callback by hand.
 */
/** The window as the loader sees it, typed loosely so a case can plant any stand-in on it. */
type Win = { YT?: unknown; onYouTubeIframeAPIReady?: () => void };
const w = window as unknown as Win;

let appended: HTMLScriptElement[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  appended = [];
  vi.spyOn(document.head, 'appendChild').mockImplementation(<T extends Node>(node: T): T => {
    if (node instanceof HTMLScriptElement) appended.push(node);
    return node;
  });
  w.YT = undefined;
  w.onYouTubeIframeAPIReady = undefined;
  resetYouTubeApi();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  w.YT = undefined;
  w.onYouTubeIframeAPIReady = undefined;
});

const NAMESPACE = { Player: class {} };

describe('loadYouTubeApi', () => {
  it('two calls in the same tick append ONE script with the constant source and share one promise', async () => {
    const a = loadYouTubeApi();
    const b = loadYouTubeApi();
    expect(a).toBe(b);
    expect(appended).toHaveLength(1);
    expect(appended[0]?.src).toBe(YOUTUBE_IFRAME_API_SRC);
    w.YT = NAMESPACE;
    w.onYouTubeIframeAPIReady?.();
    await expect(a).resolves.toBe(NAMESPACE);
    await expect(b).resolves.toBe(NAMESPACE);
  });

  it('chains a previous ready callback instead of replacing it', async () => {
    const previous = vi.fn();
    w.onYouTubeIframeAPIReady = previous;
    const pending = loadYouTubeApi();
    w.YT = NAMESPACE;
    w.onYouTubeIframeAPIReady?.();
    await pending;
    expect(previous).toHaveBeenCalledTimes(1);
  });

  it('resolves at once and appends nothing when the API is already there', async () => {
    w.YT = NAMESPACE;
    await expect(loadYouTubeApi()).resolves.toBe(NAMESPACE);
    expect(appended).toHaveLength(0);
  });

  it('rejects on a script error, and a later call tries again with a fresh script', async () => {
    const first = loadYouTubeApi();
    appended[0]?.dispatchEvent(new Event('error'));
    await expect(first).rejects.toThrow();
    const second = loadYouTubeApi();
    expect(second).not.toBe(first);
    expect(appended).toHaveLength(2);
    w.YT = NAMESPACE;
    w.onYouTubeIframeAPIReady?.();
    await expect(second).resolves.toBe(NAMESPACE);
  });

  it('rejects after the timeout and clears its timer when it settles', async () => {
    const pending = loadYouTubeApi();
    const settled = expect(pending).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(YOUTUBE_API_TIMEOUT_MS);
    await settled;
    expect(vi.getTimerCount()).toBe(0);
    const ok = loadYouTubeApi();
    w.YT = NAMESPACE;
    w.onYouTubeIframeAPIReady?.();
    await ok;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('the timeout is eight seconds', () => {
    expect(YOUTUBE_API_TIMEOUT_MS).toBe(8000);
  });
});

describe('mapYouTubeError', () => {
  it('maps the removed, private and embedding-off codes to unavailable', () => {
    for (const code of [100, 101, 150])
      expect(mapYouTubeError(code), String(code)).toBe('unavailable');
  });

  it('maps 5, 3, 153 and any code the table does not name to retry', () => {
    for (const code of [5, 3, 153, 0, 999, -1])
      expect(mapYouTubeError(code), String(code)).toBe('retry');
  });

  it('maps 2 to invalid', () => {
    expect(mapYouTubeError(2)).toBe('invalid');
  });
});

describe('attachPlayer', () => {
  function fakeYT() {
    const instances: {
      iframe: HTMLIFrameElement;
      events: Record<string, (event: { data: number }) => void>;
      player: Record<string, ReturnType<typeof vi.fn>>;
    }[] = [];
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
        instances.push({
          iframe,
          events: options.events,
          player: this as unknown as Record<string, ReturnType<typeof vi.fn>>,
        });
      }
    }
    w.YT = { Player };
    return instances;
  }

  it('wraps new YT.Player(iframe, { events }) and forwards ready, error and state', async () => {
    const instances = fakeYT();
    const iframe = document.createElement('iframe');
    const handlers = { onReady: vi.fn(), onError: vi.fn(), onStateChange: vi.fn() };
    await attachPlayer(iframe, handlers);
    expect(instances).toHaveLength(1);
    expect(instances[0]?.iframe).toBe(iframe);
    instances[0]?.events.onReady?.({ data: 0 });
    instances[0]?.events.onError?.({ data: 100 });
    instances[0]?.events.onStateChange?.({ data: 1 });
    expect(handlers.onReady).toHaveBeenCalledTimes(1);
    expect(handlers.onError).toHaveBeenCalledWith(100);
    expect(handlers.onStateChange).toHaveBeenCalledWith(1);
  });

  it('returns a controller that calls the player and never rethrows', async () => {
    const instances = fakeYT();
    const { controller } = await attachPlayer(document.createElement('iframe'), {});
    const player = instances[0]?.player;
    controller.mute();
    controller.unMute();
    controller.playVideo();
    controller.pauseVideo();
    controller.destroy();
    for (const name of ['mute', 'unMute', 'playVideo', 'pauseVideo', 'destroy']) {
      expect(player?.[name], name).toHaveBeenCalledTimes(1);
    }
    for (const fn of Object.values(player ?? {})) {
      fn.mockImplementation(() => {
        throw new Error('boom');
      });
    }
    expect(() => {
      controller.mute();
      controller.unMute();
      controller.playVideo();
      controller.pauseVideo();
      controller.destroy();
    }).not.toThrow();
  });

  it('a handler that throws does not break the player', async () => {
    const instances = fakeYT();
    await attachPlayer(document.createElement('iframe'), {
      onError: () => {
        throw new Error('host bug');
      },
    });
    expect(() => instances[0]?.events.onError?.({ data: 5 })).not.toThrow();
  });

  it('rejects when the API cannot load', async () => {
    const pending = attachPlayer(document.createElement('iframe'), {});
    const settled = expect(pending).rejects.toThrow();
    appended[0]?.dispatchEvent(new Event('error'));
    await settled;
  });
});
