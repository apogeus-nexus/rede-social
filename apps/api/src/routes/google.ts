import { createRoute } from '@hono/zod-openapi';
import { apiErrorEnvelopeSchema, normalizeHost, TENANT_HOST_HEADER } from '@rede-social/contracts';
import {
  googleCallbackBodySchema,
  googleCallbackResponseSchema,
  googleRedeemBodySchema,
  googleRedeemResponseSchema,
  googleStartBodySchema,
  googleStartResponseSchema,
  normalizeGoogleName,
} from '@rede-social/contracts/google';
import {
  googleEnabledFor,
  resolveGoogleOidcConfig,
} from '@rede-social/core/server/auth/google-config';
import { googleCallbackGuard } from '@rede-social/core/server/auth/google-limits';
import {
  buildAuthorizeUrl,
  exchangeCode,
  GoogleAuthError,
  newNonce,
  newPkce,
  verifyGoogleIdToken,
} from '@rede-social/core/server/auth/google-oidc';
import {
  bindMatches,
  type GoogleStatePayload,
  GoogleTicketError,
  openGoogleState,
  openGoogleTicket,
  sealGoogleState,
  sealGoogleTicket,
} from '@rede-social/core/server/auth/google-ticket';
import { publicWebOrigin } from '@rede-social/core/server/env';
import { ApiError } from '@rede-social/core/server/http/api-error';
import { redeemGoogleIdentity } from '@rede-social/core/server/tenancy/google-identity';
import { resolveTenantHost } from '@rede-social/core/server/tenancy/tenant-host';
import { createOpenApiApp } from '../http/openapi';

/**
 * Phase 14, plan 06 (D-1061, D-1064, D-1067; GOOG-02, GOOG-03, GOOG-04, GOOG-05, GOOG-08, GOOG-09, GOOG-12,
 * GOOG-14): the three public routes of "Entrar com Google". The API owns the whole round trip; the web only
 * forwards what it receives and sets the browser's cookie.
 *
 *   POST /start     trusts NOTHING and returns one authorization address. The host must resolve to a VERIFIED
 *                   tenant domain whose tenant is `active`, on an API that has Google configured; every other
 *                   case is the same 404.
 *   POST /callback  trusts only a STATE this API sealed and what Google returns. It holds no tenant authority
 *                   (D-1064): one return address serves every tenant, and the tenant is whatever the sealed
 *                   state names, re-resolved to an active verified host. It answers where to send the browser
 *                   next, built here from that host, never from a request value.
 *   POST /redeem    trusts only a sealed 90-second TICKET, the SHA-256 of the browser's own bind secret, and the
 *                   request's host. It re-resolves the host, runs the identity decision table and answers a
 *                   one-time token hash for the web server to trade for a session.
 *
 * None of the three carries auth middleware and every answer sets `Cache-Control: no-store`. NO code, state,
 * ticket, bind, token, e-mail, name or `sub` is ever logged; a failure logs an event and a reason code only.
 * `/start` and `/redeem` have no rate limiter: they mirror the public sign-up (accepted assumption A5 of the phase
 * research, T-14-12) and are cheap, stateless and refused before any database write. `/callback` is the exception
 * (review WR-02): it posts the client secret to Google, so its exchange is bounded per state and per process by an
 * in-process limiter (`google-limits`, per instance, no shared state); over a ceiling it answers the ordinary
 * one-line failure, never a 429.
 *
 * Failure is one line (D-1061, GOOG-09): whatever goes wrong on the way back from Google, the callback answers
 * `/<origem>?erro=google` on the state's own verified host, or `null` when the state itself cannot be opened.
 * The answer never holds Google's error text, the code, the state, the e-mail or any provider message, and
 * malformed input is a failure answer, never a 500.
 */

