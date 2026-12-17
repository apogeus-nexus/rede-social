import { describe, expect, it } from 'vitest';
import {
  assertLoginBackgroundKey,
  buildLoginBackgroundUploadId,
  isMp4,
  LOGIN_BACKGROUND_BUCKET,
  loginBackgroundKeyFromPublicUrl,
  loginBackgroundObjectKey,
  parseLoginBackgroundUploadId,
} from '../server/branding/login-background';

/**
 * Quick 261217-ody: the pure key, id and signature helpers of the `login-background` bucket. Every
 * Storage call of the capability goes through `assertLoginBackgroundKey` first (T-ody-03).
 */

const TENANT = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const ORIGIN = 'http://127.0.0.1:54321';
const PUBLIC = `${ORIGIN}/storage/v1/object/public/${LOGIN_BACKGROUND_BUCKET}/`;
const UUID = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('keys', () => {
  it('a key sits under the tenant prefix of the capability', () => {
    const key = loginBackgroundObjectKey(TENANT, UUID, 'mp4');
    expect(key).toBe(`${TENANT}/login-background/${UUID}.mp4`);
    expect(() => assertLoginBackgroundKey(key, TENANT)).not.toThrow();
  });

  it('refuses another tenant, another prefix and any traversal', () => {
    for (const key of [
      `${OTHER}/login-background/a.mp4`,
      `${TENANT}/branding/a.png`,
      `${TENANT}/login-background/`,
      `${TENANT}/login-background/../../${OTHER}/a.png`,
      `${TENANT}/login-background//a.png`,
      `${TENANT}/login-background/a\\b.png`,
    ]) {
      expect(() => assertLoginBackgroundKey(key, TENANT)).toThrow();
    }
    expect(() => assertLoginBackgroundKey('/login-background/a.png', '')).toThrow();
  });
});

describe('upload ids', () => {
  it('round-trips kind, uuid, extension and mime', () => {
    for (const [kind, ext, mime] of [
      ['photo', 'jpg', 'image/jpeg'],
      ['photo', 'png', 'image/png'],
      ['photo', 'webp', 'image/webp'],
      ['video', 'mp4', 'video/mp4'],
    ] as const) {
      const id = buildLoginBackgroundUploadId(kind, ext);
      const parsed = parseLoginBackgroundUploadId(id);
      expect(parsed).toMatchObject({ kind, ext, mime });
      expect(id).toBe(`${kind}-${parsed?.uuid}.${ext}`);
    }
  });

  it('answers null for an extension of the other kind or anything else', () => {
    for (const id of [`photo-${UUID}.mp4`, `video-${UUID}.jpg`, `logo-${UUID}.png`, 'photo', '']) {
      expect(parseLoginBackgroundUploadId(id)).toBeNull();
    }
  });
});

describe('loginBackgroundKeyFromPublicUrl', () => {
  it("answers the key of this tenant's own public URL in this origin only", () => {
    const key = loginBackgroundObjectKey(TENANT, UUID, 'png');
    expect(loginBackgroundKeyFromPublicUrl(`${PUBLIC}${key}`, TENANT, ORIGIN)).toBe(key);
    for (const url of [
      `https://elsewhere.example/storage/v1/object/public/login-background/${key}`,
      `${ORIGIN}/storage/v1/object/public/branding/${key}`,
      `${PUBLIC}${loginBackgroundObjectKey(OTHER, UUID, 'png')}`,
      '/relative.png',
      null,
      undefined,
    ]) {
      expect(loginBackgroundKeyFromPublicUrl(url, TENANT, ORIGIN)).toBeNull();
    }
  });
});

describe('isMp4', () => {
  const box = (type: string, brand: string) =>
    Buffer.concat([
      Buffer.from([0, 0, 0, 0x18]),
      Buffer.from(type, 'ascii'),
      Buffer.from(brand, 'ascii'),
      Buffer.alloc(12),
    ]);

  it('accepts an ftyp box of an MP4 brand', () => {
    for (const brand of ['isom', 'mp42', 'avc1', 'M4V ']) {
      expect(isMp4(box('ftyp', brand))).toBe(true);
    }
  });

  it('refuses QuickTime, another box, a short buffer and an image', () => {
    expect(isMp4(box('ftyp', 'qt  '))).toBe(false);
    expect(isMp4(box('moov', 'isom'))).toBe(false);
    expect(isMp4(Buffer.from('ftyp'))).toBe(false);
    expect(isMp4(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toBe(
      false,
    );
  });
});
