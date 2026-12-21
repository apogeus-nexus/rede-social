import { googleOrigemSchema, googleStartResponseSchema } from '@rede-social/contracts/google';
import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import { env } from '@/lib/env';
import {
  GOOGLE_BIND_COOKIE,
  googleBindCookieOptions,
  newBind,
  sha256b64url,
} from '@/lib/google-bind';
import { getHostTenant } from '@/lib/tenant-host';

/**
 * Start of the Google sign-in (plan 14-07, GOOG-02, D-1064, D-1067). Three steps:
 * 1. a random bind secret is made and its SHA-256 is sent to the API (`POST /v1/public/auth/google/start`)
 *    together with the host and the page the person came from;
 * 2. only AFTER the API answered, the secret is written to the host-only HttpOnly cookie
 *    `google_bind` (a failed start leaves no cookie);
 * 3. the answer is a 303 to the authorization address the API built.
 *
 * It is a plain GET link and not a form on purpose: the page carries no form and no script for it,
 * so the Content-Security-Policy (`form-action 'self'`) is not touched. Every failure ends on
 * `/<origem>?erro=google` of this same host (`/entrar` when the origem is unknown); no cause and no
 * provider text is named, and nothing here is logged (the API logs reason codes). The Location is
 * never built from a request value: the failure path comes from the validated enum and the success
 * address from the API, accepted only when it is an absolute http or https address.
 */
export const dynamic = 'force-dynamic';

const API_TIMEOUT_MS = 8_000;

function see(location: string): NextResponse {
  return new NextResponse(null, {
    status: 303,
    headers: { location, 'cache-control': 'no-store' },
  });
}

function failure(origem: 'entrar' | 'cadastro'): NextResponse {
  return see(`/${origem}?erro=google`);
}

function isHttpAddress(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

async function askApiForAddress(body: unknown): Promise<string | null> {
  try {
    const res = await fetch(`${env.API_URL}/v1/public/auth/google/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const parsed = googleStartResponseSchema.safeParse(await res.json());
    return parsed.success && isHttpAddress(parsed.data.url) ? parsed.data.url : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const origem = googleOrigemSchema.safeParse(request.nextUrl.searchParams.get('origem'));
  const shell = await getHostTenant();
  if (!origem.success || shell.mode !== 'tenant') {
    return failure(origem.success ? origem.data : 'entrar');
  }

  const bind = newBind();
  const url = await askApiForAddress({
    host: shell.host,
    origem: origem.data,
    bindHash: sha256b64url(bind),
  });
  if (!url) return failure(origem.data);

  (await cookies()).set(GOOGLE_BIND_COOKIE, bind, googleBindCookieOptions);
  return see(url);
}
