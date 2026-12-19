/**
 * The videos module's published contract surface (`@rede-social/module-videos/contracts`). The shared id
 * rule, the caps and the vocabularies live in `@rede-social/contracts/youtube`; this file holds the
 * permission constant, the shape every module contract has.
 */

/** The permission STRINGS, exported so the manifest and the web tier never retype them (D-338). */
export const VIDEOS_PERMISSIONS = {
  manage: 'videos.manage',
} as const;

export type VideosPermission = (typeof VIDEOS_PERMISSIONS)[keyof typeof VIDEOS_PERMISSIONS];
