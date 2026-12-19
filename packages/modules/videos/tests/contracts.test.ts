import { describe, expect, it } from 'vitest';
import {
  manageVideoDetailSchema,
  manageVideoListSchema,
  manageVideoQuerySchema,
  manageVideoSchema,
  patchVideoBodySchema,
  recheckResultSchema,
  VIDEOS_ISSUE_SET,
  youtubeLinkReadSchema,
  youtubeReadBodySchema,
} from '../contracts/index';

const ID = 'dQw4w9WgXcQ';
const UUID = '0b6f1c64-3a1d-4f6e-9a55-2f0c8f4d7a11';

describe('12.12-04 - the staff route contracts', () => {
  it('the read answer parses with only its four required keys', () => {
    const parsed = youtubeLinkReadSchema.safeParse({
      videoId: ID,
      coverId: ID,
      suggestedKind: 'long',
      certainty: 'none',
    });
    expect(parsed.success).toBe(true);
  });

  it('the read answer carries every optional key, and refuses a bad id or kind', () => {
    expect(
      youtubeLinkReadSchema.safeParse({
        videoId: ID,
        coverId: ID,
        title: 'Aula',
        channelName: 'Canal',
        suggestedKind: 'short',
        certainty: 'probe',
        duplicate: { id: UUID, kind: 'short', postId: UUID },
      }).success,
    ).toBe(true);
    expect(
      youtubeLinkReadSchema.safeParse({
        videoId: 'short',
        coverId: ID,
        suggestedKind: 'long',
        certainty: 'none',
      }).success,
    ).toBe(false);
    expect(
      youtubeLinkReadSchema.safeParse({
        videoId: ID,
        coverId: ID,
        suggestedKind: 'epic',
        certainty: 'none',
      }).success,
    ).toBe(false);
    // `titleUnavailable` is only ever the literal true.
    expect(
      youtubeLinkReadSchema.safeParse({
        videoId: ID,
        coverId: ID,
        titleUnavailable: false,
        suggestedKind: 'long',
        certainty: 'none',
      }).success,
    ).toBe(false);
  });

  it('the read BODY is strict: a key the schema does not name is refused', () => {
    expect(youtubeReadBodySchema.safeParse({ url: `https://youtu.be/${ID}` }).success).toBe(true);
    expect(
      youtubeReadBodySchema.safeParse({ url: `https://youtu.be/${ID}`, kind: 'long' }).success,
    ).toBe(false);
    expect(youtubeReadBodySchema.safeParse({}).success).toBe(false);
  });

  it('the list item and the page parse; the detail adds the description and the link rows', () => {
    const item = {
      id: UUID,
      videoId: ID,
      kind: 'long',
      title: 'Aula',
      inSection: true,
      featured: false,
      links: { lesson: 1, live: 0, event: 2 },
    };
    expect(manageVideoSchema.safeParse(item).success).toBe(true);
    expect(manageVideoListSchema.safeParse({ items: [item], nextCursor: null }).success).toBe(true);
    expect(
      manageVideoDetailSchema.safeParse({
        ...item,
        description: '',
        linkRows: [{ kind: 'lesson', targetId: UUID }],
      }).success,
    ).toBe(true);
    expect(
      manageVideoDetailSchema.safeParse({
        ...item,
        description: '',
        linkRows: [{ kind: 'module', targetId: UUID }],
      }).success,
    ).toBe(false);
  });

  it('the list query clamps the limit to 1..50 and degrades a bad one to 20; an unknown key is refused', () => {
    const limit = (value: unknown) => {
      const parsed = manageVideoQuerySchema.safeParse({ limit: value });
      return parsed.success ? parsed.data.limit : null;
    };
    expect(manageVideoQuerySchema.parse({}).limit).toBe(20);
    expect(limit('5')).toBe(5);
    expect(limit('100000')).toBe(50);
    expect(limit('0')).toBe(1);
    expect(limit('abc')).toBe(20);
    expect(manageVideoQuerySchema.safeParse({ extra: 'x' }).success).toBe(false);
  });

  it('the patch body takes the title and the description only, counted in code points', () => {
    expect(patchVideoBodySchema.safeParse({ title: 'x'.repeat(100) }).success).toBe(true);
    expect(patchVideoBodySchema.safeParse({ title: 'x'.repeat(101) }).success).toBe(false);
    expect(patchVideoBodySchema.safeParse({ title: '😀'.repeat(100) }).success).toBe(true);
    expect(patchVideoBodySchema.safeParse({ title: '😀'.repeat(101) }).success).toBe(false);
    expect(patchVideoBodySchema.safeParse({ description: 'y'.repeat(1000) }).success).toBe(true);
    expect(patchVideoBodySchema.safeParse({ description: 'y'.repeat(1001) }).success).toBe(false);
    expect(patchVideoBodySchema.safeParse({ description: '' }).success).toBe(true);
    // An empty long title is refused; a body that changes nothing is refused; the kind is never accepted.
    expect(patchVideoBodySchema.safeParse({ title: '   ' }).success).toBe(false);
    expect(patchVideoBodySchema.safeParse({}).success).toBe(false);
    for (const extra of [
      { kind: 'short' },
      { videoId: ID },
      { inSection: true },
      { featured: true },
    ]) {
      expect(patchVideoBodySchema.safeParse({ title: 'ok', ...extra }).success).toBe(false);
    }
  });

  it('a body with nothing to change carries a machine word the route lifts to details.videos', () => {
    const parsed = patchVideoBodySchema.safeParse({});
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const words = parsed.error.issues.map((issue) => issue.message);
      expect(words.some((word) => VIDEOS_ISSUE_SET.has(word))).toBe(true);
    }
    const tooLong = patchVideoBodySchema.safeParse({ title: 'x'.repeat(101) });
    expect(tooLong.success).toBe(false);
    if (!tooLong.success) {
      expect(tooLong.error.issues.map((issue) => issue.message)).toContain('too_long');
      expect(VIDEOS_ISSUE_SET.has('too_long')).toBe(true);
    }
  });

  it('the recheck answer is the closed four-word set', () => {
    for (const status of ['ok', 'still_unavailable', 'could_not_read', 'unchanged']) {
      expect(recheckResultSchema.safeParse({ status }).success).toBe(true);
    }
    expect(recheckResultSchema.safeParse({ status: 'maybe' }).success).toBe(false);
  });
});
