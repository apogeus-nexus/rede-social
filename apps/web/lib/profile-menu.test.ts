import { join } from 'node:path';
import { KERNEL_PERMISSIONS } from '@rede-social/contracts/moderation';
import { CHAT_PERMISSIONS } from '@rede-social/module-chat/contracts';
import { STORE_PERMISSIONS } from '@rede-social/module-store/contracts';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { loadMessages } from '@/i18n/messages';
import { profileMenuGroups } from './profile-menu';

/** 12.11-05 (AJU-14, UI-D-1001): the profile menu's groups and rows, per role and per module. */

const MODULES = [
  'notifications',
  'store',
  'events',
  'communities',
  'courses',
  'chat',
  'social',
  'videos',
];

const PERMISSIONS: Record<string, string[]> = {
  member: [CHAT_PERMISSIONS.contact],
  admin_tenant: [
    KERNEL_PERMISSIONS.membersManage,
    KERNEL_PERMISSIONS.moderationManage,
    STORE_PERMISSIONS.manage,
    CHAT_PERMISSIONS.answer,
    'videos.manage',
  ],
  support_tenant: [CHAT_PERMISSIONS.answer],
};

const menu = (
  role: string,
  { off = [], permissions }: { off?: string[]; permissions?: readonly string[] } = {},
) =>
  profileMenuGroups({
    role,
    permissions: permissions ?? PERMISSIONS[role] ?? [],
    modules: MODULES.filter((key) => !off.includes(key)).map((key) => ({ key })),
  });

const shape = (groups: ReturnType<typeof profileMenuGroups>) =>
  groups.map((group) => [group.key, group.rows.map((row) => row.key)]);

/** Every row with every module on, in the UI-D-1001 order. */
const FULL: Record<string, [string, string[]][]> = {
  member: [
    ['account', ['editProfile', 'insights', 'notifications']],
    ['wallet', ['purchased']],
    ['participation', ['events', 'communities', 'courses']],
    ['app', ['settings', 'support']],
  ],
  admin_tenant: [
    ['account', ['editProfile', 'insights', 'notifications']],
    ['wallet', ['purchased']],
    ['participation', ['events', 'communities', 'courses']],
    ['management', ['members', 'moderation', 'store', 'videos']],
    ['app', ['settings', 'support']],
  ],
  support_tenant: [
    ['account', ['editProfile', 'notifications']],
    ['wallet', ['purchased']],
    ['participation', ['events', 'communities', 'courses']],
    ['app', ['settings', 'support']],
  ],
};

/** The rows each optional module takes with it when it is off. */
const BY_MODULE: Record<string, string[]> = {
  notifications: ['account:notifications'],
  store: ['wallet:purchased', 'management:store'],
  videos: ['management:videos'],
  events: ['participation:events'],
  communities: ['participation:communities'],
  courses: ['participation:courses'],
};

const without = (full: [string, string[]][], gone: string[]) =>
  full
    .map(([group, rows]): [string, string[]] => [
      group,
      rows.filter((row) => !gone.includes(`${group}:${row}`)),
    ])
    .filter(([, rows]) => rows.length > 0);

