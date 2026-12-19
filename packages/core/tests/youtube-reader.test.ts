import { describe, expect, it, vi } from 'vitest';
import { createAttemptLimiter } from '../server/accounts/rate-limit';
import { ApiError } from '../server/http/api-error';
import {
  OEMBED_ENDPOINT,
  OEMBED_MAX_BODY_BYTES,
  outcomeOfStatus,
  readOembed,
} from '../server/youtube/oembed';
import { readYouTubeLink } from '../server/youtube/reader';

/**
 * 12.12-03 task 1 (VID-09, VID-11 status mapping; D-988, D-1000): the pasted link becomes a read answer through ONE
 * request on the constant oEmbed host, built from an id that passed the contract's regex. The network is a `vi.fn()`
 * injected as `fetchImpl`, so no case here touches YouTube.
 */

const ID = 'dQw4w9WgXcQ';
const WATCH = `https://www.youtube.com/watch?v=${ID}`;
const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';

const answer = (status: number, body?: unknown): Response =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

const okFetch = (body: unknown = { title: 'Aula 1', author_name: 'Canal' }) =>
  vi.fn(async () => answer(200, body));

/** A fresh limiter with a frozen clock, so one tick is one tick. */
const freshLimiter = () => createAttemptLimiter({ max: 30, windowMs: 600_000, now: () => 1 });

const read = (text: string, fetchImpl: typeof fetch, tenantId = TENANT_A) =>
  readYouTubeLink({ tenantId }, text, { fetchImpl, limiter: freshLimiter() });

const refusal = async (promise: Promise<unknown>): Promise<ApiError> => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
};

describe('hostile or empty text never reaches the network (EDGE-VID-09, T-12.12-12)', () => {
  const hostile: Array<[string, string]> = [
    ['an empty text', ''],
    ['a whitespace text', '   \n\t '],
    ['text with no id', 'olha esse video legal'],
    ['a watch link with no v', 'https://www.youtube.com/watch'],
    ['a percent-encoded id in the path', 'https://youtu.be/dQw4w9WgX%63Q'],
    ['a percent-encoded slash in the id', 'https://www.youtube.com/watch?v=dQw4w9WgX%2FQ'],
    ['a full-width look-alike in the id', 'https://www.youtube.com/watch?v=ｄQw4w9WgXcQ'],
    ['a look-alike host', 'https://www.youtube.com.example/watch?v=dQw4w9WgXcQ'],
    ['a host that only ends like youtube', 'https://evilyoutube.com/watch?v=dQw4w9WgXcQ'],
    ['userinfo before the host', 'https://www.youtube.com@evil.example/watch?v=dQw4w9WgXcQ'],
    ['a javascript scheme', 'javascript:alert(1)//youtube.com/watch?v=dQw4w9WgXcQ'],
  ];

  it.each(hostile)(
    '%s answers invalid_link with zero fetch calls and no limiter attempt',
    async (_label, text) => {
      const fetchImpl = vi.fn();
      const limiter = freshLimiter();
      const consume = vi.spyOn(limiter, 'consume');
      const error = await refusal(
        readYouTubeLink({ tenantId: TENANT_A }, text, {
          fetchImpl: fetchImpl as unknown as typeof fetch,
          limiter,
        }),
      );
      expect(error.status).toBe(400);
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.details).toEqual({ videos: 'invalid_link' });
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(consume).not.toHaveBeenCalled();
    },
  );
});

