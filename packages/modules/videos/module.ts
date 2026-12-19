import { defineModule } from '@rede-social/core/server/modules/manifest';
import { VIDEOS_PERMISSIONS } from './contracts/index';

/**
 * The manifest: everything the kernel needs to know about this module, as data (MOD-01).
 *
 * **On for every tenant** (D-1001): the module is a toggleable key like the others and the migration of
 * plan 02 backfills it, so a tenant's Vídeos list and the second video source of lessons, lives and events
 * never depend on a per-tenant step. **No `nav`**: the Vídeos list is an existing screen, not a new shell
 * entry. **No `requires`**: a long video in a lesson works whatever other module is on. **`routes`** are the
 * staff API, mounted at `/v1/videos` with the module's own guard chain (`/v1/videos/manage/*`, plan 04); the
 * member routes of plan 05 join them.
 *
 * **Two home slots, orders 6 and 8** (12.12-14, D-996, D-997, D-1001, UI-D-1006, UI-D-1011): index 0 is the
 * shortcut-pills row under the stories band (5), index 1 is the featured video card above the feed (10); the
 * events slot at 7 has no renderer, so the two sit back to back. Their renderers are `videosFiltersHome` and
 * `videosFeaturedHome` in `apps/web/lib/registry.tsx` (the kernel imports no module UI). Being the module's own
 * slots, they exist exactly when the tenant has the module: with it off Início is what it was.
 *
 * **`videos.manage` is admin-only BY CONSTRUCTION** (D-989, the payments and profile_form rule): composed
 * for `admin_tenant` only, since the database authorises the writes by the `admin_tenant` claim. Composing
 * it for `support_tenant` would make that role's writes fail under RLS; `apps/api/tests/unit/registry.test.ts`
 * (case 22b) fails first. A `member` never gets it.
 */
export const videosModule = defineModule({
  key: 'videos',
  home: [{ order: 6 }, { order: 8 }],
  routes: () => import('./server/routes').then((m) => m.videosRoutes),
  defaultRolePermissions: {
    admin_tenant: [VIDEOS_PERMISSIONS.manage],
  },
});
