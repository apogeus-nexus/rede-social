import {
  type BrandingUploadIssue,
  LOGIN_BACKGROUND_BUCKET,
  LOGIN_BACKGROUND_MAX_BYTES,
  LOGIN_BACKGROUND_PHOTO_MIMES,
  LOGIN_BACKGROUND_VIDEO_MIMES,
  type LoginBackground,
  type LoginBackgroundUploadKind,
  YOUTUBE_VIDEO_ID_RE,
} from '@rede-social/contracts/branding';
import { RESUMABLE_THRESHOLD_BYTES } from '@rede-social/contracts/media';
import type {
  completeLoginBackgroundUploadAction,
  startLoginBackgroundUploadAction,
} from '@/app/(app)/configuracoes/marca/actions';
import { normaliseImage, uploadResumable, uploadToSignedUrl } from '@/lib/upload';

/**
 * The login screen's background on the web (quick 261217-ody). Client-safe: the public layout (server)
 * and the Marca card (client) both build the player's URL here.
 */

/**
 * The muted, looping, control-less player of one video, or `null` for anything that is not an
 * 11-character id. The id is the ONLY stored text that reaches the URL. Muted plus `playsinline` is
 * what lets a browser autoplay; `playlist` repeating the id is YouTube's loop switch.
 */
export function youtubeBackgroundSrc(videoId: string): string | null {
  if (!YOUTUBE_VIDEO_ID_RE.test(videoId)) return null;
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=1&loop=1&playlist=${videoId}&controls=0&playsinline=1&rel=0&disablekb=1`;
}

/** A background photo covers a whole screen; the server refuses a side above 4096 px. */
const PHOTO_MAX_SIDE = 2560;

/** The two server actions of an upload (start mints the URL, complete records the object). */
export type LoginBackgroundUploadActions = {
  start: typeof startLoginBackgroundUploadAction;
  complete: typeof completeLoginBackgroundUploadAction;
};

/** Every way one upload can fail, in the vocabulary the card translates. */
export type LoginBackgroundUploadFailure =
  | 'type'
  | 'size'
  | 'transfer'
  | 'generic'
  | BrandingUploadIssue;

export type LoginBackgroundUploadOutcome =
  | { ok: true; background: LoginBackground | null }
  | { ok: false; code: LoginBackgroundUploadFailure };

/**
 * The file that will be sent. A video goes as picked or not at all (nothing converts it); a photo in
 * another format, over the cap or over `PHOTO_MAX_SIDE` is re-encoded to JPEG in the browser, and one
 * the browser cannot decode is the type error.
 */
async function prepare(
  kind: LoginBackgroundUploadKind,
  file: File,
): Promise<File | 'type' | 'size'> {
  const cap = LOGIN_BACKGROUND_MAX_BYTES[kind];
  if (kind === 'video') {
    const mimes: readonly string[] = LOGIN_BACKGROUND_VIDEO_MIMES;
    if (!mimes.includes(file.type)) return 'type';
    return file.size > cap ? 'size' : file;
  }
  try {
    const photo = await normaliseImage(file, {
      maxBytes: cap,
      maxSide: PHOTO_MAX_SIDE,
      mimes: LOGIN_BACKGROUND_PHOTO_MIMES,
    });
    return photo.size > cap ? 'size' : photo;
  } catch {
    return 'type';
  }
}

/**
 * One signed upload of the login background: check or prepare the file (no request on a refusal) →
 * `start` → the browser sends the bytes straight to Storage (a plain PUT up to 6 MiB, TUS above it) →
 * `complete`. TUS never resumes here: each `start` mints a new object key. The signed URL and token
 * live in this call only.
 */
export async function runLoginBackgroundUpload({
  kind,
  file,
  actions,
  onProgress,
  onProcessing,
}: {
  kind: LoginBackgroundUploadKind;
  file: File;
  actions: LoginBackgroundUploadActions;
  onProgress?: (percent: number) => void;
  /** The bytes arrived; the API is verifying the object. */
  onProcessing?: () => void;
}): Promise<LoginBackgroundUploadOutcome> {
  const prepared = await prepare(kind, file);
  if (typeof prepared === 'string') return { ok: false, code: prepared };
  const mime = prepared.type.toLowerCase();

  const started = await actions.start({ kind, mime, size: prepared.size });
  if (!started.ok) return { ok: false, code: started.code };

  const transfer = { mime, onProgress };
  const sent =
    prepared.size <= RESUMABLE_THRESHOLD_BYTES
      ? await uploadToSignedUrl(started.upload.signedUrl, prepared, transfer)
      : await uploadResumable(started.upload, prepared, transfer, {
          bucket: LOGIN_BACKGROUND_BUCKET,
          resume: false,
        });
  if (!sent.ok) return { ok: false, code: sent.reason === 'too_large' ? 'size' : 'transfer' };

  onProcessing?.();
  const completed = await actions.complete(started.upload.uploadId);
  if (!completed.ok) return { ok: false, code: completed.code };
  return { ok: true, background: completed.background };
}

/** The catalog key (`admin.loginBackground.*`) of a failure. */
export function loginBackgroundUploadErrorKey(
  code: LoginBackgroundUploadFailure,
  kind: LoginBackgroundUploadKind,
): string {
  return {
    type: `errors.type.${kind}`,
    not_an_image: `errors.type.${kind}`,
    svg_unsafe: `errors.type.${kind}`,
    size: `errors.size.${kind}`,
    too_large: `errors.size.${kind}`,
    transfer: 'errors.transfer',
    format_mismatch: 'errors.formatMismatch',
    object_missing: 'errors.objectMissing',
    generic: 'errors.generic',
  }[code];
}