const group = createOpenApiApp();
// Every answer of the group, errors included, is never stored by anything in between.
group.use('*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

/** The state's tenant host, re-resolved: only a verified host of an `active` tenant counts. */
async function activeTenantOf(host: string): Promise<{ tenantId: string } | null> {
  const resolved = await resolveTenantHost(host);
  if (resolved.kind !== 'tenant' || resolved.status !== 'active') return null;
  return { tenantId: resolved.tenantId };
}

export const googleRoutes = group
  .openapi(
    createRoute({
      method: 'post',
      path: '/start',
      request: {
        body: {
          content: { 'application/json': { schema: googleStartBodySchema } },
          required: true,
        },
      },
      responses: {
        200: {
          description:
            'The authorization address of the configured Google (or, outside production, the stand-in) app, carrying a freshly sealed 10-minute state. Nothing about the tenant is revealed.',
          content: { 'application/json': { schema: googleStartResponseSchema } },
        },
        400: {
          description: 'Invalid payload',
          content: { 'application/json': { schema: apiErrorEnvelopeSchema } },
        },
        404: {
          description:
            'The host is not a verified domain of an active tenant, or Google is not configured (TENANT_NOT_FOUND, no detail)',
          content: { 'application/json': { schema: apiErrorEnvelopeSchema } },
        },
      },
    }),
    async (c) => {
      const body = c.req.valid('json');
      const host = normalizeHost(body.host);
      const resolved = host ? await resolveTenantHost(host) : { kind: 'unknown' as const };
      if (resolved.kind !== 'tenant' || !host || !googleEnabledFor(resolved.status)) {
        throw new ApiError(404, 'TENANT_NOT_FOUND');
      }
      const pkce = newPkce();
      const nonce = newNonce();
      const state = sealGoogleState({
        host,
        origem: body.origem,
        verifier: pkce.verifier,
        nonce,
        bindHash: body.bindHash,
      });
      const url = buildAuthorizeUrl(resolveGoogleOidcConfig(), {
        state,
        nonce,
        codeChallenge: pkce.challenge,
      });
      return c.json({ url }, 200);
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/callback',
      request: {
        body: {
          content: { 'application/json': { schema: googleCallbackBodySchema } },
          required: true,
        },
      },
      responses: {
        200: {
          description:
            "Where to send the browser next: the tenant host's concluding address with a 90-second ticket, or that host's sign-in or sign-up page with `?erro=google`, or `null` when the state could not be opened. Always built here from the state's verified host.",
          content: { 'application/json': { schema: googleCallbackResponseSchema } },
        },
        400: {
          description: 'A field is of the wrong type or larger than its cap',
          content: { 'application/json': { schema: apiErrorEnvelopeSchema } },
        },
      },
    }),
    async (c) => {
      const body = c.req.valid('json');
      const log = c.get('logger');

      /** The failure answer: the page the person started from on the state's own host, or `null`. */
      const fail = async (state: GoogleStatePayload | null, reason: string) => {
        log.warn({ event: 'google.callback_failed', reason }, 'google sign-in failed');
        if (!state || !(await activeTenantOf(state.host))) return c.json({ redirectTo: null }, 200);
        return c.json(
          { redirectTo: `${publicWebOrigin(state.host)}/${state.origem}?erro=google` },
          200,
        );
      };

      if (!body.state) return fail(null, 'state_missing');
      let state: GoogleStatePayload;
      try {
        state = openGoogleState(body.state);
      } catch (error) {
        if (error instanceof GoogleTicketError) return fail(null, `state_${error.reason}`);
        throw error;
      }

      if (body.error) return fail(state, 'provider_error');
      if (!body.code) return fail(state, 'code_missing');

      // WR-02: nothing past this line may reach Google unbounded. The ordinary failure line, reason code only.
      if (!googleCallbackGuard.allow(state.nonce)) return fail(state, 'rate_limited');

      const cfg = resolveGoogleOidcConfig();
      let identity: Awaited<ReturnType<typeof verifyGoogleIdToken>>;
      try {
        const idToken = await exchangeCode(cfg, { code: body.code, codeVerifier: state.verifier });
        identity = await verifyGoogleIdToken(idToken, {
          nonce: state.nonce,
          clientId: cfg.clientId,
          issuers: cfg.issuers,
          jwksUri: cfg.jwksUri,
        });
      } catch (error) {
        if (error instanceof GoogleAuthError) return fail(state, `id_${error.reason}`);
        throw error;
      }

      const tenant = await activeTenantOf(state.host);
      if (!tenant) return fail(state, 'host_not_active');

      const ticket = sealGoogleTicket({
        tenantId: tenant.tenantId,
        host: state.host,
        origem: state.origem,
        sub: identity.sub,
        email: identity.email,
        name: normalizeGoogleName(identity.name),
        bindHash: state.bindHash,
      });
      log.info(
        { event: 'google.callback_ok', tenantId: tenant.tenantId },
        'google identity verified',
      );
      return c.json(
        {
          redirectTo: `${publicWebOrigin(state.host)}/auth/google/concluir?ticket=${encodeURIComponent(ticket)}`,
        },
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/redeem',
      request: {
        body: {
          content: { 'application/json': { schema: googleRedeemBodySchema } },
          required: true,
        },
      },
      responses: {
        200: {
          description:
            "`ok` with a one-time token hash for the web server (never a URL, a cookie or a log), `not_allowed` when the tenant's access gate refuses the e-mail, or `refused` for every other case with no detail",
          content: { 'application/json': { schema: googleRedeemResponseSchema } },
        },
        400: {
          description: 'Invalid payload',
          content: { 'application/json': { schema: apiErrorEnvelopeSchema } },
        },
      },
    }),
    async (c) => {
      const body = c.req.valid('json');
      const log = c.get('logger');
      const refused = () => c.json({ outcome: 'refused' as const }, 200);

      const host = normalizeHost(c.req.header(TENANT_HOST_HEADER));
      if (!host) return refused();
      let ticket: ReturnType<typeof openGoogleTicket>;
      try {
        ticket = openGoogleTicket(body.ticket);
      } catch (error) {
        if (error instanceof GoogleTicketError) return refused();
        throw error;
      }
      // The ticket is for ONE host and ONE browser, and the host still has to answer for the same tenant.
      if (ticket.host !== host) return refused();
      if (!bindMatches(body.bind, ticket.bindHash)) return refused();
      const tenant = await activeTenantOf(host);
      if (!tenant || tenant.tenantId !== ticket.tenantId) return refused();

      const result = await redeemGoogleIdentity({
        tenantId: tenant.tenantId,
        email: ticket.email,
        name: ticket.name,
        sub: ticket.sub,
        logger: log,
      });
      log.info(
        { event: 'google.redeem', outcome: result.outcome, tenantId: tenant.tenantId },
        'google redeem',
      );
      if (result.outcome === 'ok') {
        return c.json(
          { outcome: 'ok' as const, tokenHash: result.tokenHash, origem: ticket.origem },
          200,
        );
      }
      return c.json({ outcome: result.outcome, origem: ticket.origem }, 200);
    },
  );
