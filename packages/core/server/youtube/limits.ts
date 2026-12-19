import { type AttemptLimiter, createAttemptLimiter } from '../accounts/rate-limit';

/**
 * 12.12-03 (VID-09; T-12.12-14, assumption: the numbers are the planner's, not Igor's): the abuse ceiling of the
 * outbound YouTube reads of one tenant, 30 per 10 minutes, with the repository's in-process attempt limiter. EVERY
 * outbound read of the library consumes ONE attempt BEFORE the request: a link read, an administrator's recheck and a
 * member's recheck. The key is the tenant of record (`ctx.tenantId`),
 * never anything the client sends. Per process on purpose, like its siblings in `safety/limits.ts`: the effective
 * ceiling is the number here times the instance count, still a hard stop on a flood.
 */
export const YOUTUBE_READS_PER_WINDOW = 30;
export const YOUTUBE_READ_WINDOW_MS = 600_000;

export const youtubeReadLimiter: AttemptLimiter = createAttemptLimiter({
  max: YOUTUBE_READS_PER_WINDOW,
  windowMs: YOUTUBE_READ_WINDOW_MS,
});

/** The limiter key of one tenant's outbound reads. */
export const youtubeReadKey = (tenantId: string): string => `youtube-read:${tenantId}`;
