import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tx } from '../db/tenant-tx';
import { ApiError } from '../server/http/api-error';
import { findLiveVideoByVideoId, registerYouTubeVideo } from '../server/youtube/register';

/**
 * 12.12-03 task 3 (VID-01 write side; D-988; T-12.12-17): the ONE function that inserts a library row. The transaction is
 * a stub whose `execute` records the rendered statement and answers scripted rows; the constraints themselves (the
 * partial unique index, the Short shape CHECK, RLS) are proved by `supabase/tests/250-youtube-videos.sql`.
 */
const dialect = new PgDialect();
const statements: Array<{ sql: string; params: unknown[] }> = [];
let rows: unknown[] = [];

const tx = {
  execute: vi.fn(async (statement: Parameters<PgDialect['sqlToQuery']>[0]) => {
    statements.push(dialect.sqlToQuery(statement));
    return rows;
  }),
} as unknown as Tx;

const ID = 'dQw4w9WgXcQ';
const TENANT = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const NEW_ID = '33333333-3333-4333-8333-333333333333';
const ctx = { userId: USER, tenantId: TENANT };

beforeEach(() => {
  statements.length = 0;
  rows = [{ id: NEW_ID }];
});

describe('registerYouTubeVideo', () => {
  it('returns the new id on one row and issues exactly one statement', async () => {
    const id = await registerYouTubeVideo(tx, ctx, { videoId: ID, kind: 'long', title: 'Aula 1' });
    expect(id).toBe(NEW_ID);
    expect(statements).toHaveLength(1);
    const [statement] = statements;
    expect(statement?.sql).toContain('insert into public.youtube_videos');
    expect(statement?.sql).toContain(
      'on conflict (tenant_id, video_id) where deleted_at is null do nothing',
    );
    expect(statement?.sql).toContain('returning');
  });

  it('takes the tenant and the author from ctx only: a tenant or author smuggled in the input is ignored', async () => {
    const smuggled = {
      videoId: ID,
      kind: 'long',
      title: 'Aula 1',
      tenantId: 'evil-tenant',
      createdByUserId: 'evil-user',
    } as unknown as Parameters<typeof registerYouTubeVideo>[2];
    await registerYouTubeVideo(tx, ctx, smuggled);
    const params = statements[0]?.params ?? [];
    expect(params).toContain(TENANT);
    expect(params).toContain(USER);
    expect(params).not.toContain('evil-tenant');
    expect(params).not.toContain('evil-user');
  });

  it('a second live import returns no row and throws CONFLICT already_imported', async () => {
    rows = [];
    const error = await registerYouTubeVideo(tx, ctx, {
      videoId: ID,
      kind: 'long',
      title: 'Aula 1',
    }).then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(409);
    expect((error as ApiError).code).toBe('CONFLICT');
    expect((error as ApiError).details).toEqual({ videos: 'already_imported' });
  });

  it('forces in_section false for a Short and keeps it for a long video', async () => {
    await registerYouTubeVideo(tx, ctx, { videoId: ID, kind: 'short', title: '', inSection: true });
    await registerYouTubeVideo(tx, ctx, { videoId: ID, kind: 'long', title: 'A', inSection: true });
    await registerYouTubeVideo(tx, ctx, { videoId: ID, kind: 'long', title: 'A' });
    const inSection = statements.map((s) => s.params.filter((p) => typeof p === 'boolean'));
    expect(inSection).toEqual([[false], [true], [false]]);
  });

  it('stores the description trimmed, and an empty string when it is absent', async () => {
    await registerYouTubeVideo(tx, ctx, {
      videoId: ID,
      kind: 'long',
      title: 'A',
      description: '  texto  ',
    });
    await registerYouTubeVideo(tx, ctx, { videoId: ID, kind: 'long', title: 'A' });
    expect(statements[0]?.params).toContain('texto');
    expect(statements[1]?.params).toContain('');
  });

  it('an id that fails the regex, or an unknown kind, is refused with no statement', async () => {
    for (const input of [
      { videoId: 'nope', kind: 'long', title: 'A' },
      { videoId: ID, kind: 'medium', title: 'A' },
    ]) {
      const error = await registerYouTubeVideo(
        tx,
        ctx,
        input as unknown as Parameters<typeof registerYouTubeVideo>[2],
      ).then(
        () => null,
        (e: unknown) => e,
      );
      expect((error as ApiError).status).toBe(400);
      expect((error as ApiError).code).toBe('VALIDATION_FAILED');
    }
    expect(statements).toHaveLength(0);
  });
});

describe('findLiveVideoByVideoId', () => {
  it('returns null when the video is absent', async () => {
    rows = [];
    expect(await findLiveVideoByVideoId(tx, TENANT, ID)).toBeNull();
  });

  it('returns id, kind and the post id, with the tenant and the id in the predicate', async () => {
    rows = [{ id: NEW_ID, kind: 'short', post_id: '44444444-4444-4444-8444-444444444444' }];
    expect(await findLiveVideoByVideoId(tx, TENANT, ID)).toEqual({
      id: NEW_ID,
      kind: 'short',
      postId: '44444444-4444-4444-8444-444444444444',
    });
    const [statement] = statements;
    expect(statement?.params).toEqual([TENANT, ID]);
    expect(statement?.sql).toContain('v.tenant_id =');
    expect(statement?.sql).toContain('v.deleted_at is null');
    expect(statement?.sql).toContain('feed_posts');
  });

  it('leaves postId out when no live post references the video', async () => {
    rows = [{ id: NEW_ID, kind: 'long', post_id: null }];
    expect(await findLiveVideoByVideoId(tx, TENANT, ID)).toEqual({ id: NEW_ID, kind: 'long' });
  });
});
