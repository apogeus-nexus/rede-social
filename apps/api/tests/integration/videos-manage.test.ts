import { moduleFlags } from '@rede-social/core/server/modules/flags-cache';
import { youtubeReadLimiter } from '@rede-social/core/server/youtube/limits';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { adminSql, api, HOSTS, SEED_PASSWORD, signInAs, withModuleEnabled } from './setup';
import { installYoutubeFetch } from './youtube-fetch';

/**
 * Phase 12.12 plan 04 (VID-09, VID-11, VID-15, VID-16, VID-19; D-988, D-989, D-991, D-1000) against the live local
 * stack and the real seed: the staff routes of the YouTube library under `/v1/videos/manage/*`.
 *
 * The real YouTube is NEVER called: `installYoutubeFetch()` answers oEmbed and the Shorts probe for the host
 * `www.youtube.com` and passes every other request through. Every library row this file adds carries a video id
 * that starts with `v04` and the sweep removes them before and after. Test ORDER is load-bearing
 * (`fileParallelism: false`, declaration order).
 */

type Envelope = { error: { code: string; details?: Record<string, unknown> } };

const LAB_ADMIN = 'admin@rede-lab.local';
const LAB_SUPPORT = 'support@rede-lab.local';
const LAB_MEMBER = 'member@rede-lab.local';
const DEMO_ADMIN = 'admin@rede-demo.local';

/** An 11-character YouTube id of this file: `v04` plus eight characters. */
const vid = (tag: string) => `v04${tag.padEnd(8, '0').slice(0, 8)}`;

const tokens = { labAdmin: '', labSupport: '', labMember: '', demoAdmin: '' };
const tenantIds = { demo: '', lab: '' };
const restores: Array<() => Promise<void>> = [];
let youtube: ReturnType<typeof installYoutubeFetch>;

