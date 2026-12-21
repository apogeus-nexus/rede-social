import { createRoute } from '@hono/zod-openapi';
import { apiErrorEnvelopeSchema } from '@rede-social/contracts';
import {
  googleCallbackBodySchema,
  googleCallbackResponseSchema,
  googleRedeemBodySchema,
  googleRedeemResponseSchema,
  googleStartBodySchema,
  googleStartResponseSchema,
} from '@rede-social/contracts/google';
import { ApiError } from '@rede-social/core/server/http/api-error';
import { createOpenApiApp } from '../http/openapi';

/**
 * RED-commit placeholder (14-06 Task 1): deliberately inert. Every route answers the plain refusal and
 * nothing else, so the integration file fails on assertions about the planned behaviour. Fully replaced in
 * the GREEN commit.
 */
export const googleRoutes = createOpenApiApp()
  .openapi(
    createRoute({
      method: 'post',
      path: '/start',
      request: {
        body: { content: { 'application/json': { schema: googleStartBodySchema } }, required: true },
      },
      responses: {
        200: {
          description: 'placeholder',
          content: { 'application/json': { schema: googleStartResponseSchema } },
        },
        404: {
          description: 'placeholder',
          content: { 'application/json': { schema: apiErrorEnvelopeSchema } },
        },
      },
    }),
    async () => {
      throw new ApiError(404, 'TENANT_NOT_FOUND');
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
          description: 'placeholder',
          content: { 'application/json': { schema: googleCallbackResponseSchema } },
        },
      },
    }),
    async (c) => c.json({ redirectTo: null }, 200),
  )
  .openapi(
    createRoute({
      method: 'post',
      path: '/redeem',
      request: {
        body: { content: { 'application/json': { schema: googleRedeemBodySchema } }, required: true },
      },
      responses: {
        200: {
          description: 'placeholder',
          content: { 'application/json': { schema: googleRedeemResponseSchema } },
        },
      },
    }),
    async (c) => c.json({ outcome: 'refused' as const }, 200),
  );
