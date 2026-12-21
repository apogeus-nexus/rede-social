/**
 * RED placeholder (plan 14-07 task 1): deliberately inert and fully replaced in the GREEN commit.
 * It exists only so the failing tests fail on their assertions and not on a missing import.
 */
export const GOOGLE_BIND_COOKIE = '';
export const googleBindCookieOptions: {
  httpOnly: boolean;
  sameSite: 'lax';
  path: string;
  maxAge: number;
} = { httpOnly: false, sameSite: 'lax', path: '/', maxAge: 0 };
export function newBind(): string {
  return '';
}
export function sha256b64url(_value: string): string {
  return '';
}
