'use client';

import { YOUTUBE_VIDEO_ID_RE } from '@rede-social/contracts/youtube';
import { cn } from '@rede-social/ui';
import { useEffect, useState } from 'react';
import { YouTubeCover } from './YouTubeCover';
import { youtubeEmbedUrl } from './youtube-embed';

/** RED-phase stub (12.12-09 task 2): the test hook for the per-page ask set; GREEN gives it a body. */
export function resetRecheckAsked(): void {}

export interface YouTubePlayerProps {
  /** RED-phase stub prop (task 2): a server-flagged video. */
  unavailable?: boolean;
  onUnavailable?: () => void;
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
}

/**
 * The iframe player (Phase 12.12 plan 09, VID-28, UI-D-1019, UI-D-1052; T-12.12-49).
 *
 * The frame is mounted on the privacy host from an id that passed `YOUTUBE_VIDEO_ID_RE`, through the one
 * pure builder `youtubeEmbedUrl`; an id that fails renders the dark fill and nothing from YouTube. The page
 * origin is read in an effect, so the server HTML and the first client render are the same: the cover on
 * `bg-black` at the final size. Once the frame has loaded the cover goes away. Nothing is drawn in front of
 * the frame once it is up.
 */
export function YouTubePlayer({
  videoId,
  title,
  autoplay = false,
  aspectClassName = 'aspect-video',
  className,
  coverSize,
}: YouTubePlayerProps) {
  const [origin, setOrigin] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const valid = YOUTUBE_VIDEO_ID_RE.test(videoId);
  const src = origin === null ? null : youtubeEmbedUrl(videoId, { origin, autoplay });

  return (
    <div className={cn('relative overflow-hidden rounded-xl bg-black', aspectClassName, className)}>
      {loaded ? null : <YouTubeCover videoId={videoId} size={coverSize} />}
      {valid && src !== null ? (
        <iframe
          key={src}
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
