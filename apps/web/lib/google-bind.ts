import { createHash, randomBytes } from 'node:crypto';
import { GOOGLE_STATE_TTL_S } from '@rede-social/contracts/google';
import { sessionCookieOptions } from '@/lib/supabase/cookie-options';

/**
 * The Google "bind" cookie (plan 14-07, D-1067, GOOG-02): the proof that the browser which finishes
 * a Google trip is the browser that started it. The one-time ticket crosses from the platform host
 * to the tenant host inside a URL, so a URL alone proves nothing: whoever holds it could finish a
 * trip someone else started (login CSRF). The start handler therefore keeps a random secret here,
 * sends the API only its SHA-256, and the concluir handler sends the secret back; the API refuses a
 * ticket whose hash does not match.
 *
 * HttpOnly and host-only (no `Domain`): it never leaves the tenant host that set it, so the
 * platform-host callback never sees it and no script can read it. Its path is `/auth/google`, so
 * the browser sends it only to the start and concluir handlers, never to a page. Its lifetime is
 * the state's (`GOOGLE_STATE_TTL_S`), because after that the trip cannot finish anyway.
 *
 * A pure module on purpose (only `node:crypto`, one contracts constant and the cookie policy):
 * route handlers import it, and a `'use client'` graph must never leak into a handler.
 */
export const GOOGLE_BIND_COOKIE = 'google_bind';

export const googleBindCookieOptions = {
  ...sessionCookieOptions,
  path: '/auth/google',
  maxAge: GOOGLE_STATE_TTL_S,
};

/** 32 random bytes as 43 base64url characters. Never reused. */
export function newBind(): string {
  return randomBytes(32).toString('base64url');
}

/** The SHA-256 digest of a value in base64url (43 characters): the only form of the bind the API sees. */
export function sha256b64url(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}
