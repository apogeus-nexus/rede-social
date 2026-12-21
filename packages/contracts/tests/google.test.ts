import { describe, expect, it } from 'vitest';
import { signupBodySchema } from '../src/auth';
import {
  GOOGLE_NAME_MAX,
  GOOGLE_NAME_MIN,
  GOOGLE_ORIGEMS,
  GOOGLE_STATE_TTL_S,
  GOOGLE_TICKET_TTL_S,
  googleCallbackBodySchema,
  googleCallbackResponseSchema,
  googleOrigemSchema,
  googleRedeemBodySchema,
  googleRedeemResponseSchema,
  googleStartBodySchema,
  googleStartResponseSchema,
  normalizeGoogleName,
} from '../src/google';

/** 14-01 (GOOG-02, GOOG-10, D-1067): the Google sign-in contract and the one name normaliser. */

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const BIND_HASH = 'A'.repeat(43);

describe('google contract: origem, constants', () => {
  it('the origem enum is closed: entrar and cadastro', () => {
    expect([...GOOGLE_ORIGEMS]).toEqual(['entrar', 'cadastro']);
    expect(googleOrigemSchema.safeParse('entrar').success).toBe(true);
    expect(googleOrigemSchema.safeParse('cadastro').success).toBe(true);
    expect(googleOrigemSchema.safeParse('login').success).toBe(false);
  });

  it('the time constants and the name bounds are the agreed values', () => {
    expect(GOOGLE_STATE_TTL_S).toBe(600);
    expect(GOOGLE_TICKET_TTL_S).toBe(90);
  });

  it('the name bounds equal the bounds of signupBodySchema.shape.name', () => {
    const name = signupBodySchema.shape.name;
    expect(name.safeParse('x'.repeat(GOOGLE_NAME_MAX)).success).toBe(true);
    expect(name.safeParse('x'.repeat(GOOGLE_NAME_MAX + 1)).success).toBe(false);
    expect(name.safeParse('x'.repeat(GOOGLE_NAME_MIN)).success).toBe(true);
    expect(name.safeParse('x'.repeat(GOOGLE_NAME_MIN - 1)).success).toBe(false);
  });
});

describe('google contract: start', () => {
  const good = { host: 'rede-demo.localhost', origem: 'entrar', bindHash: BIND_HASH };

  it('accepts its good shape and refuses an unknown key', () => {
    expect(googleStartBodySchema.safeParse(good).success).toBe(true);
    expect(googleStartBodySchema.safeParse({ ...good, extra: 1 }).success).toBe(false);
  });

  it('bounds the host, the origem and the 43-character base64url bind hash', () => {
    expect(googleStartBodySchema.safeParse({ ...good, host: '' }).success).toBe(false);
    expect(googleStartBodySchema.safeParse({ ...good, host: 'a'.repeat(254) }).success).toBe(false);
    expect(googleStartBodySchema.safeParse({ ...good, origem: 'x' }).success).toBe(false);
    expect(googleStartBodySchema.safeParse({ ...good, bindHash: 'A'.repeat(42) }).success).toBe(
      false,
    );
    expect(googleStartBodySchema.safeParse({ ...good, bindHash: 'A'.repeat(44) }).success).toBe(
      false,
    );
    expect(
      googleStartBodySchema.safeParse({ ...good, bindHash: `${'A'.repeat(42)}=` }).success,
    ).toBe(false);
    expect(
      googleStartBodySchema.safeParse({ ...good, bindHash: `${'a-_'.repeat(14)}A` }).success,
    ).toBe(true);
  });

  it('the answer carries a url and nothing else', () => {
    expect(
      googleStartResponseSchema.safeParse({ url: 'https://accounts.google.com/x' }).success,
    ).toBe(true);
    expect(googleStartResponseSchema.safeParse({ url: 'u', extra: 1 }).success).toBe(false);
    expect(googleStartResponseSchema.safeParse({}).success).toBe(false);
  });
});

describe('google contract: callback', () => {
  it('accepts an empty body: a missing key is a failure the route answers, never a 400', () => {
    expect(googleCallbackBodySchema.safeParse({}).success).toBe(true);
    expect(googleCallbackBodySchema.safeParse({ code: 'c', state: 's' }).success).toBe(true);
    expect(googleCallbackBodySchema.safeParse({ error: 'access_denied' }).success).toBe(true);
  });

  it('bounds each key and refuses an unknown one', () => {
    expect(googleCallbackBodySchema.safeParse({ code: 'x'.repeat(2049) }).success).toBe(false);
    expect(googleCallbackBodySchema.safeParse({ state: 'x'.repeat(4097) }).success).toBe(false);
    expect(googleCallbackBodySchema.safeParse({ error: 'x'.repeat(257) }).success).toBe(false);
    expect(googleCallbackBodySchema.safeParse({ code: 'x'.repeat(2048) }).success).toBe(true);
    expect(googleCallbackBodySchema.safeParse({ other: 'x' }).success).toBe(false);
  });

  it('the answer is a redirect string or null, and nothing else', () => {
    expect(googleCallbackResponseSchema.safeParse({ redirectTo: 'https://a.test/x' }).success).toBe(
      true,
    );
    expect(googleCallbackResponseSchema.safeParse({ redirectTo: null }).success).toBe(true);
    expect(googleCallbackResponseSchema.safeParse({}).success).toBe(false);
    expect(googleCallbackResponseSchema.safeParse({ redirectTo: null, extra: 1 }).success).toBe(
      false,
    );
  });
});

