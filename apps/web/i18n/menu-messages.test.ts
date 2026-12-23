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

  const NARROW = ['topNarrow', 'itemNarrow', 'itemNarrowName'] as const;
  const raw = (key: string) =>
    (messages as unknown as { admin: { menu: Record<string, string> } }).admin.menu[key] as string;

  it('the three narrow sentences read exactly as the approved copy and keep their placeholders', () => {
    expect(raw('topNarrow')).toBe(
      'Em celulares com menos de 360 px, {item} sai do topo e passa para o menu do Perfil.',
    );
    expect(raw('itemNarrow')).toBe('Em celulares estreitos, passa para o menu do Perfil.');
    expect(raw('itemNarrowName')).toBe(
      '{item}, posição {position} de {total}, passa para o menu do Perfil em celulares estreitos',
    );
    expect(admin('topNarrow', { item: 'Loja' })).toBe(
      'Em celulares com menos de 360 px, Loja sai do topo e passa para o menu do Perfil.',
    );
    expect(admin('itemNarrowName', { item: 'Loja', position: 3, total: 3 })).toBe(
      'Loja, posição 3 de 3, passa para o menu do Perfil em celulares estreitos',
    );
  });

  it.each(NARROW)('%s is non-empty, NFC and has no straight apostrophe', (key) => {
    expect(raw(key).trim().length).toBeGreaterThan(0);
    expect(raw(key)).toBe(raw(key).normalize('NFC'));
    expect(raw(key)).not.toContain("'");
  });

  it('no two of the new leaves hold the same text, and admin.menu keeps the keys it had', () => {
    expect(new Set(NARROW.map(raw)).size).toBe(NARROW.length);
    expect(raw('unnamedNote')).not.toBe(raw('itemNarrow'));
    for (const key of ['title', 'topCount', 'topFull', 'item', 'moved', 'save', 'saved']) {
      expect(typeof raw(key)).toBe('string');
    }
  });
});
