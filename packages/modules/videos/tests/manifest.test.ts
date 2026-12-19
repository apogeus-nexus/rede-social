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

  it('has no nav entry, no requires and no routes yet', () => {
    expect(videosModule).not.toHaveProperty('nav');
    expect(videosModule.requires).toBeUndefined();
    expect(videosModule.routes).toBeUndefined();
  });
});
