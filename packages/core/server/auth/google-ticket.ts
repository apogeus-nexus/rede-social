import { createHash, timingSafeEqual } from 'node:crypto';
import {
  GOOGLE_NAME_MAX,
  GOOGLE_STATE_TTL_S,
  GOOGLE_TICKET_TTL_S,
  type GoogleOrigem,
  googleOrigemSchema,
} from '@rede-social/contracts/google';
import { z } from 'zod';
import { open, seal } from '../secrets/sealed';

/**
 * Phase 14 (D-1067, GOOG-03, GOOG-12): the two sealed values the Google sign-in keeps between hops.
 *
 *  - the STATE rides the round trip to Google. It carries the host the person started on, the page they came
 *    from, the PKCE verifier, the nonce and the hash of the bind secret. It lives 10 minutes (the person has
 *    that long at Google's screen);
 *  - the TICKET is the hand-off back to the tenant host. It carries the tenant, the verified identity
 *    (`sub`, e-mail, name) and the same bind hash. It lives 90 seconds.
 *
 * Both are sealed with the existing AES-256-GCM `seal` and `open` (the platform keyring), under TWO different
 * additional-authenticated-data labels, so a state cannot be opened as a ticket nor the reverse: a value
 * sealed for one purpose is unreadable for the other.
 *
 * Why the bind check exists (login CSRF): the ticket crosses hosts inside a URL, so anyone could hand a
 * victim a ticket for the attacker's own Google account. The ticket therefore carries the SHA-256 of a
 * cookie that only the browser that STARTED the sign-in holds; redeeming needs the cookie value and
 * `bindMatches` compares in constant time. The ticket is a one-time-looking value that the web side deletes
 * after use, while the API re-checks everything (expiry, bind, tenant) on every redeem.
 *
 * Expiry rule: `exp` is an INTEGER count of epoch milliseconds stored inside the sealed payload, and a value
 * is refused when `now >= exp`. The clock is injected (`now`, default `Date.now()`) so the boundary is tested
 * without fake timers.
 *
 * Nothing here logs. Every failure is a `GoogleTicketError` with a reason code and a fixed message; the
 * input, the sealed string and the raw error never reach a message.
 */

export const GOOGLE_STATE_AAD = 'google_state';
export const GOOGLE_TICKET_AAD = 'google_ticket';

export type GoogleTicketReason = 'unreadable' | 'expired' | 'shape';

export class GoogleTicketError extends Error {
  readonly reason: GoogleTicketReason;
  constructor(reason: GoogleTicketReason) {
    super(`google ticket refused: ${reason}`);
    this.name = 'GoogleTicketError';
    this.reason = reason;
  }
}

/** The 43 character base64url form of a SHA-256 digest. */
const BIND_HASH = /^[A-Za-z0-9_-]{43}$/;

const statePayload = z
  .object({
    host: z.string().min(1).max(253),
    origem: googleOrigemSchema,
    verifier: z.string().min(43).max(128),
    nonce: z.string().min(16).max(128),
    bindHash: z.string().regex(BIND_HASH),
    exp: z.number().int(),
  })
  .strict();

const ticketPayload = z
  .object({
    tenantId: z.uuid(),
    host: z.string().min(1).max(253),
    origem: googleOrigemSchema,
    sub: z.string().min(1).max(255),
    email: z.string().min(3).max(320),
    name: z.string().max(GOOGLE_NAME_MAX),
    bindHash: z.string().regex(BIND_HASH),
    exp: z.number().int(),
  })
  .strict();

export type GoogleStatePayload = {
  host: string;
  origem: GoogleOrigem;
  verifier: string;
  nonce: string;
  bindHash: string;
};

export type GoogleTicketPayload = {
  tenantId: string;
  host: string;
  origem: GoogleOrigem;
  sub: string;
  email: string;
  name: string;
  bindHash: string;
};

/** SHA-256 of the bind secret, base64url (43 characters). */
export const bindHashOf = (bind: string): string =>
  createHash('sha256').update(bind).digest('base64url');

/**
 * True when `bind` (the cookie value) hashes to `bindHash`. Constant time over equal-length buffers; a
 * different length is simply false. Any non-string, and the empty string, is false. Never throws.
 */
export function bindMatches(bind: unknown, bindHash: unknown): boolean {
  if (typeof bind !== 'string' || typeof bindHash !== 'string' || bind === '') return false;
  const actual = Buffer.from(bindHashOf(bind), 'utf8');
  const expected = Buffer.from(bindHash, 'utf8');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

/** Seals `fields` plus the integer-millisecond expiry under `aad`. */
function sealPayload(fields: object, aad: string, ttlS: number, now: number): string {
  return seal(JSON.stringify({ ...fields, exp: now + ttlS * 1000 }), aad);
}

/**
 * Opens a sealed value under `aad`, validates it against `schema` and applies the expiry rule. Any failure
 * of the seal, of the JSON or of the schema is a typed error; the raw error never escapes.
 */
function openPayload<T extends { exp: number }>(
  sealed: unknown,
  aad: string,
  schema: z.ZodType<T>,
  now: number,
): Omit<T, 'exp'> {
  if (typeof sealed !== 'string' || sealed === '') throw new GoogleTicketError('unreadable');
  let plain: string;
  try {
    plain = open(sealed, aad);
  } catch {
    throw new GoogleTicketError('unreadable');
  }
  let json: unknown;
  try {
    json = JSON.parse(plain);
  } catch {
    throw new GoogleTicketError('shape');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new GoogleTicketError('shape');
  const { exp, ...rest } = parsed.data;
  if (now >= exp) throw new GoogleTicketError('expired');
  return rest;
}

export function sealGoogleState(p: GoogleStatePayload, now: number = Date.now()): string {
  return sealPayload(p, GOOGLE_STATE_AAD, GOOGLE_STATE_TTL_S, now);
}

export function openGoogleState(sealed: unknown, now: number = Date.now()): GoogleStatePayload {
  return openPayload(sealed, GOOGLE_STATE_AAD, statePayload, now);
}

export function sealGoogleTicket(p: GoogleTicketPayload, now: number = Date.now()): string {
  return sealPayload(p, GOOGLE_TICKET_AAD, GOOGLE_TICKET_TTL_S, now);
}

export function openGoogleTicket(sealed: unknown, now: number = Date.now()): GoogleTicketPayload {
  return openPayload(sealed, GOOGLE_TICKET_AAD, ticketPayload, now);
}