describe('profileMenuGroups', () => {
  describe.each(['member', 'admin_tenant', 'support_tenant'])('%s', (role) => {
    it('gets exactly its rows, in order, with every module on', () => {
      expect(shape(menu(role))).toEqual(FULL[role]);
    });

    it.each(Object.keys(BY_MODULE))('loses only the rows of %s when it is off', (key) => {
      expect(shape(menu(role, { off: [key] }))).toEqual(
        without(FULL[role] ?? [], BY_MODULE[key] ?? []),
      );
    });

    it('with every optional module off and no permission draws no empty group', () => {
      expect(shape(menu(role, { off: MODULES, permissions: [] }))).toEqual([
        ['account', role === 'support_tenant' ? ['editProfile'] : ['editProfile', 'insights']],
        ['app', ['settings']],
      ]);
    });
  });

  it('points every row at its screen', () => {
    expect(
      menu('admin_tenant').flatMap((group) => group.rows.map((row) => [row.key, row.href])),
    ).toEqual([
      ['editProfile', '/perfil/editar'],
      ['insights', '/perfil/insights'],
      ['notifications', '/notificacoes'],
      ['purchased', '/loja/comprados'],
      ['events', '/eventos/meus'],
      ['communities', '/comunidades'],
      ['courses', '/area-membros/progresso'],
      ['members', '/configuracoes/membros'],
      ['moderation', '/configuracoes/moderacao'],
      ['store', '/loja/gerenciar'],
      ['videos', '/videos/gerenciar'],
      ['settings', '/configuracoes'],
      ['support', '/suporte'],
    ]);
  });

  it('draws Gestão for the administrator only, whatever another role holds', () => {
    for (const role of ['member', 'support_tenant']) {
      const groups = menu(role, { permissions: PERMISSIONS.admin_tenant });
      expect(groups.map((group) => group.key)).not.toContain('management');
    }
  });

  it('gives Membros to whoever holds only one of members or moderation', () => {
    const management = (permission: string) =>
      menu('admin_tenant', { permissions: [permission] })
        .find((group) => group.key === 'management')
        ?.rows.map((row) => row.key);
    expect(management(KERNEL_PERMISSIONS.membersManage)).toEqual(['members']);
    expect(management(KERNEL_PERMISSIONS.moderationManage)).toEqual(['members', 'moderation']);
    expect(management(STORE_PERMISSIONS.manage)).toEqual(['store']);
  });

  it('hints Ajuda e suporte by the chat: talk to the team, or the tickets for who answers', () => {
    const support = (role: string) =>
      menu(role)
        .flatMap((group) => group.rows)
        .find((row) => row.key === 'support')?.hint;
    expect(support('member')).toBe('rows.support.hint');
    expect(support('admin_tenant')).toBe('rows.support.staffHint');
    expect(support('support_tenant')).toBe('rows.support.staffHint');
  });

  it('every title, label and hint it names is in the catalog', () => {
    const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
    const t = createTranslator({
      locale: 'pt-BR',
      messages,
      namespace: 'profile.menu' as never,
    }) as unknown as { has: (key: string) => boolean };
    const groups = [...menu('admin_tenant'), ...menu('member')];
    const named = groups.flatMap((group) => [
      group.title,
      ...group.rows.flatMap((row) => [row.label, row.hint]),
    ]);
    expect(named.filter((key) => !t.has(key))).toEqual([]);
  });
});

describe('profileMenuGroups: Vídeos (12.12-12, VID-19)', () => {
  const rowsOf = (groups: ReturnType<typeof profileMenuGroups>, group: string) =>
    groups.find((entry) => entry.key === group)?.rows.map((entry) => entry.key) ?? [];

  it('is the LAST row of Gestão for the administrator who holds videos.manage with the module on, pointing at the list', () => {
    const groups = menu('admin_tenant');
    expect(rowsOf(groups, 'management')).toEqual(['members', 'moderation', 'store', 'videos']);
    const row = groups.flatMap((group) => group.rows).find((entry) => entry.key === 'videos');
    expect(row).toMatchObject({
      href: '/videos/gerenciar',
      icon: 'videos',
      label: 'rows.videos.label',
      hint: 'rows.videos.hint',
    });
  });

  it('is absent without the module, without the permission, and for every role but the administrator', () => {
    expect(rowsOf(menu('admin_tenant', { off: ['videos'] }), 'management')).not.toContain('videos');
    expect(
      rowsOf(
        menu('admin_tenant', {
          permissions: PERMISSIONS.admin_tenant?.filter((key) => key !== 'videos.manage'),
        }),
        'management',
      ),
    ).not.toContain('videos');
    for (const role of ['member', 'support_tenant']) {
      const groups = menu(role, { permissions: ['videos.manage'] });
      expect(groups.flatMap((group) => group.rows.map((entry) => entry.key))).not.toContain(
        'videos',
      );
    }
  });

  it('has its label and hint in the real catalog', () => {
    const t = createTranslator({
      locale: 'pt-BR',
      messages: loadMessages(join(process.cwd(), 'messages', 'pt-BR')),
      namespace: 'profile.menu',
    }) as unknown as (key: string) => string;
    expect(t('rows.videos.label')).toBe('Vídeos');
    expect(t('rows.videos.hint')).toBe('Importar e organizar vídeos do YouTube');
  });
});