describe('google contract: redeem', () => {
  it('the body needs a ticket (up to 4096) and a bind (1 to 128), strictly', () => {
    expect(googleRedeemBodySchema.safeParse({ ticket: 't', bind: 'b' }).success).toBe(true);
    expect(googleRedeemBodySchema.safeParse({ ticket: 't', bind: '' }).success).toBe(false);
    expect(googleRedeemBodySchema.safeParse({ ticket: 't', bind: 'b'.repeat(129) }).success).toBe(
      false,
    );
    expect(googleRedeemBodySchema.safeParse({ ticket: 't'.repeat(4097), bind: 'b' }).success).toBe(
      false,
    );
    expect(googleRedeemBodySchema.safeParse({ ticket: 't' }).success).toBe(false);
    expect(googleRedeemBodySchema.safeParse({ ticket: 't', bind: 'b', x: 1 }).success).toBe(false);
  });

  it('the answer is a union on outcome: ok carries a tokenHash, the others carry nothing but origem', () => {
    expect(googleRedeemResponseSchema.safeParse({ outcome: 'ok', tokenHash: 'h' }).success).toBe(
      true,
    );
    expect(
      googleRedeemResponseSchema.safeParse({ outcome: 'ok', tokenHash: 'h', origem: 'cadastro' })
        .success,
    ).toBe(true);
    expect(googleRedeemResponseSchema.safeParse({ outcome: 'ok' }).success).toBe(false);
    expect(googleRedeemResponseSchema.safeParse({ outcome: 'not_allowed' }).success).toBe(true);
    expect(
      googleRedeemResponseSchema.safeParse({ outcome: 'refused', origem: 'entrar' }).success,
    ).toBe(true);
    expect(
      googleRedeemResponseSchema.safeParse({ outcome: 'refused', tokenHash: 'h' }).success,
    ).toBe(false);
  });

  it('rejects an unknown outcome and an unknown origem', () => {
    expect(googleRedeemResponseSchema.safeParse({ outcome: 'maybe' }).success).toBe(false);
    expect(googleRedeemResponseSchema.safeParse({ outcome: 'refused', origem: 'x' }).success).toBe(
      false,
    );
  });
});

describe('normalizeGoogleName (GOOG-02, UI-D-1076)', () => {
  it('keeps a one-word name', () => {
    expect(normalizeGoogleName('Ana')).toBe('Ana');
  });

  it('trims and collapses leading, trailing and repeated spaces, tabs and newlines to one space', () => {
    expect(normalizeGoogleName('  Ana   Souza  ')).toBe('Ana Souza');
    expect(normalizeGoogleName('Ana\t\tSouza')).toBe('Ana Souza');
    expect(normalizeGoogleName('\nAna \n Maria\r\nSouza\n')).toBe('Ana Maria Souza');
  });

  it('normalises a combining accent form to NFC', () => {
    const decomposed = 'José Silva'; // "e" + combining acute
    expect(decomposed).not.toBe(decomposed.normalize('NFC'));
    const result = normalizeGoogleName(decomposed);
    expect(result).toBe('José Silva');
    expect(result).toBe(result.normalize('NFC'));
  });

  it('cuts a 300-character name at 120 code points, never splitting a surrogate pair', () => {
    // 119 ASCII characters then an emoji (a surrogate pair) sitting across the 120th position, then more.
    const raw = `${'a'.repeat(119)}\u{1F600}${'b'.repeat(180)}`;
    expect(raw.length).toBeGreaterThanOrEqual(300);
    const result = normalizeGoogleName(raw);
    expect(Array.from(result).length).toBeLessThanOrEqual(GOOGLE_NAME_MAX);
    expect(result).toBe(`${'a'.repeat(119)}\u{1F600}`);
    // no lone surrogate anywhere
    expect(
      /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(result),
    ).toBe(false);
    expect(LONE_SURROGATE.test(result)).toBe(false);
  });

  it('cuts an emoji that would start past the maximum away whole', () => {
    const raw = `${'a'.repeat(120)}\u{1F600}`;
    const result = normalizeGoogleName(raw);
    expect(result).toBe('a'.repeat(120));
    expect(LONE_SURROGATE.test(result)).toBe(false);
  });

  it('gives an empty string for a name made only of spaces and for a 1-character name', () => {
    expect(normalizeGoogleName('     ')).toBe('');
    expect(normalizeGoogleName(' \t\n ')).toBe('');
    expect(normalizeGoogleName('A')).toBe('');
    expect(normalizeGoogleName(' A ')).toBe('');
    expect(normalizeGoogleName('Al')).toBe('Al');
  });

  it('gives an empty string for a non-string', () => {
    expect(normalizeGoogleName(null)).toBe('');
    expect(normalizeGoogleName(undefined)).toBe('');
    expect(normalizeGoogleName(42)).toBe('');
    expect(normalizeGoogleName({ name: 'Ana' })).toBe('');
    expect(normalizeGoogleName(['Ana'])).toBe('');
  });

  it('never leaves a trailing space after the cut', () => {
    const raw = `${'a'.repeat(119)} ${'b'.repeat(50)}`;
    const result = normalizeGoogleName(raw);
    expect(result).toBe('a'.repeat(119));
  });
});
