'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';

/**
 * The notice of a gated destination (Phase 12.12 plan 11, VID-34; D-994, UI-D-1044): the chosen lesson, live or event
 * is paid, locked or ticketed, but a YouTube video is as public as it is on YouTube. It only INFORMS: no checkbox, no
 * dismiss, never a block. The host draws it ONCE per kind, directly under that kind's list, for as long as a gated
 * target of that kind is chosen. `role="status"` announces it politely when it appears.
 */
export function GatedNotice() {
  const t = useTranslations('admin.videosForm');
  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2"
    >
      <TriangleAlert aria-hidden size={14} className="mt-1 shrink-0 text-warning" />
      <p className="min-w-0 break-words text-sm font-normal text-text">{t('gated.notice')}</p>
    </div>
  );
}
