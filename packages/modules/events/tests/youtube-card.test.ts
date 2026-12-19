import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eventDetailSchema, eventEditSchema } from '../contracts/index';

/**
 * Phase 12.12 plan 08 (VID-24; D-992, D-994, D-998, D-1001): an event's detail carries its YouTube card as
 * ONE optional key, built from the three columns of `app.youtube_destination_card('event', e.id)` inside the
 * detail's single statement, and only while the tenant's `videos` module is on. The gate and the tenant pin
 * are proved against the real database in `apps/api/tests/integration/videos-destinations-events.test.ts`;
 * this file proves the pure parts without a database (`withTenantTx` and the flag cache are the seams).
 */

const EVENT_ID = '11111111-1111-4111-8111-111111111111';
const TENANT_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const VIDEO_ID = 'dQw4w9WgXcQ';

const dialect = new PgDialect();
const statements: string[] = [];
let videosOn = false;
let answer: unknown[] = [];
/** When non-empty, one entry per statement, in order; otherwise `answer` answers every statement. */
let queue: unknown[][] = [];

vi.mock('@rede-social/core/db/tenant-tx', () => ({
  withTenantTx: <T>(_ctx: unknown, fn: (t: unknown) => Promise<T>): Promise<T> =>
    fn({
      execute: async (query: Parameters<PgDialect['sqlToQuery']>[0]) => {
        statements.push(dialect.sqlToQuery(query).sql);
        return queue.length > 0 ? (queue.shift() ?? []) : answer;
      },
    }),
}));

vi.mock('@rede-social/core/server/modules/flags-cache', () => ({
  moduleFlags: {
    enabledKeys: async () => new Set<string>(videosOn ? ['events', 'videos'] : ['events']),
  },
}));

const { getEvent, getEventForEdit, youtubeAdminOf, youtubeOf } = await import('../server/service');

const context = () =>
  ({ tenantId: TENANT_ID, userId: USER_ID, role: 'member' }) as Parameters<typeof getEvent>[0];

const baseRow = {
  id: EVENT_ID,
  title: 'Encontro anual',
  format: 'online' as const,
  venue_name: null,
  cover_asset_id: null,
  cover_variant_widths: null,
  status: 'active' as const,
  starts_at: '2026-10-12T22:00:00.000000Z',
  ends_at: '2026-10-13T00:00:00.000000Z',
  viewer_status: null,
  viewer_checked_in_at: null,
  confirmed_count: 0,
  present_count: 0,
  description: '',
  viewer_responded_at: null,
};

beforeEach(() => {
  statements.length = 0;
  videosOn = false;
  answer = [];
  queue = [];
});

describe('youtubeOf (the member card from the three detail columns)', () => {
  it('maps a row to the card and carries a title only when it holds text', () => {
    expect(
      youtubeOf({
        youtube_video_id: VIDEO_ID,
        youtube_title: 'Palestra',
        youtube_unavailable: false,
      }),
    ).toEqual({ videoId: VIDEO_ID, title: 'Palestra' });
    for (const title of ['', '   ', null]) {
      expect(
        youtubeOf({ youtube_video_id: VIDEO_ID, youtube_title: title, youtube_unavailable: false }),
      ).toEqual({ videoId: VIDEO_ID });
    }
  });

  it('writes `unavailable` only as the literal true, never false or null', () => {
    expect(
      youtubeOf({ youtube_video_id: VIDEO_ID, youtube_title: 'x', youtube_unavailable: true }),
    ).toEqual({ videoId: VIDEO_ID, title: 'x', unavailable: true });
    for (const flag of [false, null, undefined]) {
      const card = youtubeOf({
        youtube_video_id: VIDEO_ID,
        youtube_title: 'x',
        youtube_unavailable: flag,
      });
      expect(card).not.toHaveProperty('unavailable');
    }
  });

  it('answers undefined for no row, a missed join or a row without the columns, so the key is never null', () => {
    expect(youtubeOf(undefined)).toBeUndefined();
    expect(youtubeOf(null)).toBeUndefined();
    expect(youtubeOf({})).toBeUndefined();
    expect(
      youtubeOf({ youtube_video_id: null, youtube_title: null, youtube_unavailable: null }),
    ).toBeUndefined();
    expect(youtubeOf({ youtube_video_id: '' })).toBeUndefined();
  });

  it('never carries a key beyond the three, whatever the row holds', () => {
    const row = {
      youtube_video_id: VIDEO_ID,
      youtube_title: 'x',
      youtube_unavailable: true,
      id: EVENT_ID,
      description: 'secret',
      video_uuid: EVENT_ID,
    };
    expect(Object.keys(youtubeOf(row) ?? {}).sort()).toEqual(['title', 'unavailable', 'videoId']);
  });
});

