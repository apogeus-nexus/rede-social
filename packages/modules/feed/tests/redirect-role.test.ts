import { ApiError } from '@rede-social/core/server/http/api-error';
import { describe, expect, it, vi } from 'vitest';

/**
 * 12.10-03 (REDIR-07, REDIR-08; D-965, D-967), without a database: the role refusal of the redirect button is
 * `ctx.role !== 'admin_tenant'`, not `=== 'member'`, and it runs BEFORE any statement. A support user is stopped by the
 * route permission first (403), so the service check is proved here: a lane that opens at all fails the test.
 */

const lane = vi.hoisted(() => ({ opened: 0, flagReads: 0 }));

vi.mock('@rede-social/core/db/tenant-tx', () => ({
  withTenantTx: async () => {
    lane.opened += 1;
    throw new Error('the lane must not open for a refused redirect');
  },
}));
vi.mock('@rede-social/core/server/modules/flags-cache', () => ({
  moduleFlags: {
    isEnabled: async () => true,
    enabledKeys: async () => {
      lane.flagReads += 1;
      return new Set<string>();
    },
  },
}));

const { createPost, updatePost } = await import('../server/service');

const ctxOf = (role: string) =>
  ({
    tenantId: '44444444-4444-4444-8444-444444444444',
    userId: '11111111-1111-4111-8111-111111111111',
    role,
    requestId: 'req',
  }) as never;

const BUTTON = {
  label: 'Ver',
  kind: 'page' as const,
  pageKey: 'eventos',
  linkUrl: null,
};

describe('the redirect role refusal (D-965, D-967)', () => {
  it.each(['member', 'support_tenant'])(
    '%s naming a button or null is member_no_redirect on create and on update, with no statement and no flag read',
    async (role) => {
      for (const redirect of [BUTTON, null]) {
        const created = createPost(ctxOf(role), { caption: 'x', redirect });
        await expect(created).rejects.toBeInstanceOf(ApiError);
        await expect(created).rejects.toMatchObject({ details: { member: 'member_no_redirect' } });
        const updated = updatePost(ctxOf(role), '55555555-5555-4555-8555-555555555555', {
          redirect,
        });
        await expect(updated).rejects.toMatchObject({ details: { member: 'member_no_redirect' } });
      }
      expect(lane.opened).toBe(0);
      expect(lane.flagReads).toBe(0);
    },
  );

  it('admin_tenant is not refused by the role check (the lane opens)', async () => {
    await expect(
      createPost(ctxOf('admin_tenant'), { caption: 'x', redirect: null }),
    ).rejects.toThrow('the lane must not open');
    expect(lane.opened).toBe(1);
  });
});
