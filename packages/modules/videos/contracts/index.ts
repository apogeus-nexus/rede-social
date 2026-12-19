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
  'no_destination',
  'unknown_target',
  'featured_needs_section',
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

// ── Plan 05: import, destinations, the picker ────────────────────────────────────────────────────

/** The most ids one destination list may carry: a body of thousands of ids is a mistake or an attack, never a use. */
export const DESTINATION_LIST_MAX = 100;

const targetId = z.uuid();

/**
 * Where a long video appears besides nowhere (D-992): the Vídeos section and any number of lessons, lives and
 * events, as three lists of uuids. Every key is REQUIRED (a list that is omitted is refused by the strict
 * schema); repeated ids are collapsed by the service, not refused.
 */
const destinationShape = {
  section: z.boolean(),
  lessons: z.array(targetId).max(DESTINATION_LIST_MAX),
  lives: z.array(targetId).max(DESTINATION_LIST_MAX),
  events: z.array(targetId).max(DESTINATION_LIST_MAX),
};

/** A destination set with no place at all is refused: a video with no place is removed, never saved empty. */
const hasDestination = (set: {
  section: boolean;
  lessons: readonly string[];
  lives: readonly string[];
  events: readonly string[];
}): boolean =>
  set.section || set.lessons.length > 0 || set.lives.length > 0 || set.events.length > 0;

export const destinationsBodySchema = z
  .object(destinationShape)
  .strict()
  .refine(hasDestination, { message: 'no_destination' });
export type DestinationsBody = z.infer<typeof destinationsBodySchema>;

/**
 * `POST /v1/videos/manage`: a long video and where it appears. There is no `kind` key (a Short is published by
 * the feed's own route) and no `featured` key (featuring is a destinations write). `.strict()`.
 */
export const importVideoBodySchema = z
  .object({
    videoId,
    title: youtubeTitleSchema,
    description: youtubeDescriptionSchema.optional(),
    destinations: destinationsBodySchema,
  })
  .strict();
export type ImportVideoBody = z.infer<typeof importVideoBodySchema>;

/**
 * `PUT /v1/videos/manage/{id}/destinations`: the same destination set plus `featured`, replacing the video's
 * link set and its Section flag as a WHOLE. A video can be featured only while it is in the Section.
 */
export const setDestinationsBodySchema = z
  .object({ ...destinationShape, featured: z.boolean() })
  .strict()
  .refine(hasDestination, { message: 'no_destination' })
  .refine((body) => !body.featured || body.section, { message: 'featured_needs_section' });
export type SetDestinationsBody = z.infer<typeof setDestinationsBodySchema>;

/**
 * One labelled destination. `context` (the course of a lesson) and `startsAt` (a live or an event) are absent when
 * they do not apply; `gated` is the server's own answer (the destination has its own access rule, D-994) and is
 * advice for the admin, never a block; `hasVideo` is only ever `true` and means the destination already holds a
 * video of its own (a hosted lesson video or another library video).
 */
export const destinationSchema = z.object({
  kind: z.enum(YOUTUBE_DESTINATION_KINDS),
  id: z.uuid(),
  title: z.string(),
  context: z.string().optional(),
  startsAt: z.string().optional(),
  gated: z.boolean(),
  hasVideo: z.literal(true).optional(),
});
export type Destination = z.infer<typeof destinationSchema>;

/** What the edit screen reads and what a destinations write answers: the video's place, labelled. */
export const destinationsViewSchema = z.object({
  section: z.boolean(),
  featured: z.boolean(),
  items: z.array(destinationSchema),
});
export type DestinationsView = z.infer<typeof destinationsViewSchema>;

export const TARGET_QUERY_MAX = 80;
export const TARGET_PAGE_MAX = 30;

/** `GET /v1/videos/manage/targets?kind=&q=&limit=`: `limit` clamps to 1..30 like every list of the module. */
export const targetQuerySchema = z
  .object({
    kind: z.enum(YOUTUBE_DESTINATION_KINDS),
    q: z.string().trim().max(TARGET_QUERY_MAX).optional(),
    limit: z.coerce
      .number()
      .int()
      .catch(TARGET_PAGE_MAX)
      .transform((value) => Math.min(Math.max(value, 1), TARGET_PAGE_MAX))
      .default(TARGET_PAGE_MAX),
  })
  .strict();
export type TargetQuery = z.infer<typeof targetQuerySchema>;

/** The picker's answer: the tenant's live targets of one kind, labelled the same way. */
export const targetOptionsSchema = z.object({
  items: z.array(destinationSchema.omit({ kind: true })),
});
export type TargetOptions = z.infer<typeof targetOptionsSchema>;

// ── Plan 05: the member routes ───────────────────────────────────────────────────────────────────

/**
 * What a member reads of a Section video. The library uuid is the id the by-id read takes; the author, the
 * Section flag, the links and the availability stamps never leave. `description` is absent when empty and
 * `unavailable` is only ever the literal `true` (absence means available).
 */
export const memberVideoSchema = z.object({
  id: z.uuid(),
  videoId,
  title: z.string(),
  description: z.string().optional(),
  unavailable: z.literal(true).optional(),
});
export type MemberVideo = z.infer<typeof memberVideoSchema>;

export const memberVideoListSchema = z.object({
  items: z.array(memberVideoSchema),
  nextCursor: z.string().nullable(),
});
export type MemberVideoList = z.infer<typeof memberVideoListSchema>;

/** The same paging rule as the management list: `limit` clamps to 1..50, an unknown key fails loudly. */
export const memberVideoQuerySchema = manageVideoQuerySchema;
export type MemberVideoQuery = ManageVideoQuery;

/** The by-id parameter of the member read: a uuid, so `home` and `manage` can never be taken for an id. */
export const memberVideoParamSchema = z.object({ id: z.uuid() });

/**
 * `GET /v1/videos/home`: every key is OPTIONAL and ABSENT when it does not apply (never false, never null):
 * `hasVisible` only when the viewer sees at least one Section video, `featured` only when the featured row is
 * live and in the Section.
 */
export const videosHomeSchema = z.object({
  hasVisible: z.literal(true).optional(),
  featured: memberVideoSchema.optional(),
});
export type VideosHome = z.infer<typeof videosHomeSchema>;

/** `POST /v1/videos/recheck`: the 11-character id and nothing else; a member sends no verdict and no flag. */
export const memberRecheckBodySchema = z.object({ videoId }).strict();
export type MemberRecheckBody = z.infer<typeof memberRecheckBodySchema>;
