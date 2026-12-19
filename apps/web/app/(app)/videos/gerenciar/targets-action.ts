'use server';

import { TARGET_QUERY_MAX } from '@rede-social/module-videos/contracts';
import { z } from 'zod';
import { callStaff, getTargets } from '@/lib/videos-manage';

/**
 * The target picker's loader on the TENANT LANE (Phase 12.12 plan 11, VID-33; D-992, T-12.12-67, T-12.12-68):
 * `GET /v1/videos/manage/targets?kind&q&limit` for the lessons, lives or events an admin may attach a video to.
 *
 * `kind` is checked against the closed set and `q` at most 80 characters (and no extra key) BEFORE any request. The
 * answer is plain data or `{ ok: false }`, never a message; a refusal the shell turns into a navigation (401, a
 * blocked membership) is performed OUTSIDE the try block by `callStaff`. The typed search never reaches a log line.
 *
 * **This module must not re-export anything** (Turbopack drops re-exports from `'use server'`).
 */
const inputSchema = z.strictObject({
  kind: z.enum(['lesson', 'live', 'event']),
  q: z.string().max(TARGET_QUERY_MAX).optional(),
});

type TargetsAnswer =
  | {
      ok: true;
      items: Array<{
        id: string;
        title: string;
        context?: string;
        startsAt?: string;
        gated: boolean;
        hasVideo?: true;
      }>;
    }
  | { ok: false };

/** One page of picker rows: the same fields the API labels a destination with. */
const PAGE_LIMIT = 30;

export async function loadTargetsAction(input: unknown): Promise<TargetsAnswer> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false };
  const { kind, q } = parsed.data;
  return callStaff<TargetsAnswer>(
    'videos.targets.load_failed',
    async () => {
      const answer = await getTargets({ kind, ...(q ? { q } : {}), limit: PAGE_LIMIT });
      return {
        ok: true as const,
        items: answer.items.map((item) => ({
          id: item.id,
          title: item.title,
          ...(item.context !== undefined ? { context: item.context } : {}),
          ...(item.startsAt !== undefined ? { startsAt: item.startsAt } : {}),
          gated: item.gated,
          ...(item.hasVideo ? { hasVideo: true as const } : {}),
        })),
      };
    },
    { ok: false },
  );
}
