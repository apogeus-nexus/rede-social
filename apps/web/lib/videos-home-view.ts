import { COURSE_PERMISSIONS } from '@rede-social/module-courses/contracts';
import type { MemberVideo } from '@rede-social/module-videos/contracts';
import { z } from 'zod';
import { adminScreenHref, memberScreenHref } from '@/lib/member-area';

/**
 * The pure views of Início's two videos slots (Phase 12.12 plan 14, VID-30, VID-31; D-996, D-997; UI-D-1006 to
 * UI-D-1012): finished facts, so the components format, sort and decide nothing. No file here reads the network,
 * builds a YouTube address or logs.
 */

/** The `videos.home` translator, passed in by the host (the file carries no pt-BR of its own). */
export type VideosHomeTranslator = (key: string, values?: Record<string, string>) => string;

/** The five pills, in their FIXED order (UI-D-1008): the order of this tuple is the order of the row. */
export const FILTER_PILL_KEYS = ['all', 'courses', 'videos', 'events', 'lives'] as const;
export type FilterPillKey = (typeof FILTER_PILL_KEYS)[number];

/** One cell of the row: a link to that content's own screen, never a filter of the feed. */
export interface FilterPill {
  key: FilterPillKey;
  href: string;
  /** The link's accessible name; the cell draws no visible text. */
  label: string;
  /** Only Tudo, and always (the row is drawn on `/inicio` alone). */
  current: boolean;
}

export interface FilterPillsInput {
  /** The keys of the tenant's ENABLED modules, in whatever order the bootstrap lists them. */
  modules: readonly string[];
  /** The composed permissions of the viewer (data, never a role). */
  permissions: readonly string[];
  /** The Videos home fact: the viewer sees at least one Section video. */
  hasVisible: boolean;
  t: VideosHomeTranslator;
}

/**
 * The row's cells (UI-D-1008, UI-D-1009): Tudo always, Cursos and Lives with the `courses` module (a viewer who
 * holds `courses.manage` goes to the manager's screens, the predicate the shell's own areas use), Vídeos with
 * the `videos` module AND at least one video the viewer sees, Eventos with `events`. A pill whose gate fails is
 * absent, never disabled. When only Tudo would remain the answer is an EMPTY list: there is no row.
 */
export function filterPills({
  modules,
  permissions,
  hasVisible,
  t,
}: FilterPillsInput): FilterPill[] {
  const on = (key: string) => modules.includes(key);
  const manages = permissions.includes(COURSE_PERMISSIONS.manage);
  const drawn: Record<FilterPillKey, { href: string; show: boolean }> = {
    all: { href: '/inicio', show: true },
    courses: {
      href: manages ? adminScreenHref('cursos') : memberScreenHref('cursos'),
      show: on('courses'),
    },
    videos: { href: '/videos', show: on('videos') && hasVisible },
    events: { href: '/eventos', show: on('events') },
    lives: {
      href: manages ? adminScreenHref('lives') : memberScreenHref('lives'),
      show: on('courses'),
    },
  };
  const pills = FILTER_PILL_KEYS.filter((key) => drawn[key].show).map((key) => ({
    key,
    href: drawn[key].href,
    label: t(`filters.${key}`),
    current: key === 'all',
  }));
  return pills.length > 1 ? pills : [];
}

/** What the featured card draws (UI-D-1011): finished facts, so the component decides nothing. */
export interface FeaturedCardView {
  /** The page of the video: `/videos/{id}`. */
  href: string;
  /** The 11-character id: the cover goes through `YouTubeCover`, which gates it. */
  videoId: string;
  title: string;
  /** `null` when there is none (blank counts as none): the card then draws no block and no space. */
  description: string | null;
  /** The link's accessible name: "Assistir: {title}". */
  name: string;
  unavailable: boolean;
}

/**
 * The card's view (UI-D-1011, UI-D-1012): `null` (no card, no space) for a missing featured video AND for an id that
 * is not a uuid, so an API answer the web cannot route never becomes a link (T-12.12-81). The href is built here
 * from the validated id alone; the description is kept as it came unless it is blank.
 */
export function featuredCardView(
  featured: MemberVideo | null | undefined,
  t: VideosHomeTranslator,
): FeaturedCardView | null {
  if (!featured || !z.uuid().safeParse(featured.id).success) return null;
  return {
    href: `/videos/${featured.id}`,
    videoId: featured.videoId,
    title: featured.title,
    description: featured.description?.trim() ? featured.description : null,
    name: t('featured.watch', { title: featured.title }),
    unavailable: featured.unavailable === true,
  };
}
