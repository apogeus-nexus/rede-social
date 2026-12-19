'use client';

import { YOUTUBE_VIDEO_ID_RE } from '@rede-social/contracts/youtube';
import { cn } from '@rede-social/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { recheckYouTubeVideoAction } from './recheck-action';
import { VideoUnavailable } from './VideoUnavailable';
import { YouTubeCover } from './YouTubeCover';
import {
  attachPlayer,
  mapYouTubeError,
  type PlayerController,
  YOUTUBE_API_TIMEOUT_MS,
} from './youtube-api';
import { youtubeEmbedUrl } from './youtube-embed';

export interface YouTubePlayerProps {
  /** The stored id: it must pass `YOUTUBE_VIDEO_ID_RE` before any frame or image exists. */
  videoId: string;
  /** The video's title, passed to the frame unchanged. */
  title: string;
  mode?: 'embed';
  /** Only a host that has just seen a viewer's tap passes it (nothing autoplays on its own). */
  autoplay?: boolean;
  /** The box's own aspect class (default the 16:9 of a page). */
  aspectClassName?: string;
  className?: string;
  coverSize?: 'mqdefault' | 'maxresdefault';
  /** The server's flag (D-1000): draws the static unavailable slot and touches YouTube not at all. */
  unavailable?: boolean;
  /** Called when THIS device's player entered the unavailable state, so a host can update its own UI. */
  onUnavailable?: () => void;
}

/**
 * The ids this page load already asked the server about (T-12.12-53): one ask per id per page, whatever
 * number of players showed it.
 */
const recheckAsked = new Set<string>();

/** Test hook. */
export function resetRecheckAsked(): void {
  recheckAsked.clear();
}

type Failure = 'unavailable' | 'offline' | null;

/**
 * The iframe player (Phase 12.12 plan 09, VID-28, VID-29, UI-D-1019, UI-D-1023, UI-D-1052; T-12.12-49).
 *
 * The frame is mounted on the privacy host from an id that passed `YOUTUBE_VIDEO_ID_RE`, through the one
 * pure builder `youtubeEmbedUrl`; an id that fails renders the dark fill and nothing from YouTube. The page
 * origin is read in an effect, so the server HTML and the first client render are the same: the cover on
 * `bg-black` at the final size. Once the frame has loaded the cover goes away, and the official IFrame API is
 * attached to it only to hear errors. Nothing is drawn in front of the frame while it is up.
 *
 * An error seen on this device REPLACES the frame by `VideoUnavailable` (never covers it), announced politely
 * with one "Tentar de novo". The server is only ever ASKED, once per id per page load and never while
 * offline; the answer is ignored for this display (T-12.12-52). Offline never blames the video (A-UI-5).
 */
export function YouTubePlayer({
  videoId,
  title,
  autoplay = false,
  aspectClassName = 'aspect-video',
  className,
  coverSize,
  unavailable = false,
  onUnavailable,
}: YouTubePlayerProps) {
  const [origin, setOrigin] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<Failure>(null);
  /** The automatic remount for a code that is not the video's fault happens at most once. */
  const autoRemounted = useRef(false);
  /** The viewer's "Tentar de novo" is offered once. */
  const [retried, setRetried] = useState(false);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const hostCallback = useRef(onUnavailable);
  hostCallback.current = onUnavailable;

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const enterFailure = useCallback((next: Exclude<Failure, null>) => {
    setFailure(next);
    if (next === 'unavailable') hostCallback.current?.();
  }, []);

  const handleError = useCallback(
    (code: number) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enterFailure('offline');
        return;
      }
      const kind = mapYouTubeError(code);
      if (kind === 'unavailable') {
        if (!recheckAsked.has(videoId)) {
          recheckAsked.add(videoId);
          void recheckYouTubeVideoAction(videoId);
        }
        enterFailure('unavailable');
        return;
      }
      if (kind === 'invalid') {
        console.error('youtube.player.invalid_parameter', { code });
        enterFailure('unavailable');
        return;
      }
      if (!autoRemounted.current) {
        autoRemounted.current = true;
        setLoaded(false);
        setAttempt((value) => value + 1);
        return;
      }
      enterFailure('unavailable');
    },
    [videoId, enterFailure],
  );
  const errorRef = useRef(handleError);
  errorRef.current = handleError;

  const valid = YOUTUBE_VIDEO_ID_RE.test(videoId);
  const src = origin === null ? null : youtubeEmbedUrl(videoId, { origin, autoplay });
  const frameMounted = !unavailable && failure === null && valid && src !== null;

  // Attach the official API once per mounted frame, after its load; a rejection is ignored (the frame plays).
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-runs this for each remounted frame
  useEffect(() => {
    if (!frameMounted || !loaded || frameRef.current === null) return;
    let cancelled = false;
    let controller: PlayerController | null = null;
    attachPlayer(frameRef.current, { onError: (code) => errorRef.current(code) }).then(
      (attached) => {
        if (cancelled) attached.controller.destroy();
        else controller = attached.controller;
      },
      () => {},
    );
    return () => {
      cancelled = true;
      controller?.destroy();
    };
  }, [frameMounted, loaded, attempt]);

  // A frame that never loads while the device is offline is the network's fault, not the video's.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` restarts the wait for a remounted frame
  useEffect(() => {
    if (!frameMounted || loaded) return;
    const timer = setTimeout(() => {
      if (navigator.onLine === false) enterFailure('offline');
    }, YOUTUBE_API_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [frameMounted, loaded, attempt, enterFailure]);

  if (unavailable) {
    return <VideoUnavailable size="slot" className={cn(aspectClassName, className)} />;
  }

  if (failure !== null) {
    return (
      <VideoUnavailable
        size="slot"
        reason={failure}
        announce
        onRetry={
          retried
            ? undefined
            : () => {
                setRetried(true);
                setFailure(null);
                setLoaded(false);
                setAttempt((value) => value + 1);
              }
        }
        className={cn(aspectClassName, className)}
      />
    );
  }

  return (
    <div className={cn('relative overflow-hidden rounded-xl bg-black', aspectClassName, className)}>
      {loaded ? null : <YouTubeCover videoId={videoId} size={coverSize} />}
      {valid && src !== null ? (
        <iframe
          key={attempt}
          ref={frameRef}
          src={src}
          title={title}
          loading="lazy"
          allow={
            autoplay
              ? 'autoplay; encrypted-media; picture-in-picture; fullscreen'
              : 'encrypted-media; picture-in-picture; fullscreen'
          }
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 h-full w-full border-0"
          onLoad={() => setLoaded(true)}
        />
      ) : null}
    </div>
  );
}
