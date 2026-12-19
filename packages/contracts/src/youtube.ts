import { z } from 'zod';

/**
 * INERT STUB (Phase 12.12 plan 01, RED commit). Every export exists so the failing test of
 * `tests/youtube.test.ts` fails on its ASSERTIONS and not on an import error; the GREEN commit
 * replaces this file fully. Nothing imports it yet.
 */

export const YOUTUBE_VIDEO_ID_RE = /^$/;
export function parseYouTubeVideoId(_input: string): string | null {
  return null;
}
export const YOUTUBE_TITLE_MAX = 0;
export const YOUTUBE_DESCRIPTION_MAX = 0;
export const youtubeTitleSchema = z.never();
export const youtubeDescriptionSchema = z.never();
export const YOUTUBE_VIDEO_KINDS = [] as const;
export const YOUTUBE_READ_REFUSALS = [] as const;
export const YOUTUBE_DESTINATION_KINDS = [] as const;
export const YOUTUBE_RECHECK_COOLDOWN_SECONDS = 0;
export const YOUTUBE_READ_MAX_LINK = 0;
export const youtubeReadBodySchema = z.object({}).strict();
export const youtubeCardSchema = z.object({}).strict();
export function youtubeCoverUrl(
  _videoId: string,
  _size: 'mqdefault' | 'maxresdefault',
): string | null {
  return null;
}
