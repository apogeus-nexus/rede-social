'use client';

import { Button, cn } from '@rede-social/ui';
import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';

export interface VideoUnavailableProps {
  /** `slot` fills a 16:9 box, `pill` sits on a card, `block` fills a Reels page (UI-D-1022). */
  size?: 'slot' | 'pill' | 'block';
  /** `offline` reads "Sem conexão": the network is not the video's fault (UI-D-1020). */
  reason?: 'unavailable' | 'offline';
  /** Adds `role="status"`: the state replaced a player on this device and is announced politely. */
  announce?: boolean;
  /** Shows the 44px "Tentar de novo" button (slot and block only). */
  onRetry?: () => void;
  className?: string;
}

/**
 * The one "this video cannot be shown" component (Phase 12.12 plan 09, VID-29, UI-D-1022, UI-D-1023; E5), in
 * three sizes of the same content. Every word is a catalog key: no raw message from YouTube ever reaches the
 * screen (the iframe's own English text disappears because the iframe is REPLACED, never covered), and it
 * takes no string from outside. It needs no props at all.
 */
export function VideoUnavailable({
  size = 'slot',
  reason = 'unavailable',
  announce = false,
  onRetry,
  className,
}: VideoUnavailableProps) {
  const t = useTranslations('videos.player');
  const offline = reason === 'offline';
  const role = announce ? 'status' : undefined;

  if (size === 'pill') {
    return (
      <span
        role={role}
        className={cn(
          'inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-1 font-bold text-white text-xs',
          className,
        )}
      >
        <TriangleAlert size={14} aria-hidden className="shrink-0" />
        {t('pill.unavailable')}
      </span>
    );
  }

  const content = (
    <>
      <TriangleAlert
        size={24}
        aria-hidden
        className={size === 'block' ? 'text-white/70' : 'text-text-tertiary'}
      />
      <p className={cn('font-bold text-sm', size === 'block' ? 'text-white' : 'text-text')}>
        {offline ? t('offline.title') : t('unavailable.title')}
      </p>
      {offline ? null : (
        <p className={cn('text-xs', size === 'block' ? 'text-white/70' : 'text-text-secondary')}>
          {t('unavailable.body')}
        </p>
      )}
      {onRetry ? (
        <Button
          variant="ghost"
          onClick={onRetry}
          className={size === 'block' ? 'text-white hover:bg-white/10' : undefined}
        >
          {offline ? t('offline.retry') : t('unavailable.retry')}
        </Button>
      ) : null}
    </>
  );

  if (size === 'block') {
    return (
      <div
        role={role}
        className={cn(
          'pointer-events-none flex h-full w-full items-center justify-center bg-black p-4',
          className,
        )}
      >
        <div className="pointer-events-auto flex max-w-full flex-col items-center gap-2 text-center">
          {content}
        </div>
      </div>
    );
  }

  return (
    <div
      role={role}
      className={cn(
        'flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-xl bg-bg-tertiary p-4 text-center',
        className,
      )}
    >
      {content}
    </div>
  );
}
