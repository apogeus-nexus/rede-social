// @vitest-environment happy-dom
import { LOGIN_BACKGROUND_MAX_BYTES } from '@rede-social/contracts/branding';
import { RESUMABLE_THRESHOLD_BYTES } from '@rede-social/contracts/media';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Quick 261217-ody — one login background upload, with the two server actions injected and the three
 * transfer seams of `lib/upload` stubbed. Every id, key and token is synthetic.
 */

const transfer = vi.hoisted(() => ({
  put: vi.fn(),
  tus: vi.fn(),
  normalise: vi.fn(),
}));

vi.mock('@/lib/upload', () => ({
  uploadToSignedUrl: transfer.put,
  uploadResumable: transfer.tus,
  normaliseImage: transfer.normalise,
}));

const { loginBackgroundUploadErrorKey, runLoginBackgroundUpload, youtubeBackgroundSrc } =
  await import('./login-background');

function sizedFile(name: string, type: string, size: number): File {
  const file = new File([new Uint8Array(1)], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

const UPLOAD = {
  uploadId: 'video-00000000-0000-4000-8000-000000000001.mp4',
  signedUrl: 'http://127.0.0.1:54321/storage/v1/object/upload/sign/login-background/x?token=t',
  token: 'signed-token',
  path: 'tenant/login-background/x.mp4',
  maxBytes: LOGIN_BACKGROUND_MAX_BYTES.video,
};

const SAVED = { type: 'video', url: 'https://example.test/x.mp4' } as const;

function actions() {
  return {
    start: vi.fn(async () => ({ ok: true as const, upload: UPLOAD })),
    complete: vi.fn(async () => ({ ok: true as const, background: SAVED })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  transfer.put.mockResolvedValue({ ok: true });
  transfer.tus.mockResolvedValue({ ok: true });
  transfer.normalise.mockImplementation(async (file: File) => file);
});

describe('youtubeBackgroundSrc', () => {
  it('builds the muted looping player from an id and refuses anything else', () => {
    expect(youtubeBackgroundSrc('abcDEF123_-')).toContain(
      'https://www.youtube-nocookie.com/embed/abcDEF123_-?autoplay=1&mute=1&loop=1',
    );
    expect(youtubeBackgroundSrc('"><script>')).toBeNull();
  });
});

describe('runLoginBackgroundUpload', () => {
  it('a video that is not MP4 or is over the cap is refused with no request', async () => {
    const given = actions();
    await expect(
      runLoginBackgroundUpload({
        kind: 'video',
        file: sizedFile('a.mov', 'video/quicktime', 10),
        actions: given,
      }),
    ).resolves.toEqual({ ok: false, code: 'type' });
    await expect(
      runLoginBackgroundUpload({
        kind: 'video',
        file: sizedFile('a.mp4', 'video/mp4', LOGIN_BACKGROUND_MAX_BYTES.video + 1),
        actions: given,
      }),
    ).resolves.toEqual({ ok: false, code: 'size' });
    expect(given.start).not.toHaveBeenCalled();
    expect(transfer.put).not.toHaveBeenCalled();
    expect(transfer.tus).not.toHaveBeenCalled();
  });

  it('a small video: start with its metadata, plain PUT, then complete', async () => {
    const given = actions();
    const file = sizedFile('a.mp4', 'video/mp4', RESUMABLE_THRESHOLD_BYTES);
    const onProcessing = vi.fn();
    await expect(
      runLoginBackgroundUpload({ kind: 'video', file, actions: given, onProcessing }),
    ).resolves.toEqual({ ok: true, background: SAVED });
    expect(given.start).toHaveBeenCalledWith({
      kind: 'video',
      mime: 'video/mp4',
      size: RESUMABLE_THRESHOLD_BYTES,
    });
    expect(transfer.put).toHaveBeenCalledWith(
      UPLOAD.signedUrl,
      file,
      expect.objectContaining({ mime: 'video/mp4' }),
    );
    expect(transfer.tus).not.toHaveBeenCalled();
    expect(onProcessing).toHaveBeenCalled();
    expect(given.complete).toHaveBeenCalledWith(UPLOAD.uploadId);
  });

  it('above 6 MiB: TUS into the login-background bucket with no resume', async () => {
    const given = actions();
    const file = sizedFile('a.mp4', 'video/mp4', RESUMABLE_THRESHOLD_BYTES + 1);
    await runLoginBackgroundUpload({ kind: 'video', file, actions: given });
    expect(transfer.tus).toHaveBeenCalledWith(
      UPLOAD,
      file,
      expect.objectContaining({ mime: 'video/mp4' }),
      { bucket: 'login-background', resume: false },
    );
    expect(transfer.put).not.toHaveBeenCalled();
  });

  it('a photo is prepared under the photo cap, and the prepared file is what is sent', async () => {
    const given = actions();
    const picked = sizedFile('a.heic', 'image/heic', 9 * 1024 * 1024);
    const prepared = sizedFile('a.jpg', 'image/jpeg', 1024);
    transfer.normalise.mockResolvedValue(prepared);
    await runLoginBackgroundUpload({ kind: 'photo', file: picked, actions: given });
    expect(transfer.normalise).toHaveBeenCalledWith(picked, {
      maxBytes: LOGIN_BACKGROUND_MAX_BYTES.photo,
      maxSide: 2560,
      mimes: ['image/jpeg', 'image/png', 'image/webp'],
    });
    expect(given.start).toHaveBeenCalledWith({ kind: 'photo', mime: 'image/jpeg', size: 1024 });
    expect(transfer.put).toHaveBeenCalledWith(UPLOAD.signedUrl, prepared, expect.anything());
  });

  it('a photo the browser cannot decode is the type error, with no request', async () => {
    const given = actions();
    transfer.normalise.mockRejectedValue(new Error('image decode failed'));
    await expect(
      runLoginBackgroundUpload({
        kind: 'photo',
        file: sizedFile('a.heic', 'image/heic', 10),
        actions: given,
      }),
    ).resolves.toEqual({ ok: false, code: 'type' });
    expect(given.start).not.toHaveBeenCalled();
  });

  it('each refusal stops the sequence with its code', async () => {
    const file = sizedFile('a.mp4', 'video/mp4', 10);

    const refused = actions();
    refused.start.mockResolvedValue({ ok: false, code: 'size' } as never);
    await expect(
      runLoginBackgroundUpload({ kind: 'video', file, actions: refused }),
    ).resolves.toEqual({ ok: false, code: 'size' });
    expect(transfer.put).not.toHaveBeenCalled();

    for (const [reason, code] of [
      ['transfer', 'transfer'],
      ['too_large', 'size'],
    ] as const) {
      const given = actions();
      transfer.put.mockResolvedValue({ ok: false, reason });
      await expect(
        runLoginBackgroundUpload({ kind: 'video', file, actions: given }),
      ).resolves.toEqual({ ok: false, code });
      expect(given.complete).not.toHaveBeenCalled();
    }

    transfer.put.mockResolvedValue({ ok: true });
    const rejected = actions();
    rejected.complete.mockResolvedValue({ ok: false, code: 'format_mismatch' } as never);
    await expect(
      runLoginBackgroundUpload({ kind: 'video', file, actions: rejected }),
    ).resolves.toEqual({ ok: false, code: 'format_mismatch' });
  });

  it('every failure code has a catalog key', () => {
    expect(loginBackgroundUploadErrorKey('type', 'photo')).toBe('errors.type.photo');
    expect(loginBackgroundUploadErrorKey('size', 'video')).toBe('errors.size.video');
    expect(loginBackgroundUploadErrorKey('too_large', 'photo')).toBe('errors.size.photo');
    expect(loginBackgroundUploadErrorKey('not_an_image', 'photo')).toBe('errors.type.photo');
    expect(loginBackgroundUploadErrorKey('format_mismatch', 'video')).toBe('errors.formatMismatch');
    expect(loginBackgroundUploadErrorKey('transfer', 'video')).toBe('errors.transfer');
    expect(loginBackgroundUploadErrorKey('object_missing', 'video')).toBe('errors.objectMissing');
    expect(loginBackgroundUploadErrorKey('generic', 'video')).toBe('errors.generic');
  });
});
