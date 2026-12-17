import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import { profileMenuGroups } from './profile-menu';

/** 12.11-05 (AJU-14, UI-D-1001): the profile menu's groups and rows, per role and per module. */

const keys = (role: string) =>
  profileMenuGroups({ role, permissions: [], modules: [] }).map((group) => [
    group.key,
    group.rows.map((row) => row.key),
  ]);

describe('profileMenuGroups', () => {
  it('a member and the administrator get Editar perfil, Ver insights and Configurações', () => {
    for (const role of ['member', 'admin_tenant']) {
      expect(keys(role)).toEqual([
        ['account', ['editProfile', 'insights']],
        ['app', ['settings']],
      ]);
    }
  });

  it('support has no insights row', () => {
    expect(keys('support_tenant')).toEqual([
      ['account', ['editProfile']],
      ['app', ['settings']],
    ]);
  });

  it('every title, label and hint it names is in the catalog', () => {
    const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
    const t = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'profile.menu' as never,
    }) as unknown as { has: (key: string) => boolean };
    const groups = profileMenuGroups({ role: 'member', permissions: [], modules: [] });
    const named = groups.flatMap((group) => [
      group.title,
      ...group.rows.flatMap((row) => [row.label, row.hint]),
    ]);
    expect(named.filter((key) => !t.has(key))).toEqual([]);
  });
});
