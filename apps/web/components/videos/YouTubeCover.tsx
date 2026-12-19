'use client';

import { type YoutubeCoverSize, youtubeCoverUrl } from '@rede-social/contracts/youtube';
import { cn } from '@rede-social/ui';
import { MonitorPlay } from 'lucide-react';
import { useState } from 'react';

export interface YouTubeCoverProps {
  videoId: string;
  /** Default `mqdefault`; `maxresdefault` falls back to `mqdefault` once, then to the dark fill. */
  size?: YoutubeCoverSize;
  className?: string;
}

/**
 * The shared cover of a YouTube video (Phase 12.12 plan 09, VID-12, UI-D-1013; E2, E6): the featured
 * card, the list cards, the page, the facade and the Short frame all draw it.
 *
 * The source is built ONLY by `youtubeCoverUrl` (host `i.ytimg.com`, two sizes, `null` for an id that
 * fails the regex), so no address reaches an image request from anything else. It is a plain `img`: the
 * host is not in the Next image config, and the cover is decorative (`alt=""`, the host's link or
 * facade button carries the name). Until it decodes the box is `bg-bg-tertiary` at its final size; on
 * the second failure, or with no usable id, it is the fixed dark fill with a centred glyph. No words.
 */
export function YouTubeCover({ videoId, size = 'mqdefault', className }: YouTubeCoverProps) {
  // The failure state is keyed by the id and the first size so a new video starts clean.
  const key = `${videoId}|${size}`;
  const [state, setState] = useState<{ key: string; size: YoutubeCoverSize; failed: boolean }>({
    key,
    size,
    failed: false,
  });
  const current = state.key === key ? state : { key, size, failed: false };
  const src = current.failed ? null : youtubeCoverUrl(videoId, current.size);

  if (src === null) {
    return (
      <div
        className={cn(
          'relative flex h-full w-full items-center justify-center overflow-hidden bg-black',
          className,
        )}
      >
        <MonitorPlay size={32} aria-hidden className="text-text-tertiary" />
      </div>
    );
  }

  return (
    <div className={cn('relative h-full w-full overflow-hidden bg-bg-tertiary', className)}>
      {/* biome-ignore lint/performance/noImgElement: i.ytimg.com is not in the Next image config; the cover is a plain decorative img by design (UI-D-1013) */}
      <img
        src={src}
        alt=""
        decoding="async"
        loading="lazy"
        className="absolute inset-0 h-full w-full object-cover"
        onError={() =>
          setState(
            current.size === 'maxresdefault'
              ? { key, size: 'mqdefault', failed: false }
              : { key, size: current.size, failed: true },
          )
        }
      />
    </div>
  );
}
