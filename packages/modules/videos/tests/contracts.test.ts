import { describe, expect, it } from 'vitest';
import {
  destinationSchema,
  importVideoBodySchema,
  manageVideoDetailSchema,
  manageVideoListSchema,
  manageVideoQuerySchema,
  manageVideoSchema,
  memberRecheckBodySchema,
  memberVideoListSchema,
  memberVideoParamSchema,
  memberVideoSchema,
  patchVideoBodySchema,
  recheckResultSchema,
  setDestinationsBodySchema,
  targetQuerySchema,
  VIDEOS_ISSUE_SET,
  videosHomeSchema,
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

describe('12.12-05 - the import, destinations and member contracts', () => {
  const empty = { section: false, lessons: [], lives: [], events: [] };

  it('the word list carries the three new machine words', () => {
    for (const word of ['no_destination', 'unknown_target', 'featured_needs_section']) {
      expect(VIDEOS_ISSUE_SET.has(word)).toBe(true);
    }
  });

  it('an import names a long video, a title and at least one place; a Section alone is a place', () => {
    const base = { videoId: ID, title: 'Aula', destinations: { ...empty, section: true } };
    expect(importVideoBodySchema.safeParse(base).success).toBe(true);
    expect(
      importVideoBodySchema.safeParse({ ...base, destinations: { ...empty, lessons: [UUID] } })
        .success,
    ).toBe(true);
    const none = importVideoBodySchema.safeParse({ ...base, destinations: empty });
    expect(none.success).toBe(false);
    expect(none.error?.issues.map((i) => i.message)).toContain('no_destination');
  });

  it('an import is strict: no kind, no featured, no inSection, no missing list, no bad id', () => {
    const ok = { videoId: ID, title: 'Aula', destinations: { ...empty, section: true } };
    for (const extra of [{ kind: 'long' }, { featured: true }, { inSection: true }]) {
      expect(importVideoBodySchema.safeParse({ ...ok, ...extra }).success).toBe(false);
    }
    expect(
      importVideoBodySchema.safeParse({
        ...ok,
        destinations: { section: true, lessons: [], lives: [] },
      }).success,
    ).toBe(false);
    expect(
      importVideoBodySchema.safeParse({
        ...ok,
        destinations: { ...ok.destinations, featured: true },
      }).success,
    ).toBe(false);
    expect(importVideoBodySchema.safeParse({ ...ok, videoId: 'curto' }).success).toBe(false);
    expect(
      importVideoBodySchema.safeParse({
        ...ok,
        destinations: { ...empty, section: true, lessons: ['x'] },
      }).success,
    ).toBe(false);
  });

  it('the title and description caps are counted in code points', () => {
    const body = (title: string, description?: string) => ({
      videoId: ID,
      title,
      ...(description === undefined ? {} : { description }),
      destinations: { ...empty, section: true },
    });
    expect(importVideoBodySchema.safeParse(body('😀'.repeat(100))).success).toBe(true);
    expect(importVideoBodySchema.safeParse(body('😀'.repeat(101))).success).toBe(false);
    expect(importVideoBodySchema.safeParse(body('x', '😀'.repeat(1000))).success).toBe(true);
    expect(importVideoBodySchema.safeParse(body('x', '😀'.repeat(1001))).success).toBe(false);
    expect(importVideoBodySchema.safeParse(body('   ')).success).toBe(false);
  });

  it('a destinations write needs `featured`, refuses featuring outside the Section and refuses the empty set', () => {
    const put = (over: Record<string, unknown>) =>
      setDestinationsBodySchema.safeParse({ ...empty, featured: false, ...over });
    expect(put({ section: true }).success).toBe(true);
    expect(put({ section: true, featured: true }).success).toBe(true);
    const outside = put({ lessons: [UUID], featured: true });
    expect(outside.success).toBe(false);
    expect(outside.error?.issues.map((i) => i.message)).toContain('featured_needs_section');
    expect(put({}).success).toBe(false);
    expect(setDestinationsBodySchema.safeParse({ ...empty, section: true }).success).toBe(false);
    expect(put({ section: true, extra: 1 }).success).toBe(false);
    expect(put({ lessons: Array.from({ length: 101 }, () => UUID) }).success).toBe(false);
  });

  it('the picker query clamps `limit` to 30, needs a kind and refuses an unknown key', () => {
    expect(targetQuerySchema.parse({ kind: 'lesson' }).limit).toBe(30);
    expect(targetQuerySchema.parse({ kind: 'event', limit: '500' }).limit).toBe(30);
    expect(targetQuerySchema.parse({ kind: 'live', limit: 'abc' }).limit).toBe(30);
    expect(targetQuerySchema.parse({ kind: 'live', limit: '0' }).limit).toBe(1);
    expect(targetQuerySchema.safeParse({}).success).toBe(false);
    expect(targetQuerySchema.safeParse({ kind: 'course' }).success).toBe(false);
    expect(targetQuerySchema.safeParse({ kind: 'lesson', x: 1 }).success).toBe(false);
    expect(targetQuerySchema.safeParse({ kind: 'lesson', q: 'x'.repeat(81) }).success).toBe(false);
  });

  it('a destination carries `hasVideo` only as the literal true', () => {
    const base = { kind: 'lesson', id: UUID, title: 'Aula', gated: false };
    expect(destinationSchema.safeParse(base).success).toBe(true);
    expect(destinationSchema.safeParse({ ...base, hasVideo: true }).success).toBe(true);
    expect(destinationSchema.safeParse({ ...base, hasVideo: false }).success).toBe(false);
  });

  it('the member shapes: every optional key is optional, the library uuid is the id, the recheck takes only an id', () => {
    expect(memberVideoSchema.safeParse({ id: UUID, videoId: ID, title: 'A' }).success).toBe(true);
    expect(
      memberVideoSchema.safeParse({ id: UUID, videoId: ID, title: 'A', unavailable: false })
        .success,
    ).toBe(false);
    expect(videosHomeSchema.safeParse({}).success).toBe(true);
    expect(videosHomeSchema.safeParse({ hasVisible: false }).success).toBe(false);
    expect(memberVideoListSchema.safeParse({ items: [], nextCursor: null }).success).toBe(true);
    expect(memberRecheckBodySchema.safeParse({ videoId: ID }).success).toBe(true);
    for (const bad of [{}, { videoId: 'curto' }, { videoId: ID, unavailable: true }]) {
      expect(memberRecheckBodySchema.safeParse(bad).success).toBe(false);
    }
    expect(memberVideoParamSchema.safeParse({ id: 'home' }).success).toBe(false);
  });
});
