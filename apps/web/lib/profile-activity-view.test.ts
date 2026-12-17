import { describe, expect, it } from 'vitest';
import { profileCompleteness } from './profile-activity-view';

describe('profileCompleteness — Foto, Bio and Instagram', () => {
  const profile = (avatarAssetId: string | null, bioText: string, instagram: string | null) =>
    profileCompleteness({ avatarAssetId, bioText, instagram });
  const PHOTO = '11111111-1111-4111-8111-111111111111';

  it('lists the three items in order and rounds the percentage', () => {
    expect(profile(null, '', null)).toEqual({
      items: [
        { key: 'photo', done: false },
        { key: 'bio', done: false },
        { key: 'instagram', done: false },
      ],
      done: 0,
      total: 3,
      percent: 0,
    });
    expect(profile(PHOTO, '', null).percent).toBe(33);
    expect(profile(PHOTO, 'Professora.', null).percent).toBe(67);
    expect(profile(PHOTO, 'Professora.', 'ana.souza')).toMatchObject({ done: 3, percent: 100 });
    expect(profile(null, '', 'ana.souza').items.map((item) => item.done)).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('a bio of only whitespace is missing', () => {
    expect(profile(PHOTO, '  \n\t ', 'ana').items[1]).toEqual({ key: 'bio', done: false });
    expect(profile(PHOTO, '  \n\t ', 'ana').percent).toBe(67);
  });
});