const call = (
  method: string,
  path: string,
  token: string | null,
  body?: unknown,
  host: string = HOSTS.lab,
) =>
  api.request(path, {
    method,
    headers: {
      'x-tenant-host': host,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const readLink = (token: string | null, url: unknown, host?: string) =>
  call('POST', '/v1/videos/manage/youtube/read', token, { url }, host);

const envelope = async (res: Response) => ((await res.json()) as Envelope).error;

/** Inserts a library video through the owner connection and answers its uuid. */
async function insertVideo(
  tenantId: string,
  videoId: string,
  options: { kind?: 'long' | 'short'; title?: string } = {},
): Promise<string> {
  const kind = options.kind ?? 'long';
  const [row] = await adminSql<{ id: string }[]>`
    insert into public.youtube_videos
      (tenant_id, video_id, kind, title, description, in_section, created_by_user_id)
    select ${tenantId}::uuid, ${videoId}, ${kind},
           ${options.title ?? (kind === 'long' ? `Vídeo ${videoId}` : '')}, '', false, m.user_id
      from public.memberships m
     where m.tenant_id = ${tenantId}::uuid and m.role = 'admin_tenant'
     order by m.joined_at
     fetch first 1 rows only
    returning id::text as id`;
  if (!row) throw new Error(`could not insert the library video ${videoId}`);
  return row.id;
}

async function sweep(): Promise<void> {
  await adminSql`
    delete from public.youtube_video_links
     where video_uuid in (select id from public.youtube_videos where video_id like 'v04%')`;
  await adminSql`delete from public.feed_posts where youtube_video_id in (select id from public.youtube_videos where video_id like 'v04%')`;
  await adminSql`delete from public.youtube_videos where video_id like 'v04%'`;
}

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  [tokens.labAdmin, tokens.labSupport, tokens.labMember, tokens.demoAdmin] = await Promise.all([
    signInAs(LAB_ADMIN, SEED_PASSWORD),
    signInAs(LAB_SUPPORT, SEED_PASSWORD),
    signInAs(LAB_MEMBER, SEED_PASSWORD),
    signInAs(DEMO_ADMIN, SEED_PASSWORD),
  ]);
  const rows = await adminSql<{ id: string; slug: string }[]>`
    select id::text as id, slug from public.tenants where slug in ('rede-demo', 'rede-lab')`;
  for (const row of rows) {
    if (row.slug === 'rede-demo') tenantIds.demo = row.id;
    if (row.slug === 'rede-lab') tenantIds.lab = row.id;
  }
  youtube = installYoutubeFetch();
  await sweep();
  restores.push(await withModuleEnabled('lab', 'videos'));
  restores.push(await withModuleEnabled('demo', 'videos'));
});

beforeEach(() => {
  youtubeReadLimiter.reset();
  youtube.state.oembed.clear();
  youtube.state.shorts.clear();
  youtube.state.defaultOembed = 200;
  youtube.state.defaultShorts = 303;
  youtube.state.calls.length = 0;
});

afterAll(async () => {
  await sweep();
  for (const restore of restores.reverse()) await restore();
  youtube.restore();
  await adminSql.end();
});

/** Switches the lab `videos` flag; the returned function puts it back. */
async function labModule(enabled: boolean): Promise<() => Promise<void>> {
  const [previous] = await adminSql<{ enabled: boolean }[]>`
    select enabled from public.tenant_modules
     where tenant_id = ${tenantIds.lab}::uuid and module_key = 'videos'`;
  await adminSql`
    insert into public.tenant_modules (tenant_id, module_key, enabled)
    values (${tenantIds.lab}::uuid, 'videos', ${enabled})
    on conflict (tenant_id, module_key) do update set enabled = ${enabled}, updated_at = now()`;
  moduleFlags.invalidate(tenantIds.lab);
  return async () => {
    await adminSql`
      insert into public.tenant_modules (tenant_id, module_key, enabled)
      values (${tenantIds.lab}::uuid, 'videos', ${previous?.enabled ?? true})
      on conflict (tenant_id, module_key) do update
        set enabled = ${previous?.enabled ?? true}, updated_at = now()`;
    moduleFlags.invalidate(tenantIds.lab);
  };
}

const youtubeCalls = () => youtube.state.calls.length;

describe('12.12-04 tracer: an admin pastes a link and reads it', () => {
  it('the guard order: no token 401, member 403 (also with an invalid body), support 403, other tenant 403 host mismatch', async () => {
    const url = `https://youtu.be/${vid('Guard001')}`;
    const none = await readLink(null, url);
    expect(none.status).toBe(401);
    const member = await readLink(tokens.labMember, url);
    expect(member.status).toBe(403);
    // The guard runs BEFORE the body is validated: a member's invalid body is still 403, not 400.
    const memberBad = await call('POST', '/v1/videos/manage/youtube/read', tokens.labMember, {});
    expect(memberBad.status).toBe(403);
    expect((await readLink(tokens.labSupport, url)).status).toBe(403);
    const crossed = await readLink(tokens.demoAdmin, url);
    expect(crossed.status).toBe(403);
    expect((await envelope(crossed)).code).toBe('TENANT_HOST_MISMATCH');
    // None of the refusals reached YouTube.
    expect(youtubeCalls()).toBe(0);
  });

  it('the lab admin reads a link: 200 with the title, the cover id and a suggested kind', async () => {
    const id = vid('Admin001');
    const res = await readLink(tokens.labAdmin, `https://www.youtube.com/watch?v=${id}`);
    expect(res.status).toBe(200);
    const raw = await res.text();
    const body = JSON.parse(raw) as Record<string, unknown>;
    expect(body).toMatchObject({
      videoId: id,
      coverId: id,
      title: `Título de ${id}`,
      channelName: 'Canal de teste',
      // The probe's 303 to /watch is the one positive sign of a long video.
      suggestedKind: 'long',
      certainty: 'probe',
    });
    expect(body).not.toHaveProperty('titleUnavailable');
    expect(body).not.toHaveProperty('duplicate');
    // The oEmbed markup field is never returned (T-12.12-16).
    expect(raw).not.toContain('iframe');
    expect(youtube.state.calls.every((c) => c.url.startsWith('https://www.youtube.com/'))).toBe(
      true,
    );
  });

  it('a Short probe that answers 200 suggests a Short', async () => {
    const id = vid('Short001');
    youtube.state.shorts.set(id, 200);
    const res = await readLink(tokens.labAdmin, `https://youtu.be/${id}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ suggestedKind: 'short', certainty: 'probe' });
  });

  it('a body without `url`, or `{}`, is 400 for the admin; an unknown key is refused', async () => {
    expect((await call('POST', '/v1/videos/manage/youtube/read', tokens.labAdmin, {})).status).toBe(
      400,
    );
    const extra = await call('POST', '/v1/videos/manage/youtube/read', tokens.labAdmin, {
      url: `https://youtu.be/${vid('Extra001')}`,
      kind: 'long',
    });
    expect(extra.status).toBe(400);
    expect(youtubeCalls()).toBe(0);
  });

  it('with the module off: 404 MODULE_DISABLED for the admin, but 401 with no token', async () => {
    const restore = await labModule(false);
    try {
      const url = `https://youtu.be/${vid('ModOff01')}`;
      const admin = await readLink(tokens.labAdmin, url);
      expect(admin.status).toBe(404);
      expect((await envelope(admin)).code).toBe('MODULE_DISABLED');
      expect((await readLink(null, url)).status).toBe(401);
      expect(youtubeCalls()).toBe(0);
    } finally {
      await restore();
    }
    // Back on: the same admin reads again.
    expect((await readLink(tokens.labAdmin, `https://youtu.be/${vid('ModOff01')}`)).status).toBe(
      200,
    );
  });

  it('a link already imported answers `duplicate` with the row id', async () => {
    const id = vid('Dup00001');
    const rowId = await insertVideo(tenantIds.lab, id);
    const res = await readLink(tokens.labAdmin, `https://youtu.be/${id}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { duplicate?: { id: string; kind: string } };
    expect(body.duplicate).toEqual({ id: rowId, kind: 'long' });
  });

  it('an invalid link is 400 invalid_link and YouTube was never called', async () => {
    for (const url of [
      'https://example.com/watch?v=dQw4w9WgXcQ',
      'not a link',
      'https://youtu.be/short',
    ]) {
      const res = await readLink(tokens.labAdmin, url);
      expect(res.status).toBe(400);
      expect((await envelope(res)).details).toEqual({ videos: 'invalid_link' });
    }
    expect(youtubeCalls()).toBe(0);
  });

  it('oEmbed 401 is 400 embedding_off, 404 is 400 not_found, 503 is a normal answer with titleUnavailable', async () => {
    const off = vid('EmbOff01');
    youtube.state.oembed.set(off, 401);
    const offRes = await readLink(tokens.labAdmin, `https://youtu.be/${off}`);
    expect(offRes.status).toBe(400);
    expect((await envelope(offRes)).details).toEqual({ videos: 'embedding_off' });

    const gone = vid('Gone0001');
    youtube.state.oembed.set(gone, 404);
    const goneRes = await readLink(tokens.labAdmin, `https://youtu.be/${gone}`);
    expect(goneRes.status).toBe(400);
    expect((await envelope(goneRes)).details).toEqual({ videos: 'not_found' });

    const down = vid('Down0001');
    youtube.state.oembed.set(down, 503);
    const downRes = await readLink(tokens.labAdmin, `https://youtu.be/${down}`);
    expect(downRes.status).toBe(200);
    const body = (await downRes.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ videoId: down, titleUnavailable: true });
    expect(body).not.toHaveProperty('title');
  });
});

