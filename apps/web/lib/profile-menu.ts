import { KERNEL_PERMISSIONS } from '@rede-social/contracts/moderation';
import { CHAT_PERMISSIONS } from '@rede-social/module-chat/contracts';
import { STORE_PERMISSIONS } from '@rede-social/module-store/contracts';

/**
 * The permission that opens the video management list (Phase 12.12 plan 12, VID-19). Spelled once here, as the same
 * word the videos module's contract and the screen's own gate use, so the menu row cannot drift from `/videos/gerenciar`.
 */
const VIDEOS_MANAGE = 'videos.manage';

/**
 * The rows of the profile's menu (12.11-05, AJU-14, AJU-18, UI-D-1000, UI-D-1001). Pure: the page
 * passes what the bootstrap composed for this viewer (role, permissions, modules). `title`, `label`
 * and `hint` are catalog keys under `profile.menu`.
 *
 * A row exists only where its screen opens for the viewer: each gate mirrors the one the destination
 * page already applies (module for `notFound()`, composed permission where the page reads one). The
 * menu is navigation, never access control: the pages and the API keep their own guards
 * (T-12.11-15). A group with no row is not returned, and the order never changes with what is gone.
 * Meus pedidos, Notas fiscais and Recompensas have no row: those areas do not exist.
 */

export type ProfileMenuRowKey =
  | 'editProfile'
  | 'insights'
  | 'notifications'
  | 'purchased'
  | 'events'
  | 'communities'
  | 'courses'
  | 'members'
  | 'moderation'
  | 'store'
  | 'videos'
  | 'settings'
  | 'support';

export type ProfileMenuGroupKey = 'account' | 'wallet' | 'participation' | 'management' | 'app';

export interface ProfileMenuRow {
  key: ProfileMenuRowKey;
  href: string;
  /** Which glyph the menu draws (the component owns the icons, a server value stays serializable). */
  icon: ProfileMenuRowKey;
  label: string;
  hint: string;
}

export interface ProfileMenuGroup {
  key: ProfileMenuGroupKey;
  title: string;
  rows: ProfileMenuRow[];
}

export interface ProfileMenuInput {
  role: string;
  permissions: readonly string[];
  modules: readonly { key: string }[];
}

const row = (key: ProfileMenuRowKey, href: string, hint = 'hint'): ProfileMenuRow => ({
  key,
  href,
  icon: key,
  label: `rows.${key}.label`,
  hint: `rows.${key}.${hint}`,
});

/** The member's activity and the owner's panel live on `/perfil/insights` for these two roles only. */
export function hasInsights(role: string): boolean {
  return role === 'member' || role === 'admin_tenant';
}

/** The ordered groups with their rows. A group with no row is not returned. */
export function profileMenuGroups({
  role,
  permissions,
  modules,
}: ProfileMenuInput): ProfileMenuGroup[] {
  const on = new Set(modules.map((module) => module.key));
  const can = new Set(permissions);
  // "Gestão" is the administrator's alone, as the request asks; other roles reach what their
  // permissions open through Configurações.
  const admin = role === 'admin_tenant';
  const answers = can.has(CHAT_PERMISSIONS.answer);

  const groups: [ProfileMenuGroupKey, (ProfileMenuRow | false)[]][] = [
    [
      'account',
      [
        row('editProfile', '/perfil/editar'),
        hasInsights(role) && row('insights', '/perfil/insights'),
        on.has('notifications') && row('notifications', '/notificacoes'),
      ],
    ],
    ['wallet', [on.has('store') && row('purchased', '/loja/comprados')]],
    [
      'participation',
      [
        on.has('events') && row('events', '/eventos/meus'),
        on.has('communities') && row('communities', '/comunidades'),
        on.has('courses') && row('courses', '/area-membros/progresso'),
      ],
    ],
    [
      'management',
      [
        admin &&
          (can.has(KERNEL_PERMISSIONS.membersManage) ||
            can.has(KERNEL_PERMISSIONS.moderationManage)) &&
          row('members', '/configuracoes/membros'),
        admin &&
          can.has(KERNEL_PERMISSIONS.moderationManage) &&
          row('moderation', '/configuracoes/moderacao'),
        admin &&
          on.has('store') &&
          can.has(STORE_PERMISSIONS.manage) &&
          row('store', '/loja/gerenciar'),
        admin && on.has('videos') && can.has(VIDEOS_MANAGE) && row('videos', '/videos/gerenciar'),
      ],
    ],
    [
      'app',
      [
        row('settings', '/configuracoes'),
        (answers || can.has(CHAT_PERMISSIONS.contact)) &&
          row('support', '/suporte', answers ? 'staffHint' : 'hint'),
      ],
    ],
  ];

  return groups.flatMap(([key, candidates]) => {
    const rows = candidates.filter((entry): entry is ProfileMenuRow => entry !== false);
    return rows.length > 0 ? [{ key, title: `groups.${key}`, rows }] : [];
  });
}
