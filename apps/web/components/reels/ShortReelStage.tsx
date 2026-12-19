'use client';

import { YOUTUBE_VIDEO_ID_RE } from '@rede-social/contracts/youtube';
import { cn } from '@rede-social/ui';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  claimActivePlayer,
  releaseActivePlayer,
  useIsActivePlayer,
} from '@/components/videos/active-player';
import { recheckYouTubeVideoAction } from '@/components/videos/recheck-action';
import { VideoUnavailable } from '@/components/videos/VideoUnavailable';
import { YouTubeCover } from '@/components/videos/YouTubeCover';
import {
  attachPlayer,
  mapYouTubeError,
  type PlayerController,
  YOUTUBE_API_TIMEOUT_MS,
} from '@/components/videos/youtube-api';
import { youtubeEmbedUrl } from '@/components/videos/youtube-embed';

/** The IFrame API's state number for "playing". */
const STATE_PLAYING = 1;

export interface ShortReelStageProps {
  postId: string;
  /** The Short's video id and the server's unavailable flag (`ReelView.short`). */
  short: { videoId: string; unavailable?: boolean };
  /** True only for the page the viewer is on: the one page that mounts the frame. */
  current: boolean;
  /** The frame's title: a caption excerpt or the author's name, never empty. */
  title: string;
  /** Called once each time this device's stage settles in an error block (a host may ignore it). */
  onError?: (postId: string) => void;
}

/** The ids this page load already asked the server about: one ask per id, whatever draws it. */
const recheckAsked = new Set<string>();

/** Test hook. */
export function resetShortRecheckAsked(): void {
  recheckAsked.clear();
}

type Failure = { reason: 'unavailable' | 'offline'; canRetry: boolean } | null;

/**
 * The media of a Short's Reels page (Phase 12.12 plan 15, VID-27; D-999, D-1000, D-1002; T-12.12-86 to
 * T-12.12-90): the YouTube player in its box, and NOTHING in front of it.
 *
 * It draws its box and nothing else: no veil, no tap surface, no badge, no spinner, no sound button and
 * no handler of the app's own on any element here (the pager and the host hold none for a Short). The
 * player keeps YouTube's own controls and sound.
 *
 * **One frame at a time.** Only the CURRENT page claims the active-player registry and mounts the one
 * iframe; a neighbour draws the cover alone and loads no script. Leaving the page destroys the frame's
 * controller and releases the registry. The address comes only from `youtubeEmbedUrl` (loop on, no
 * autoplay parameter), so an id that fails the rule draws the unavailable block and nothing from YouTube.
 *
 * **A muted start.** After the IFrame API's ready event the player is muted and played (a browser lets a
 * muted video start without a tap). Until the API reports PLAYING the cover sits UNDER the frame, which
 * is transparent; once it plays the cover is removed. The cover is never in front of the player.
 *
 * **Errors** follow the plan 09 mapping: 100, 101 and 150 are the video's (one server re-check per id,
 * the answer ignored), 5 and unknown codes remount the frame once and then give up, 2 is logged by shape
 * only. A block replaces the frame (never covers it) with a single "Tentar de novo"; offline never
 * blames the video; no raw YouTube text ever reaches the screen.
 */
