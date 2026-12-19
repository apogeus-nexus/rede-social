'use client';

import { cn, StatusPill } from '@rede-social/ui';
import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { youtubeBlockTitle, youtubeManageHref } from '@/lib/video-blocks-view';
import { YouTubeCover } from '../YouTubeCover';

export interface YouTubeLinkedRowProps {
  /** The admin card of the destination's edit read: the library uuid is here only to build the manage link. */
  card: { id: string; videoId: string; title?: string; unavailable?: true };
  /** `thumb`: the lesson form's block. `line`: the one read-only line of the live and event forms. */
  variant: 'thumb' | 'line';
  /** The destination's own title, used when the card has none. */
  fallbackTitle?: string;
}

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-bg';

/**
 * The read-only "this destination carries a YouTube video" row of the lesson, live and event forms (Phase 12.12 plan
 * 13, VID-22, VID-23, VID-24; A-UI-7, D-991, UI-D-1032, UI-D-1034, UI-D-1037; T-12.12-76, T-12.12-79). There is no
 * control that changes the link: to change it the admin goes to the video's own screen, through the one same-origin
 * link ("Gerenciar em Vídeos", the library id validated as a uuid, otherwise no link, never a new tab).
 *
 *  - `thumb` is the look of the shipped `ListRow` at 16:9: an 80px cover that never shrinks beside the title (14/700,
 *    two lines, wrapping anywhere, planner assumption A-13-2), the label (12/400), the warning pill when the video is
 *    flagged, the link and the helper. The cover is decorative (`alt=""`); the link carries the name.
 *  - `line` is one 14/400 line "Vídeo do YouTube: {title}" (the label alone when there is no title) with the link
 *    after it.
 *
 * Text is React text only, never HTML; no YouTube address is built here (the cover component owns its one URL).
 */
export function YouTubeLinkedRow({ card, variant, fallbackTitle = '' }: YouTubeLinkedRowProps) {
  const t = useTranslations('videos.blocks');
  const title = youtubeBlockTitle(card, fallbackTitle);
  const href = youtubeManageHref(card.id);
  const link =
    href === null ? null : (
      <a
        href={href}
        className={cn(
          'inline-flex min-h-11 items-center rounded-sm text-xs font-semibold text-brand',
          FOCUS,
        )}
      >
        {t('linked.manage')}
      </a>
    );

  if (variant === 'line') {
    return (
      <div
        data-youtube-linked
        data-variant="line"
        className="flex flex-wrap items-center gap-x-3 text-sm font-normal text-text-secondary"
      >
        <p className="min-w-0 [overflow-wrap:anywhere]">
          {title === '' ? t('linked.label') : t('linked.line', { title })}
        </p>
        {link}
      </div>
    );
  }

  return (
    <div data-youtube-linked data-variant="thumb" className="flex items-start gap-3">
      <span
        data-youtube-linked-thumb
        className="relative block aspect-video w-20 shrink-0 overflow-hidden rounded-lg bg-bg-tertiary"
      >
        <span className={cn('absolute inset-0 block', card.unavailable === true && 'opacity-60')}>
          <YouTubeCover videoId={card.videoId} size="mqdefault" />
        </span>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {title === '' ? null : (
          <p className="line-clamp-2 text-sm font-bold text-text [overflow-wrap:anywhere]">
            {title}
          </p>
        )}
        <p className="text-xs font-normal text-text-tertiary">{t('linked.label')}</p>
        {card.unavailable === true ? (
          <span className="mt-1 flex">
            <StatusPill tone="warning" className="shrink-0">
              <TriangleAlert aria-hidden size={14} className="shrink-0" />
              {t('linked.unavailable')}
            </StatusPill>
          </span>
        ) : null}
        {link}
        <p className="text-xs font-normal text-text-tertiary">{t('linked.helper')}</p>
      </div>
    </div>
  );
}