describe('one valid link, one request on the constant host', () => {
  it('sends exactly one GET whose url parameter is the canonical watch URL of the id and nothing else', async () => {
    const fetchImpl = okFetch();
    // The pasted text carries extra parameters and a timestamp: none of it may reach the request.
    await read(`  https://youtu.be/${ID}?si=TRACKING&t=42  `, fetchImpl as unknown as typeof fetch);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url.startsWith(`${OEMBED_ENDPOINT}?`)).toBe(true);
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe(OEMBED_ENDPOINT);
    expect(parsed.searchParams.get('url')).toBe(WATCH);
    expect(parsed.searchParams.get('format')).toBe('json');
    expect([...parsed.searchParams.keys()].sort()).toEqual(['format', 'url']);
    // encodeURIComponent of the watch URL: no raw scheme separator survives in the query.
    expect(url).toContain(`url=${encodeURIComponent(WATCH)}`);
    expect(url).not.toContain('TRACKING');
    expect(init.method).toBe('GET');
    expect(init.redirect).toBe('manual');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('answers the title, the channel name, a long suggestion with no certainty and the cover id', async () => {
    const result = await read(WATCH, okFetch() as unknown as typeof fetch);
    expect(result).toEqual({
      videoId: ID,
      title: 'Aula 1',
      channelName: 'Canal',
      suggestedKind: 'long',
      certainty: 'none',
      coverId: ID,
    });
  });

  it('a pasted /shorts/ path suggests short with certainty url', async () => {
    const result = await read(
      `https://www.youtube.com/shorts/${ID}`,
      okFetch() as unknown as typeof fetch,
    );
    expect(result.suggestedKind).toBe('short');
    expect(result.certainty).toBe('url');
  });
});

describe('the status mapping (D-1000, VID-11)', () => {
  it.each([
    [200, 'ok'],
    [401, 'embedding_off'],
    [404, 'not_found'],
    [400, 'not_found'],
    [403, 'could_not_read'],
    [429, 'could_not_read'],
    [500, 'could_not_read'],
    [301, 'could_not_read'],
  ] as const)('outcomeOfStatus(%i) is %s', (status, kind) => {
    expect(outcomeOfStatus(status)).toBe(kind);
  });

  it.each([
    [401, 'embedding_off'],
    [404, 'not_found'],
    [400, 'not_found'],
  ] as const)('a %i answer closes the import with videos: %s', async (status, reason) => {
    const fetchImpl = vi.fn(async () => answer(status));
    const error = await refusal(read(WATCH, fetchImpl as unknown as typeof fetch));
    expect(error.status).toBe(400);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.details).toEqual({ videos: reason });
  });

  it.each([403, 429, 500, 301])('a %i answer is a normal answer with no title', async (status) => {
    const fetchImpl = vi.fn(async () => answer(status));
    const result = await read(WATCH, fetchImpl as unknown as typeof fetch);
    expect(result.titleUnavailable).toBe(true);
    expect(result.title).toBeUndefined();
    expect(result.channelName).toBeUndefined();
    expect(result.videoId).toBe(ID);
    // Nothing is followed: a redirect is one request, not two.
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('a rejected fetch and a timeout answer the could-not-read shape', async () => {
    const rejected = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const timedOut = vi.fn(async () => {
      throw new DOMException('The operation timed out', 'TimeoutError');
    });
    for (const fetchImpl of [rejected, timedOut]) {
      const result = await read(WATCH, fetchImpl as unknown as typeof fetch);
      expect(result.titleUnavailable).toBe(true);
      expect(result.title).toBeUndefined();
    }
  });
});

describe('what is read from the answer (T-12.12-16)', () => {
  it('keeps only the title and the channel name: the markup field and other keys are dropped', async () => {
    const fetchImpl = okFetch({
      title: '  Aula 1  ',
      author_name: 'Canal',
      html: '<iframe src="https://evil.example"></iframe>',
      thumbnail_url: 'https://i.ytimg.com/x.jpg',
      provider_name: 'YouTube',
    });
    const result = await read(WATCH, fetchImpl as unknown as typeof fetch);
    expect(result.title).toBe('Aula 1');
    expect(result.channelName).toBe('Canal');
    expect(Object.keys(result).sort()).toEqual(
      ['certainty', 'channelName', 'coverId', 'suggestedKind', 'title', 'videoId'].sort(),
    );
    expect(JSON.stringify(result)).not.toContain('iframe');
    expect(JSON.stringify(result)).not.toContain('evil.example');
  });

  it('a 200 with no title (or an empty one) still means available, with titleUnavailable', async () => {
    for (const body of [{ author_name: 'Canal' }, { title: '   ', author_name: 'Canal' }, {}]) {
      const result = await read(WATCH, okFetch(body) as unknown as typeof fetch);
      expect(result.titleUnavailable).toBe(true);
      expect(result.title).toBeUndefined();
    }
  });

  it('a title that is not a string is ignored, not a failure', async () => {
    const result = await read(
      WATCH,
      okFetch({ title: 42, author_name: 'Canal' }) as unknown as typeof fetch,
    );
    expect(result.title).toBeUndefined();
    expect(result.channelName).toBe('Canal');
  });

  it('a body that is not JSON or not an object answers the could-not-read shape', async () => {
    for (const raw of ['<html>nope</html>', 'null', '[1,2]', '"text"']) {
      const fetchImpl = vi.fn(async () => new Response(raw, { status: 200 }));
      const result = await read(WATCH, fetchImpl as unknown as typeof fetch);
      expect(result.titleUnavailable).toBe(true);
    }
  });

  it('a body over 65536 bytes is could_not_read, and exactly 65536 is read', async () => {
    const sized = (bytes: number) => {
      const head = '{"title":"Grande","pad":"';
      const tail = '"}';
      return head + 'x'.repeat(bytes - head.length - tail.length) + tail;
    };
    const exact = sized(OEMBED_MAX_BODY_BYTES);
    expect(new TextEncoder().encode(exact).byteLength).toBe(OEMBED_MAX_BODY_BYTES);
    const atLimit = await readOembed(
      ID,
      (async () => new Response(exact, { status: 200 })) as typeof fetch,
    );
    expect(atLimit).toEqual({ kind: 'ok', title: 'Grande' });
    const over = sized(OEMBED_MAX_BODY_BYTES + 1);
    const tooBig = await readOembed(
      ID,
      (async () => new Response(over, { status: 200 })) as typeof fetch,
    );
    expect(tooBig).toEqual({ kind: 'could_not_read' });
  });

  it('readOembed re-checks the id and makes no request for a bad one', async () => {
    const fetchImpl = vi.fn();
    for (const bad of ['', 'short', 'dQw4w9WgXc/', `${ID}x`, 'https://www.youtube.com/watch?v=x']) {
      expect(await readOembed(bad, fetchImpl as unknown as typeof fetch)).toEqual({
        kind: 'could_not_read',
      });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('the outbound read limiter (VID-09, EDGE-VID-09 concurrency)', () => {
  it('admits 30 simultaneous reads, refuses the 31st with RATE_LIMITED and makes no new request', async () => {
    const fetchImpl = okFetch();
    const limiter = freshLimiter();
    const deps = { fetchImpl: fetchImpl as unknown as typeof fetch, limiter };
    const settled = await Promise.allSettled(
      Array.from({ length: 31 }, () => readYouTubeLink({ tenantId: TENANT_A }, WATCH, deps)),
    );
    expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(30);
    const refused = settled.filter((r) => r.status === 'rejected');
    expect(refused).toHaveLength(1);
    const error = (refused[0] as PromiseRejectedResult).reason as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(429);
    expect(error.code).toBe('RATE_LIMITED');
    expect(fetchImpl).toHaveBeenCalledTimes(30);
  });

  it('a second tenant has its own bucket', async () => {
    const fetchImpl = okFetch();
    const limiter = freshLimiter();
    const deps = { fetchImpl: fetchImpl as unknown as typeof fetch, limiter };
    for (let i = 0; i < 30; i += 1) await readYouTubeLink({ tenantId: TENANT_A }, WATCH, deps);
    await refusal(readYouTubeLink({ tenantId: TENANT_A }, WATCH, deps));
    const other = await readYouTubeLink({ tenantId: TENANT_B }, WATCH, deps);
    expect(other.videoId).toBe(ID);
  });
});
