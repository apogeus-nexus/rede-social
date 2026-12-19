'use client';

import type { VideoCardView } from '@/lib/videos-view';
import { VideoCard } from './VideoCard';

export interface VideosListProps {
  /** The first page the SERVER rendered, as finished card views. */
  initialItems: VideoCardView[];
  initialCursor: string | null;
  /** `true` when the server could not read the first page. */
  initialError?: boolean;
  tenantName: string;
  canManage: boolean;
}

/** One column on a phone, two from `md`, three from `xl` (UI-D-1015). */
export const VIDEOS_GRID = 'grid grid-cols-1 gap-x-4 gap-y-6 px-4 md:grid-cols-2 xl:grid-cols-3';

/** The cards of the first page. Paging, refresh and the empty and error states arrive in Task 2. */
export function VideosList({ initialItems }: VideosListProps) {
  return (
    <ul data-testid="videos-grid" className={`${VIDEOS_GRID} pb-6`}>
      {initialItems.map((item) => (
        <li key={item.id} className="min-w-0">
          <VideoCard view={item} />
        </li>
      ))}
    </ul>
  );
}