/** The stored columns of a library row, read as the table owner so the assertion never depends on a lane. */
async function stored(id: string) {
  const [row] = await adminSql<
    {
      title: string;
      description: string;
      kind: string;
      unavailable_at: string | null;
      deleted_at: string | null;
    }[]
  >`
    select title, description, kind, unavailable_at::text as unavailable_at, deleted_at::text as deleted_at
      from public.youtube_videos where id = ${id}::uuid`;
  if (!row) throw new Error(`video ${id} is gone`);
  return row;
}

/** A row that sorts before every real one: created in 2099, so a page of the list starts with this file's rows. */
async function insertFuture(
  tenantId: string,
  videoId: string,
  createdAt: string,
  options: { kind?: 'long' | 'short'; deleted?: boolean; title?: string } = {},
): Promise<string> {
  const id = await insertVideo(tenantId, videoId, options);
  await adminSql`
    update public.youtube_videos
       set created_at = ${createdAt}::timestamptz,
           deleted_at = ${options.deleted ? createdAt : null}::timestamptz
     where id = ${id}::uuid`;
  return id;
}

type ListBody = {
  items: Array<Record<string, unknown> & { id: string }>;
  nextCursor: string | null;
};

const list = (token: string | null, query = '', host?: string) =>
  call('GET', `/v1/videos/manage${query}`, token, undefined, host);

