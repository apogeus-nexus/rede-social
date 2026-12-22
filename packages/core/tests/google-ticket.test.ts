import { randomUUID } from 'node:crypto';
import {
  GOOGLE_NAME_MAX,
  GOOGLE_STATE_TTL_S,
  GOOGLE_TICKET_TTL_S,
  normalizeGoogleName,
} from '@rede-social/contracts/google';
import { describe, expect, it } from 'vitest';
import {
  bindHashOf,
  bindMatches,
  GOOGLE_STATE_AAD,
  GOOGLE_TICKET_AAD,
  type GoogleStatePayload,
  GoogleTicketError,
  type GoogleTicketPayload,
  openGoogleState,
  openGoogleTicket,
  sealGoogleState,
  sealGoogleTicket,
} from '../server/auth/google-ticket';
import { seal } from '../server/secrets/sealed';

/**
 * Phase 14 (GOOG-03, GOOG-12, T-14-01, T-14-07, T-14-09): the sealed sign-in state and the 90-second ticket.
 * No database: the process keyring outside production is the fixed development key. The clock is the injected
 * `now`, never fake timers.
 */

const NOW = 1_800_000_000_000;
const BIND = 'a-cookie-value-only-the-starting-browser-holds';
const BIND_HASH = bindHashOf(BIND);

const STATE: GoogleStatePayload = {
  host: 'comunidade.cliente.com.br',
  origem: 'cadastro',
  verifier: 'V'.repeat(43),
  nonce: 'n0nce-value-0123456789abcdef',
  bindHash: BIND_HASH,
};

const TICKET: GoogleTicketPayload = {
  tenantId: randomUUID(),
  host: 'comunidade.cliente.com.br',
  origem: 'entrar',
  sub: 'google-sub-123456789',
  email: 'pessoa@example.com',
  name: 'Pessoa Google',
  bindHash: BIND_HASH,
};

const TICKET_MS = GOOGLE_TICKET_TTL_S * 1000;
const STATE_MS = GOOGLE_STATE_TTL_S * 1000;

function reasonOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(GoogleTicketError);
    return (error as GoogleTicketError).reason;
  }
  return 'opened';
}

describe('constants', () => {
  it('the lifetimes are the contract constants and the labels are two different words', () => {
    expect(TICKET_MS).toBe(90_000);
    expect(STATE_MS).toBe(600_000);
    expect(GOOGLE_STATE_AAD).toBe('google_state');
    expect(GOOGLE_TICKET_AAD).toBe('google_ticket');
  });
});

describe('round trip', () => {
  it('a state round-trips with every field intact', () => {
    expect(openGoogleState(sealGoogleState(STATE, NOW), NOW + 1000)).toEqual(STATE);
  });

  it('a ticket round-trips with every field intact (an empty name too)', () => {
    expect(openGoogleTicket(sealGoogleTicket(TICKET, NOW), NOW + 1000)).toEqual(TICKET);
    const bare = { ...TICKET, name: '' };
    expect(openGoogleTicket(sealGoogleTicket(bare, NOW), NOW)).toEqual(bare);
  });

  // WR-04: Zod 4 counts string length in code points, the unit `normalizeGoogleName` cuts in. These two cases pin
  // that agreement, so a validator change that counts UTF-16 units would fail here instead of in production.
  it('WR-04: a name of 120 astral characters (240 UTF-16 units) round-trips, and so does what the normaliser emits', () => {
    const emojis = '\u{1F600}'.repeat(GOOGLE_NAME_MAX);
    expect(emojis.length).toBe(GOOGLE_NAME_MAX * 2);
    const full = { ...TICKET, name: emojis };
    expect(openGoogleTicket(sealGoogleTicket(full, NOW), NOW).name).toBe(emojis);

    const cut = normalizeGoogleName('\u{1F680}'.repeat(300));
    expect(Array.from(cut)).toHaveLength(GOOGLE_NAME_MAX);
    const viaNormaliser = { ...TICKET, name: cut };
    expect(openGoogleTicket(sealGoogleTicket(viaNormaliser, NOW), NOW).name).toBe(cut);
  });

  it('WR-04: 121 astral characters are still above the maximum and refused', () => {
    const over = { ...TICKET, name: '\u{1F600}'.repeat(GOOGLE_NAME_MAX + 1) };
    expect(reasonOf(() => openGoogleTicket(sealGoogleTicket(over, NOW), NOW))).toBe('shape');
  });

  it('a name at the maximum length round-trips', () => {
    const long = { ...TICKET, name: 'n'.repeat(GOOGLE_NAME_MAX) };
    expect(openGoogleTicket(sealGoogleTicket(long, NOW), NOW).name).toHaveLength(GOOGLE_NAME_MAX);
  });
});

