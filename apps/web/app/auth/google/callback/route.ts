import { googleCallbackResponseSchema } from '@rede-social/contracts/google';
import { type NextRequest, NextResponse } from 'next/server';
import { env } from '@/lib/env';

/**
 * Return from Google (plan 14-07, GOOG-03, D-1064, D-1067). Google returns to ONE address on the
 * platform host, so this handler cannot know the tenant: it forwards what it received (`code`,
 * `state`, `error`, each only when present) to `POST /v1/public/auth/google/callback` and follows
 * the answer.
 *
 * It is inert on purpose: it creates no session client, reads and writes no browser state, holds
 * no tenant authority, never logs the code or the state, and never echoes Google's error text. The
 * API answers where the browser goes next (the tenant host's concluir address with the ticket, or
 * the failure line on the person's own host).
 *
 * The redirect is never ours to compose: the answer is followed only when it is an absolute http or
 * https address whose path is exactly one of the three below; anything else (a tampered answer, an
 * off-site address, `javascript:`, a relative path) becomes the relative failure line.
 */
export const dynamic = 'force-dynamic';

const API_TIMEOUT_MS = 8_000;
const FAILURE = '/entrar?erro=google';
const ALLOWED_PATHS: ReadonlySet<string> = new Set([
  '/auth/google/concluir',
  '/entrar',
  '/cadastro',
]);

function see(location: string): NextResponse {
  return new NextResponse(null, {
    status: 303,
    headers: { location, 'cache-control': 'no-store' },
  });
}

/** The API's address only when it is an absolute http(s) address on one of the allowed paths. */
function followable(redirectTo: string): string | null {
  try {
    const url = new URL(redirectTo);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    return ALLOWED_PATHS.has(url.pathname) ? redirectTo : null;
  } catch {
    return null;
  }
}

async function askApi(body: Record<string, string>): Promise<string | null> {
  try {
    const res = await fetch(`${env.API_URL}/v1/public/auth/google/callback`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const parsed = googleCallbackResponseSchema.safeParse(await res.json());
    return parsed.success && parsed.data.redirectTo ? followable(parsed.data.redirectTo) : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const query = request.nextUrl.searchParams;
  const body: Record<string, string> = {};
  for (const key of ['code', 'state', 'error'] as const) {
    const value = query.get(key);
    if (value) body[key] = value;
  }
  return see((await askApi(body)) ?? FAILURE);
}
