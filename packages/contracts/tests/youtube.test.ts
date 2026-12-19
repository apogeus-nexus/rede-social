import { describe, expect, it } from 'vitest';
import * as branding from '../src/branding';
import * as loginBackground from '../src/login-background';
import {
  parseYouTubeVideoId,
  YOUTUBE_DESCRIPTION_MAX,
  YOUTUBE_DESTINATION_KINDS,
  YOUTUBE_READ_MAX_LINK,
  YOUTUBE_READ_REFUSALS,
  YOUTUBE_RECHECK_COOLDOWN_SECONDS,
  YOUTUBE_TITLE_MAX,
  YOUTUBE_VIDEO_ID_RE,
  YOUTUBE_VIDEO_KINDS,
  youtubeCardSchema,
  youtubeCoverUrl,
  youtubeDescriptionSchema,
  youtubeReadBodySchema,
  youtubeTitleSchema,
} from '../src/youtube';

/**
 * Phase 12.12 plan 01 (D-988, D-998, VID-07): the ONE definition of the YouTube id rule, the caps, the
 * closed vocabularies and the cover URL builder. Every id below is synthetic.
 */

const ID = 'abcDEF123_-';

describe('12.12-01 parseYouTubeVideoId: one definition (D-988)', () => {
  it('is the same function and the same regex through the login-background and branding paths', () => {
    expect(loginBackground.parseYouTubeVideoId).toBe(parseYouTubeVideoId);
    expect(loginBackground.YOUTUBE_VIDEO_ID_RE).toBe(YOUTUBE_VIDEO_ID_RE);
    expect(branding.parseYouTubeVideoId).toBe(parseYouTubeVideoId);
  });

  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s&list=PL123`,
    `https://youtu.be/${ID}`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://youtube.com/embed/${ID}`,
    `www.youtube.com/watch?v=${ID}`,
    `youtu.be/${ID}`,
    `  https://youtu.be/${ID}  `,
  ])('reads the id out of %s', (link) => {
    expect(parseYouTubeVideoId(link)).toBe(ID);
  });

  it.each([
    ['an empty string', ''],
    ['a whitespace-only string', '   \n\t '],
    ['a watch link with no id', 'https://www.youtube.com/watch'],
    ['a youtu.be link with no id', 'https://youtu.be/'],
    ['userinfo', `https://user:pass@www.youtube.com/watch?v=${ID}`],
    ['a port', `https://www.youtube.com:8443/watch?v=${ID}`],
    ['another host', `https://vimeo.com/watch?v=${ID}`],
    ['a look-alike host', `https://www.youtube.com.evil.test/watch?v=${ID}`],
    ['a non-http scheme', `ftp://www.youtube.com/watch?v=${ID}`],
    ['free text', 'um video legal'],
  ])('answers null for %s and never throws', (_name, link) => {
    expect(parseYouTubeVideoId(link)).toBeNull();
  });

  it('accepts exactly 11 characters: 10 and 12 are refused, 11 is read', () => {
    expect(parseYouTubeVideoId('https://youtu.be/abcDEF123_')).toBeNull();
    expect(parseYouTubeVideoId(`https://youtu.be/${ID}`)).toBe(ID);
    expect(parseYouTubeVideoId('https://youtu.be/abcDEF123_-X')).toBeNull();
    expect(YOUTUBE_VIDEO_ID_RE.test('abcDEF123_')).toBe(false);
    expect(YOUTUBE_VIDEO_ID_RE.test(ID)).toBe(true);
    expect(YOUTUBE_VIDEO_ID_RE.test('abcDEF123_-X')).toBe(false);
  });

  it('refuses a character outside the class, a percent-encoded or a full-width look-alike', () => {
    expect(parseYouTubeVideoId('https://youtu.be/abcDEF123_!')).toBeNull();
    expect(parseYouTubeVideoId('https://youtu.be/abcDEF123%5F-')).toBeNull();
    expect(parseYouTubeVideoId('https://youtu.be/ａｂｃDEF123_-')).toBeNull();
    expect(YOUTUBE_VIDEO_ID_RE.test('abcDEF 23_-')).toBe(false);
  });

  it('keeps the case: two ids that differ only by case are two videos', () => {
    expect(parseYouTubeVideoId('https://youtu.be/abcDEF123_-')).toBe('abcDEF123_-');
    expect(parseYouTubeVideoId('https://youtu.be/ABCdef123_-')).toBe('ABCdef123_-');
  });
});

