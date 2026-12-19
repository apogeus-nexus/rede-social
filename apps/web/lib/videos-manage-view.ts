import { YOUTUBE_VIDEO_ID_RE } from '@rede-social/contracts/youtube';
import type { ManageVideo } from '@rede-social/module-videos/contracts';

/**
 * What a row of the management list draws (Phase 12.12 plan 12, VID-33; D-991, UI-D-1037): finished facts, so the
 * component formats and sorts nothing. Pure: it builds no HTML and reads nothing; the only address it can build is
 * the YouTube watch address, and only from an id that passed `YOUTUBE_VIDEO_ID_RE` (T-12.12-70).
 */

/** One pill under the row's meta, in the fixed order of the truth. */
export interface ManagePill {
  key: 'section' | 'lesson' | 'live' | 'event' | 'featured' | 'unavailable';
  label: string;
  tone: 'neutral' | 'brand' | 'warning';
}

export interface ManageRowView {
  id: string;
  /** The 11-character id: the cover goes through `YouTubeCover`, which gates it by `YOUTUBE_VIDEO_ID_RE`. */
  videoId: string;
  /** The edit screen of a long video, the post of a Short, `null` for a Short with no post (a plain block). */
  href: string | null;
  title: string;
  meta: string;
  pills: ManagePill[];
  unavailable: boolean;
  /** The row's accessible name: the title, or the unavailable sentence with the title interpolated. */
  name: string;
}

/** The `admin.videosManage` translator, passed in by the host. */
export type VideosManageTranslator = (
  key: string,
  values?: Record<string, string | number>,
) => string;

const KINDS = ['lesson', 'live', 'event'] as const;

export function manageRowView(item: ManageVideo, t: VideosManageTranslator): ManageRowView {
  const short = item.kind === 'short';
  const unavailable = item.unavailable === true;
  const excerpt = item.captionExcerpt?.trim();
  const title = short ? (excerpt ? excerpt : t('row.shortTitle')) : item.title;

  const pills: ManagePill[] = [];
  if (item.inSection) pills.push({ key: 'section', label: t('pills.section'), tone: 'neutral' });
  for (const kind of KINDS) {
    const count = item.links[kind];
    if (count <= 0) continue;
    const label = t(`pills.${kind}`);
    pills.push({
      key: kind,
      label: count > 1 ? t('pills.withCount', { label, n: count }) : label,
      tone: 'neutral',
    });
  }
  if (item.featured) pills.push({ key: 'featured', label: t('pills.featured'), tone: 'brand' });
  if (unavailable) {
    pills.push({ key: 'unavailable', label: t('pills.unavailable'), tone: 'warning' });
  }

  return {
    id: item.id,
    videoId: item.videoId,
    href: short ? (item.postId ? `/post/${item.postId}` : null) : `/videos/gerenciar/${item.id}`,
    title,
    meta: t(short ? 'row.metaShort' : 'row.metaLong'),
    pills,
    unavailable,
    name: unavailable ? t('row.nameUnavailable', { title }) : title,
  };
}

/**
 * The public watch address of a library video, or `null` when the id does not pass the shared rule: the only place a
 * YouTube address is built from a stored id, so nothing an admin typed ever becomes an outbound link.
 */
export function youtubeWatchUrl(videoId: string): string | null {
  if (typeof videoId !== 'string' || !YOUTUBE_VIDEO_ID_RE.test(videoId)) return null;
  const url = new URL('https://www.youtube.com/watch');
  url.searchParams.set('v', videoId);
  return url.toString();
}
