/**
 * Explorar as a destination of its own (12.11-03, D-986; AJU-05, AJU-06): its path, its menu key and
 * the ONE rule that says who gets it. The page's gate and the menu entry both read `showsInicioTabs`,
 * so the entry is never shown to someone the screen refuses; the API's own guards stay the control.
 *
 * A plain `.ts` module with no React in it, so the server page, the shell's host composition and the
 * unit tests read the same values.
 */

/** The route (until 12.11 it was `/inicio?aba=explorar`, which now redirects here). */
export const EXPLORE_HREF = '/explorar';

/** The key of the menu entry: the one a saved "Menu do app" names. */
export const EXPLORE_SLOT_KEY = 'explore';

/**
 * Who gets Explorar at all (D-479): a viewer whose COMPOSED permissions hold `social.participate` (a
 * member) or `moderation.manage` (a moderator), with the `social` module in the bootstrap's module
 * list. Never a role comparison: the permissions are the SAME composed set the API's guards evaluate,
 * so the screen and the API cannot disagree. `support_tenant` holds neither, and with `social` off
 * the module is not on the list, so both get no entry and `/explorar` sends them to Início.
 */
export function showsInicioTabs(
  permissions: readonly string[],
  modules: ReadonlyArray<{ key: string }>,
): boolean {
  if (!modules.some((module) => module.key === 'social')) return false;
  return permissions.includes('social.participate') || permissions.includes('moderation.manage');
}
