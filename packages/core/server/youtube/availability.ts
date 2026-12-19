import {
  YOUTUBE_RECHECK_COOLDOWN_SECONDS,
  YOUTUBE_VIDEO_ID_RE,
} from '@rede-social/contracts/youtube';
import { sql } from 'drizzle-orm';
import { type Tx, withTenantTx } from '../../db/tenant-tx';
import type { AttemptLimiter } from '../accounts/rate-limit';
import type { RequestContext } from '../auth/context';
import { youtubeReadKey, youtubeReadLimiter } from './limits';
import { type OembedOutcome, readOembed } from './oembed';

/**
 * The availability of a library video (Phase 12.12 plan 03, VID-11; D-1000; T-12.12-13, T-12.12-14).
 *
 * **The stored flag changes ONLY from this server's own oEmbed answer.** Neither recheck function takes a verdict, a
 * title or a flag from the caller: they take the 11-character id that passed `YOUTUBE_VIDEO_ID_RE`, read oEmbed on the
 * constant host, and write through the two definer functions of plan 02 (`app.youtube_recheck_claim` and
 * `app.youtube_availability_apply`), which pin the tenant themselves and take every instant from `now()` in SQL (no
 * JavaScript date is computed or sent).
 *
 * - **Member recheck**: claim, then read, then apply. The claim is ONE `update ... returning` under the row lock, so
 *   two members racing for one video get one claim and one outbound request; zero rows means `unchanged` and no
 *   request is made. The read happens OUTSIDE every transaction (a slow third party never holds a database connection)
 *   and the apply runs in a second short transaction, and only for an authoritative answer (`ok` clears, `embedding_off`
 *   and `not_found` set). A claim whose read was `could_not_read` has spent the cooldown and written nothing.
 * - **Administrator recheck**: no claim and no cooldown, the same read and apply. An administrator racing a member
 *   applies its own server-read verdict (last writer wins, both verdicts come from YouTube).
 * - `could_not_read` (403, 429, 5xx, a redirect, a timeout, an unreadable body) never changes a stored flag.
 *
 * Every outbound read consumes ONE attempt of the tenant's limiter BEFORE the request; a refusal answers `unchanged`.
 * This file writes no log line and never reads or returns a title.
 */

/** What a recheck says: available, still unavailable, nothing learned, or nothing done. */
export type RecheckStatus = 'ok' | 'still_unavailable' | 'could_not_read' | 'unchanged';

export type AvailabilityDeps = {
  fetchImpl?: typeof fetch;
  limiter?: AttemptLimiter;
};

type RecheckCtx = Pick<RequestContext, 'userId' | 'tenantId' | 'role'>;

/** The verdict an outcome carries: `true` unavailable, `false` available, `null` no verdict (nothing is written). */
function verdictOf(outcome: OembedOutcome): boolean | null {
  if (outcome.kind === 'ok') return false;
  if (outcome.kind === 'embedding_off' || outcome.kind === 'not_found') return true;
  return null;
}

/**
 * Writes the verdict of an oEmbed outcome inside the caller's transaction, for the import and edit routes, which read
 * oEmbed first (outside the transaction) and then call this inside theirs. Answers `true` when a live row was touched.
 * `could_not_read`, and an id that fails the regex, run nothing and answer `false`.
 */
export async function applyAvailabilityInTx(
  tx: Tx,
  videoId: string,
  outcome: OembedOutcome,
): Promise<boolean> {
  const unavailable = verdictOf(outcome);
  if (unavailable === null || !YOUTUBE_VIDEO_ID_RE.test(videoId)) return false;
  const rows = await tx.execute<{ applied: boolean }>(
    sql`select app.youtube_availability_apply(${videoId}::text, ${unavailable}::boolean) as applied`,
  );
  return rows[0]?.applied === true;
}

async function recheck(
  ctx: RecheckCtx,
  videoId: string,
  deps: AvailabilityDeps,
  withClaim: boolean,
): Promise<RecheckStatus> {
  if (!YOUTUBE_VIDEO_ID_RE.test(videoId)) return 'unchanged';
  const limiter = deps.limiter ?? youtubeReadLimiter;
  if (!limiter.consume([youtubeReadKey(ctx.tenantId)])) return 'unchanged';

  if (withClaim) {
    const claim = await withTenantTx(ctx, (tx) =>
      tx.execute<{ video_id: string | null }>(
        sql`select app.youtube_recheck_claim(${videoId}::text, ${YOUTUBE_RECHECK_COOLDOWN_SECONDS}::integer) as video_id`,
      ),
    );
    if (!claim[0]?.video_id) return 'unchanged';
  }

  // Outside any transaction: a slow third party must not hold a database connection.
  const outcome = await readOembed(videoId, deps.fetchImpl);
  const unavailable = verdictOf(outcome);
  if (unavailable === null) return 'could_not_read';

  const applied = await withTenantTx(ctx, (tx) => applyAvailabilityInTx(tx, videoId, outcome));
  if (!applied) return 'unchanged';
  return unavailable ? 'still_unavailable' : 'ok';
}

/** An administrator's recheck: no cooldown. */
export function recheckAsAdmin(
  ctx: RecheckCtx,
  videoId: string,
  deps: AvailabilityDeps = {},
): Promise<RecheckStatus> {
  return recheck(ctx, videoId, deps, false);
}

/** A member's recheck: gated by the atomic claim and its cooldown (`YOUTUBE_RECHECK_COOLDOWN_SECONDS`). */
export function recheckAsMember(
  ctx: RecheckCtx,
  videoId: string,
  deps: AvailabilityDeps = {},
): Promise<RecheckStatus> {
  return recheck(ctx, videoId, deps, true);
}
