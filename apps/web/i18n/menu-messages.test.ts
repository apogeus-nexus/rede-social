import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { loadMessages } from './messages';

/**
 * Phase 15 (MENU-14; D-1086, UI-D-1095, UI-D-1097, UI-D-1098): the strings of the configurable phone
 * menu, read through a REAL translator over the real pt-BR catalog (one translator per namespace, so key
 * order in the files never matters). Exact wording, accents in NFC, the placeholders spelled as the code
 * passes them, and no straight apostrophe (ICU would treat it as an escape and swallow text).
 */

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));

type Translate = (key: string, values?: Record<string, unknown>) => string;
const admin = createTranslator({
  locale: 'pt-BR',
  messages,
  namespace: 'admin.menu',
}) as unknown as Translate;
const profile = createTranslator({
  locale: 'pt-BR',
  messages,
  namespace: 'profile.menu',
}) as unknown as Translate;

describe('the menu strings of Phase 15 (MENU-14)', () => {
  it('the unnamed note is true again: the item can be in the profile menu', () => {
    expect(admin('unnamedNote')).toBe(
      'Fica no topo ou no menu do Perfil até você escolher um lugar.',
    );
    expect(admin('unnamedNote')).not.toContain('Aparece no topo');
  });

  it('the profile menu strings of the top shortcuts', () => {
    expect(profile('groups.shortcuts')).toBe('Atalhos do topo');
    expect(profile('rows.shortcut.hint')).toBe('Atalho do topo do app');
  });

  it.each([
    ['admin.menu', () => admin('unnamedNote')],
    ['profile.menu.groups.shortcuts', () => profile('groups.shortcuts')],
    ['profile.menu.rows.shortcut.hint', () => profile('rows.shortcut.hint')],
  ])('%s is non-empty, NFC and has no straight apostrophe', (_key, read) => {
    const text = read();
    expect(text.trim().length).toBeGreaterThan(0);
    expect(text).toBe(text.normalize('NFC'));
    expect(text).not.toContain("'");
  });
});
