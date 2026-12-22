import { isAllowlistRejection, TENANT_HOST_HEADER } from '@rede-social/contracts';
import {
  GOOGLE_ORIGEMS,
  type GoogleOrigem,
  googleRedeemResponseSchema,
} from '@rede-social/contracts/google';
import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import { CONTINUE_COOKIE, safeContinuePath } from '@/lib/continue-path';
import { env } from '@/lib/env';
import { GOOGLE_BIND_COOKIE, googleBindCookieOptions } from '@/lib/google-bind';
import { createClient } from '@/lib/supabase/server';
import { getHostTenant } from '@/lib/tenant-host';

/**
 * End of the Google sign-in, on the tenant host (plan 14-07, GOOG-03, D-1067). It trusts nothing:
 * the API checks the ticket, the host and the bind. Three outcomes:
 * - `ok`: the one-time token hash goes ONLY to `verifyOtp({ type: 'magiclink' })` on this host's own
 *   session client, and the person lands on the remembered deep link (`rede_continue`, spent) or on
 *   `/inicio`. A new person with no membership reaches `/inicio`, where the existing host-mismatch
 *   handling sends them to `/participar`; this handler adds no destination logic of its own;
 * - `not_allowed` (the access gate) and a `verifyOtp` error that `isAllowlistRejection` recognises:
 *   `/<origem>?erro=nao-liberado`, the notice the password login shows;
 * - everything else (no tenant host, no or empty ticket, no bind cookie, an API that is down or
 *   answers outside the contract, a refused ticket, any other `verifyOtp` error, `otp_expired`
 *   included, a throw from `createClient` or `verifyOtp`): `/<origem>?erro=google`, with no cause named.
 *
 * The bind cookie is spent on every outcome (a replay finds no cookie and ends before any API
 * call). The token hash is never in a URL, a cookie, a log or a response body, and nothing here is
 * logged. A Location is never built from a request value: the failure path comes from the
 * validated origem enum, the landing from `safeContinuePath` or a fixed string.
 */
export const dynamic = 'force-dynamic';

const API_TIMEOUT_MS = 8_000;
// The contract caps (`googleRedeemBodySchema`); a longer value is treated as absent and never sent.
const TICKET_MAX = 4096;
const BIND_MAX = 128;

type Answer = ReturnType<typeof googleRedeemResponseSchema.parse>;

function see(location: string): NextResponse {
  return new NextResponse(null, {
    status: 303,
    headers: { location, 'cache-control': 'no-store' },
  });
}

function pageOf(origem: GoogleOrigem | undefined): GoogleOrigem {
  return origem && GOOGLE_ORIGEMS.includes(origem) ? origem : 'entrar';
}

async function redeem(ticket: string, bind: string, host: string): Promise<Answer | null> {
  try {
    const res = await fetch(`${env.API_URL}/v1/public/auth/google/redeem`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [TENANT_HOST_HEADER]: host },
      body: JSON.stringify({ ticket, bind }),
      cache: 'no-store',
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const parsed = googleRedeemResponseSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const jar = await cookies();
  const bind = jar.get(GOOGLE_BIND_COOKIE)?.value;
  const hadBind = jar.get(GOOGLE_BIND_COOKIE) !== undefined;
  // One small helper: every way out spends the bind cookie (same name, path and options, age zero).
  const leave = (location: string): NextResponse => {
    if (hadBind) jar.set(GOOGLE_BIND_COOKIE, '', { ...googleBindCookieOptions, maxAge: 0 });
    return see(location);
  };

  const shell = await getHostTenant();
  const ticket = request.nextUrl.searchParams.get('ticket');
  if (
    shell.mode !== 'tenant' ||
    !ticket ||
    ticket.length > TICKET_MAX ||
    !bind ||
    bind.length > BIND_MAX
  ) {
    return leave('/entrar?erro=google');
  }

  const answer = await redeem(ticket, bind, shell.host);
  if (!answer) return leave('/entrar?erro=google');
  const page = pageOf(answer.origem);
  if (answer.outcome === 'not_allowed') return leave(`/${page}?erro=nao-liberado`);
  if (answer.outcome !== 'ok') return leave(`/${page}?erro=google`);

  // WR-05: a throw from the session client or from `verifyOtp` ends on the same failure line, with the bind
  // cookie spent. Nothing about the error is logged or put in the URL.
  let error: { code?: string; message?: string; status?: number } | null;
  try {
    const supabase = await createClient();
    ({ error } = await supabase.auth.verifyOtp({
      type: 'magiclink',
      token_hash: answer.tokenHash,
    }));
  } catch {
    return leave(`/${page}?erro=google`);
  }
  if (error) {
    return leave(
      isAllowlistRejection(error) ? `/${page}?erro=nao-liberado` : `/${page}?erro=google`,
    );
  }

  // The deep link a shared post carried through the login (FEED-07), re-validated at use and spent.
  const target = safeContinuePath(jar.get(CONTINUE_COOKIE)?.value);
  if (jar.get(CONTINUE_COOKIE)) jar.delete(CONTINUE_COOKIE);
  return leave(target ?? '/inicio');
}