describe('12.12-01 the caps count code points (D-998)', () => {
  const emoji = (n: number) => '😀'.repeat(n);

  it('names the caps as constants', () => {
    expect(YOUTUBE_TITLE_MAX).toBe(100);
    expect(YOUTUBE_DESCRIPTION_MAX).toBe(1000);
  });

  it('accepts 100 emoji in a title and refuses 101 (the database counts with char_length)', () => {
    expect(youtubeTitleSchema.safeParse(emoji(100)).success).toBe(true);
    expect(youtubeTitleSchema.safeParse(emoji(101)).success).toBe(false);
    // 100 emoji are 200 UTF-16 code units: a .length cap would have refused the first one.
    expect(emoji(100).length).toBe(200);
  });

  it('accepts 1000 emoji in a description and refuses 1001', () => {
    expect(youtubeDescriptionSchema.safeParse(emoji(1000)).success).toBe(true);
    expect(youtubeDescriptionSchema.safeParse(emoji(1001)).success).toBe(false);
  });

  it('trims the title and refuses an empty one', () => {
    expect(youtubeTitleSchema.parse('  Aula 1  ')).toBe('Aula 1');
    expect(youtubeTitleSchema.safeParse('   ').success).toBe(false);
  });
});

describe('12.12-01 the closed vocabularies', () => {
  it('are exactly the listed tuples, in that order', () => {
    expect([...YOUTUBE_VIDEO_KINDS]).toEqual(['long', 'short']);
    expect([...YOUTUBE_READ_REFUSALS]).toEqual([
      'invalid_link',
      'not_found',
      'embedding_off',
      'could_not_read',
    ]);
    expect([...YOUTUBE_DESTINATION_KINDS]).toEqual(['lesson', 'live', 'event']);
    expect(YOUTUBE_RECHECK_COOLDOWN_SECONDS).toBe(300);
    expect(YOUTUBE_READ_MAX_LINK).toBe(500);
  });
});

describe('12.12-01 the read body is strict', () => {
  it('trims the link and keeps 1 to 500 characters', () => {
    expect(youtubeReadBodySchema.parse({ url: `  https://youtu.be/${ID}  ` })).toEqual({
      url: `https://youtu.be/${ID}`,
    });
    expect(youtubeReadBodySchema.safeParse({ url: '   ' }).success).toBe(false);
    expect(youtubeReadBodySchema.safeParse({ url: 'a'.repeat(500) }).success).toBe(true);
    expect(youtubeReadBodySchema.safeParse({ url: 'a'.repeat(501) }).success).toBe(false);
  });

  it('refuses an extra key (D-09)', () => {
    expect(youtubeReadBodySchema.safeParse({ url: 'x', extra: 1 }).success).toBe(false);
  });
});

describe('12.12-01 the card schema', () => {
  it('takes a videoId, an optional title and an optional unavailable: true', () => {
    expect(youtubeCardSchema.parse({ videoId: ID })).toEqual({ videoId: ID });
    expect(youtubeCardSchema.parse({ videoId: ID, title: 'Aula', unavailable: true })).toEqual({
      videoId: ID,
      title: 'Aula',
      unavailable: true,
    });
  });

  it('refuses an id that fails the regex, unavailable: false and an extra key', () => {
    expect(youtubeCardSchema.safeParse({ videoId: 'curto' }).success).toBe(false);
    expect(youtubeCardSchema.safeParse({ videoId: ID, unavailable: false }).success).toBe(false);
    expect(youtubeCardSchema.safeParse({ videoId: ID, host: 'evil.test' }).success).toBe(false);
  });
});

describe('12.12-01 youtubeCoverUrl (T-12.12-01)', () => {
  it('builds exactly the two image URLs from a valid id', () => {
    expect(youtubeCoverUrl(ID, 'mqdefault')).toBe(`https://i.ytimg.com/vi/${ID}/mqdefault.jpg`);
    expect(youtubeCoverUrl(ID, 'maxresdefault')).toBe(
      `https://i.ytimg.com/vi/${ID}/maxresdefault.jpg`,
    );
  });

  it('answers null for an id that fails the regex, so admin text never reaches a URL', () => {
    for (const bad of [
      '',
      'curto',
      `${ID}X`,
      '../../etc/passwd',
      'a/b?c=d&e=f',
      'ａｂｃDEF123_-',
    ]) {
      expect(youtubeCoverUrl(bad, 'mqdefault'), bad).toBeNull();
    }
  });

  it('takes no host and offers no other size', () => {
    expect(youtubeCoverUrl.length).toBe(2);
    // @ts-expect-error the 4:3 thumbnail with black bars is not offered (A-UI-13)
    youtubeCoverUrl(ID, 'hqdefault');
  });
});
