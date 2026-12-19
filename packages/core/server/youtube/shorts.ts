import { YOUTUBE_VIDEO_ID_RE, type YoutubeVideoKind } from '@rede-social/contracts/youtube';

/**
 * The Short suggestion (Phase 12.12 plan 03, VID-10; D-990). Three rules, in this order:
 *
 * (a) the pasted path starts with `/shorts/`: `short`, certainty `url`;
 * (b) otherwise ONE `HEAD` on the Shorts URL of the validated id, redirects not followed and a 3 second limit: a 200
 *     means `short`, a 3xx whose `Location` header holds `/watch?v=` means `long`, both certainty `probe`;
 * (c) anything else (a consent page, a 429, a timeout, a network error, a missing header) is `long` with certainty
 *     `none`, and the web then shows the choice with no suggestion tag.
 *
 * The probe is advisory: it is undocumented upstream behaviour (EDGE-VID-10), so any deviation falls to rule (c) and a
 * changed upstream degrades to "no suggestion", never to a blocked import. The administrator always confirms the kind.
 * The `Location` value is read as a string and never fetched. Only the constant host and an id that passed
 * `YOUTUBE_VIDEO_ID_RE` reach the network (T-12.12-12), and this file writes no log line.
 */

/** The constant Shorts URL base the probe is built on: this plus a validated id. */
export const SHORTS_URL_BASE = 'https://www.youtube.com/shorts/';

export const SHORT_PROBE_TIMEOUT_MS = 3000;

export type KindCertainty = 'url' | 'probe' | 'none';

/** What the probe said: a Short, a long video, or nothing usable. */
export type ShortProbe = { kind: 'short' | 'long' | 'unknown' };

/** True when the pasted text's path starts with `/shorts/`. Called only for text that already parsed as a YouTube link. */
export function pathIsShorts(text: string): boolean {
  const trimmed = text.trim();
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    return url.pathname.startsWith('/shorts/');
  } catch {
    return false;
  }
}

/** Rule (b): one HEAD, never followed. An id that fails the regex makes no request. */
export async function probeShort(
  videoId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ShortProbe> {
  if (!YOUTUBE_VIDEO_ID_RE.test(videoId)) return { kind: 'unknown' };
  try {
    const response = await fetchImpl(`${SHORTS_URL_BASE}${videoId}`, {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(SHORT_PROBE_TIMEOUT_MS),
    });
    const status = response.status;
    const location = response.headers.get('location');
    try {
      await response.body?.cancel();
    } catch {
      // nothing to free
    }
    if (status === 200) return { kind: 'short' };
    if (status >= 300 && status < 400 && location?.includes('/watch?v=')) {
      return { kind: 'long' };
    }
    return { kind: 'unknown' };
  } catch {
    return { kind: 'unknown' };
  }
}

/** The three rules, in order. */
export function suggestKind(input: { pathIsShorts: boolean; probe: ShortProbe }): {
  kind: YoutubeVideoKind;
  certainty: KindCertainty;
} {
  if (input.pathIsShorts) return { kind: 'short', certainty: 'url' };
  if (input.probe.kind === 'short') return { kind: 'short', certainty: 'probe' };
  if (input.probe.kind === 'long') return { kind: 'long', certainty: 'probe' };
  return { kind: 'long', certainty: 'none' };
}
