/**
 * RED-phase stub (12.12-09 task 2): deliberately inert so the failing cases fail on their assertions and
 * not on an import. The GREEN commit replaces this whole file.
 */
export const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';
export const YOUTUBE_API_TIMEOUT_MS = 8000;

export type YouTubeErrorKind = 'unavailable' | 'retry' | 'invalid';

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

export function resetYouTubeApi(): void {}

export function loadYouTubeApi(): Promise<unknown> {
  return Promise.reject(new Error('stub'));
}

export function mapYouTubeError(_code: number): YouTubeErrorKind {
  return 'retry';
}

export function attachPlayer(
  _iframe: HTMLIFrameElement,
  _handlers: PlayerHandlers,
): Promise<{ controller: PlayerController }> {
  return Promise.reject(new Error('stub'));
}
