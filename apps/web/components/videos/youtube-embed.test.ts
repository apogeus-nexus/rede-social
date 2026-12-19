import { describe, expect, it } from 'vitest';
import { YOUTUBE_EMBED_HOST, youtubeEmbedUrl } from './youtube-embed';

/**
 * 12.12-09 task 1 (VID-28, UI-D-1019, UI-D-1052; T-12.12-49): the one frame URL builder. Nothing but an id
 * that passed the 11-character rule and an http(s) origin reaches an address.
 */
const ID = 'abcDEF123_-';
const ORIGIN = 'https://app.example.test';

describe('youtubeEmbedUrl', () => {
  it('builds the privacy-host embed URL with the player parameters and the page origin', () => {
    const url = new URL(youtubeEmbedUrl(ID, { origin: ORIGIN }) as string);
    expect(url.origin).toBe(YOUTUBE_EMBED_HOST);
    expect(url.hostname).toBe('www.youtube-nocookie.com');
    expect(url.pathname).toBe(`/embed/${ID}`);
    expect(url.searchParams.get('enablejsapi')).toBe('1');
    expect(url.searchParams.get('playsinline')).toBe('1');
    expect(url.searchParams.get('rel')).toBe('0');
    expect(url.searchParams.get('origin')).toBe(ORIGIN);
    expect(youtubeEmbedUrl(ID, { origin: ORIGIN })).toContain(
      'origin=https%3A%2F%2Fapp.example.test',
    );
    expect(url.searchParams.has('autoplay')).toBe(false);
    expect(url.searchParams.has('loop')).toBe(false);
  });

  it('adds autoplay only when asked, and loop with the playlist of the same id', () => {
    const auto = new URL(youtubeEmbedUrl(ID, { origin: ORIGIN, autoplay: true }) as string);
    expect(auto.searchParams.get('autoplay')).toBe('1');
    const loop = new URL(youtubeEmbedUrl(ID, { origin: ORIGIN, loop: true }) as string);
    expect(loop.searchParams.get('loop')).toBe('1');
    expect(loop.searchParams.get('playlist')).toBe(ID);
  });

  it('answers null for an id that is not exactly 11 characters of the id alphabet', () => {
    for (const bad of [
      'abcDEF123_',
      'abcDEF123_-x',
      'abcDEF 123_',
      'abcDEF/123_',
      'abcDEF.123_',
      'abcDEFé123_',
      '',
      '   ',
      'https://www.youtube.com/watch?v=abcDEF123_-',
    ]) {
      expect(youtubeEmbedUrl(bad, { origin: ORIGIN }), bad).toBeNull();
    }
  });

  it('answers null for an origin that is not an http or https origin', () => {
    for (const bad of ['javascript:alert(1)', 'ftp://x', '', 'not a url', 'data:text/html,x']) {
      expect(youtubeEmbedUrl(ID, { origin: bad }), bad).toBeNull();
    }
    expect(youtubeEmbedUrl(ID, { origin: 'http://localhost:3000' })).toContain(
      'origin=http%3A%2F%2Flocalhost%3A3000',
    );
  });

  it('keeps only the origin of a longer address (no path or query leaks into the frame URL)', () => {
    const url = new URL(
      youtubeEmbedUrl(ID, { origin: 'https://app.example.test/some/path?x=1#h' }) as string,
    );
    expect(url.searchParams.get('origin')).toBe('https://app.example.test');
  });
});
