import { vi } from 'vitest';

/**
 * Phase 12.12: the integration suites that reach the kernel's YouTube reader must NEVER call the real YouTube.
 * `installYoutubeFetch()` replaces `globalThis.fetch` for the host `www.youtube.com` only (oEmbed and the Shorts
 * HEAD probe) and passes every other request (GoTrue sign-in, Supabase) through to the ORIGINAL fetch unchanged.
 * A request to any other `www.youtube.com` URL throws, so a code path that wandered off the two known requests
 * fails the test instead of reaching the network.
 *
 * What the stub answers is set per video id: `state.oembed.set(id, 404)` makes oEmbed answer 404 for that id,
 * `state.shorts.set(id, 200)` makes the `/shorts/{id}` probe answer 200 (a Short). The defaults are 200 and 303.
 */

export type YoutubeCall = { url: string; method: string };

export type YoutubeFetchState = {
  /** The status oEmbed answers per video id; ids not listed get `defaultOembed`. */
  oembed: Map<string, number>;
  defaultOembed: number;
  /** The status the `/shorts/{id}` HEAD probe answers per id; ids not listed get `defaultShorts` (303: not a Short). */
  shorts: Map<string, number>;
  defaultShorts: number;
  /** Every request that reached `www.youtube.com` (the stub answered it). */
  calls: YoutubeCall[];
};

export function installYoutubeFetch(): { state: YoutubeFetchState; restore: () => void } {
  const real = globalThis.fetch;
  const state: YoutubeFetchState = {
    oembed: new Map(),
    defaultOembed: 200,
    shorts: new Map(),
    defaultShorts: 303,
    calls: [],
  };
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : (input as Request).url;
    if (!url.startsWith('https://www.youtube.com/')) return real(input, init);

    const method = (init?.method ?? 'GET').toUpperCase();
    state.calls.push({ url, method });
    if (url.startsWith('https://www.youtube.com/oembed?')) {
      const watch = new URL(url).searchParams.get('url') ?? '';
      const id = new URL(watch).searchParams.get('v') ?? '';
      const status = state.oembed.get(id) ?? state.defaultOembed;
      if (status !== 200) return new Response(null, { status });
      return Response.json({
        title: `Título de ${id}`,
        author_name: 'Canal de teste',
        // The markup field must never be returned by the API (T-12.12-16).
        html: '<iframe src="https://example.invalid/"></iframe>',
      });
    }
    const shorts = /^https:\/\/www\.youtube\.com\/shorts\/([A-Za-z0-9_-]{11})$/.exec(url);
    if (shorts && method === 'HEAD') {
      const status = state.shorts.get(shorts[1] ?? '') ?? state.defaultShorts;
      return new Response(null, {
        status,
        ...(status >= 300 && status < 400 ? { headers: { location: '/watch?v=x' } } : {}),
      });
    }
    throw new Error(`the test stub does not know the YouTube request ${method} ${url}`);
  });
  return { state, restore: () => spy.mockRestore() };
}
