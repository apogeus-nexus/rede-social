import { z } from 'zod';

/**
 * Phase 14 (GOOG-02, D-1067): the Google sign-in contract, shared by the API routes, the web server code
 * and every place that stores or shows a name that came from Google. Subpath `@rede-social/contracts/google`
 * only: the index barrel is frozen.
 *
 * The flow crosses two hosts (D-1067). The web asks the API to start (`start`), Google sends the browser
 * back to the API's callback address, the API answers where to send the browser next (`callback`), and the
 * web redeems the one-time ticket for a sign-in link token (`redeem`). Nothing here carries a Google
 * secret, an id token or a refresh token.
 */

/** Where the person came from: the sign-in page or the sign-up page. A closed set. */
export const GOOGLE_ORIGEMS = ['entrar', 'cadastro'] as const;
export const googleOrigemSchema = z.enum(GOOGLE_ORIGEMS);
export type GoogleOrigem = z.infer<typeof googleOrigemSchema>;

/** How long a signed sign-in state lives, in seconds (the person has ten minutes at Google's screen). */
export const GOOGLE_STATE_TTL_S = 600;
/** How long the one-time ticket handed back to the web lives, in seconds. */
export const GOOGLE_TICKET_TTL_S = 90;
/** The bounds of a stored display name: the same as `signupBodySchema.shape.name`. */
export const GOOGLE_NAME_MIN = 2;
export const GOOGLE_NAME_MAX = 120;

/** `POST` start: the host the person is on, the page they came from and the SHA-256 (base64url) of the bind secret. */
export const googleStartBodySchema = z
  .object({
    host: z.string().min(1).max(253),
    origem: googleOrigemSchema,
    bindHash: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  })
  .strict();
export type GoogleStartBody = z.infer<typeof googleStartBodySchema>;

export const googleStartResponseSchema = z.object({ url: z.string().min(1) }).strict();
export type GoogleStartResponse = z.infer<typeof googleStartResponseSchema>;

/**
 * `POST` callback: whatever Google appended to the callback address. Every key is optional and bounded, so
 * an empty or half body is a valid body the route answers as a failure, never a 400 (the person sees a
 * calm screen, not a protocol error).
 */
export const googleCallbackBodySchema = z
  .object({
    code: z.string().max(2048).optional(),
    state: z.string().max(4096).optional(),
    error: z.string().max(256).optional(),
  })
  .strict();
export type GoogleCallbackBody = z.infer<typeof googleCallbackBodySchema>;

/** `null` means the state could not be opened: the web uses `/entrar?erro=google` on its own host. */
export const googleCallbackResponseSchema = z
  .object({ redirectTo: z.string().nullable() })
  .strict();
export type GoogleCallbackResponse = z.infer<typeof googleCallbackResponseSchema>;

/** `POST` redeem: the one-time ticket and the bind secret whose hash was sent at start. */
export const googleRedeemBodySchema = z
  .object({
    ticket: z.string().min(1).max(4096),
    bind: z.string().min(1).max(128),
  })
  .strict();
export type GoogleRedeemBody = z.infer<typeof googleRedeemBodySchema>;

/**
 * The redeem answer. `origem` rides every outcome so the web can return a failure to the page the person
 * came from.
 */
export const googleRedeemResponseSchema = z.discriminatedUnion('outcome', [
  z
    .object({
      outcome: z.literal('ok'),
      tokenHash: z.string().min(1),
      origem: googleOrigemSchema.optional(),
    })
    .strict(),
  z.object({ outcome: z.literal('not_allowed'), origem: googleOrigemSchema.optional() }).strict(),
  z.object({ outcome: z.literal('refused'), origem: googleOrigemSchema.optional() }).strict(),
]);
export type GoogleRedeemResponse = z.infer<typeof googleRedeemResponseSchema>;

/**
 * The one cleaning of a name that came from Google (UI-D-1076): trim, collapse every run of whitespace to a
 * single space, normalise to NFC, cut at `GOOGLE_NAME_MAX` code points (a surrogate pair is never split),
 * and answer an empty string for a non-string, an empty result or one shorter than `GOOGLE_NAME_MIN`. An
 * empty answer means "ask the person to type their name", never "store an empty name".
 */
export function normalizeGoogleName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/\s+/gu, ' ').trim().normalize('NFC');
  const cut = Array.from(cleaned).slice(0, GOOGLE_NAME_MAX).join('').trimEnd();
  return Array.from(cut).length >= GOOGLE_NAME_MIN ? cut : '';
}
