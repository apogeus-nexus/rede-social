import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GOOGLE_BIND_COOKIE, googleBindCookieOptions, newBind, sha256b64url } from './google-bind';

/**
 * The Google bind cookie module (D-1067, GOOG-02): the proof that the browser which finishes the
 * trip is the one that started it. Pure module, so these cases need no mocks.
 */
describe('google bind', () => {
  it('newBind is 43 base64url characters and never repeats', () => {
    const a = newBind();
    const b = newBind();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(b).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });

  it('sha256b64url is the SHA-256 digest in base64url, deterministic, 43 characters', () => {
    const bind = 'abc';
    const expected = createHash('sha256').update(bind).digest('base64url');
    expect(sha256b64url(bind)).toBe(expected);
    expect(sha256b64url(bind)).toBe(sha256b64url(bind));
    expect(sha256b64url(bind)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(sha256b64url('abd')).not.toBe(expected);
  });

  it('the cookie is google_bind, HttpOnly, Lax, ten minutes, scoped to /auth/google and host-only', () => {
    expect(GOOGLE_BIND_COOKIE).toBe('google_bind');
    expect(googleBindCookieOptions.httpOnly).toBe(true);
    expect(googleBindCookieOptions.sameSite).toBe('lax');
    expect(googleBindCookieOptions.path).toBe('/auth/google');
    expect(googleBindCookieOptions.maxAge).toBe(600);
    expect('domain' in googleBindCookieOptions).toBe(false);
  });
});
