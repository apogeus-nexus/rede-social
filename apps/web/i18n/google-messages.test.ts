import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { loadMessages } from './messages';

/**
 * Phase 14 plan 05 (GOOG-01, D-1053, D-1061, UI-D-1056, UI-D-1075, T-14-06): the `google` catalog the two
 * buttons, the caption and the failure line read. A REAL translator over the real pt-BR catalog: every key
 * exists and renders non-empty, the copy is the approved UI-SPEC's, the product says "Google" and never
 * "Gmail", the failure sentence names no cause, and no string says by which method an account signs in.
 */

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
type Translate = (key: string) => string;
const t = createTranslator({
  locale: 'pt-BR',
  messages,
  namespace: 'google',
}) as unknown as Translate;

const KEYS = ['login', 'signup', 'starting', 'caption', 'failed'] as const;

describe('the google catalog (Phase 14)', () => {
  it('holds exactly the five keys, in one namespace file', () => {
    const own = (messages as Record<string, Record<string, unknown>>).google ?? {};
    expect(Object.keys(own).sort()).toEqual([...KEYS].sort());
  });

  it.each(KEYS)('%s exists and renders non-empty', (key) => {
    expect(typeof (messages as Record<string, Record<string, unknown>>).google?.[key]).toBe(
      'string',
    );
    expect(t(key).trim().length).toBeGreaterThan(0);
  });

  it('carries the exact approved copy', () => {
    expect(t('login')).toBe('Entrar com Google');
    expect(t('signup')).toBe('Criar conta com Google');
    expect(t('starting')).toBe('Abrindo o Google…');
    expect(t('caption')).toBe(
      'Você confirma as regras da comunidade e os termos no próximo passo.',
    );
    expect(t('failed')).toBe(
      'Não foi possível entrar com o Google. Tente de novo ou use seu e-mail e senha.',
    );
  });

  it('uses the single ellipsis character and never three dots', () => {
    expect(t('starting')).toContain('…');
    expect(t('starting')).not.toContain('...');
  });

  it('says Google, never Gmail, and both button labels name the action and the product', () => {
    for (const key of KEYS) expect(t(key)).not.toMatch(/gmail/i);
    expect(t('login')).toMatch(/Google/);
    expect(t('signup')).toMatch(/Google/);
    expect(t('login')).not.toBe('Google');
  });

  it('the failure sentence names no cause', () => {
    expect(t('failed')).not.toMatch(
      /cancel|verific|expir|erro|c[oó]digo|recus|negad|inv[aá]lid|e-mail n[aã]o/i,
    );
  });

  it('no string says an account uses Google, has no password or names another community', () => {
    for (const key of KEYS) {
      expect(t(key), key).not.toMatch(/usa (o )?google|conta google|sem senha|outra comunidade/i);
    }
  });
});
