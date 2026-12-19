import { describe, expect, it } from 'vitest';
import { VIDEOS_PERMISSIONS } from '../contracts/index';
import { videosModule } from '../module';

describe('12.12-01 - the videos manifest (D-989, D-1001)', () => {
  it('has the confirmed key and permission name', () => {
    expect(videosModule.key).toBe('videos');
    expect(VIDEOS_PERMISSIONS).toEqual({ manage: 'videos.manage' });
  });

  it('composes manage for the admin only', () => {
    expect(videosModule.defaultRolePermissions).toEqual({ admin_tenant: ['videos.manage'] });
    expect(videosModule.defaultRolePermissions).not.toHaveProperty('support_tenant');
    expect(videosModule.defaultRolePermissions).not.toHaveProperty('member');
  });

  it('has no nav entry and no requires, and carries its routes (12.12-04)', () => {
    expect(videosModule).not.toHaveProperty('nav');
    expect(videosModule.requires).toBeUndefined();
    expect(videosModule.routes).toBeTypeOf('function');
  });

  it('declares the two home slots at orders 6 and 8 (12.12-14, D-996, D-997)', () => {
    expect(videosModule.home).toEqual([{ order: 6 }, { order: 8 }]);
  });
});
