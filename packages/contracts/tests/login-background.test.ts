import { describe, expect, it } from 'vitest';
import {
  hostBrandingSchema,
  LOGIN_BACKGROUND_MAX_BYTES,
  loginBackgroundSchema,
  loginBackgroundUploadBodySchema,
  loginBackgroundUploadIdSchema,
  loginBackgroundUploadSchema,
  loginBackgroundYoutubeBodySchema,
  parseYouTubeVideoId,
  resolveBranding,
  tenantBrandingSchema,
  toHostBranding,
} from '../src/branding';

/**
 * Quick 261217-ody — the login screen's background: the stored shape, the YouTube link parser and the
 * way the brand schemas carry (or omit) it. Every id below is synthetic.
 */

const ID = 'abcDEF123_-';
const YOUTUBE = { type: 'youtube', videoId: ID } as const;
const PHOTO = { type: 'photo', url: 'https://storage.test/a.jpg' } as const;

describe('parseYouTubeVideoId', () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s&list=PL123`,
    `https://m.youtube.com/watch?feature=share&v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=xyz&t=3`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://youtube.com/embed/${ID}`,
    `https://m.youtube.com/embed/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `https://youtube-nocookie.com/embed/${ID}?rel=0`,
    `http://www.youtube.com/watch?v=${ID}`,
    `www.youtube.com/watch?v=${ID}`,
    `youtu.be/${ID}`,
    `  https://youtu.be/${ID}  `,
  ])('reads the id from %s', (input) => {
    expect(parseYouTubeVideoId(input)).toBe(ID);
  });

  it.each([
    `https://youtube.com.evil.test/watch?v=${ID}`,
    `https://evilyoutube.com/watch?v=${ID}`,
    `https://vimeo.com/${ID}`,
    `https://user@youtube.com/watch?v=${ID}`,
    `https://user:pass@youtu.be/${ID}`,
    `https://youtube.com:8443/watch?v=${ID}`,
    `ftp://youtube.com/watch?v=${ID}`,
    `javascript:alert("${ID}")`,
    'https://youtu.be/short',
    `https://youtu.be/${ID}x`,
    `https://www.youtube.com/watch?v=${ID}x`,
    'https://www.youtube.com/watch',
    `https://www.youtube.com/channel/${ID}`,
    'um vídeo qualquer',
    ID,
    '',
  ])('refuses %s', (input) => {
    expect(parseYouTubeVideoId(input)).toBeNull();
  });
});

describe('the stored shape', () => {
  it('a youtube value keeps only type and videoId', () => {
    expect(loginBackgroundSchema.parse({ ...YOUTUBE, url: 'https://x.test' })).toEqual(YOUTUBE);
  });

  it('photo and video take http and https URLs only', () => {
    expect(loginBackgroundSchema.safeParse(PHOTO).success).toBe(true);
    expect(
      loginBackgroundSchema.safeParse({ type: 'video', url: 'http://127.0.0.1:54321/a.mp4' })
        .success,
    ).toBe(true);
    for (const url of ['javascript:alert(1)', 'data:image/png;base64,AAAA', '/relative.jpg']) {
      expect(loginBackgroundSchema.safeParse({ type: 'photo', url }).success).toBe(false);
    }
  });

  it('a video id outside the 11-character alphabet is refused', () => {
    for (const videoId of ['short', `${ID}x`, 'abc"onload=1']) {
      expect(loginBackgroundSchema.safeParse({ type: 'youtube', videoId }).success).toBe(false);
    }
  });

  it('the YouTube body is strict, trimmed, 1 to 500 characters', () => {
    expect(loginBackgroundYoutubeBodySchema.parse({ url: '  x  ' })).toEqual({ url: 'x' });
    for (const body of [{ url: '' }, { url: '   ' }, { url: 'a'.repeat(501) }, {}]) {
      expect(loginBackgroundYoutubeBodySchema.safeParse(body).success).toBe(false);
    }
    expect(loginBackgroundYoutubeBodySchema.safeParse({ url: 'x', tenantId: 'y' }).success).toBe(
      false,
    );
  });
});

