/**
 * 2026-10-12 — what the profile (`/perfil`) computes from reads it already makes: no endpoint of its
 * own. Pure (no React, no catalog, no clock). Since 2026-10-13 that was the "Complete seu perfil"
 * warning and the Eventos and Comunidades rails; the rails left in 12.11-05 (AJU-16), so only the
 * warning is left.
 */

/** One item of "Complete seu perfil". */
export type ProfileCompletenessItem = { key: 'photo' | 'bio' | 'instagram'; done: boolean };

export type ProfileCompleteness = {
  items: ProfileCompletenessItem[];
  done: number;
  total: number;
  /** 0 to 100, rounded: 0, 33, 67 or 100 for the three items. */
  percent: number;
};

/**
 * How complete the member's own profile is: the photo, the bio TEXT (a bio of only whitespace is
 * missing) and the Instagram handle, the last two as `splitProfileBio` splits the stored bio.
 */
export function profileCompleteness(profile: {
  avatarAssetId: string | null;
  bioText: string;
  instagram: string | null;
}): ProfileCompleteness {
  const items: ProfileCompletenessItem[] = [
    { key: 'photo', done: profile.avatarAssetId !== null },
    { key: 'bio', done: profile.bioText.trim() !== '' },
    { key: 'instagram', done: profile.instagram !== null },
  ];
  const done = items.filter((item) => item.done).length;
  return { items, done, total: items.length, percent: Math.round((done / items.length) * 100) };
}