describe('12.12-04 task 2: the management list, one video and the edit', () => {
  it('a tenant with no library video lists `items: []` and no cursor', async () => {
    const [counted] = await adminSql<{ n: string }[]>`
      select count(*)::text as n from public.youtube_videos
       where tenant_id = ${tenantIds.lab}::uuid and deleted_at is null`;
    const res = await list(tokens.labAdmin);
    expect(res.status).toBe(200);
    const body = (await res.json()) as ListBody;
    if (counted?.n === '0') expect(body).toEqual({ items: [], nextCursor: null });
    else expect(body.items.length).toBeGreaterThan(0);
  });

  it('three rows with the same created_at page through a limit of 2 with no repeat and no gap', async () => {
    const at = '2099-01-01T10:00:00.123456Z';
    const ids = [
      await insertFuture(tenantIds.lab, vid('Page0001'), at),
      await insertFuture(tenantIds.lab, vid('Page0002'), at),
      await insertFuture(tenantIds.lab, vid('Page0003'), at),
    ];
    const expected = [...ids].sort().reverse();

    const first = (await (await list(tokens.labAdmin, '?limit=2')).json()) as ListBody;
    expect(first.items.map((item) => item.id)).toEqual(expected.slice(0, 2));
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = (await (
      await list(tokens.labAdmin, `?limit=2&cursor=${encodeURIComponent(first.nextCursor ?? '')}`)
    ).json()) as ListBody;
    expect(second.items[0]?.id).toBe(expected[2]);
    const all = [...first.items, ...second.items].map((item) => item.id);
    expect(new Set(all).size).toBe(all.length);

    // A tampered cursor is page 1, never a 500.
    const tampered = await list(tokens.labAdmin, '?limit=2&cursor=not-a-cursor');
    expect(tampered.status).toBe(200);
    expect(((await tampered.json()) as ListBody).items.map((item) => item.id)).toEqual(
      expected.slice(0, 2),
    );
    // limit clamps: a crafted value never asks for more than 50 and never errors.
    expect((await list(tokens.labAdmin, '?limit=100000')).status).toBe(200);
    expect((await list(tokens.labAdmin, '?limit=abc')).status).toBe(200);
    expect((await list(tokens.labAdmin, '?bogus=1')).status).toBe(400);
  });

  it('a soft-deleted row and a row of the other tenant never appear', async () => {
    const at = '2099-02-01T10:00:00Z';
    const live = await insertFuture(tenantIds.lab, vid('Vis00001'), at);
    const removed = await insertFuture(tenantIds.lab, vid('Vis00002'), at, { deleted: true });
    const foreign = await insertFuture(tenantIds.demo, vid('Vis00003'), at);
    const body = (await (await list(tokens.labAdmin, '?limit=50')).json()) as ListBody;
    const ids = body.items.map((item) => item.id);
    expect(ids).toContain(live);
    expect(ids).not.toContain(removed);
    expect(ids).not.toContain(foreign);
    // The other tenant's admin sees his own row on his own host, and not the lab's.
    const demo = (await (await list(tokens.demoAdmin, '?limit=50', HOSTS.demo)).json()) as ListBody;
    expect(demo.items.map((item) => item.id)).toContain(foreign);
    expect(demo.items.map((item) => item.id)).not.toContain(live);
  });

  it('a Short carries its post id and the first 120 characters of its caption; a long video carries neither', async () => {
    const at = '2099-03-01T10:00:00Z';
    const short = await insertFuture(tenantIds.lab, vid('Short002'), at, { kind: 'short' });
    const bare = await insertFuture(tenantIds.lab, vid('Short003'), at, { kind: 'short' });
    const long = await insertFuture(tenantIds.lab, vid('Long0002'), at);
    const caption = `${'ação '.repeat(40)}fim`;
    const [post] = await adminSql<{ id: string }[]>`
      insert into public.feed_posts (tenant_id, author_user_id, caption, media_kind, youtube_video_id)
      select ${tenantIds.lab}::uuid, m.user_id, ${caption}, 'youtube', ${short}::uuid
        from public.memberships m
       where m.tenant_id = ${tenantIds.lab}::uuid and m.role = 'admin_tenant'
       order by m.joined_at limit 1
      returning id::text as id`;
    const [barePost] = await adminSql<{ id: string }[]>`
      insert into public.feed_posts (tenant_id, author_user_id, caption, media_kind, youtube_video_id)
      select ${tenantIds.lab}::uuid, m.user_id, '', 'youtube', ${bare}::uuid
        from public.memberships m
       where m.tenant_id = ${tenantIds.lab}::uuid and m.role = 'admin_tenant'
       order by m.joined_at limit 1
      returning id::text as id`;
    const body = (await (await list(tokens.labAdmin, '?limit=50')).json()) as ListBody;
    const byId = new Map(body.items.map((item) => [item.id, item]));
    const shortItem = byId.get(short);
    expect(shortItem?.postId).toBe(post?.id);
    expect([...String(shortItem?.captionExcerpt)].length).toBe(120);
    expect(caption.startsWith(String(shortItem?.captionExcerpt).trimEnd())).toBe(true);
    expect(byId.get(bare)?.postId).toBe(barePost?.id);
    expect(byId.get(bare)).not.toHaveProperty('captionExcerpt');
    expect(byId.get(long)).not.toHaveProperty('postId');
    expect(byId.get(long)).not.toHaveProperty('captionExcerpt');
    expect(byId.get(long)?.links).toEqual({ lesson: 0, live: 0, event: 0 });
  });

  it('open returns the link rows and the counts; a foreign, removed, unknown or malformed id is not served', async () => {
    const id = await insertFuture(tenantIds.lab, vid('Open0001'), '2099-04-01T10:00:00Z');
    const lesson = crypto.randomUUID();
    const event = crypto.randomUUID();
    await adminSql`
      insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
      values (${tenantIds.lab}::uuid, ${id}::uuid, 'lesson', ${lesson}::uuid),
             (${tenantIds.lab}::uuid, ${id}::uuid, 'event', ${event}::uuid)`;
    const res = await call('GET', `/v1/videos/manage/${id}`, tokens.labAdmin);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      links: Record<string, number>;
      linkRows: { kind: string; targetId: string }[];
      description: string;
    };
    expect(body.links).toEqual({ lesson: 1, live: 0, event: 1 });
    expect(body.linkRows.map((row) => `${row.kind}:${row.targetId}`).sort()).toEqual(
      [`lesson:${lesson}`, `event:${event}`].sort(),
    );
    expect(body.description).toBe('');

    const foreign = await insertFuture(tenantIds.demo, vid('Open0002'), '2099-04-01T10:00:00Z');
    const removed = await insertFuture(tenantIds.lab, vid('Open0003'), '2099-04-01T10:00:00Z', {
      deleted: true,
    });
    for (const missing of [foreign, removed, crypto.randomUUID()]) {
      const miss = await call('GET', `/v1/videos/manage/${missing}`, tokens.labAdmin);
      expect(miss.status).toBe(404);
      const envelopeBody = (await miss.json()) as Envelope;
      expect(envelopeBody.error.code).toBe('NOT_FOUND');
      expect(Object.hasOwn(envelopeBody.error, 'details')).toBe(false);
    }
    // The word `manage` can never be taken for an id: a non-uuid is a 400, never a row.
    expect((await call('GET', '/v1/videos/manage/youtube', tokens.labAdmin)).status).toBe(400);
  });

  it('patch: 100 characters of title are accepted and 101 refused, 1000 of description accepted and 1001 refused', async () => {
    const id = await insertFuture(tenantIds.lab, vid('Patch001'), '2099-05-01T10:00:00Z');
    const patch = (body: unknown) =>
      call('PATCH', `/v1/videos/manage/${id}`, tokens.labAdmin, body);

    const ok = await patch({ title: 'x'.repeat(100) });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { title: string }).title).toBe('x'.repeat(100));
    const long = await patch({ title: 'x'.repeat(101) });
    expect(long.status).toBe(400);
    expect((await envelope(long)).details).toEqual({ videos: 'too_long' });
    expect((await patch({ title: '😀'.repeat(100) })).status).toBe(200);
    expect((await patch({ title: '😀'.repeat(101) })).status).toBe(400);

    expect((await patch({ description: 'y'.repeat(1000) })).status).toBe(200);
    expect((await patch({ description: 'y'.repeat(1001) })).status).toBe(400);
    expect((await stored(id)).description).toBe('y'.repeat(1000));

    // An empty description is stored empty; an empty long title is refused and nothing changes.
    const cleared = await patch({ description: '   ' });
    expect(cleared.status).toBe(200);
    expect((await stored(id)).description).toBe('');
    expect((await patch({ title: '   ' })).status).toBe(400);
    expect((await stored(id)).title).toBe('😀'.repeat(100));
  });

  it('patch: `{}` and a body naming the kind or any other key are 400, and the stored row is untouched', async () => {
    const id = await insertFuture(tenantIds.lab, vid('Patch002'), '2099-05-02T10:00:00Z', {
      title: 'Título fixo',
    });
    const patch = (body: unknown) =>
      call('PATCH', `/v1/videos/manage/${id}`, tokens.labAdmin, body);
    const empty = await patch({});
    expect(empty.status).toBe(400);
    expect((await envelope(empty)).details).toEqual({ videos: 'nothing_to_change' });
    for (const extra of [
      { kind: 'short' },
      { inSection: true },
      { featured: true },
      { videoId: vid('Other001') },
    ]) {
      expect((await patch({ title: 'Outro', ...extra })).status).toBe(400);
    }
    expect(await stored(id)).toMatchObject({ title: 'Título fixo', kind: 'long' });
  });

  it('patch: a Short is refused short_uses_post and nothing changes', async () => {
    const id = await insertFuture(tenantIds.lab, vid('Patch003'), '2099-05-03T10:00:00Z', {
      kind: 'short',
    });
    const res = await call('PATCH', `/v1/videos/manage/${id}`, tokens.labAdmin, { title: 'Novo' });
    expect(res.status).toBe(409);
    const body = await envelope(res);
    expect(body.code).toBe('CONFLICT');
    expect(body.details).toEqual({ videos: 'short_uses_post' });
    expect((await stored(id)).title).toBe('');
  });

  it('patch re-reads availability from the server’s own oEmbed answer: 404 sets the flag, 200 clears it, 503 leaves it', async () => {
    const videoId = vid('Patch004');
    const id = await insertFuture(tenantIds.lab, videoId, '2099-05-04T10:00:00Z');
    const patch = (title: string) =>
      call('PATCH', `/v1/videos/manage/${id}`, tokens.labAdmin, { title });

    youtube.state.oembed.set(videoId, 404);
    const gone = await patch('Sem vídeo');
    expect(gone.status).toBe(200);
    expect(((await gone.json()) as { unavailable?: true }).unavailable).toBe(true);
    expect((await stored(id)).unavailable_at).not.toBeNull();

    // 503: the text is saved and the flag stays exactly as it was.
    youtube.state.oembed.set(videoId, 503);
    const down = await patch('Fora do ar');
    expect(down.status).toBe(200);
    expect(await stored(id)).toMatchObject({ title: 'Fora do ar' });
    expect((await stored(id)).unavailable_at).not.toBeNull();

    youtube.state.oembed.set(videoId, 200);
    const back = await patch('De volta');
    expect(back.status).toBe(200);
    expect(((await back.json()) as Record<string, unknown>).unavailable).toBeUndefined();
    expect((await stored(id)).unavailable_at).toBeNull();
  });

  it('patch with the same stored values answers 200 with the same body; with the module off it is 404 and changes nothing', async () => {
    const id = await insertFuture(tenantIds.lab, vid('Patch005'), '2099-05-05T10:00:00Z', {
      title: 'Igual',
    });
    const patch = (body: unknown) =>
      call('PATCH', `/v1/videos/manage/${id}`, tokens.labAdmin, body);
    const first = await (await patch({ title: 'Igual' })).text();
    const second = await (await patch({ title: 'Igual' })).text();
    expect(second).toBe(first);

    const restore = await labModule(false);
    try {
      const off = await patch({ title: 'Mudou' });
      expect(off.status).toBe(404);
      expect((await envelope(off)).code).toBe('MODULE_DISABLED');
    } finally {
      await restore();
    }
    expect((await stored(id)).title).toBe('Igual');
  });

  it('patch: a refused limiter attempt still saves the text and leaves the flag', async () => {
    const videoId = vid('Patch006');
    const id = await insertFuture(tenantIds.lab, videoId, '2099-05-06T10:00:00Z');
    await adminSql`update public.youtube_videos set unavailable_at = now() where id = ${id}::uuid`;
    // The tenant's whole outbound budget is spent: 30 reads, so the 31st attempt is refused.
    for (let attempt = 0; attempt < 30; attempt += 1) {
      youtubeReadLimiter.consume([`youtube-read:${tenantIds.lab}`]);
    }
    const before = youtubeCalls();
    const res = await call('PATCH', `/v1/videos/manage/${id}`, tokens.labAdmin, {
      title: 'Sem leitura',
    });
    expect(res.status).toBe(200);
    expect(youtubeCalls()).toBe(before);
    expect(await stored(id)).toMatchObject({ title: 'Sem leitura' });
    expect((await stored(id)).unavailable_at).not.toBeNull();
  });

  it('two patches racing the same row both answer 200 and the stored title is one of the two', async () => {
    const id = await insertFuture(tenantIds.lab, vid('Patch007'), '2099-05-07T10:00:00Z');
    const [a, b] = await Promise.all([
      call('PATCH', `/v1/videos/manage/${id}`, tokens.labAdmin, { title: 'Corrida A' }),
      call('PATCH', `/v1/videos/manage/${id}`, tokens.labAdmin, { title: 'Corrida B' }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(['Corrida A', 'Corrida B']).toContain((await stored(id)).title);
  });
});

const del = (id: string, token: string | null = tokens.labAdmin, host?: string) =>
  call('DELETE', `/v1/videos/manage/${id}`, token, undefined, host);
const recheck = (id: string, token: string | null = tokens.labAdmin, host?: string) =>
  call('POST', `/v1/videos/manage/${id}/recheck`, token, undefined, host);

async function linkCount(id: string): Promise<number> {
  const [row] = await adminSql<{ n: string }[]>`
    select count(*)::text as n from public.youtube_video_links where video_uuid = ${id}::uuid`;
  return Number(row?.n ?? '0');
}

describe('12.12-04 task 3: remove, the administrator’s re-check and the guard matrix', () => {
  it('delete removes the row from the list, deletes its links, clears `featured` and answers 404 the second time', async () => {
    const videoId = vid('Del00001');
    const id = await insertFuture(tenantIds.lab, videoId, '2099-06-01T10:00:00Z');
    await adminSql`update public.youtube_videos set in_section = true, featured = true where id = ${id}::uuid`;
    await adminSql`
      insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
      values (${tenantIds.lab}::uuid, ${id}::uuid, 'lesson', ${crypto.randomUUID()}::uuid),
             (${tenantIds.lab}::uuid, ${id}::uuid, 'live', ${crypto.randomUUID()}::uuid)`;
    expect(await linkCount(id)).toBe(2);

    const first = await del(id);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ deleted: true });
    expect(await linkCount(id)).toBe(0);
    const row = await adminSql<{ deleted_at: string | null; featured: boolean }[]>`
      select deleted_at::text as deleted_at, featured from public.youtube_videos where id = ${id}::uuid`;
    expect(row[0]?.deleted_at).not.toBeNull();
    expect(row[0]?.featured).toBe(false);

    const listed = (await (await list(tokens.labAdmin, '?limit=50')).json()) as ListBody;
    expect(listed.items.map((item) => item.id)).not.toContain(id);
    // A second delete is the bare 404 and changes nothing.
    const second = await del(id);
    expect(second.status).toBe(404);
    expect(Object.hasOwn(((await second.json()) as Envelope).error, 'details')).toBe(false);
    expect((await call('GET', `/v1/videos/manage/${id}`, tokens.labAdmin)).status).toBe(404);

    // Importing the same id again makes a NEW row: the partial unique index no longer holds the dead one.
    const again = await insertVideo(tenantIds.lab, videoId);
    expect(again).not.toBe(id);
    expect(await linkCount(again)).toBe(0);
  });

  it('a Short is refused short_uses_post on delete and stays live', async () => {
    const id = await insertFuture(tenantIds.lab, vid('Del00002'), '2099-06-02T10:00:00Z', {
      kind: 'short',
    });
    const res = await del(id);
    expect(res.status).toBe(409);
    expect((await envelope(res)).details).toEqual({ videos: 'short_uses_post' });
    expect((await stored(id)).deleted_at).toBeNull();
  });

  it('delete with the module off is 404 MODULE_DISABLED and the row stays', async () => {
    const id = await insertFuture(tenantIds.lab, vid('Del00003'), '2099-06-03T10:00:00Z');
    const restore = await labModule(false);
    try {
      const res = await del(id);
      expect(res.status).toBe(404);
      expect((await envelope(res)).code).toBe('MODULE_DISABLED');
    } finally {
      await restore();
    }
    expect((await stored(id)).deleted_at).toBeNull();
  });

  it('two simultaneous deletes end with exactly one 200 and one 404', async () => {
    const id = await insertFuture(tenantIds.lab, vid('Del00004'), '2099-06-04T10:00:00Z');
    await adminSql`
      insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
      values (${tenantIds.lab}::uuid, ${id}::uuid, 'event', ${crypto.randomUUID()}::uuid)`;
    const results = await Promise.all([del(id), del(id)]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 404]);
    expect(await linkCount(id)).toBe(0);
  });

  it('a patch racing a delete never resurrects the row: the delete is 200, the patch 200 or 404', async () => {
    const id = await insertFuture(tenantIds.lab, vid('Del00005'), '2099-06-05T10:00:00Z');
    const [patched, deleted] = await Promise.all([
      call('PATCH', `/v1/videos/manage/${id}`, tokens.labAdmin, { title: 'Corrida' }),
      del(id),
    ]);
    expect(deleted.status).toBe(200);
    expect([200, 404]).toContain(patched.status);
    expect((await stored(id)).deleted_at).not.toBeNull();
    // Whatever order the two took, the video is gone for every reader.
    expect((await call('GET', `/v1/videos/manage/${id}`, tokens.labAdmin)).status).toBe(404);
  });

  it('re-check: oEmbed 200 clears the flag (ok), 404 sets it (still_unavailable), 503 changes nothing (could_not_read)', async () => {
    const videoId = vid('Chk00001');
    const id = await insertFuture(tenantIds.lab, videoId, '2099-07-01T10:00:00Z');

    youtube.state.oembed.set(videoId, 404);
    const gone = await recheck(id);
    expect(gone.status).toBe(200);
    expect(await gone.json()).toEqual({ status: 'still_unavailable' });
    expect((await stored(id)).unavailable_at).not.toBeNull();

    youtube.state.oembed.set(videoId, 503);
    const down = await recheck(id);
    expect(await down.json()).toEqual({ status: 'could_not_read' });
    expect((await stored(id)).unavailable_at).not.toBeNull();

    youtube.state.oembed.set(videoId, 200);
    const back = await recheck(id);
    expect(await back.json()).toEqual({ status: 'ok' });
    expect((await stored(id)).unavailable_at).toBeNull();
  });

  it('re-check is not held by the member cooldown: two calls in a row both reach oEmbed', async () => {
    const videoId = vid('Chk00002');
    const id = await insertFuture(tenantIds.lab, videoId, '2099-07-02T10:00:00Z');
    const oembedCalls = () =>
      youtube.state.calls.filter((c) => c.url.startsWith('https://www.youtube.com/oembed?')).length;
    const before = oembedCalls();
    expect((await recheck(id)).status).toBe(200);
    expect((await recheck(id)).status).toBe(200);
    expect(oembedCalls() - before).toBe(2);
  });

  it('re-check: a foreign, removed or unknown id is the bare 404 and YouTube is not called', async () => {
    const foreign = await insertFuture(tenantIds.demo, vid('Chk00003'), '2099-07-03T10:00:00Z');
    const removed = await insertFuture(tenantIds.lab, vid('Chk00004'), '2099-07-03T10:00:00Z', {
      deleted: true,
    });
    const before = youtubeCalls();
    for (const missing of [foreign, removed, crypto.randomUUID()]) {
      const res = await recheck(missing);
      expect(res.status).toBe(404);
      expect(Object.hasOwn(((await res.json()) as Envelope).error, 'details')).toBe(false);
    }
    expect(youtubeCalls()).toBe(before);
  });

  it('the guard matrix: EVERY staff route is closed to no token, a member, support, the module off and another tenant’s admin', async () => {
    const staff = api.routes
      .filter((route) => route.method !== 'ALL' && route.path.startsWith('/v1/videos/manage'))
      .map((route) => ({ method: route.method, path: route.path }));
    // The list is read from the mounted app, so a route added later is covered; this floor catches an empty read.
    expect(staff.length).toBeGreaterThanOrEqual(10);
    expect(staff.map((route) => `${route.method} ${route.path}`)).toEqual(
      expect.arrayContaining([
        'POST /v1/videos/manage/youtube/read',
        'GET /v1/videos/manage',
        'GET /v1/videos/manage/:id',
        'PATCH /v1/videos/manage/:id',
        'DELETE /v1/videos/manage/:id',
        'POST /v1/videos/manage/:id/recheck',
        // Plan 05: the import, the picker and the destinations of one video.
        'POST /v1/videos/manage',
        'GET /v1/videos/manage/targets',
        'GET /v1/videos/manage/:id/destinations',
        'PUT /v1/videos/manage/:id/destinations',
      ]),
    );

    const target = await insertFuture(tenantIds.lab, vid('Matrix01'), '2099-08-01T10:00:00Z', {
      title: 'Alvo da matriz',
    });
    const before = await stored(target);
    /** An INVALID body where the route has one, so a guard that ran after validation would answer 400. */
    const invalidBody = (method: string) =>
      method === 'POST' || method === 'PATCH' || method === 'PUT' ? {} : undefined;
    const send = (
      route: { method: string; path: string },
      token: string | null,
      host: string = HOSTS.lab,
    ) =>
      call(
        route.method,
        route.path.replace(':id', target),
        token,
        route.path.endsWith('/recheck') ? undefined : invalidBody(route.method),
        host,
      );
    const callsBefore = youtubeCalls();

    for (const route of staff) {
      const label = `${route.method} ${route.path}`;
      expect((await send(route, null)).status, `${label}: no token`).toBe(401);
      expect((await send(route, tokens.labMember)).status, `${label}: member`).toBe(403);
      expect((await send(route, tokens.labSupport)).status, `${label}: support`).toBe(403);
      const crossed = await send(route, tokens.demoAdmin);
      expect(crossed.status, `${label}: other tenant's admin`).toBe(403);
      expect((await envelope(crossed)).code, label).toBe('TENANT_HOST_MISMATCH');
    }

    const restore = await labModule(false);
    try {
      for (const route of staff) {
        const label = `${route.method} ${route.path}`;
        const off = await send(route, tokens.labAdmin);
        expect(off.status, `${label}: module off`).toBe(404);
        expect((await envelope(off)).code, label).toBe('MODULE_DISABLED');
        // Ordering: with the module off an unauthenticated call is still 401, never 404.
        expect((await send(route, null)).status, `${label}: no token, module off`).toBe(401);
      }
    } finally {
      await restore();
    }

    // None of the refusals reached YouTube or changed the row.
    expect(youtubeCalls()).toBe(callsBefore);
    expect(await stored(target)).toEqual(before);
    // Positive control: the same admin, module back on, reaches every route's own answer (never a guard answer).
    expect((await call('GET', `/v1/videos/manage/${target}`, tokens.labAdmin)).status).toBe(200);
    expect((await recheck(target)).status).toBe(200);
    expect(
      (await call('GET', `/v1/videos/manage/${target}/destinations`, tokens.labAdmin)).status,
    ).toBe(200);
    expect(
      (await call('GET', '/v1/videos/manage/targets?kind=lesson', tokens.labAdmin)).status,
    ).toBe(200);
  });
});
