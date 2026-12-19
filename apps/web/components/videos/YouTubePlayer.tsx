'use client';

import { YOUTUBE_VIDEO_ID_RE } from '@rede-social/contracts/youtube';
import { cn } from '@rede-social/ui';
import { Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { claimActivePlayer, releaseActivePlayer, useIsActivePlayer } from './active-player';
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
  /**
   * `embed` mounts the frame at once (a page that holds one player). `facade` draws the cover and a play
   * button, requests nothing from YouTube until the tap, and keeps one frame per document (UI-D-1026).
   */
  mode?: 'embed' | 'facade';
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
  /** Facade only: the closed value `short` draws the "Short" pill on the cover. */
  badge?: 'short';
  /** What a server-flagged video draws: the slot (default) or the cover with the pill (cards, Short frames). */
  unavailableVariant?: 'slot' | 'pill';
  /** Facade only: called on the viewer's tap, before the frame mounts. */
  onPlayStart?: () => void;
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
  mode = 'embed',
  autoplay = false,
  aspectClassName = 'aspect-video',
  className,
  coverSize,
  unavailable = false,
  onUnavailable,
  badge,
  unavailableVariant = 'slot',
  onPlayStart,
}: YouTubePlayerProps) {
  const t = useTranslations('videos.player');
  const facade = mode === 'facade';
  // One owner per instance: the registry keeps a single mounted frame among the facades of a document.
  const [owner] = useState(() => Symbol('youtube-player'));
  const active = useIsActivePlayer(owner);
  const [tapped, setTapped] = useState(false);
  const showFrame = facade ? tapped && active : true;
  const boxRef = useRef<HTMLDivElement | null>(null);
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

  // An unmount frees the slot, but only when this instance still holds it (a stale release is a no-op).
  useEffect(() => () => releaseActivePlayer(owner), [owner]);

  // Another facade took the slot: back to this one's cover, with its local error state forgotten.
  useEffect(() => {
    if (!facade || !tapped || active) return;
    setTapped(false);
    setFailure(null);
    setRetried(false);
    setLoaded(false);
    setAttempt(0);
    autoRemounted.current = false;
  }, [facade, tapped, active]);

  // The facade button is gone after the tap: the player box takes the focus (tabIndex -1, UI-D-1050).
  useEffect(() => {
    if (facade && showFrame) boxRef.current?.focus();
  }, [facade, showFrame]);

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
  // Nothing autoplays outside a tap: a facade's frame exists only after one.
  const autoplayNow = facade ? true : autoplay;
  const src = origin === null ? null : youtubeEmbedUrl(videoId, { origin, autoplay: autoplayNow });
  const frameMounted = showFrame && !unavailable && failure === null && valid && src !== null;
  // A frame never has an empty title; any non-empty title is passed through unchanged.
  const frameTitle = title.trim() === '' ? t('facade.playShort') : title;

  const play = () => {
    claimActivePlayer(owner);
    setTapped(true);
    onPlayStart?.();
  };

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
    if (unavailableVariant === 'pill') {
      return (
        <div
          className={cn('relative overflow-hidden rounded-xl bg-black', aspectClassName, className)}
        >
          <div className="h-full w-full opacity-60">
            <YouTubeCover videoId={videoId} size={coverSize} />
          </div>
          <VideoUnavailable size="pill" className="absolute bottom-2 left-2" />
        </div>
      );
    }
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

  if (!showFrame) {
    return (
      <div
        ref={boxRef}
        tabIndex={-1}
        className={cn('relative overflow-hidden rounded-xl bg-black', aspectClassName, className)}
      >
        <YouTubeCover videoId={videoId} size={coverSize} />
        <button
          type="button"
          aria-label={title.trim() === '' ? t('facade.playShort') : t('facade.play', { title })}
          onClick={play}
          className="absolute inset-0 flex h-full w-full items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset"
        >
          {badge === 'short' ? (
            <span className="absolute top-2 left-2 rounded-full bg-black/70 px-2 py-1 font-bold text-white text-xs">
              {t('badge.short')}
            </span>
          ) : null}
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 transition-colors hover:bg-black/70 motion-reduce:transition-none">
            <Play size={20} aria-hidden className="fill-white text-white" />
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      ref={boxRef}
      tabIndex={facade ? -1 : undefined}
      className={cn(
        'relative overflow-hidden rounded-xl bg-black focus-visible:outline-none',
        aspectClassName,
        className,
      )}
    >
      {loaded ? null : <YouTubeCover videoId={videoId} size={coverSize} />}
      {valid && src !== null ? (
        <iframe
          key={attempt}
          ref={frameRef}
          src={src}
          title={frameTitle}
          loading="lazy"
          allow={
            autoplayNow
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