describe('the brand carries it', () => {
  it('resolveBranding keeps a valid value and omits the key when absent', () => {
    expect(resolveBranding({ loginBackground: YOUTUBE }).loginBackground).toEqual(YOUTUBE);
    expect('loginBackground' in resolveBranding({})).toBe(false);
    expect(tenantBrandingSchema.parse({}).loginBackground).toBeUndefined();
  });

  it.each([
    { type: 'gif', url: 'https://x.test/a.gif' },
    { type: 'youtube', videoId: 'short' },
    { type: 'photo', url: 'javascript:alert(1)' },
    'https://youtu.be/abcDEF123_-',
    null,
  ])('reads %j as absent without failing the rest of the brand', (loginBackground) => {
    const resolved = resolveBranding({ logoUrl: 'https://x.test/logo.png', loginBackground });
    expect('loginBackground' in resolved).toBe(false);
    expect(resolved.logoUrl).toBe('https://x.test/logo.png');
  });

  it('toHostBranding omits the key unless asked AND set', () => {
    const set = resolveBranding({ loginBackground: YOUTUBE });
    const unset = resolveBranding({});
    expect('loginBackground' in toHostBranding(set)).toBe(false);
    expect('loginBackground' in toHostBranding(set, { loginBackground: false })).toBe(false);
    expect('loginBackground' in toHostBranding(unset, { loginBackground: true })).toBe(false);
    expect(toHostBranding(set, { loginBackground: true }).loginBackground).toEqual(YOUTUBE);
  });

  it('hostBrandingSchema accepts both forms and drops an unknown type', () => {
    const bare = toHostBranding(resolveBranding({}));
    expect(hostBrandingSchema.safeParse(bare).success).toBe(true);
    expect(hostBrandingSchema.parse({ ...bare, loginBackground: PHOTO }).loginBackground).toEqual(
      PHOTO,
    );
    const unknown = hostBrandingSchema.safeParse({
      ...bare,
      loginBackground: { type: 'lottie', url: 'https://x.test/a.json' },
    });
    expect(unknown.success).toBe(true);
    expect(unknown.data?.loginBackground).toBeUndefined();
  });
});

describe('the file uploads', () => {
  const UUID = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const body = (kind: string, mime: string, size = 10) =>
    loginBackgroundUploadBodySchema.safeParse({ kind, mime, size }).success;

  it('caps a photo at 5 MiB and a video at 20 MiB', () => {
    expect(LOGIN_BACKGROUND_MAX_BYTES).toEqual({ photo: 5 * 1024 * 1024, video: 20 * 1024 * 1024 });
  });

  it('takes jpeg, png and webp as a photo and mp4 as a video, nothing else', () => {
    for (const mime of ['image/jpeg', 'image/png', 'image/webp']) {
      expect(body('photo', mime)).toBe(true);
      expect(body('video', mime)).toBe(false);
    }
    expect(body('video', 'video/mp4')).toBe(true);
    expect(body('photo', 'video/mp4')).toBe(false);
    expect(body('photo', 'image/svg+xml')).toBe(false);
    expect(body('video', 'video/quicktime')).toBe(false);
    expect(body('photo', 'image/png', 0)).toBe(false);
    expect(
      loginBackgroundUploadBodySchema.safeParse({
        kind: 'photo',
        mime: 'image/png',
        size: 1,
        tenantId: 'x',
      }).success,
    ).toBe(false);
  });

  it('binds the extension of an upload id to its kind, with no path separators', () => {
    const ok = (id: string) => loginBackgroundUploadIdSchema.safeParse(id).success;
    for (const ext of ['jpg', 'png', 'webp']) expect(ok(`photo-${UUID}.${ext}`)).toBe(true);
    expect(ok(`video-${UUID}.mp4`)).toBe(true);
    for (const id of [
      `photo-${UUID}.mp4`,
      `video-${UUID}.jpg`,
      `photo-${UUID}.svg`,
      `logo-${UUID}.png`,
      `photo-../${UUID}.png`,
      `photo-${UUID}.png/x`,
      `x/photo-${UUID}.png`,
    ]) {
      expect(ok(id)).toBe(false);
    }
  });

  it('the 201 answer carries the signed token for the resumable upload', () => {
    const answer = {
      uploadId: `video-${UUID}.mp4`,
      signedUrl: 'http://127.0.0.1:54321/x?token=abc',
      path: 't/login-background/x.mp4',
      token: 'abc',
      maxBytes: 1,
      expiresInSeconds: 7200,
    };
    expect(loginBackgroundUploadSchema.parse(answer)).toEqual(answer);
    const { token: _token, ...without } = answer;
    expect(loginBackgroundUploadSchema.safeParse(without).success).toBe(false);
  });
});
