import {
  YOUTUBE_DESTINATION_KINDS,
  YOUTUBE_VIDEO_ID_RE,
  YOUTUBE_VIDEO_KINDS,
  youtubeDescriptionSchema,
  youtubeTitleSchema,
} from '@rede-social/contracts/youtube';
import { z } from 'zod';

/**
 * The videos module's published contract surface (`@rede-social/module-videos/contracts`). The shared id
 * rule, the caps and the vocabularies live in `@rede-social/contracts/youtube`; this file holds the
 * permission constant (the shape every module contract has) and the DTOs of the staff routes under
 * `/v1/videos/manage/*` (Phase 12.12 plan 04, VID-09, VID-11, VID-15, VID-16, VID-19).
 *
 * Nothing here repeats a regex or a cap: ids and lengths come from `@rede-social/contracts/youtube`.
 * Request bodies are `.strict()`; response shapes are plain objects, like every sibling module's.
 */

/** The permission STRINGS, exported so the manifest and the web tier never retype them (D-338). */
export const VIDEOS_PERMISSIONS = {
  manage: 'videos.manage',
} as const;

export type VideosPermission = (typeof VIDEOS_PERMISSIONS)[keyof typeof VIDEOS_PERMISSIONS];

/**
 * The machine words a refusal of these routes carries in `details.videos`. A Zod issue whose message is one of
 * them is lifted by the module's `defaultHook`; the services throw the others (`short_uses_post`,
 * `already_imported`, `not_found`, `embedding_off`, `invalid_link`) directly. Later plans of the phase append
 * their own words here.
 */
export const VIDEOS_ISSUES = [
  'invalid_link',
  'not_found',
  'embedding_off',
  'short_uses_post',
  'already_imported',
  'too_long',
  'nothing_to_change',
] as const;
export type VideosIssue = (typeof VIDEOS_ISSUES)[number];
export const VIDEOS_ISSUE_SET: ReadonlySet<string> = new Set(VIDEOS_ISSUES);

/** The strict body of the read route (plan 01): `{ url }`, nothing else. Re-exported so the routes import one place. */
export { youtubeReadBodySchema } from '@rede-social/contracts/youtube';

const videoId = z.string().regex(YOUTUBE_VIDEO_ID_RE);
const kindSchema = z.enum(YOUTUBE_VIDEO_KINDS);

// ── POST /v1/videos/manage/youtube/read ──────────────────────────────────────────────────────────

/**
 * What reading a pasted link answers. Only `videoId`, `coverId`, `suggestedKind` and `certainty` are always
 * there: a title that could not be read is `titleUnavailable: true` and no `title`; `duplicate` names the live
 * library row of the same id (D-988: the import form says "already imported" instead of making a second row).
 * The id of the row, never its title.
 */
export const youtubeLinkReadSchema = z.object({
  videoId,
  coverId: videoId,
  title: z.string().optional(),
  channelName: z.string().optional(),
  titleUnavailable: z.literal(true).optional(),
  suggestedKind: kindSchema,
  certainty: z.enum(['url', 'probe', 'none']),
  duplicate: z
    .object({
      id: z.uuid(),
      kind: kindSchema,
      postId: z.uuid().optional(),
    })
    .optional(),
});
export type YoutubeLinkRead = z.infer<typeof youtubeLinkReadSchema>;

// ── The management list and one video ────────────────────────────────────────────────────────────

export const MANAGE_PAGE_SIZE = 20;
export const MANAGE_MAX_PAGE_SIZE = 50;
export const MANAGE_MAX_CURSOR_LENGTH = 512;

/**
 * `GET /v1/videos/manage?limit=&cursor=`. `.strict()`: an unknown query key fails loudly. `limit` CLAMPS (the
 * communities list's rule): a hand-edited `?limit=` lands on a page, never on an error.
 */
export const manageVideoQuerySchema = z
  .object({
    cursor: z.string().max(MANAGE_MAX_CURSOR_LENGTH).optional(),
    limit: z.coerce
      .number()
      .int()
      .catch(MANAGE_PAGE_SIZE)
      .transform((value) => Math.min(Math.max(value, 1), MANAGE_MAX_PAGE_SIZE))
      .default(MANAGE_PAGE_SIZE),
  })
  .strict();
export type ManageVideoQuery = z.infer<typeof manageVideoQuerySchema>;

/** How many destinations of each kind a video serves. */
export const manageLinkCountsSchema = z.object({
  lesson: z.number().int().min(0),
  live: z.number().int().min(0),
  event: z.number().int().min(0),
});
export type ManageLinkCounts = z.infer<typeof manageLinkCountsSchema>;

/**
 * One row of the management list. `postId` and `captionExcerpt` (the post's caption cut to its first 120 code
 * points, absent when empty) exist only for a Short, so the row of a Short can be named like its post.
 */
export const manageVideoSchema = z.object({
  id: z.uuid(),
  videoId,
  kind: kindSchema,
  title: z.string(),
  inSection: z.boolean(),
  featured: z.boolean(),
  unavailable: z.literal(true).optional(),
  links: manageLinkCountsSchema,
  postId: z.uuid().optional(),
  captionExcerpt: z.string().optional(),
});
export type ManageVideo = z.infer<typeof manageVideoSchema>;

export const manageVideoListSchema = z.object({
  items: z.array(manageVideoSchema),
  nextCursor: z.string().nullable(),
});
export type ManageVideoList = z.infer<typeof manageVideoListSchema>;

/** One video opened: the list row plus the description and the link rows (`kind`, `targetId`). */
export const manageVideoDetailSchema = manageVideoSchema.extend({
  description: z.string(),
  linkRows: z.array(z.object({ kind: z.enum(YOUTUBE_DESTINATION_KINDS), targetId: z.uuid() })),
});
export type ManageVideoDetail = z.infer<typeof manageVideoDetailSchema>;

// ── PATCH, DELETE, recheck ───────────────────────────────────────────────────────────────────────

/**
 * `PATCH /v1/videos/manage/{id}`: the title and the description, nothing else. `.strict()`: a body naming
 * `kind`, `videoId`, `inSection` or any other key is 400, so the kind is fixed after saving (A-UI-8). The caps
 * are the shared contract's, counted in code points; an empty description is stored as null (an empty string
 * in the column), an empty long title is refused, and a body that changes nothing is refused too.
 */
export const patchVideoBodySchema = z
  .object({
    title: youtubeTitleSchema.optional(),
    description: youtubeDescriptionSchema.optional(),
  })
  .strict()
  .refine((body) => body.title !== undefined || body.description !== undefined, {
    message: 'nothing_to_change',
  });
export type PatchVideoBody = z.infer<typeof patchVideoBodySchema>;

export const videoParamSchema = z.object({ id: z.uuid() });

export const deleteVideoResultSchema = z.object({ deleted: z.literal(true) });
export type DeleteVideoResult = z.infer<typeof deleteVideoResultSchema>;

/** What an administrator's re-check says: the closed set of `recheckAsAdmin`. */
export const RECHECK_STATUSES = ['ok', 'still_unavailable', 'could_not_read', 'unchanged'] as const;
export const recheckResultSchema = z.object({ status: z.enum(RECHECK_STATUSES) });
export type RecheckResult = z.infer<typeof recheckResultSchema>;
