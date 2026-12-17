/**
 * The rows of the profile's menu (12.11-05, AJU-14, UI-D-1000, UI-D-1001). Pure: the page passes what
 * the bootstrap composed for this viewer and translates nothing here. `label` and `hint` are catalog
 * keys under `profile.menu`.
 */

export type ProfileMenuRowKey = 'editProfile' | 'insights' | 'settings';

export type ProfileMenuGroupKey = 'account' | 'app';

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
export function profileMenuGroups({ role }: ProfileMenuInput): ProfileMenuGroup[] {
  const groups: [ProfileMenuGroupKey, (ProfileMenuRow | false)[]][] = [
    [
      'account',
      [
        row('editProfile', '/perfil/editar'),
        hasInsights(role) && row('insights', '/perfil/insights'),
      ],
    ],
    ['app', [row('settings', '/configuracoes')]],
  ];
  return groups.flatMap(([key, candidates]) => {
    const rows = candidates.filter((entry): entry is ProfileMenuRow => entry !== false);
    return rows.length > 0 ? [{ key, title: `groups.${key}`, rows }] : [];
  });
}