export function ShortReelStage({ postId, short, current, title, onError }: ShortReelStageProps) {
  const t = useTranslations('videos.player');
  const { videoId } = short;
  const flagged = short.unavailable === true;
  const valid = YOUTUBE_VIDEO_ID_RE.test(videoId);

  const [owner] = useState(() => Symbol('short-reel'));
  const active = useIsActivePlayer(owner);
  const [origin, setOrigin] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const autoRemounted = useRef(false);
  const [retried, setRetried] = useState(false);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const errorCallback = useRef(onError);
  errorCallback.current = onError;

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  // The current page holds the registry; any other page, or a flagged video, frees it.
  useEffect(() => {
    if (current && !flagged && valid) claimActivePlayer(owner);
    else releaseActivePlayer(owner);
  }, [current, flagged, valid, owner]);
  useEffect(() => () => releaseActivePlayer(owner), [owner]);

  // Leaving the page forgets the local state: coming back starts clean, like a fresh page.
  useEffect(() => {
    if (current) return;
    setPlaying(false);
    setLoaded(false);
    setFailure(null);
    setRetried(false);
    setAttempt(0);
    autoRemounted.current = false;
  }, [current]);

  const enterFailure = useCallback(
    (next: Exclude<Failure, null>) => {
      setFailure(next);
      setPlaying(false);
      errorCallback.current?.(postId);
    },
    [postId],
  );

  const handleError = useCallback(
    (code: number) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enterFailure({ reason: 'offline', canRetry: true });
        return;
      }
      const kind = mapYouTubeError(code);
      if (kind === 'unavailable') {
        if (!recheckAsked.has(videoId)) {
          recheckAsked.add(videoId);
          void recheckYouTubeVideoAction(videoId);
        }
        enterFailure({ reason: 'unavailable', canRetry: true });
        return;
      }
      if (kind === 'invalid') {
        console.error('youtube.reel.invalid_parameter', { code });
        enterFailure({ reason: 'unavailable', canRetry: true });
        return;
      }
      if (!autoRemounted.current) {
        autoRemounted.current = true;
        setLoaded(false);
        setPlaying(false);
        setAttempt((value) => value + 1);
        return;
      }
      enterFailure({ reason: 'unavailable', canRetry: false });
    },
    [videoId, enterFailure],
  );
  const errorRef = useRef(handleError);
  errorRef.current = handleError;

  const src = origin === null ? null : youtubeEmbedUrl(videoId, { origin, loop: true });
  const frameMounted = current && active && !flagged && valid && failure === null && src !== null;

  // Attach the official API once per mounted frame, after its load; mute and play on its ready event.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-runs this for each remounted frame
  useEffect(() => {
    if (!frameMounted || !loaded || frameRef.current === null) return;
    let cancelled = false;
    let controller: PlayerController | null = null;
    let ready = false;
    const start = () => {
      if (cancelled || controller === null) return;
      controller.mute();
      controller.playVideo();
    };
    attachPlayer(frameRef.current, {
      onReady: () => {
        ready = true;
        start();
      },
      onStateChange: (state) => {
        if (!cancelled && state === STATE_PLAYING) setPlaying(true);
      },
      onError: (code) => {
        if (!cancelled) errorRef.current(code);
      },
    }).then(
      (attached) => {
        if (cancelled) {
          attached.controller.destroy();
          return;
        }
        controller = attached.controller;
        if (ready) start();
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
      if (navigator.onLine === false) enterFailure({ reason: 'offline', canRetry: true });
    }, YOUTUBE_API_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [frameMounted, loaded, attempt, enterFailure]);

  // The server's flag, or an id that fails the rule: the block, no frame, no player API.
  if (flagged || !valid) {
    return <VideoUnavailable size="block" />;
  }

  if (failure !== null) {
    return (
      <VideoUnavailable
        size="block"
        reason={failure.reason}
        announce
        onRetry={
          failure.canRetry && !retried
            ? () => {
                setRetried(true);
                setFailure(null);
                setLoaded(false);
                setPlaying(false);
                setAttempt((value) => value + 1);
              }
            : undefined
        }
      />
    );
  }

  const frameTitle = title.trim() === '' ? t('facade.playShort') : title;

  return (
    <div
      data-short-stage=""
      data-state={frameMounted && playing ? 'playing' : 'loading'}
      className="relative h-full w-full overflow-hidden bg-black"
    >
      {playing ? null : <YouTubeCover videoId={videoId} size="maxresdefault" />}
      {frameMounted && src !== null ? (
        <iframe
          key={attempt}
          ref={frameRef}
          src={src}
          title={frameTitle}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className={cn('absolute inset-0 h-full w-full border-0', playing ? null : 'opacity-0')}
          onLoad={() => setLoaded(true)}
        />
      ) : null}
    </div>
  );
}