describe('eventDetailSchema carries the optional card', () => {
  const detail = {
    id: EVENT_ID,
    title: 'Encontro',
    format: 'online',
    category: null,
    capacity: null,
    venueName: null,
    address: null,
    coverAssetId: null,
    coverVariantWidths: [],
    ticketPriceCents: null,
    startsAt: '2026-10-12T22:00:00.000000Z',
    endsAt: '2026-10-13T00:00:00.000000Z',
    status: 'active',
    viewerStatus: null,
    viewerCheckedInAt: null,
    confirmedCount: 0,
    presentCount: 0,
    description: '',
    viewerRespondedAt: null,
  };

  it('parses with and without the key', () => {
    expect(eventDetailSchema.safeParse(detail).success).toBe(true);
    expect(
      eventDetailSchema.safeParse({
        ...detail,
        youtube: { videoId: VIDEO_ID, title: 'Palestra', unavailable: true },
      }).success,
    ).toBe(true);
  });

  it('refuses a card with an unknown key beside it, a null card, or a bad id', () => {
    expect(
      eventDetailSchema.safeParse({ ...detail, youtube: { videoId: VIDEO_ID, id: EVENT_ID } })
        .success,
    ).toBe(false);
    expect(eventDetailSchema.safeParse({ ...detail, youtube: null }).success).toBe(false);
    expect(eventDetailSchema.safeParse({ ...detail, youtube: { videoId: 'short' } }).success).toBe(
      false,
    );
    expect(eventDetailSchema.safeParse({ ...detail, youtubeUrl: 'x' }).success).toBe(false);
  });
});

describe('getEvent: one statement, the join only while the module is on', () => {
  it('with the module on joins the destination function and maps the card, in ONE statement', async () => {
    videosOn = true;
    answer = [
      {
        ...baseRow,
        youtube_video_id: VIDEO_ID,
        youtube_title: 'Palestra',
        youtube_unavailable: false,
      },
    ];
    const read = await getEvent(context(), EVENT_ID);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain("app.youtube_destination_card('event', e.id)");
    expect(read.youtube).toEqual({ videoId: VIDEO_ID, title: 'Palestra' });
  });

  it('with the module on and no link leaves the key out (a missed left join)', async () => {
    videosOn = true;
    answer = [
      { ...baseRow, youtube_video_id: null, youtube_title: null, youtube_unavailable: null },
    ];
    const read = await getEvent(context(), EVENT_ID);
    expect(read).not.toHaveProperty('youtube');
  });

  it('with the module off the statement carries neither the join nor a column', async () => {
    answer = [baseRow];
    const read = await getEvent(context(), EVENT_ID);
    expect(statements).toHaveLength(1);
    expect(statements[0]).not.toContain('youtube');
    expect(read).not.toHaveProperty('youtube');
  });
});

const LIBRARY_ID = '44444444-4444-4444-8444-444444444444';

const editRow = {
  id: EVENT_ID,
  title: 'Encontro anual',
  description: '',
  cover_asset_id: null,
  cover_variant_widths: null,
  poster_asset_id: null,
  poster_variant_widths: null,
  category: null,
  capacity: null,
  ticket_price_cents: null,
  featured: false,
  schedule: [],
  format: 'online' as const,
  venue_name: null,
  address: null,
  meeting_url: null,
  start_date: '2026-10-12',
  start_time: '19:00',
  end_date: '2026-10-12',
  end_time: '21:00',
  status: 'active' as const,
  starts_at: '2026-10-12T22:00:00.000000Z',
  ends_at: '2026-10-13T00:00:00.000000Z',
};

