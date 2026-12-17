import { describe, expect, it } from 'vitest';
import { EXPLORE_HREF, EXPLORE_SLOT_KEY, showsInicioTabs } from './explore';

/**
 * 12.11-03 (D-986): who gets Explorar, decided by the composed permissions with `social` effective,
 * never from a role comparison.
 */

describe('Explorar, its address and its menu key (D-986, UI-D-985)', () => {
  it('lives on its own path, under the key `explore`', () => {
    expect(EXPLORE_HREF).toBe('/explorar');
    expect(EXPLORE_SLOT_KEY).toBe('explore');
  });
});

describe('showsInicioTabs (D-479: the composed permissions decide, with social effective)', () => {
  const social = [{ key: 'feed' }, { key: 'social' }];

  it('a member (social.participate) gets Explorar', () => {
    expect(showsInicioTabs(['social.participate', 'feed.post.create'], social)).toBe(true);
  });

  it('a moderator (moderation.manage) gets Explorar', () => {
    expect(showsInicioTabs(['moderation.manage', 'content.publish'], social)).toBe(true);
  });

  it('support_tenant (neither permission) does not', () => {
    expect(showsInicioTabs(['chat.support.reply'], social)).toBe(false);
    expect(showsInicioTabs([], social)).toBe(false);
  });

  it('with the social module absent nobody does, whatever the permissions', () => {
    const noSocial = [{ key: 'feed' }];
    expect(showsInicioTabs(['social.participate'], noSocial)).toBe(false);
    expect(showsInicioTabs(['moderation.manage'], noSocial)).toBe(false);
  });
});
