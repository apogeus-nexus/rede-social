import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import {
  learnLessonSchema,
  learnLiveSchema,
  lessonDetailSchema,
  liveDetailSchema,
  youtubeAdminCardSchema,
} from '../contracts/index';
import { LIVE_HAS_REPLAY, youtubeOf } from '../server/learn-service';

/**
 * Phase 12.12 plan 07 (VID-22, VID-23; D-992, D-994, D-998): the member card of a lesson or a live
 * recording is exactly `{ videoId, title?, unavailable?: true }` and the four courses contracts carry it
 * as ONE optional key. The gate, the window and the lists are proved against the real database in
 * `apps/api/tests/integration/videos-destinations-courses.test.ts`; this file proves the pure parts.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const VIDEO_ID = 'dQw4w9WgXcQ';

describe('youtubeOf (the member card from one definer row)', () => {
  it('maps a row to the card and carries a title only when it holds text', () => {
    expect(youtubeOf({ video_id: VIDEO_ID, title: 'Aula 1', unavailable: false })).toEqual({
      videoId: VIDEO_ID,
      title: 'Aula 1',
    });
    expect(youtubeOf({ video_id: VIDEO_ID, title: '', unavailable: false })).toEqual({
      videoId: VIDEO_ID,
    });
    expect(youtubeOf({ video_id: VIDEO_ID, title: '   ', unavailable: false })).toEqual({
      videoId: VIDEO_ID,
    });
    expect(youtubeOf({ video_id: VIDEO_ID, title: null, unavailable: false })).toEqual({
      videoId: VIDEO_ID,
    });
  });

  it('writes `unavailable` only as the literal true, never false', () => {
    expect(youtubeOf({ video_id: VIDEO_ID, title: 'x', unavailable: true })).toEqual({
      videoId: VIDEO_ID,
      title: 'x',
      unavailable: true,
    });
    const available = youtubeOf({ video_id: VIDEO_ID, title: 'x', unavailable: false });
    expect(available).not.toHaveProperty('unavailable');
  });

  it('answers undefined for no row, so the key is left out and never null', () => {
    expect(youtubeOf(undefined)).toBeUndefined();
    expect(youtubeOf(null)).toBeUndefined();
  });

  it('never carries a key beyond the three, whatever the row holds', () => {
    const row = {
      video_id: VIDEO_ID,
      title: 'x',
      unavailable: true,
      id: id(9),
      description: 'secret',
      uuid: id(8),
    };
    const card = youtubeOf(row);
    expect(Object.keys(card ?? {}).sort()).toEqual(['title', 'unavailable', 'videoId']);
  });
});

describe('the learn lesson and the learn live contracts carry the optional card', () => {
  const lockedOutline = {
    id: id(18),
    title: 'Aula',
    position: 1,
    number: 1,
    durationSeconds: null,
    hasVideo: true,
    isFree: true,
    requiresPrevious: false,
    lockReason: null,
    completedAt: null,
    lastPositionSeconds: 0,
  };
  const lesson = {
    id: id(19),
    courseId: id(15),
    courseTitle: 'Curso',
    coverAssetId: null,
    instructorName: 'Dra. Ana',
    instructorPhotoAssetId: null,
    moduleId: id(14),
    moduleTitle: 'Módulo 1',
    moduleNumber: 1,
    lessonNumber: 1,
    title: 'Aula aberta',
    description: 'Descrição',
    isFree: true,
    videoAssetId: null,
    videoStatus: 'none',
    durationSeconds: null,
    materials: [],
    progress: { completedAt: null, lastPositionSeconds: 0 },
    moduleLessons: [lockedOutline],
    moduleProgress: { done: 0, total: 1 },
    previous: null,
    next: null,
  };

  it('a lesson parses with and without the key, and rejects an unknown key beside it', () => {
    expect(learnLessonSchema.safeParse(lesson).success).toBe(true);
    const withCard = {
      ...lesson,
      youtube: { videoId: VIDEO_ID, title: 'Aula', unavailable: true },
    };
    expect(learnLessonSchema.safeParse(withCard).success).toBe(true);
    expect(learnLessonSchema.safeParse({ ...lesson, youtube: { videoId: VIDEO_ID } }).success).toBe(
      true,
    );
    expect(learnLessonSchema.safeParse({ ...withCard, extra: 1 }).success).toBe(false);
    // The member card never accepts the library uuid or a description (T-12.12-40).
    for (const extra of [{ id: id(1) }, { description: 'x' }, { unavailable: false }]) {
      expect(
        learnLessonSchema.safeParse({ ...lesson, youtube: { videoId: VIDEO_ID, ...extra } })
          .success,
      ).toBe(false);
    }
    expect(learnLessonSchema.safeParse({ ...lesson, youtube: null }).success).toBe(false);
    expect(learnLessonSchema.safeParse({ ...lesson, youtube: { videoId: 'short' } }).success).toBe(
      false,
    );
  });

  it('a live parses with and without the key and rejects an unknown key beside it', () => {
    const live = {
      id: id(1),
      title: 'Live',
      coverAssetId: null,
      startsAt: '2026-10-16T22:00:00.000Z',
      durationMin: 60,
      endsAt: '2026-10-16T23:00:00.000Z',
      status: 'recorded',
      locked: false,
      hasReplay: true,
      description: '',
      state: 'replay',
      joinUrl: null,
      joinOpensAt: '2026-10-16T21:45:00.000Z',
      serverNow: '2026-10-17T00:00:00.000Z',
      startsToday: false,
      replay: null,
    };
    expect(learnLiveSchema.safeParse(live).success).toBe(true);
    const withCard = { ...live, youtube: { videoId: VIDEO_ID } };
    expect(learnLiveSchema.parse(withCard)).toEqual(withCard);
    expect(learnLiveSchema.safeParse({ ...withCard, extra: 1 }).success).toBe(false);
    expect(
      learnLiveSchema.safeParse({ ...live, youtube: { videoId: VIDEO_ID, id: id(2) } }).success,
    ).toBe(false);
  });
});

describe('the admin edit reads carry the card with the library id (read-only)', () => {
  it('the admin card adds exactly `id` to the member card and stays strict', () => {
    const card = { id: id(1), videoId: VIDEO_ID, title: 'Aula', unavailable: true as const };
    expect(youtubeAdminCardSchema.parse(card)).toEqual(card);
    expect(youtubeAdminCardSchema.safeParse({ videoId: VIDEO_ID }).success).toBe(false);
    expect(youtubeAdminCardSchema.safeParse({ ...card, description: 'x' }).success).toBe(false);
    expect(youtubeAdminCardSchema.safeParse({ ...card, id: 'nope' }).success).toBe(false);
  });

  it('the lesson detail and the live detail accept the key optionally', () => {
    const detail = {
      id: id(1),
      moduleId: id(2),
      title: 'Aula',
      description: '',
      position: 1,
      isFree: true,
      requiresPrevious: false,
      videoAssetId: null,
      videoStatus: 'none',
      durationSeconds: null,
      materials: [],
      module: { id: id(2), title: 'Módulo', position: 1 },
      course: { id: id(4), title: 'Curso', status: 'draft', hasProducts: false },
    };
    const youtube = { id: id(7), videoId: VIDEO_ID, title: 'Aula' };
    expect(lessonDetailSchema.safeParse(detail).success).toBe(true);
    expect(lessonDetailSchema.safeParse({ ...detail, youtube }).success).toBe(true);
    expect(
      lessonDetailSchema.safeParse({ ...detail, youtube: { videoId: VIDEO_ID } }).success,
    ).toBe(false);

    const live = {
      id: id(1),
      title: 'Live',
      description: '',
      coverAssetId: null,
      startsAt: '2026-10-16T22:00:00.000Z',
      durationMin: 60,
      externalUrl: 'https://meet.example/x',
      status: 'recorded',
      cancelledAt: null,
      products: [],
      replayLesson: null,
      createdAt: '2026-10-01T00:00:00.000Z',
    };
    expect(liveDetailSchema.safeParse(live).success).toBe(true);
    expect(liveDetailSchema.safeParse({ ...live, youtube }).success).toBe(true);
    expect(liveDetailSchema.safeParse({ ...live, youtube, extra: 1 }).success).toBe(false);
  });
});

describe('LIVE_HAS_REPLAY (the one truth of the recorded list and the live card)', () => {
  const render = (videosOn: boolean) => new PgDialect().sqlToQuery(LIVE_HAS_REPLAY(videosOn));

  it('with the videos module off it renders exactly the original column, so the statements are unchanged', () => {
    const query = render(false);
    expect(query.sql).toBe('x.has_replay');
    expect(query.params).toEqual([]);
  });

  it('with the module on it adds one `exists` over the kernel destination card for the live kind, no parameter', () => {
    const query = render(true);
    expect(query.sql).toBe(
      "(x.has_replay or exists (select 1 from app.youtube_destination_card('live', x.live_id)))",
    );
    expect(query.params).toEqual([]);
  });
});
