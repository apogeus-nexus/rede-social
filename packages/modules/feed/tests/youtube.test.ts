import { describe, expect, it } from 'vitest';
import {
  createYoutubePostSchema,
  FEED_MAX_CAPTION,
  FEED_NOTIFICATION_KINDS,
  feedPostSchema,
} from '../contracts/index';
import { feedPostKind } from '../server/notifications';
import { type FeedRow, toPost } from '../server/service';

/**
 * 12.12-06 (D-989, D-999, VID-14, VID-25), without a database: the publish body, the notification kind and the
 * `toPost` mapping of a Short. The SQL (the join, the Reels fragment, the publish, the edit refusal and the delete
 * cascade) is proved against the live stack by `apps/api/tests/integration/videos-shorts.test.ts`.
 */

const VIDEO_ID = 'dQw4w9WgXcQ';
const COMMUNITY = '33333333-3333-4333-8333-333333333333';

describe('createYoutubePostSchema (VID-14)', () => {
  it('1. accepts { videoId } alone and defaults the caption to the empty string', () => {
    const parsed = createYoutubePostSchema.safeParse({ videoId: VIDEO_ID });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data).toEqual({ videoId: VIDEO_ID, caption: '' });
  });

  it('2. trims the caption and keeps an optional community id', () => {
    const parsed = createYoutubePostSchema.safeParse({
      videoId: VIDEO_ID,
      caption: '  olha só  ',
      communityId: COMMUNITY,
    });
    expect(parsed.success && parsed.data).toEqual({
      videoId: VIDEO_ID,
      caption: 'olha só',
      communityId: COMMUNITY,
    });
  });

  it('3. refuses an unknown key, a body naming mediaKind and the media keys of the plain create', () => {
    for (const extra of [
      { mediaKind: 'youtube' },
      { mediaKind: 'video' },
      { imageAssetIds: [] },
      { videoAssetId: COMMUNITY },
      { linkUrl: 'https://example.com' },
      { redirect: null },
      { audience: 'tenant' },
    ]) {
      expect(createYoutubePostSchema.safeParse({ videoId: VIDEO_ID, ...extra }).success).toBe(
        false,
      );
    }
  });

  it('4. refuses a missing id, a 10-character id, a 12-character id and a link in place of the id', () => {
    for (const videoId of [
      undefined,
      'dQw4w9WgXc',
      'dQw4w9WgXcQQ',
      'https://youtu.be/dQw4w9WgXcQ',
    ]) {
      expect(createYoutubePostSchema.safeParse({ videoId }).success).toBe(false);
    }
  });

  it('5. refuses a caption over the cap and accepts one at the cap', () => {
    expect(
      createYoutubePostSchema.safeParse({
        videoId: VIDEO_ID,
        caption: 'a'.repeat(FEED_MAX_CAPTION),
      }).success,
    ).toBe(true);
    expect(
      createYoutubePostSchema.safeParse({
        videoId: VIDEO_ID,
        caption: 'a'.repeat(FEED_MAX_CAPTION + 1),
      }).success,
    ).toBe(false);
  });
});

describe('feedPostKind (VID-25: a Short is a reel)', () => {
  it('6. returns the existing reel kind for a youtube post, with and without a community', () => {
    expect(feedPostKind({ media_kind: 'youtube', community_id: null })).toBe(
      FEED_NOTIFICATION_KINDS.reel,
    );
    expect(feedPostKind({ media_kind: 'youtube', community_id: COMMUNITY })).toBe(
      FEED_NOTIFICATION_KINDS.reel,
    );
  });

  it('7. still returns the reel kind for a video and the post kinds for none, as before', () => {
    expect(feedPostKind({ media_kind: 'video', community_id: null })).toBe(
      FEED_NOTIFICATION_KINDS.reel,
    );
    expect(feedPostKind({ media_kind: 'none', community_id: null })).toBe(
      FEED_NOTIFICATION_KINDS.post,
    );
    expect(feedPostKind({ media_kind: 'none', community_id: COMMUNITY })).toBe(
      FEED_NOTIFICATION_KINDS.communityPost,
    );
  });
});

const row = (over: Partial<FeedRow> = {}): FeedRow => ({
  id: '11111111-1111-4111-8111-111111111111',
  created_at: '2026-12-19T12:00:00.000000Z',
  edited_at: null,
  caption: '',
  community_id: null,
  community_name: null,
  community_slug: null,
  like_count: 0,
  comment_count: 0,
  viewer_liked: false,
  author_user_id: '22222222-2222-4222-8222-222222222222',
  visibility: 'tenant',
  membership_id: '44444444-4444-4444-8444-444444444444',
  display_name: 'Ana Admin',
  avatar_asset_id: null,
  author_role: 'admin_tenant',
  media_kind: 'youtube',
  youtube_video_id: '55555555-5555-4555-8555-555555555555',
  youtube_video_ref: VIDEO_ID,
  youtube_unavailable: false,
  media: [],
  link_preview_status: null,
  link_preview_url: null,
  link_preview_title: null,
  link_preview_description: null,
  link_preview_site_name: null,
  link_preview_provider: null,
  link_preview_image_asset_id: null,
  ...over,
});

const map = (r: FeedRow) =>
  toPost(r, '66666666-6666-4666-8666-666666666666', false, true, new Set<string>() as never);

describe('toPost: the youtube mapping (VID-25)', () => {
  it('8. maps a youtube row to mediaKind youtube, no media and youtube.videoId only', () => {
    const post = map(row());
    expect(post.mediaKind).toBe('youtube');
    expect(post.media).toEqual([]);
    expect(post.youtube).toEqual({ videoId: VIDEO_ID });
    expect(feedPostSchema.safeParse(post).success).toBe(true);
  });

  it('9. adds unavailable only as the literal true, never false', () => {
    expect(map(row({ youtube_unavailable: true })).youtube).toEqual({
      videoId: VIDEO_ID,
      unavailable: true,
    });
    expect(map(row({ youtube_unavailable: false })).youtube).not.toHaveProperty('unavailable');
    expect(map(row({ youtube_unavailable: null })).youtube).not.toHaveProperty('unavailable');
  });

  it('10. emits NO youtube key for a youtube row whose join found nothing', () => {
    const post = map(row({ youtube_video_ref: null, youtube_unavailable: null }));
    expect(post.mediaKind).toBe('youtube');
    expect(post).not.toHaveProperty('youtube');
    expect(feedPostSchema.safeParse(post).success).toBe(true);
  });

  it('11. never carries the library row uuid anywhere in the answer', () => {
    const text = JSON.stringify(map(row()));
    expect(text).not.toContain('55555555-5555-4555-8555-555555555555');
  });

  it('12. leaves a post of any other kind without a youtube key, even with stray joined columns', () => {
    for (const kind of ['none', 'gallery', 'video'] as const) {
      expect(Object.hasOwn(map(row({ media_kind: kind })), 'youtube')).toBe(false);
    }
  });
});
