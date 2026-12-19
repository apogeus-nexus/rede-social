/**
 * The lazy YouTube IFrame API loader, the error mapping and the player attachment (Phase 12.12 plan 09,
 * VID-28, D-1000; T-12.12-51).
 *
 * The helper script has ONE constant source and is created only by `loadYouTubeApi`, on the first mount of an
 * iframe, never from a prop or a stored value; a script made by a nonced module is admitted by
 * `'strict-dynamic'` (`apps/web/lib/csp.ts`). A rejection (script error or the 8 s timeout) is harmless: the
 * iframe keeps playing, only the unavailable detection is lost. No package is installed: the few `YT` shapes
 * used are declared here, and only the official API object talks to the frame (no hand-written cross-frame
 * protocol).
 */
export const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';
export const YOUTUBE_API_TIMEOUT_MS = 8000;

/** What the viewer's device should do with an `onError` code (RESEARCH section 3). */
export type YouTubeErrorKind = 'unavailable' | 'retry' | 'invalid';

interface YTPlayerLike {
  mute(): void;
  unMute(): void;
  playVideo(): void;
  pauseVideo(): void;
  destroy(): void;
}

interface YTEvent {
  data: number;
}

interface YTNamespace {
  Player: new (
    iframe: HTMLIFrameElement,
    options: {
      events: {
        onReady?: (event: YTEvent) => void;
        onError?: (event: YTEvent) => void;
        onStateChange?: (event: YTEvent) => void;
      };
    },
  ) => YTPlayerLike;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/** A small, never-throwing handle on one attached player. */
export interface PlayerController {
  mute(): void;
  unMute(): void;
  playVideo(): void;
  pauseVideo(): void;
  destroy(): void;
}

export interface PlayerHandlers {
  onReady?: () => void;
  onError?: (code: number) => void;
  onStateChange?: (state: number) => void;
}

let shared: Promise<YTNamespace> | null = null;

/** Test hook: forgets the shared promise so a case starts clean. */
export function resetYouTubeApi(): void {
  shared = null;
}

/**
 * Loads the API once for the whole document. Two callers in the same tick get the same promise and one
 * script element; a rejection clears the promise so a later call tries again with a fresh script.
 */
export function loadYouTubeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no_window'));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (shared) return shared;

  // A script can fail synchronously (some engines dispatch `error` inside `appendChild`), so a failure
  // is recorded here and `shared` is only set when the attempt is still in flight.
  let finished = false;
  const pending = new Promise<YTNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    const script = document.createElement('script');
    script.src = YOUTUBE_IFRAME_API_SRC;
    script.async = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const settle = () => {
      if (timer !== undefined) clearTimeout(timer);
      script.onerror = null;
    };
    const fail = (reason: string) => {
      settle();
      window.onYouTubeIframeAPIReady = previous;
      script.remove();
      finished = true;
      shared = null;
      reject(new Error(reason));
    };

    window.onYouTubeIframeAPIReady = () => {
      settle();
      try {
        previous?.();
      } catch {
        // A host's own callback must not break ours.
      }
      if (window.YT?.Player) resolve(window.YT);
      else {
        finished = true;
        shared = null;
        reject(new Error('api_missing'));
      }
    };
    script.onerror = () => fail('script_error');
    timer = setTimeout(() => fail('timeout'), YOUTUBE_API_TIMEOUT_MS);
    document.head.appendChild(script);
  });
  if (!finished) shared = pending;
  return pending;
}

/** The closed mapping of the API's `onError` codes. Unknown codes are retried (never blamed on the video). */
export function mapYouTubeError(code: number): YouTubeErrorKind {
  if (code === 100 || code === 101 || code === 150) return 'unavailable';
  if (code === 2) return 'invalid';
  return 'retry';
}

/** Runs `fn` and swallows anything it throws: a dying player must never break the page. */
function safely(fn: () => void): void {
  try {
    fn();
  } catch {
    // Intentionally silent.
  }
}

/**
 * Attaches the official player object to a mounted iframe (one made with `enablejsapi=1`). The controller's
 * methods never throw. `destroy()` is called from an effect cleanup, which runs after React has already
 * taken the iframe out of the document, so the vendor's own removal of "its" iframe finds nothing to remove.
 */
export async function attachPlayer(
  iframe: HTMLIFrameElement,
  handlers: PlayerHandlers,
): Promise<{ controller: PlayerController }> {
  const yt = await loadYouTubeApi();
  const player = new yt.Player(iframe, {
    events: {
      onReady: () => safely(() => handlers.onReady?.()),
      onError: (event) => safely(() => handlers.onError?.(event.data)),
      onStateChange: (event) => safely(() => handlers.onStateChange?.(event.data)),
    },
  });
  const controller: PlayerController = {
    mute: () => safely(() => player.mute()),
    unMute: () => safely(() => player.unMute()),
    playVideo: () => safely(() => player.playVideo()),
    pauseVideo: () => safely(() => player.pauseVideo()),
    destroy: () => safely(() => player.destroy()),
  };
  return { controller };
}