describe('youtubeAdminOf (the admin card: the member card plus the library uuid)', () => {
  it('adds the uuid to the member card and nothing else', () => {
    expect(
      youtubeAdminOf({ id: LIBRARY_ID, video_id: VIDEO_ID, title: 'Palestra', unavailable: true }),
    ).toEqual({ id: LIBRARY_ID, videoId: VIDEO_ID, title: 'Palestra', unavailable: true });
    expect(
      youtubeAdminOf({ id: LIBRARY_ID, video_id: VIDEO_ID, title: null, unavailable: false }),
    ).toEqual({ id: LIBRARY_ID, videoId: VIDEO_ID });
    expect(youtubeAdminOf(undefined)).toBeUndefined();
  });
});

describe('eventEditSchema carries the optional admin card, and only with its uuid', () => {
  const edit = {
    id: EVENT_ID,
    title: 'Encontro',
    description: '',
    coverAssetId: null,
    coverVariantWidths: [],
    category: null,
    capacity: null,
    format: 'online',
    venueName: null,
    address: null,
    meetingUrl: null,
    start: { date: '2026-10-12', time: '19:00' },
    end: { date: '2026-10-12', time: '21:00' },
    status: 'active',
    startsAt: '2026-10-12T22:00:00.000000Z',
    endsAt: '2026-10-13T00:00:00.000000Z',
  };

  it('parses with and without the key; refuses a card with no uuid or an extra key', () => {
    expect(eventEditSchema.safeParse(edit).success).toBe(true);
    expect(
      eventEditSchema.safeParse({ ...edit, youtube: { id: LIBRARY_ID, videoId: VIDEO_ID } })
        .success,
    ).toBe(true);
    expect(eventEditSchema.safeParse({ ...edit, youtube: { videoId: VIDEO_ID } }).success).toBe(
      false,
    );
    expect(
      eventEditSchema.safeParse({
        ...edit,
        youtube: { id: LIBRARY_ID, videoId: VIDEO_ID, description: 'x' },
      }).success,
    ).toBe(false);
  });
});

describe('getEventForEdit: the card is one more read of the same transaction, only while the module is on', () => {
  it('with the module on reads the link and the video, tenant-pinned, and spreads the admin card', async () => {
    videosOn = true;
    queue = [
      [editRow],
      [{ id: LIBRARY_ID, video_id: VIDEO_ID, title: 'Palestra', unavailable: false }],
    ];
    const admin = { ...context(), role: 'admin_tenant' } as Parameters<typeof getEventForEdit>[0];
    const read = await getEventForEdit(admin, EVENT_ID);
    expect(statements).toHaveLength(2);
    expect(statements[1]).toContain('youtube_video_links');
    expect(statements[1]).toContain("l.target_kind = 'event'");
    expect(statements[1]).toContain('l.tenant_id = $1::uuid');
    expect(statements[1]).toContain('v.deleted_at is null');
    expect(read.youtube).toEqual({ id: LIBRARY_ID, videoId: VIDEO_ID, title: 'Palestra' });
  });

  it('with the module off, or an event that is missing, there is no second statement', async () => {
    queue = [[editRow]];
    const off = await getEventForEdit(context(), EVENT_ID);
    expect(statements).toHaveLength(1);
    expect(off).not.toHaveProperty('youtube');

    statements.length = 0;
    videosOn = true;
    queue = [[]];
    await expect(getEventForEdit(context(), EVENT_ID)).rejects.toMatchObject({ status: 404 });
    expect(statements).toHaveLength(1);
  });

  it('with the module on and no link the key is absent, never null', async () => {
    videosOn = true;
    queue = [[editRow], []];
    const read = await getEventForEdit(context(), EVENT_ID);
    expect(statements).toHaveLength(2);
    expect(read).not.toHaveProperty('youtube');
  });
});
