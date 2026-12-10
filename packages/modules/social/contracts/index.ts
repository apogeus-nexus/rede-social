import type { ModuleKey } from '@rede-social/contracts';
import { MEDIA_LIMITS } from '@rede-social/contracts/media';
import { isCheckoutLink } from '@rede-social/contracts/payments';
import { z } from 'zod';

/**
 * The social module's published contract surface (`@rede-social/module-social/contracts`): the
 * module key, the one permission the module owns (09-01), the follow graph's request and answer
 * shapes (09-02) and the per-tenant member media limits (09-06). The Explorar schemas arrive with the
 * plans that use them.
 */

/** The `tenant_modules.module_key` of this module (SOCIAL-01, D-482). */
export const SOCIAL_MODULE_KEY = 'social' as const;

/**
 * `social.participate` is composed for the role `member` ONLY, and that is by construction.
 *
 * The follow routes and the member branch of `GET /v1/members` check it, and the RLS policies and
 * SECURITY DEFINER functions those routes reach key on the MEMBER role of the caller's membership.
 * Granting it to `admin_tenant` or `support_tenant` (through settings or any other composition) would
 * let staff into routes whose SQL does not expect them: a follow row for a staff membership, or a
 * directory answer shaped for a member. Widen the SQL in the same change or never compose it
 * elsewhere; `apps/api/tests/unit/registry.test.ts` (case 16) fails first. The store's
 * `store.product.manage` carries the mirrored warning (admin-only by construction).
 *
 * 12.9-02 (D-956, BANNER-11): `social.banner.manage` is the MIRRORED admin-only key, the shape of
 * `store.product.manage` and `profile_form.manage`. It is composed for `admin_tenant` ONLY, never for
 * `member` or `support_tenant` (the `support_tenant` set is identical with and without `social`), and only
 * while `social` and `feed` are both effective (D-947, `requires: ['feed']`). The Explorar banner routes, the
 * screen gate and the table's admin policies all key on the tenant admin, so a staff or member grant through
 * settings would open a write the database refuses; case 16 and the admin-only case of the registry test
 * fail first.
 */
export const SOCIAL_PERMISSIONS = {
  participate: 'social.participate',
  bannerManage: 'social.banner.manage',
} as const;

/**
 * The closed refusal vocabulary of a follow (D-467). Today it has ONE word: the caller named their
 * own membership. Every other miss (unknown, another tenant's, staff, blocked, invited, removed) is
 * the bare 404 with NO code, because a code there would be an existence oracle (T-09-03). The route's
 * `defaultHook` lifts a Zod issue carrying one of these words into `details.follow`, and the service
 * throws the same word, so one vocabulary serves both layers.
 */
export const SOCIAL_FOLLOW_ISSUES = ['self_follow'] as const;
export type SocialFollowIssue = (typeof SOCIAL_FOLLOW_ISSUES)[number];
export const SOCIAL_FOLLOW_ISSUE_SET: ReadonlySet<string> = new Set(SOCIAL_FOLLOW_ISSUES);

/**
 * `PUT` / `DELETE /v1/social/follows/{membershipId}`: the state after the call and the target's
 * follower count. `.strict()` so the shape the API sends and the web parses cannot drift. A count of
 * exactly one is the integer 1 and zero is 0 (the web turns the singular label, EP-36).
 */
export const followResultSchema = z
  .object({
    following: z.boolean(),
    followerCount: z.number().int().min(0),
  })
  .strict();
export type FollowResult = z.infer<typeof followResultSchema>;

/**
 * The private lists (D-468). `SOCIAL_LIST_PAGE_SIZE` is what the web sends as `limit`; the server
 * clamps to `1..SOCIAL_LIST_MAX_PAGE_SIZE` so a crafted `?limit=100000` cannot ask for an unbounded
 * page. The query takes NO member id: the list is the session's own rows, and `.strict()` makes an
 * unknown key (`membershipId`, `userId`) a 400 rather than a silently ignored filter (D-468, T-09-04).
 *
 * `cursor` is OPAQUE (the kernel's `(created_at, id)` envelope, `paging.ts`): pass back the previous
 * `nextCursor` verbatim. A stale or tampered value is not an error, it is the first page.
 */
