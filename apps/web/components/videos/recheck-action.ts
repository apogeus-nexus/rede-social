'use server';

import { YOUTUBE_VIDEO_ID_RE } from '@rede-social/contracts/youtube';
import { apiFetch } from '@/lib/api';

/**
 * A viewer's best-effort ask: "please look at this video again" (Phase 12.12 plan 09, D-1000; T-12.12-52).
 *
 * It posts exactly `{ videoId }` to `/v1/videos/recheck` and carries no verdict, no flag and no text: the
 * server reads YouTube's own answer itself and applies its own cooldown (plans 03 and 05), so one device's
 * error can never decide what every viewer sees. It follows no redirect and never throws: a failed ask
 * changes nothing the viewer sees. Only a short reason word is logged, never the id and never the body.
 */
export async function recheckYouTubeVideoAction(videoId: string): Promise<{ ok: boolean }> {
  if (typeof videoId !== 'string' || !YOUTUBE_VIDEO_ID_RE.test(videoId)) return { ok: false };
  try {
    const response = await apiFetch('/v1/videos/recheck', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ videoId }),
    });
    return { ok: response.ok };
  } catch {
    console.error('videos.recheck_failed', { reason: 'request' });
    return { ok: false };
  }
}
