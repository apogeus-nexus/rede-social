import { YOUTUBE_VIDEO_ID_RE } from '@rede-social/contracts/youtube';
import { z } from 'zod';

/**
 * The server's one read of YouTube's public oEmbed endpoint (Phase 12.12 plan 03, VID-09, VID-11; D-988, D-1000).
 *
 * The only values that ever reach the network are the two constant strings below and an 11-character id that
 * passed `YOUTUBE_VIDEO_ID_RE`: text typed by an administrator or a member is never passed to `fetch`, never
 * concatenated into a URL (T-12.12-12). The request does not follow redirects, stops after 4 seconds, reads at
 * most 64 KB of the answer and keeps two fields of it, the title and the channel name; the markup field that
 * oEmbed also offers is third-party content and is never read or returned (T-12.12-16). This file writes no
 * log line (T-12.12-15).
 *
 * The network is injected (`fetchImpl`), so every rule is proved without YouTube.
 */

/** The constant oEmbed host. */
export const OEMBED_ENDPOINT = 'https://www.youtube.com/oembed';
/** The canonical watch URL the oEmbed `url` parameter is built from: this base plus a validated id. */
export const WATCH_URL_BASE = 'https://www.youtube.com/watch?v=';

export const OEMBED_TIMEOUT_MS = 4000;
export const OEMBED_MAX_BODY_BYTES = 65536;

/** What one read of oEmbed means. `could_not_read` never refuses an import and never changes a stored flag. */
export type OembedOutcome =
  | { kind: 'ok'; title?: string; channelName?: string }
  | { kind: 'embedding_off' }
  | { kind: 'not_found' }
  | { kind: 'could_not_read' };

export type OembedKind = OembedOutcome['kind'];

/**
 * D-1000 and VID-11: the closed mapping from the HTTP status to an outcome. 200 is available; 401 is "the owner
 * switched embedding off"; 404 and 400 are "no such video" (private, deleted or malformed); everything else (403,
 * 429, 5xx, a 3xx because redirects are not followed) says nothing about the video.
 */
export function outcomeOfStatus(status: number): OembedKind {
  if (status === 200) return 'ok';
  if (status === 401) return 'embedding_off';
  if (status === 404 || status === 400) return 'not_found';
  return 'could_not_read';
}

/** Only these two keys survive; any other key (the markup field included) is dropped by the parse. */
const oembedBodySchema = z.object({
  title: z.string().optional().catch(undefined),
  author_name: z.string().optional().catch(undefined),
});

/** Reads the body up to `limit` bytes; `null` when it is longer, empty of a stream, or fails. */
async function readCapped(response: Response, limit: number): Promise<string | null> {
  const stream = response.body;
  if (!stream) return null;
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(joined);
}

const cleaned = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

/** Frees the connection of an answer whose body is not read. */
async function discard(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // nothing to free
  }
}

/**
 * One oEmbed read of a video id. An argument that is not an 11-character id answers `could_not_read` with no request
 * (defence in depth: a caller bug never reaches the network). Any thrown error, timeout or unreadable body is
 * `could_not_read`.
 */
export async function readOembed(
  videoId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OembedOutcome> {
  if (!YOUTUBE_VIDEO_ID_RE.test(videoId)) return { kind: 'could_not_read' };
  const url = `${OEMBED_ENDPOINT}?format=json&url=${encodeURIComponent(`${WATCH_URL_BASE}${videoId}`)}`;
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(OEMBED_TIMEOUT_MS),
    });
    const kind = outcomeOfStatus(response.status);
    if (kind !== 'ok') {
      await discard(response);
      return { kind };
    }
    const text = await readCapped(response, OEMBED_MAX_BODY_BYTES);
    if (text === null) return { kind: 'could_not_read' };
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return { kind: 'could_not_read' };
    }
    const parsed = oembedBodySchema.safeParse(json);
    if (!parsed.success) return { kind: 'could_not_read' };
    const title = cleaned(parsed.data.title);
    const channelName = cleaned(parsed.data.author_name);
    return {
      kind: 'ok',
      ...(title ? { title } : {}),
      ...(channelName ? { channelName } : {}),
    };
  } catch {
    return { kind: 'could_not_read' };
  }
}