export const SOCIAL_LIST_PAGE_SIZE = 25;
export const SOCIAL_LIST_MAX_PAGE_SIZE = 50;
/** The longest cursor looked at: a base64url `{ v, n, id }` envelope is ~150 characters. */
const SOCIAL_MAX_CURSOR_LENGTH = 512;

export const socialListQuerySchema = z
  .object({
    cursor: z.string().max(SOCIAL_MAX_CURSOR_LENGTH).optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(SOCIAL_LIST_MAX_PAGE_SIZE)
      .default(SOCIAL_LIST_PAGE_SIZE),
  })
  .strict();
export type SocialListQuery = z.infer<typeof socialListQuerySchema>;

/**
 * One person in "Seguidores" or "Seguindo": the public profile fields (name, bio, photo) plus whether
 * the CALLER follows them (always true in "Seguindo"). No role, no counts, no email.
 */
export const socialListItemSchema = z
  .object({
    membershipId: z.uuid(),
    displayName: z.string(),
    bio: z.string().nullable(),
    avatarAssetId: z.uuid().nullable(),
    viewerFollows: z.boolean(),
  })
  .strict();
export type SocialListItem = z.infer<typeof socialListItemSchema>;

/** `nextCursor` is non-null EXACTLY when another row exists beyond this page. */
export const socialListPageSchema = z
  .object({
    items: z.array(socialListItemSchema),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type SocialListPage = z.infer<typeof socialListPageSchema>;

/**
 * `POST /v1/social/follows/state`: which of these members does the caller follow? One batched read
 * for a page of `/membros` rows beats N calls. 1 to 50 ids; the answer holds one item per input id in
 * INPUT order, and `following: false` for an id that is unknown, staff or another tenant's, so the
 * answer carries no existence signal.
 */
export const SOCIAL_FOLLOW_STATE_MAX_IDS = 50;
export const followStateBodySchema = z
  .object({
    membershipIds: z.array(z.uuid()).min(1).max(SOCIAL_FOLLOW_STATE_MAX_IDS),
  })
  .strict();
export type FollowStateBody = z.infer<typeof followStateBodySchema>;

/**
 * 11-11 (D-722, CHAT-07): the three profile FACTS a screen reads to decide what to offer, shared by the follow state
 * item and the social profile below. They are OPTIONAL keys appended to the shipped strict shapes, so a web built
 * before this plan still parses an answer that carries them, and a web built after tolerates an older API that does
 * not. The API always sends all three.
 *
 * - `canFollow`: the caller may start following this member. True only for a live `member` who is not the caller and
 *   has no block either way with them.
 * - `canMessage`: the SOCIAL half of "may write to them" (same conditions); the web composes it with the `chat.direct`
 *   permission, which this package does not know.
 * - `blockedByViewer`: true ONLY for the blocker looking at the blocked member (`app.is_blocked_by_viewer`), so the
 *   screen can show "Desbloquear". There is deliberately NO "blocked me" flag: the blocked member's answer is
 *   `canFollow: false, canMessage: false, blockedByViewer: false`, the same words a pair that simply cannot interact
 *   gets (T-11-03).
 */
export const memberFactFields = {
  canFollow: z.boolean().optional(),
  canMessage: z.boolean().optional(),
  blockedByViewer: z.boolean().optional(),
};

export const followStateSchema = z
  .object({
    items: z.array(
      z.object({ membershipId: z.uuid(), following: z.boolean(), ...memberFactFields }).strict(),
    ),
  })
  .strict();
export type FollowState = z.infer<typeof followStateSchema>;

/**
 * `GET /v1/social/members/{membershipId}` (FOLLOW-04): the SOCIAL variant of another member's profile,
 * a separate shape on purpose. The base `memberProfileSchema` (`@rede-social/contracts/profiles`)
 * stays `.strict()` and unchanged (D-45), so a role or a count can never ride on it. Exactly these
 * five keys plus the three optional facts (11-11), `.strict()`, so the shape cannot drift between the API and the web
 * (EP-41).
 *
 * `self` is true when the id is the caller's own membership; then `viewerFollows` is false.
 */
export const memberSocialProfileSchema = z
  .object({
    membershipId: z.uuid(),
    followerCount: z.number().int().min(0),
    followingCount: z.number().int().min(0),
    viewerFollows: z.boolean(),
    self: z.boolean(),
    ...memberFactFields,
  })
  .strict();
export type MemberSocialProfile = z.infer<typeof memberSocialProfileSchema>;

/**
 * 11-11 (D-727): the notification kind this module produces, `<module>.<kind>`. Stored as a string in
 * `notifications.kind` and rendered by the web's registry, so it is append-only like every kind (D-448). One kind
 * today: "começou a te seguir", sent once per ordered pair, to the bell only, never pushed.
 */
export const SOCIAL_NOTIFICATION_KINDS = { followed: 'social.followed' } as const;
export type SocialNotificationKind =
  (typeof SOCIAL_NOTIFICATION_KINDS)[keyof typeof SOCIAL_NOTIFICATION_KINDS];

/**
 * `social.followed` (D-727), emitted after the commit of the transaction that CREATED a follow row (never for a
 * repeat of an existing one). Ids only (T-04-05): the follower's display name, avatar and membership id are read by
 * the source in the worker. Declaration-merged into the kernel's `EventMap`, the feed's style.
 */
export interface SocialFollowed {
  tenantId: string;
  followerUserId: string;
  followeeUserId: string;
}

declare module '@rede-social/contracts' {
  interface EventMap {
    'social.followed': SocialFollowed;
  }
}

const MIB = 1024 * 1024;

/**
 * The admin limit of a (kind, purpose) pair, read once at import. A pair missing from the shared
 * table is a programming error that must stop the module at load rather than become an unbounded cap.
 */
function adminLimit(kind: 'image' | 'video') {
  const limit = MEDIA_LIMITS[kind].post;
  if (!limit) throw new Error(`no media limit for ${kind}/post`);
  return limit;
}

/**
 * D-474: a tenant's member allowance can NARROW what the admin may do and never widen it, so every
 * cap is the admin limit of the same kind. They are taken from the shared media table (`MEDIA_LIMITS`)
 * rather than retyped, so the day the admin limit moves the ceiling of the setting moves with it.
 */
export const SOCIAL_MAX_PHOTO_BYTES = adminLimit('image').maxBytes;
export const SOCIAL_MAX_VIDEO_BYTES = adminLimit('video').maxBytes;
export const SOCIAL_MAX_VIDEO_SECONDS = adminLimit('video').maxDurationSeconds ?? 300;
/**
 * Mirrors the feed's own image cap (`FEED_MAX_IMAGES`). The feed contract cannot be imported here (a
 * module may not import another module), so the number is written twice and
 * `apps/api/tests/unit/registry.test.ts` (case 19) reads both and fails the day they drift.
 */
export const SOCIAL_MAX_PHOTOS_PER_POST = 10;

const photoMaxBytesField = z.number().int().min(1).max(SOCIAL_MAX_PHOTO_BYTES);
const photosPerPostField = z.number().int().min(1).max(SOCIAL_MAX_PHOTOS_PER_POST);
const videoEnabledField = z.boolean();
const videoSecondsField = z.number().int().min(1).max(SOCIAL_MAX_VIDEO_SECONDS);
const videoBytesField = z.number().int().min(1).max(SOCIAL_MAX_VIDEO_BYTES);

/**
 * 10-05 (D-710, MCOMM-05): the most ACTIVE communities one member may own, an integer from 0 (nobody may
 * create) to 20. It lives in the `social` settings, beside the media limits, because it is a member
 * allowance of the same module and the same `super_admin` form; the communities module never imports
 * this package: it asks the kernel seam `memberCommunityPolicyFor`, which the app registry fills from
 * this schema (MOD-02).
 */
export const SOCIAL_MAX_COMMUNITIES_PER_MEMBER = 20;
const maxPerMemberField = z.number().int().min(0).max(SOCIAL_MAX_COMMUNITIES_PER_MEMBER);

/** The values a tenant gets until the `super_admin` edits them: 5 MB x 4 photos, video off (60 s, 100 MB). */
export const SOCIAL_SETTINGS_DEFAULTS = {
  media: {
    photoMaxBytes: 5 * MIB,
    photosPerPost: 4,
    video: { enabled: false, maxDurationSeconds: 60, maxBytes: 100 * MIB },
  },
  // 10-05 (D-710): three active communities per member until the `super_admin` says otherwise.
  communities: { maxPerMember: 3 },
} as const;

/**
 * `tenant_modules['social'].settings` as the REGISTRY and the platform GET read it (D-474). Tolerant
 * on purpose, the `feedSettingsSchema` style: an empty blob parses to the defaults, a stray key is
 * dropped, and the callers use `safeParse` and fall back to `SOCIAL_SETTINGS_DEFAULTS` on a malformed
 * value, so a bad stored blob can never throw on a request path. `prefault({})` (not `default`) lets
 * every nested level fill its own defaults.
 */
export const socialSettingsSchema = z.object({
  media: z
    .object({
      photoMaxBytes: photoMaxBytesField.default(SOCIAL_SETTINGS_DEFAULTS.media.photoMaxBytes),
      photosPerPost: photosPerPostField.default(SOCIAL_SETTINGS_DEFAULTS.media.photosPerPost),
      video: z
        .object({
          enabled: videoEnabledField.default(SOCIAL_SETTINGS_DEFAULTS.media.video.enabled),
          maxDurationSeconds: videoSecondsField.default(
            SOCIAL_SETTINGS_DEFAULTS.media.video.maxDurationSeconds,
          ),
          maxBytes: videoBytesField.default(SOCIAL_SETTINGS_DEFAULTS.media.video.maxBytes),
        })
        .prefault({}),
    })
    .prefault({}),
  // 10-05 (D-710): inside the same `.prefault({})` chain, so a blob stored before this key existed parses
  // to the default (EP-17) and no migration or backfill is needed.
  communities: z
    .object({
      maxPerMember: maxPerMemberField.default(SOCIAL_SETTINGS_DEFAULTS.communities.maxPerMember),
    })
    .prefault({}),
});
export type SocialSettings = z.infer<typeof socialSettingsSchema>;

/**
 * `PUT /v1/platform/tenants/{id}/modules/social/settings` (D-474, T-09-30): a PARTIAL patch, every
 * key optional at every level, `.strict()` so an unknown key is a 400 and never a silently stored
 * stray. No defaults here: a key the caller leaves out is a key the stored blob keeps.
 */
export const socialSettingsPatchSchema = z
  .object({
    media: z
      .object({
        photoMaxBytes: photoMaxBytesField.optional(),
        photosPerPost: photosPerPostField.optional(),
        video: z
          .object({
            enabled: videoEnabledField.optional(),
            maxDurationSeconds: videoSecondsField.optional(),
            maxBytes: videoBytesField.optional(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
    communities: z.object({ maxPerMember: maxPerMemberField.optional() }).strict().optional(),
  })
  .strict();
export type SocialSettingsPatch = z.infer<typeof socialSettingsPatchSchema>;

/** The answer of both settings routes: the EFFECTIVE settings, every key present. */
export const socialSettingsAnswerSchema = z
  .object({
    media: z
      .object({
        photoMaxBytes: photoMaxBytesField,
        photosPerPost: photosPerPostField,
        video: z
          .object({
            enabled: videoEnabledField,
            maxDurationSeconds: videoSecondsField,
            maxBytes: videoBytesField,
          })
          .strict(),
      })
      .strict(),
    communities: z.object({ maxPerMember: maxPerMemberField }).strict(),
  })
  .strict();

/**
 * 12.9-02 (Phase 12.9, BANNER-20..22): the Explorar banner's shared vocabulary. The API routes, the admin form and the
 * member card all import these names and repeat no literal, so the limits, the refusal words, the closed page list and
 * the exact key set of every answer live in ONE place. Nothing here names a count, a view or tap total, a schedule, a
 * dismiss state, the editor of the banner or a timestamp (D-960, D-961, D-962): the key sets are asserted as literal
 * arrays in `tests/explorar-banner-contracts.test.ts`, so adding one later is a red unit test.
 */

/** The longest banner text and action label, in code points after normalisation (D-951; the table CHECKs repeat them). */
export const EXPLORAR_BANNER_TEXT_MAX = 140;
export const EXPLORAR_BANNER_LABEL_MAX = 24;

/**
 * The closed list of app pages a banner may point at (D-953), in the order the admin picker renders them. A key is
 * lowercase ASCII (`^[a-z]{1,24}$`, the table CHECK `social_explorar_banner_page_key_chk`); `module` is the module
 * whose flag decides whether the page exists for the tenant; `href` is the member-facing path.
 *
 * Each `href` equals that module's manifest `nav` href, with ONE documented exception: `cursos` points at
 * `/area-membros`, because the manifest's `/cursos` is the ADMIN hub and the member side lives under
 * `/area-membros`. `apps/api/tests/unit/explorar-banner-pages.test.ts` reads the real module registry and fails the
 * day this list and a manifest drift (MOD-02: this package cannot import another module, so the equality is proved
 * in the app tier).
 */
export const EXPLORAR_BANNER_PAGE_KEYS = [
  'loja',
  'eventos',
  'cursos',
  'comunidades',
  'reels',
] as const;
export type ExplorarBannerPageKey = (typeof EXPLORAR_BANNER_PAGE_KEYS)[number];

export interface ExplorarBannerPage {
  key: ExplorarBannerPageKey;
  module: ModuleKey;
  href: string;
}

export const EXPLORAR_BANNER_PAGES = [
  { key: 'loja', module: 'store', href: '/loja' },
  { key: 'eventos', module: 'events', href: '/eventos' },
  { key: 'cursos', module: 'courses', href: '/area-membros' },
  { key: 'comunidades', module: 'communities', href: '/comunidades' },
  { key: 'reels', module: 'reels', href: '/reels' },
] as const satisfies readonly ExplorarBannerPage[];

/** The closed key list as a Set, for the save body's page-key guard. */
const EXPLORAR_BANNER_PAGE_KEY_SET: ReadonlySet<string> = new Set(EXPLORAR_BANNER_PAGE_KEYS);

// biome-ignore lint/suspicious/noControlCharactersInRegex: folding control characters into a space is the point
const BANNER_SPACE_RUN = /[\s\u0000-\u001f\u007f]+/gu;
const BANNER_UNPAIRED_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * One paragraph of plain text: every run of whitespace (CR, LF, tabs, no-break and other Unicode spaces) becomes ONE
 * space, a control character or an unpaired surrogate (neither can be stored) becomes a space too, then the value is
 * trimmed and composed to NFC. It runs BEFORE any length count, so a newline folds into a space first and a decomposed
 * accent counts once. A value with nothing left is the empty string; the save schema stores it as null.
 */
export function normalizeBannerText(value: string): string {
  return value
    .replace(BANNER_UNPAIRED_SURROGATE, ' ')
    .replace(BANNER_SPACE_RUN, ' ')
    .trim()
    .normalize('NFC');
}

/**
 * The closed refusal vocabulary of the banner API, in the order the first-failing-part rule reads it. The route's
 * `defaultHook` lifts a Zod issue carrying one of these words into `details.banner` and the service throws the same
 * word, so one vocabulary serves both layers (the `SOCIAL_FOLLOW_ISSUES` shape):
 *  - `text_required`, `label_required`, `link_required`, `page_required`, `image_required`: a part the switch-on needs
 *    is missing (a partial draft is allowed while the banner is off, so the save body never says these);
 *  - `text_too_long`, `label_too_long`: over 140 or 24 code points;
 *  - `link_invalid`, `page_invalid`, `image_invalid`: a link that is not the single https rule, a page key outside the
 *    closed list, an image id that is not a media id of the tenant;
 *  - `page_unavailable`: the chosen page's module is off for this tenant;
 *  - `incomplete`: the switch was turned on while a part is missing.
 */
export const SOCIAL_BANNER_ISSUES = [
  'text_required',
  'text_too_long',
  'label_required',
  'label_too_long',
  'link_required',
  'link_invalid',
  'page_required',
  'page_invalid',
  'page_unavailable',
  'image_required',
  'image_invalid',
  'incomplete',
] as const;
export type SocialBannerIssue = (typeof SOCIAL_BANNER_ISSUES)[number];
export const SOCIAL_BANNER_ISSUE_SET: ReadonlySet<string> = new Set(SOCIAL_BANNER_ISSUES);

/**
 * A text or label of the save body: a string normalised to one paragraph, refused over its cap with the issue word as
 * the Zod message (so the router hook can lift it), and stored as null when nothing is left. Null passes as null.
 */
const bannerCappedField = (max: number, tooLong: 'text_too_long' | 'label_too_long') =>
  z
    .string()
    .transform(normalizeBannerText)
    .refine((value) => [...value].length <= max, tooLong)
    .transform((value) => (value === '' ? null : value))
    .nullable();

/**
 * `PUT /v1/social/explorar-banner` (the save): the WHOLE content, never a patch. A partial draft is allowed while the
 * banner is off (UI-SPEC A-UI-11), so every part is nullable and no refinement depends on the stored row; the switch
 * body checks completeness when it turns the banner on. The service drops the value of the destination kind that was
 * not chosen (a link stays out of a page destination and the other way round). `linkUrl` is `isCheckoutLink` of the
 * payments contract, the one https rule, imported and never copied. `.strict()` so an unknown key is a 400.
 */
export const explorarBannerSaveBodySchema = z
  .object({
    imageAssetId: z.uuid('image_invalid').nullable(),
    text: bannerCappedField(EXPLORAR_BANNER_TEXT_MAX, 'text_too_long'),
    label: bannerCappedField(EXPLORAR_BANNER_LABEL_MAX, 'label_too_long'),
    destinationKind: z.enum(['page', 'link']).nullable(),
    pageKey: z
      .string()
      .refine((value) => EXPLORAR_BANNER_PAGE_KEY_SET.has(value), 'page_invalid')
      .nullable(),
    linkUrl: z
      .string()
      .trim()
      .refine((value) => value === '' || isCheckoutLink(value), 'link_invalid')
      .transform((value) => (value === '' ? null : value))
      .nullable(),
  })
  .strict();
export type ExplorarBannerSaveBody = z.infer<typeof explorarBannerSaveBodySchema>;

/** `PUT /v1/social/explorar-banner/enabled` (the switch): exactly `{ enabled }`. */
export const explorarBannerSwitchBodySchema = z.object({ enabled: z.boolean() }).strict();
export type ExplorarBannerSwitchBody = z.infer<typeof explorarBannerSwitchBodySchema>;

/** The six saved fields, as the admin read answer carries them (the columns of the row, in the body's names). */
const explorarBannerContentSchema = z
  .object({
    imageAssetId: z.uuid().nullable(),
    text: z.string().nullable(),
    label: z.string().nullable(),
    destinationKind: z.enum(['page', 'link']).nullable(),
    pageKey: z.string().nullable(),
    linkUrl: z.string().nullable(),
  })
  .strict();

/**
 * `GET /v1/social/explorar-banner` for the tenant admin: the switch, whether the banner is actually SHOWING to members
 * (`showing`), why not when it is switched on but hidden (`reason` is `page_off` while the chosen page's module is
 * off, else null), which pages of the closed list exist for this tenant (`pages`, in list order) and the saved content.
 * No count, no timestamp and no editor identity: nothing is measured or attributed (D-960, D-962).
 */
export const explorarBannerAdminAnswerSchema = z
  .object({
    enabled: z.boolean(),
    showing: z.boolean(),
    reason: z.literal('page_off').nullable(),
    pages: z.array(z.object({ key: z.string(), available: z.boolean() }).strict()),
    content: explorarBannerContentSchema,
  })
  .strict();
export type ExplorarBannerAdminAnswer = z.infer<typeof explorarBannerAdminAnswerSchema>;

/**
 * `GET /v1/social/explorar-banner/current` for any member: `{ banner: null }` (nothing to show) or EXACTLY the five
 * things the card draws. It never carries the page key, the stored destination kind or `enabled`, so the card cannot
 * branch on a stored state (D-961); `href` is a path or an https link and `external` says which.
 */
export const explorarBannerMemberAnswerSchema = z
  .object({
    banner: z
      .object({
        imageAssetId: z.uuid(),
        text: z.string(),
        label: z.string(),
        href: z.string(),
        external: z.boolean(),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type ExplorarBannerMemberAnswer = z.infer<typeof explorarBannerMemberAnswerSchema>;