describe('purpose binding (two labels)', () => {
  it('a state opened as a ticket, and a ticket opened as a state, are refused as unreadable', () => {
    expect(reasonOf(() => openGoogleTicket(sealGoogleState(STATE, NOW), NOW))).toBe('unreadable');
    expect(reasonOf(() => openGoogleState(sealGoogleTicket(TICKET, NOW), NOW))).toBe('unreadable');
  });
});

describe('tampered, truncated and foreign values never throw a raw error', () => {
  const flip = (part: string) => `${part[0] === 'A' ? 'B' : 'A'}${part.slice(1)}`;
  const parts = ['version', 'key id', 'iv', 'tag', 'ciphertext'] as const;

  for (const [index, label] of parts.entries()) {
    it(`one character changed in the ${label}`, () => {
      for (const [seal_, open_] of [
        [() => sealGoogleTicket(TICKET, NOW), openGoogleTicket],
        [() => sealGoogleState(STATE, NOW), openGoogleState],
      ] as const) {
        const split = seal_().split(':');
        expect(split).toHaveLength(5);
        split[index] = index === 1 ? '2' : flip(split[index] as string);
        expect(reasonOf(() => open_(split.join(':'), NOW))).toBe('unreadable');
      }
    });
  }

  it('truncated, empty, non-string, malformed and wrong-version values are refused', () => {
    const good = sealGoogleTicket(TICKET, NOW);
    const wrongVersion = good.replace(/^v1:/, 'v9:');
    const cases: unknown[] = [
      good.slice(0, good.length - 10),
      good.slice(0, 12),
      '',
      undefined,
      null,
      42,
      {},
      [],
      'not a sealed value',
      'a:b:c:d:e',
      wrongVersion,
    ];
    for (const value of cases) {
      expect(reasonOf(() => openGoogleTicket(value, NOW))).toBe('unreadable');
      expect(reasonOf(() => openGoogleState(value, NOW))).toBe('unreadable');
    }
  });

  it('the error message holds none of the input', () => {
    const good = sealGoogleTicket(TICKET, NOW);
    try {
      openGoogleTicket(`${good}tail`, NOW);
      expect.unreachable();
    } catch (error) {
      const message = (error as Error).message;
      expect(message).not.toContain(good.slice(0, 12));
      expect(message).not.toContain(TICKET.email);
    }
  });
});

describe('expiry: now >= exp is refused, exp an integer in epoch milliseconds', () => {
  const ticket = sealGoogleTicket(TICKET, NOW);
  const state = sealGoogleState(STATE, NOW);

  it('a ticket opens at expiry minus 1000 ms and at expiry minus 1 ms', () => {
    expect(openGoogleTicket(ticket, NOW + TICKET_MS - 1000).sub).toBe(TICKET.sub);
    expect(openGoogleTicket(ticket, NOW + TICKET_MS - 1).sub).toBe(TICKET.sub);
  });

  it('a ticket is refused at the expiry millisecond and 1000 ms after it', () => {
    expect(reasonOf(() => openGoogleTicket(ticket, NOW + TICKET_MS))).toBe('expired');
    expect(reasonOf(() => openGoogleTicket(ticket, NOW + TICKET_MS + 1000))).toBe('expired');
  });

  it('a state behaves the same at its own 10 minute expiry', () => {
    expect(openGoogleState(state, NOW + STATE_MS - 1000).host).toBe(STATE.host);
    expect(openGoogleState(state, NOW + STATE_MS - 1).host).toBe(STATE.host);
    expect(reasonOf(() => openGoogleState(state, NOW + STATE_MS))).toBe('expired');
    expect(reasonOf(() => openGoogleState(state, NOW + STATE_MS + 1000))).toBe('expired');
  });

  it('a state is 10 minutes, a ticket 90 seconds: the ticket is dead long before the state', () => {
    expect(reasonOf(() => openGoogleTicket(ticket, NOW + 91_000))).toBe('expired');
    expect(openGoogleState(state, NOW + 91_000).host).toBe(STATE.host);
  });
});

