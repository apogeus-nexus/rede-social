import {
  LOGIN_BACKGROUND_BUCKET,
  LOGIN_BACKGROUND_UPLOAD_ID_RE,
  type LoginBackgroundUploadKind,
} from '@rede-social/contracts';

/**
 * Object-key, upload-id and signature helpers for the public `login-background` bucket (quick
 * 261217-ody). Pure: no database, no env, no Storage client. `platform/branding.ts` is the only
 * caller that talks to Storage, and it runs `assertLoginBackgroundKey` before EVERY call.
 *
 * Layout: `<tenant_id>/login-background/<uuid>.<ext>`.
 */

export { LOGIN_BACKGROUND_BUCKET };

const PREFIX = '/login-background/';

const EXTENSION_TO_MIME = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
} as const;

export type LoginBackgroundExtension = keyof typeof EXTENSION_TO_MIME;

export type ParsedLoginBackgroundUploadId = {
  kind: LoginBackgroundUploadKind;
  uuid: string;
  ext: LoginBackgroundExtension;
  mime: (typeof EXTENSION_TO_MIME)[LoginBackgroundExtension];
};

/** `<tenant_id>/login-background/<uuid>.<ext>` */
export function loginBackgroundObjectKey(tenantId: string, uuid: string, ext: string): string {
  return `${tenantId}${PREFIX}${uuid}.${ext}`;
}

/**
 * Throws unless `key` sits under the tenant's own `<tenant_id>/login-background/` prefix with no `..`,
 * `//` or backslash, so another tenant's object is never read, written or removed (T-ody-03).
 */
export function assertLoginBackgroundKey(key: string, tenantId: string): void {
  const prefix = `${tenantId}${PREFIX}`;
  if (
    !tenantId ||
    !key.startsWith(prefix) ||
    key.length === prefix.length ||
    key.includes('..') ||
    key.includes('//') ||
    key.includes('\\')
  ) {
    throw new Error(`login background key outside the tenant prefix: ${key}`);
  }
}

/** `<kind>-<uuid>.<ext>`: `complete` needs nothing else (the object under the prefix is the proof). */
export function buildLoginBackgroundUploadId(
  kind: LoginBackgroundUploadKind,
  ext: LoginBackgroundExtension,
): string {
  return `${kind}-${crypto.randomUUID()}.${ext}`;
}

/** The inverse of the builder; `null` for anything the pattern refuses, a kind mismatch included. */
export function parseLoginBackgroundUploadId(id: string): ParsedLoginBackgroundUploadId | null {
  if (!LOGIN_BACKGROUND_UPLOAD_ID_RE.test(id)) return null;
  const dash = id.indexOf('-');
  const dot = id.lastIndexOf('.');
  const kind = id.slice(0, dash) as LoginBackgroundUploadKind;
  const ext = id.slice(dot + 1) as LoginBackgroundExtension;
  return { kind, uuid: id.slice(dash + 1, dot), ext, mime: EXTENSION_TO_MIME[ext] };
}

/**
 * The object key behind a public URL of THIS tenant in THIS Storage origin and THIS bucket, else
 * `null`: anything else is never removed.
 */
export function loginBackgroundKeyFromPublicUrl(
  url: string | null | undefined,
  tenantId: string,
  storageOrigin: string,
): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.origin !== new URL(storageOrigin).origin) return null;
    const publicPrefix = `/storage/v1/object/public/${LOGIN_BACKGROUND_BUCKET}/`;
    if (!parsed.pathname.startsWith(publicPrefix)) return null;
    const key = decodeURIComponent(parsed.pathname.slice(publicPrefix.length));
    assertLoginBackgroundKey(key, tenantId);
    return key;
  } catch {
    return null;
  }
}

/**
 * The MP4 container signature: an `ftyp` box whose major brand is not QuickTime's. The codec is NOT
 * checked (nothing transcodes this file).
 */
export function isMp4(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.toString('latin1', 4, 8) === 'ftyp' &&
    buf.toString('latin1', 8, 12) !== 'qt  '
  );
}