describe('a valid seal with a bad payload is refused as a malformed payload (shape)', () => {
  const good = { ...TICKET, exp: NOW + TICKET_MS };
  const sealRaw = (payload: unknown) => seal(JSON.stringify(payload), GOOGLE_TICKET_AAD);

  const bad: Array<[string, unknown]> = [
    ['a fractional exp', { ...good, exp: NOW + 1000.5 }],
    ['a string exp', { ...good, exp: String(NOW + TICKET_MS) }],
    ['a missing exp', (({ exp: _e, ...rest }) => rest)(good)],
    ['an extra key', { ...good, extra: 'x' }],
    ['a missing field', (({ sub: _s, ...rest }) => rest)(good)],
    ['a wrong-type field', { ...good, sub: 12345 }],
    ['an origem outside the contract set', { ...good, origem: 'outro' }],
    ['a tenant id that is not a uuid', { ...good, tenantId: 'not-a-uuid' }],
    ['a bind hash of the wrong shape', { ...good, bindHash: 'short' }],
    ['a name above the maximum', { ...good, name: 'n'.repeat(GOOGLE_NAME_MAX + 1) }],
    ['an empty sub', { ...good, sub: '' }],
  ];

  it('the well-formed control payload opens (so the cases below fail for their own reason)', () => {
    expect(openGoogleTicket(sealRaw(good), NOW).sub).toBe(TICKET.sub);
  });

  for (const [label, payload] of bad) {
    it(`refuses ${label}`, () => {
      expect(reasonOf(() => openGoogleTicket(sealRaw(payload), NOW))).toBe('shape');
    });
  }

  it('refuses a payload that is not JSON and one that is JSON but not an object', () => {
    expect(reasonOf(() => openGoogleTicket(seal('not json', GOOGLE_TICKET_AAD), NOW))).toBe(
      'shape',
    );
    expect(reasonOf(() => openGoogleTicket(seal('[1,2]', GOOGLE_TICKET_AAD), NOW))).toBe('shape');
    expect(reasonOf(() => openGoogleTicket(seal('null', GOOGLE_TICKET_AAD), NOW))).toBe('shape');
  });

  it('a state with a verifier outside 43 to 128 characters is refused', () => {
    const sealState = (verifier: string) =>
      seal(JSON.stringify({ ...STATE, verifier, exp: NOW + STATE_MS }), GOOGLE_STATE_AAD);
    expect(reasonOf(() => openGoogleState(sealState('v'.repeat(42)), NOW))).toBe('shape');
    expect(reasonOf(() => openGoogleState(sealState('v'.repeat(129)), NOW))).toBe('shape');
    expect(openGoogleState(sealState('v'.repeat(128)), NOW).verifier).toHaveLength(128);
  });
});

describe('bindHashOf / bindMatches', () => {
  it('bindHashOf is 43 base64url characters and deterministic', () => {
    expect(BIND_HASH).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(bindHashOf(BIND)).toBe(BIND_HASH);
    expect(bindHashOf('another')).not.toBe(BIND_HASH);
  });

  it('is true for the right cookie value', () => {
    expect(bindMatches(BIND, BIND_HASH)).toBe(true);
  });

  it('is false for another value, an empty string, a different length and a non-ASCII value, and never throws', () => {
    expect(bindMatches('another-value', BIND_HASH)).toBe(false);
    expect(bindMatches('', BIND_HASH)).toBe(false);
    expect(bindMatches(BIND, 'short')).toBe(false);
    expect(bindMatches(BIND, `${BIND_HASH}x`)).toBe(false);
    expect(bindMatches('çãõ-値-🙂', BIND_HASH)).toBe(false);
    expect(bindMatches(BIND, '')).toBe(false);
  });

  it('is false for any non-string and never throws', () => {
    for (const value of [undefined, null, 1, {}, [], Buffer.from(BIND)]) {
      expect(bindMatches(value, BIND_HASH)).toBe(false);
      expect(bindMatches(BIND, value)).toBe(false);
    }
  });
});

describe('nothing leaks (GOOG-12)', () => {
  it('a sealed ticket contains none of the plaintext fields, in clear or in base64url', () => {
    const sealed = sealGoogleTicket(TICKET, NOW);
    for (const secret of [TICKET.email, TICKET.sub, TICKET.name, TICKET.host, TICKET.tenantId]) {
      expect(sealed).not.toContain(secret);
      expect(sealed).not.toContain(Buffer.from(secret).toString('base64url'));
    }
  });

  it('a sealed state contains neither the verifier nor the nonce', () => {
    const sealed = sealGoogleState(STATE, NOW);
    for (const secret of [STATE.verifier, STATE.nonce, STATE.host]) {
      expect(sealed).not.toContain(secret);
      expect(sealed).not.toContain(Buffer.from(secret).toString('base64url'));
    }
  });

  it('sealing the same payload twice gives two different strings (a random IV)', () => {
    expect(sealGoogleTicket(TICKET, NOW)).not.toBe(sealGoogleTicket(TICKET, NOW));
    expect(sealGoogleState(STATE, NOW)).not.toBe(sealGoogleState(STATE, NOW));
  });
});
