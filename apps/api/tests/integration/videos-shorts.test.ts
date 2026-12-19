import { moduleFlags } from '@rede-social/core/server/modules/flags-cache';
import { youtubeReadKey, youtubeReadLimiter } from '@rede-social/core/server/youtube/limits';
import { ownerMemberListAnswerSchema } from '@rede-social/module-dashboard/contracts';
import type { FeedPage, FeedPost } from '@rede-social/module-feed/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  insertLikeAt,
  insertMembershipAt,
  rebuildDashboard,
  removeDashboardFixtures,
} from './dashboard-fixture';
import {
  adminSql,
  api,
  createSharedIdentity,
  HOSTS,
  removeIdentitiesByPrefix,
  SEED_PASSWORD,
  signInAs,
  withCommunitiesEnabled,
  withModuleEnabled,
  withSocialEnabled,
  withStoreEnabled,
} from './setup';
import { insertLibraryVideo } from './videos-fixtures';
import { installYoutubeFetch } from './youtube-fetch';

/**
 * Phase 12.12 plan 06 (VID-14, VID-25, VID-26; D-989, D-999, D-1000) against the live local stack and the real seed:
 * an administrator publishes a YouTube Short as a feed post, and every place the API reads a post, a video post or a
 * Reels page carries it.
 *
 * The real YouTube is NEVER called: `installYoutubeFetch()` answers oEmbed for the host `www.youtube.com` only. Every
 * library row this file adds carries a video id that starts with `v06` and every caption starts with `Teste shorts `;
 * the sweep removes both before and after. Test ORDER is load-bearing (`fileParallelism: false`, declaration order).
 */

type Envelope = { error: { code: string; details?: Record<string, unknown> } };

const LAB_ADMIN = 'admin@rede-lab.local';
const LAB_SUPPORT = 'support@rede-lab.local';
const LAB_MEMBER = 'member@rede-lab.local';
const DEMO_ADMIN = 'admin@rede-demo.local';
const HELENA = 'helena.kuster@rede-lab.local';

const CAPTION = 'Teste shorts ';
/** The prefix of the throwaway identities (buyer, reader, dashboard member) this file creates. */
const IDENTITY_PREFIX = 'shorts06';

/** An 11-character YouTube id of this file: `v06` plus eight characters. */
const vid = (tag: string) => `v06${tag.padEnd(8, '0').slice(0, 8)}`;

const tokens = { labAdmin: '', labSupport: '', labMember: '', demoAdmin: '', helena: '' };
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

const publish = (token: string | null, body: unknown, host?: string) =>
  call('POST', '/v1/feed/posts/youtube', token, body, host);

const envelope = async (res: Response) => ((await res.json()) as Envelope).error;

/** The body of a refusal with the per-call request id removed, so two refusals compare. */
async function comparable(res: Response): Promise<{ status: number; body: unknown }> {
  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as { error?: Record<string, unknown> }) : {};
  if (parsed.error) delete parsed.error.requestId;
  return { status: res.status, body: parsed };
}

/** A 201 publish as the lab admin, answering the post. */
async function published(videoId: string, extra: Record<string, unknown> = {}): Promise<FeedPost> {
  const res = await publish(tokens.labAdmin, { videoId, ...extra });
  expect(res.status, `publish ${videoId} -> ${await res.clone().text()}`).toBe(201);
  return (await res.json()) as FeedPost;
}

const libraryRows = async (videoId: string, tenant: 'lab' | 'demo' = 'lab') =>
  Number(
    (
      await adminSql<{ n: string }[]>`
        select count(*)::text as n from public.youtube_videos
         where tenant_id = ${tenantIds[tenant]}::uuid and video_id = ${videoId}`
    )[0]?.n ?? '0',
  );

const livePosts = async (videoId: string) =>
  Number(
    (
      await adminSql<{ n: string }[]>`
        select count(*)::text as n from public.feed_posts p
          join public.youtube_videos v on v.id = p.youtube_video_id and v.tenant_id = p.tenant_id
         where v.video_id = ${videoId} and p.deleted_at is null`
    )[0]?.n ?? '0',
  );

async function sweep(): Promise<void> {
  await adminSql`
    delete from public.feed_posts
     where youtube_video_id in (select id from public.youtube_videos where video_id like 'v06%')`;
  await adminSql`delete from public.feed_posts where caption like ${`${CAPTION}%`}`;
  await adminSql`
    delete from public.youtube_video_links
     where video_uuid in (select id from public.youtube_videos where video_id like 'v06%')`;
  await adminSql`delete from public.youtube_videos where video_id like 'v06%'`;
  await adminSql`
    delete from public.store_entitlements
     where product_id in (select id from public.store_products where name like ${`${CAPTION}%`})`;
  await adminSql`
    delete from public.store_orders
     where product_id in (select id from public.store_products where name like ${`${CAPTION}%`})`;
  await adminSql`delete from public.store_products where name like ${`${CAPTION}%`}`;
  await adminSql`delete from public.communities where name like ${`${CAPTION}%`}`;
  await adminSql`delete from public.media_assets where filename = 'shorts-reel.mp4'`;
  await removeIdentitiesByPrefix(IDENTITY_PREFIX);
}

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  [tokens.labAdmin, tokens.labSupport, tokens.labMember, tokens.demoAdmin, tokens.helena] =
    await Promise.all([
      signInAs(LAB_ADMIN, SEED_PASSWORD),
      signInAs(LAB_SUPPORT, SEED_PASSWORD),
      signInAs(LAB_MEMBER, SEED_PASSWORD),
      signInAs(DEMO_ADMIN, SEED_PASSWORD),
      signInAs(HELENA, SEED_PASSWORD),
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
  restores.push(await withCommunitiesEnabled('lab'));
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

describe('POST /v1/feed/posts/youtube: the tracer (VID-14, VID-25; D-989, D-999)', () => {
  it('1. the admin publishes a Short and the answer is a post with the youtube object and no media rows', async () => {
    const res = await publish(tokens.labAdmin, { videoId: vid('t1'), caption: `${CAPTION}um` });
    expect(res.status, await res.clone().text()).toBe(201);
    const post = (await res.json()) as FeedPost;
    expect(post.mediaKind).toBe('youtube');
    expect(post.media).toEqual([]);
    expect(post.youtube).toEqual({ videoId: vid('t1') });
    expect(post.canManage).toBe(true);
    expect(post.caption).toBe(`${CAPTION}um`);
    expect(post.communityId).toBeNull();

    const [row] = await adminSql<
      { media_kind: string; youtube_video_id: string | null; visibility: string }[]
    >`
      select media_kind, youtube_video_id::text as youtube_video_id, visibility
        from public.feed_posts where id = ${post.id}::uuid`;
    expect(row?.media_kind).toBe('youtube');
    expect(row?.youtube_video_id).toBeTruthy();
    expect(row?.visibility).toBe('tenant');
    const [media] = await adminSql<{ n: string }[]>`
      select count(*)::text as n from public.feed_post_media where post_id = ${post.id}::uuid`;
    expect(media?.n).toBe('0');

    const [library] = await adminSql<
      { id: string; kind: string; title: string; in_section: boolean; created_by: string }[]
    >`
      select id::text as id, kind, title, in_section, created_by_user_id::text as created_by
        from public.youtube_videos
       where tenant_id = ${tenantIds.lab}::uuid and video_id = ${vid('t1')} and deleted_at is null`;
    expect(library?.kind).toBe('short');
    expect(library?.title).toBe('');
    expect(library?.in_section).toBe(false);
    // The library row's own id is never part of the answer.
    expect(JSON.stringify(post)).not.toContain(library?.id ?? 'x');
    expect(row?.youtube_video_id).toBe(library?.id);
  });

  it('2. an empty caption is publishable and the plain list and the post page return the Short to a member', async () => {
    const post = await published(vid('t2'));
    expect(post.caption).toBe('');

    const detail = await call('GET', `/v1/feed/posts/${post.id}`, tokens.labMember);
    expect(detail.status).toBe(200);
    const seen = (await detail.json()) as FeedPost;
    expect(seen.mediaKind).toBe('youtube');
    expect(seen.youtube).toEqual({ videoId: vid('t2') });
    expect(seen.media).toEqual([]);
    expect(seen.canManage).toBe(false);

    const list = await call('GET', '/v1/feed?limit=25', tokens.labMember);
    expect(list.status).toBe(200);
    const items = ((await list.json()) as FeedPage).items;
    const listed = items.find((item) => item.id === post.id);
    expect(listed?.youtube).toEqual({ videoId: vid('t2') });
    expect(listed?.mediaKind).toBe('youtube');
  });

  it('3. an oEmbed 404 and an oEmbed 401 refuse the publish and create nothing', async () => {
    youtube.state.oembed.set(vid('gone'), 404);
    const gone = await publish(tokens.labAdmin, { videoId: vid('gone') });
    expect(gone.status).toBe(400);
    const goneError = await envelope(gone);
    expect(goneError.code).toBe('VALIDATION_FAILED');
    expect(goneError.details).toEqual({ videos: 'not_found' });
    expect(await libraryRows(vid('gone'))).toBe(0);
    expect(await livePosts(vid('gone'))).toBe(0);

    youtube.state.oembed.set(vid('off'), 401);
    const off = await publish(tokens.labAdmin, { videoId: vid('off') });
    expect(off.status).toBe(400);
    expect((await envelope(off)).details).toEqual({ videos: 'embedding_off' });
    expect(await libraryRows(vid('off'))).toBe(0);
  });

  it('4. an oEmbed 503 does not block the publish and leaves the availability flag as it was', async () => {
    youtube.state.oembed.set(vid('flaky'), 503);
    const post = await published(vid('flaky'));
    expect(post.youtube).toEqual({ videoId: vid('flaky') });
    const [row] = await adminSql<{ unavailable_at: string | null }[]>`
      select unavailable_at::text from public.youtube_videos
       where tenant_id = ${tenantIds.lab}::uuid and video_id = ${vid('flaky')}`;
    expect(row?.unavailable_at).toBeNull();
  });

  it('5. a destination the plain create refuses is refused with the same answer and leaves no library row', async () => {
    // An archived organization community and a MEMBER community (Helena's), both through the real route.
    const org = await call('POST', '/v1/communities', tokens.labAdmin, {
      name: `${CAPTION}arquivada`,
    });
    expect(org.status, await org.clone().text()).toBe(201);
    const archivedId = ((await org.json()) as { id: string }).id;
    const archive = await call('PATCH', `/v1/communities/${archivedId}`, tokens.labAdmin, {
      status: 'archived',
    });
    expect(archive.status).toBe(200);
    const member = await call('POST', '/v1/communities', tokens.helena, {
      name: `${CAPTION}de membro`,
    });
    expect(member.status, await member.clone().text()).toBe(201);
    const memberCommunityId = ((await member.json()) as { id: string }).id;
    const [foreign] = await adminSql<{ id: string }[]>`
      select id::text as id from public.communities
       where tenant_id = ${tenantIds.demo}::uuid and deleted_at is null limit 1`;

    const targets: Array<[string, string]> = [
      ['unknown', crypto.randomUUID()],
      ['foreign', foreign?.id ?? crypto.randomUUID()],
      ['archived', archivedId],
      ['member', memberCommunityId],
    ];
    for (const [label, communityId] of targets) {
      const videoId = vid(`c${label}`);
      const plain = await comparable(
        await call('POST', '/v1/feed/posts', tokens.labAdmin, {
          caption: `${CAPTION}${label}`,
          communityId,
        }),
      );
      const short = await comparable(await publish(tokens.labAdmin, { videoId, communityId }));
      expect(short, `the ${label} community answers what the plain create answers`).toEqual(plain);
      expect(plain.status, label).not.toBe(201);
      expect(await libraryRows(videoId), `no library row for the ${label} community`).toBe(0);
      expect(await livePosts(videoId), label).toBe(0);
    }
  });

  it('6. the same id twice answers 409 already_imported with one post and one library row', async () => {
    const first = await published(vid('dup1'));
    const second = await publish(tokens.labAdmin, { videoId: vid('dup1') });
    expect(second.status).toBe(409);
    const error = await envelope(second);
    expect(error.code).toBe('CONFLICT');
    expect(error.details).toEqual({ videos: 'already_imported' });
    expect(await livePosts(vid('dup1'))).toBe(1);
    expect(await libraryRows(vid('dup1'))).toBe(1);
    expect(first.youtube?.videoId).toBe(vid('dup1'));
  });

  it('7. a long library video of the same id also answers 409 and writes no post', async () => {
    await insertLibraryVideo(tenantIds.lab, vid('long1'), { kind: 'long', inSection: true });
    const res = await publish(tokens.labAdmin, { videoId: vid('long1') });
    expect(res.status).toBe(409);
    expect((await envelope(res)).details).toEqual({ videos: 'already_imported' });
    expect(await livePosts(vid('long1'))).toBe(0);
    expect(await libraryRows(vid('long1'))).toBe(1);
  });

  it('8. two simultaneous publishes of one id end with one 201 and one 409 and never two posts', async () => {
    const [a, b] = await Promise.all([
      publish(tokens.labAdmin, { videoId: vid('race1') }),
      publish(tokens.labAdmin, { videoId: vid('race1') }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await livePosts(vid('race1'))).toBe(1);
    expect(await libraryRows(vid('race1'))).toBe(1);
  });

  it('9. an exhausted outbound read limiter is 429 and writes nothing', async () => {
    for (let i = 0; i < 30; i += 1) youtubeReadLimiter.consume([youtubeReadKey(tenantIds.lab)]);
    const res = await publish(tokens.labAdmin, { videoId: vid('lim1') });
    expect(res.status).toBe(429);
    expect((await envelope(res)).code).toBe('RATE_LIMITED');
    expect(await libraryRows(vid('lim1'))).toBe(0);
    expect(youtube.state.calls.length).toBe(0);
  });

  it('10. the body is strict: a media key, a mediaKind and a malformed id are 400 and write nothing', async () => {
    for (const body of [
      { videoId: vid('bad1'), mediaKind: 'youtube' },
      { videoId: vid('bad1'), imageAssetIds: [] },
      { videoId: 'short' },
      { videoId: 'https://youtu.be/dQw4w9WgXcQ' },
      {},
    ]) {
      const res = await publish(tokens.labAdmin, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect((await envelope(res)).code).toBe('VALIDATION_FAILED');
    }
    expect(await libraryRows(vid('bad1'))).toBe(0);
    expect(youtube.state.calls.length).toBe(0);
  });
});

/* ── Task 2: Reels, the edit refusal, the delete cascade, the dashboard label ──────────────────── */

/** A ready Mux video asset owned by the lab admin (`fake` provider, the reels.test posture). */
async function readyVideoAsset(): Promise<string> {
  const [asset] = await adminSql<{ id: string }[]>`
    insert into public.media_assets
      (tenant_id, owner_user_id, kind, purpose, status, provider, provider_asset_id, playback_id,
       mime, bytes, width, height, duration_seconds, aspect_ratio, filename, ready_at)
    select ${tenantIds.lab}::uuid, u.id, 'video', 'post', 'ready', 'fake',
           ${`fake-${crypto.randomUUID()}`}, ${`pb-${crypto.randomUUID()}`},
           'video/mp4', 1048576, 1080, 1920, 15, '9:16', 'shorts-reel.mp4', now()
      from public.users u where u.email = ${LAB_ADMIN}
    returning id::text as id`;
  if (!asset) throw new Error('could not seed a video asset for the lab admin');
  return asset.id;
}

/** A Mux video post through the real plain create. */
async function muxPost(label: string): Promise<FeedPost> {
  const res = await call('POST', '/v1/feed/posts', tokens.labAdmin, {
    caption: `${CAPTION}${label}`,
    videoAssetId: await readyVideoAsset(),
  });
  expect(res.status, `mux post ${label} -> ${await res.clone().text()}`).toBe(201);
  return (await res.json()) as FeedPost;
}

const setCreatedAt = (postId: string, minutes: number) =>
  adminSql`
    update public.feed_posts
       set created_at = date_trunc('minute', now()) + interval '2 days' + make_interval(mins => ${minutes}::int)
     where id = ${postId}::uuid`;

/** Walk a feed read to its end, `limit` items at a time, in the server's own order. */
async function walk(query: string, token: string, host: string = HOSTS.lab): Promise<FeedPost[]> {
  const seen: FeedPost[] = [];
  let cursor: string | null = null;
  for (let guard = 0; guard < 500; guard += 1) {
    const path: string = cursor
      ? `${query}${query.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(cursor)}`
      : query;
    const res = await call('GET', path, token, undefined, host);
    expect(res.status, `GET ${path} -> ${res.status}`).toBe(200);
    const body = (await res.json()) as FeedPage;
    seen.push(...body.items);
    cursor = body.nextCursor;
    if (cursor === null) return seen;
  }
  throw new Error(`walk(${query}) did not reach the end`);
}

describe('Reels reads Shorts and Mux videos in one order (VID-26; D-999, D-1000)', () => {
  it('11. media=video returns a Mux video and a Short newest first, and the order follows created_at', async () => {
    const mux = await muxPost('ordem mux');
    const short = await published(vid('ord1'), { caption: `${CAPTION}ordem short` });
    // The Short was published LAST; pin both instants so the clock cannot decide the order.
    await setCreatedAt(mux.id, 1);
    await setCreatedAt(short.id, 2);
    const ours = new Set([mux.id, short.id]);
    const first = (await walk('/v1/feed?media=video&limit=10', tokens.labMember))
      .map((item) => item.id)
      .filter((id) => ours.has(id));
    expect(first).toEqual([short.id, mux.id]);

    // Swap the two instants and the order swaps.
    await setCreatedAt(mux.id, 3);
    const swapped = (await walk('/v1/feed?media=video&limit=10', tokens.labMember))
      .map((item) => item.id)
      .filter((id) => ours.has(id));
    expect(swapped).toEqual([mux.id, short.id]);

    // The Short carries its youtube object in the Reels page too, the Mux video its media.
    const items = await walk('/v1/feed?media=video&limit=10', tokens.labMember);
    expect(items.find((item) => item.id === short.id)?.youtube).toEqual({ videoId: vid('ord1') });
    expect(items.find((item) => item.id === mux.id)?.media.length).toBe(1);
  });

  it('12. a limit of 1 pages three mixed rows with no repeat and no gap, equal instants included', async () => {
    const m1 = await muxPost('pagina m1');
    const s1 = await published(vid('pag1'), { caption: `${CAPTION}pagina s1` });
    const m2 = await muxPost('pagina m2');
    await setCreatedAt(m1.id, 10);
    await setCreatedAt(s1.id, 20);
    await setCreatedAt(m2.id, 30);
    const pageOne = await call('GET', '/v1/feed?media=video&limit=1', tokens.labMember);
    expect(pageOne.status).toBe(200);
    const one = (await pageOne.json()) as FeedPage;
    // The newest rows of the tenant are the file's own (instants two days ahead), so the first page is m2.
    expect(one.items.map((item) => item.id)).toEqual([m2.id]);
    expect(one.nextCursor).not.toBeNull();
    const two = (await (
      await call(
        'GET',
        `/v1/feed?media=video&limit=1&cursor=${encodeURIComponent(one.nextCursor ?? '')}`,
        tokens.labMember,
      )
    ).json()) as FeedPage;
    expect(two.items.map((item) => item.id)).toEqual([s1.id]);
    const three = (await (
      await call(
        'GET',
        `/v1/feed?media=video&limit=1&cursor=${encodeURIComponent(two.nextCursor ?? '')}`,
        tokens.labMember,
      )
    ).json()) as FeedPage;
    expect(three.items.map((item) => item.id)).toEqual([m1.id]);

    // Equal instants: the order is `id desc` and every row is seen exactly once.
    await setCreatedAt(m1.id, 40);
    await setCreatedAt(s1.id, 40);
    await setCreatedAt(m2.id, 40);
    const ours = new Set([m1.id, s1.id, m2.id]);
    const walked = (await walk('/v1/feed?media=video&limit=1', tokens.labMember))
      .map((item) => item.id)
      .filter((id) => ours.has(id));
    expect(walked).toHaveLength(3);
    expect(new Set(walked).size).toBe(3);
    expect(walked).toEqual([...ours].sort().reverse());
  });

  it('13. the Reels page costs one statement against the feed tables and joins the library inside it', async () => {
    await adminSql`select pg_stat_statements_reset()`;
    const res = await call('GET', '/v1/feed?media=video&limit=10', tokens.labMember);
    expect(res.status).toBe(200);
    const body = (await res.json()) as FeedPage;
    expect(body.items.some((item) => item.mediaKind === 'youtube')).toBe(true);
    const [feed] = await adminSql<{ calls: number }[]>`
      select coalesce(sum(calls), 0)::int as calls from pg_stat_statements
       where query ~ 'feed_(posts|post_media|comments|likes|link_previews)'`;
    const [library] = await adminSql<{ calls: number }[]>`
      select coalesce(sum(calls), 0)::int as calls from pg_stat_statements
       where query ~ 'youtube_videos'`;
    const [both] = await adminSql<{ calls: number }[]>`
      select coalesce(sum(calls), 0)::int as calls from pg_stat_statements
       where query ~ 'youtube_videos' and query ~ 'feed_posts'`;
    expect(feed?.calls ?? 0).toBeGreaterThan(0);
    expect(feed?.calls ?? 0).toBeLessThanOrEqual(1);
    expect(library?.calls ?? 0).toBeLessThanOrEqual(1);
    // The join is INSIDE the statement that reads the posts, not beside it.
    expect(both?.calls ?? 0).toBe(library?.calls ?? 0);
  });

  it('14. the lanes read counts a community whose only video is a Short, and its community page lists it', async () => {
    const created = await call('POST', '/v1/communities', tokens.labAdmin, {
      name: `${CAPTION}lane`,
    });
    expect(created.status, await created.clone().text()).toBe(201);
    const communityId = ((await created.json()) as { id: string }).id;
    const empty = await call('GET', '/v1/feed/video-communities', tokens.labMember);
    expect(
      ((await empty.json()) as { items: { id: string }[] }).items.map((i) => i.id),
    ).not.toContain(communityId);

    const short = await published(vid('lane1'), { communityId, caption: `${CAPTION}na lane` });
    expect(short.communityId).toBe(communityId);
    expect(short.community?.id).toBe(communityId);
    const lanes = await call('GET', '/v1/feed/video-communities', tokens.labMember);
    expect(lanes.status).toBe(200);
    expect(((await lanes.json()) as { items: { id: string }[] }).items.map((i) => i.id)).toContain(
      communityId,
    );
    const page = await walk(
      `/v1/feed?communityId=${communityId}&media=video&limit=10`,
      tokens.labMember,
    );
    expect(page.map((item) => item.id)).toEqual([short.id]);
    expect(page[0]?.youtube).toEqual({ videoId: vid('lane1') });
  });

  it('15. the author grid and the plain list include the Short (a Short is not an unfinished video)', async () => {
    const post = await published(vid('grid1'), { caption: `${CAPTION}na grade` });
    const plain = await walk('/v1/feed?limit=25', tokens.labMember);
    expect(plain.some((item) => item.id === post.id)).toBe(true);
    const grid = await call(
      'GET',
      `/v1/feed?authorId=${post.author.membershipId}&limit=24`,
      tokens.labAdmin,
    );
    expect(grid.status, await grid.clone().text()).toBe(200);
    const items = ((await grid.json()) as FeedPage).items;
    const tile = items.find((item) => item.id === post.id);
    expect(tile?.youtube).toEqual({ videoId: vid('grid1') });
    expect(tile?.mediaKind).toBe('youtube');
  });
});

describe('a Short in a community locked for the caller (08.2 gate, VID-26)', () => {
  it('16. the reader (no product) loses it from Reels and the lanes, the buyer and the admin keep it', async () => {
    const restoreStore = await withStoreEnabled('demo');
    try {
      const reader = await createSharedIdentity({
        prefix: IDENTITY_PREFIX,
        memberships: [{ host: 'demo' }],
      });
      const buyer = await createSharedIdentity({
        prefix: IDENTITY_PREFIX,
        memberships: [{ host: 'demo' }],
      });
      const readerToken = await signInAs(reader.email, reader.password);
      const buyerToken = await signInAs(buyer.email, buyer.password);

      const community = await call(
        'POST',
        '/v1/communities',
        tokens.demoAdmin,
        { name: `${CAPTION}trancada` },
        HOSTS.demo,
      );
      expect(community.status, await community.clone().text()).toBe(201);
      const communityId = ((await community.json()) as { id: string }).id;
      const older = await publish(
        tokens.demoAdmin,
        { videoId: vid('lock1'), communityId },
        HOSTS.demo,
      );
      const newest = await publish(
        tokens.demoAdmin,
        { videoId: vid('lock2'), communityId },
        HOSTS.demo,
      );
      expect(older.status, await older.clone().text()).toBe(201);
      expect(newest.status, await newest.clone().text()).toBe(201);
      const olderId = ((await older.json()) as FeedPost).id;
      const newestId = ((await newest.json()) as FeedPost).id;
      const lanesOf = async (token: string) =>
        (
          (await (
            await call('GET', '/v1/feed/video-communities', token, undefined, HOSTS.demo)
          ).json()) as { items: { id: string }[] }
        ).items.map((lane) => lane.id);
      // Positive control: before the product exists nobody is locked out.
      expect(await lanesOf(readerToken)).toContain(communityId);

      const product = await call(
        'POST',
        '/v1/store/products',
        tokens.demoAdmin,
        { name: `${CAPTION}produto`, priceCents: 1990, communityIds: [communityId] },
        HOSTS.demo,
      );
      expect(product.status, await product.clone().text()).toBe(201);
      const productId = ((await product.json()) as { id: string }).id;
      await adminSql`
        insert into public.store_entitlements (tenant_id, user_id, product_id, source, granted_by_user_id)
        select ${tenantIds.demo}::uuid, ${buyer.userId}::uuid, ${productId}::uuid, 'grant', m.user_id
          from public.memberships m
         where m.tenant_id = ${tenantIds.demo}::uuid and m.role = 'admin_tenant'
         order by m.joined_at
         limit 1`;

      const reels = async (token: string) =>
        (await walk('/v1/feed?media=video&limit=25', token, HOSTS.demo)).map((item) => item.id);
      const readerReels = await reels(readerToken);
      expect(readerReels).not.toContain(newestId);
      expect(readerReels).not.toContain(olderId);
      expect(await lanesOf(readerToken)).not.toContain(communityId);

      const buyerReels = await reels(buyerToken);
      expect(buyerReels).toContain(newestId);
      expect(buyerReels).toContain(olderId);
      expect(await lanesOf(buyerToken)).toContain(communityId);

      const adminReels = await reels(tokens.demoAdmin);
      expect(adminReels).toContain(newestId);
      expect(adminReels).toContain(olderId);
    } finally {
      await restoreStore();
    }
  });
});

describe('editing and deleting a Short (VID-25 write paths; D-999)', () => {
  it('17. a media key is refused with youtube_not_replaceable, a caption edit keeps the Short, clearing it is allowed', async () => {
    const post = await published(vid('edit1'), { caption: `${CAPTION}edit` });
    for (const body of [
      { imageAssetIds: [] },
      { videoAssetId: crypto.randomUUID() },
      { attachmentAssetIds: [] },
      { caption: 'novo', imageAssetIds: [crypto.randomUUID()] },
    ]) {
      const res = await call('PATCH', `/v1/feed/posts/${post.id}`, tokens.labAdmin, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      const error = await envelope(res);
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.details).toEqual({ media: 'youtube_not_replaceable' });
    }
    // Nothing moved: the post still shows the Short and the caption it had.
    const still = await call('GET', `/v1/feed/posts/${post.id}`, tokens.labAdmin);
    expect(((await still.json()) as FeedPost).caption).toBe(`${CAPTION}edit`);

    const edited = await call('PATCH', `/v1/feed/posts/${post.id}`, tokens.labAdmin, {
      caption: `${CAPTION}editada`,
    });
    expect(edited.status, await edited.clone().text()).toBe(200);
    const body = (await edited.json()) as FeedPost;
    expect(body.mediaKind).toBe('youtube');
    expect(body.youtube).toEqual({ videoId: vid('edit1') });
    expect(body.editedAt).not.toBeNull();

    const cleared = await call('PATCH', `/v1/feed/posts/${post.id}`, tokens.labAdmin, {
      caption: '',
    });
    expect(cleared.status, await cleared.clone().text()).toBe(200);
    const clearedBody = (await cleared.json()) as FeedPost;
    expect(clearedBody.caption).toBe('');
    expect(clearedBody.mediaKind).toBe('youtube');
    const [row] = await adminSql<{ media_kind: string }[]>`
      select media_kind from public.feed_posts where id = ${post.id}::uuid`;
    expect(row?.media_kind).toBe('youtube');
  });

  it('18. deleting a Short soft-deletes the post and the library row, frees the id, and a second delete is the bare 404', async () => {
    const post = await published(vid('del01'), { caption: `${CAPTION}apagar` });
    const del = await call('DELETE', `/v1/feed/posts/${post.id}`, tokens.labAdmin);
    expect(del.status, await del.clone().text()).toBe(200);
    const [state] = await adminSql<{ post_deleted: boolean; library_deleted: boolean }[]>`
      select p.deleted_at is not null as post_deleted, v.deleted_at is not null as library_deleted
        from public.feed_posts p
        join public.youtube_videos v on v.id = p.youtube_video_id
       where p.id = ${post.id}::uuid`;
    expect(state).toEqual({ post_deleted: true, library_deleted: true });

    const again = await call('DELETE', `/v1/feed/posts/${post.id}`, tokens.labAdmin);
    expect(again.status).toBe(404);
    expect(((await again.json()) as Envelope).error.details).toBeUndefined();

    // The id can be published again: a NEW library row and a NEW post.
    const reposted = await published(vid('del01'));
    expect(reposted.id).not.toBe(post.id);
    expect(await libraryRows(vid('del01'))).toBe(2);
    expect(await livePosts(vid('del01'))).toBe(1);
    const [live] = await adminSql<{ n: string }[]>`
      select count(*)::text as n from public.youtube_videos
       where tenant_id = ${tenantIds.lab}::uuid and video_id = ${vid('del01')} and deleted_at is null`;
    expect(live?.n).toBe('1');
  });

  it('19. a delete racing an edit never leaves the library row alive', async () => {
    const post = await published(vid('race2'), { caption: `${CAPTION}corrida` });
    const [edit, del] = await Promise.all([
      call('PATCH', `/v1/feed/posts/${post.id}`, tokens.labAdmin, { caption: `${CAPTION}outra` }),
      call('DELETE', `/v1/feed/posts/${post.id}`, tokens.labAdmin),
    ]);
    expect(del.status).toBe(200);
    expect([200, 404]).toContain(edit.status);
    const [state] = await adminSql<{ post_deleted: boolean; library_deleted: boolean }[]>`
      select p.deleted_at is not null as post_deleted, v.deleted_at is not null as library_deleted
        from public.feed_posts p
        join public.youtube_videos v on v.id = p.youtube_video_id
       where p.id = ${post.id}::uuid`;
    expect(state).toEqual({ post_deleted: true, library_deleted: true });
  });
});

describe('the owner dashboard counts a Short as a video (member-lists, D-999)', () => {
  it('20. the likes list of a member names a liked Short as kind video, with no cover', async () => {
    const prefix = `${IDENTITY_PREFIX}-dash`;
    try {
      const post = await publish(
        tokens.demoAdmin,
        { videoId: vid('dash1'), caption: `${CAPTION}painel` },
        HOSTS.demo,
      );
      expect(post.status, await post.clone().text()).toBe(201);
      const postId = ((await post.json()) as FeedPost).id;
      const liker = await insertMembershipAt({
        prefix,
        host: 'demo',
        daysAgo: 100,
        localTime: '10:00',
      });
      await insertLikeAt({ tenantId: tenantIds.demo, userId: liker.userId, postId, k: 1 });
      expect(await rebuildDashboard(tenantIds.demo)).toBe('built');
      const res = await call(
        'GET',
        `/v1/dashboard/owner/members/${liker.membershipId}/lists/likes`,
        tokens.demoAdmin,
        undefined,
        HOSTS.demo,
      );
      expect(res.status, await res.clone().text()).toBe(200);
      const body = ownerMemberListAnswerSchema.parse(await res.json());
      if (body.state !== 'ready' || body.list !== 'likes') throw new Error('expected a likes list');
      const row = body.rows.find((item) => item.post?.id === postId);
      expect(row?.post?.kind).toBe('video');
      expect(row?.post?.coverAssetId ?? null).toBeNull();
    } finally {
      await adminSql`
        delete from public.feed_likes
         where user_id in (select id from auth.users where email like ${`${prefix}-%`})`;
      await removeDashboardFixtures(prefix);
    }
  });
});

/** Every string and number found anywhere in a JSON value, so a uuid can be searched for in a whole answer. */
function scalars(value: unknown, out: unknown[] = []): unknown[] {
  if (Array.isArray(value)) for (const item of value) scalars(item, out);
  else if (value !== null && typeof value === 'object')
    for (const item of Object.values(value)) scalars(item, out);
  else out.push(value);
  return out;
}

/** Runs `fn` with `moduleKey` of the lab tenant switched OFF, then puts the previous row back. */
async function withLabModuleOff<T>(moduleKey: string, fn: () => Promise<T>): Promise<T> {
  const tenantId = tenantIds.lab;
  const [previous] = await adminSql<{ enabled: boolean }[]>`
    select enabled from public.tenant_modules
     where tenant_id = ${tenantId}::uuid and module_key = ${moduleKey}`;
  await adminSql`
    insert into public.tenant_modules (tenant_id, module_key, enabled)
    values (${tenantId}::uuid, ${moduleKey}, false)
    on conflict (tenant_id, module_key) do update set enabled = false, updated_at = now()`;
  moduleFlags.invalidate(tenantId);
  try {
    return await fn();
  } finally {
    if (previous) {
      await adminSql`
        update public.tenant_modules set enabled = ${previous.enabled}, updated_at = now()
         where tenant_id = ${tenantId}::uuid and module_key = ${moduleKey}`;
    } else {
      await adminSql`
        delete from public.tenant_modules
         where tenant_id = ${tenantId}::uuid and module_key = ${moduleKey}`;
    }
    moduleFlags.invalidate(tenantId);
  }
}

describe('a Short on every other read of a post (VID-25; D-989, D-999)', () => {
  it('21. the caption search, the pin, the author grid and the community feed all carry the Short, and none shows the library uuid', async () => {
    const term = `${CAPTION}procura zq${Date.now().toString(36)}`;
    const created = await call('POST', '/v1/communities', tokens.labAdmin, {
      name: `${CAPTION}todas`,
    });
    expect(created.status, await created.clone().text()).toBe(201);
    const communityId = ((await created.json()) as { id: string }).id;
    const short = await published(vid('all1'), { caption: term });
    const inCommunity = await published(vid('all2'), {
      caption: `${CAPTION}na comunidade`,
      communityId,
    });
    const [library] = await adminSql<{ id: string }[]>`
      select id::text as id from public.youtube_videos
       where tenant_id = ${tenantIds.lab}::uuid and video_id = ${vid('all1')}`;
    const libraryIds = (
      await adminSql<{ id: string }[]>`
        select id::text as id from public.youtube_videos
         where tenant_id = ${tenantIds.lab}::uuid and video_id like 'v06%'`
    ).map((row) => row.id);
    expect(library?.id).toBeTruthy();

    const answers: unknown[] = [short, inCommunity];

    // The search finds the Short by its caption, as every role that sees the feed.
    for (const token of [tokens.labMember, tokens.labAdmin]) {
      const res = await call('GET', `/v1/feed?q=${encodeURIComponent(term)}`, token);
      expect(res.status, await res.clone().text()).toBe(200);
      const page = (await res.json()) as FeedPage;
      answers.push(page);
      const hit = page.items.find((item) => item.id === short.id);
      expect(hit?.mediaKind).toBe('youtube');
      expect(hit?.youtube).toEqual({ videoId: vid('all1') });
    }

    // The by-id read.
    const byId = await call('GET', `/v1/feed/posts/${short.id}`, tokens.labMember);
    expect(byId.status).toBe(200);
    const byIdBody = (await byId.json()) as FeedPost;
    answers.push(byIdBody);
    expect(byIdBody.youtube).toEqual({ videoId: vid('all1') });

    // The author pins it: it heads page 1 of the author's own grid with pinned true and the youtube object.
    const pin = await call('PUT', `/v1/feed/posts/${short.id}/pin`, tokens.labAdmin);
    expect(pin.status, await pin.clone().text()).toBe(200);
    const grid = await call(
      'GET',
      `/v1/feed?authorId=${short.author.membershipId}&limit=24`,
      tokens.labAdmin,
    );
    expect(grid.status, await grid.clone().text()).toBe(200);
    const gridPage = (await grid.json()) as FeedPage;
    answers.push(gridPage);
    expect(gridPage.items[0]?.id).toBe(short.id);
    expect(gridPage.items[0]?.pinned).toBe(true);
    expect(gridPage.items[0]?.youtube).toEqual({ videoId: vid('all1') });
    expect(gridPage.items.find((item) => item.id === inCommunity.id)?.pinned).toBeUndefined();
    const unpin = await call('DELETE', `/v1/feed/posts/${short.id}/pin`, tokens.labAdmin);
    expect(unpin.status, await unpin.clone().text()).toBe(200);

    // The community's own feed.
    const community = await call('GET', `/v1/feed?communityId=${communityId}`, tokens.labMember);
    expect(community.status).toBe(200);
    const communityPage = (await community.json()) as FeedPage;
    answers.push(communityPage);
    expect(communityPage.items.map((item) => item.id)).toEqual([inCommunity.id]);
    expect(communityPage.items[0]?.youtube).toEqual({ videoId: vid('all2') });

    // Explorar lists the member posts of the people the caller follows: a Short is an organization post, never there.
    const restoreSocial = await withSocialEnabled('lab');
    try {
      const explorar = await call('GET', '/v1/feed?scope=explorar&limit=25', tokens.labAdmin);
      expect(explorar.status, await explorar.clone().text()).toBe(200);
      const explorarPage = (await explorar.json()) as FeedPage;
      answers.push(explorarPage);
      expect(explorarPage.items.some((item) => item.id === short.id)).toBe(false);
    } finally {
      await restoreSocial();
    }

    // No answer of any read carries the library row's uuid (the video id is the only public handle).
    const seen = new Set(answers.flatMap((answer) => scalars(answer)));
    for (const id of libraryIds) expect(seen.has(id), `library id ${id} leaked`).toBe(false);
  });

  it('22. a Short already published stays readable as a post while the videos module is off', async () => {
    const short = await published(vid('off1'), { caption: `${CAPTION}continua` });
    await withLabModuleOff('videos', async () => {
      const res = await call('GET', `/v1/feed/posts/${short.id}`, tokens.labMember);
      expect(res.status, await res.clone().text()).toBe(200);
      expect(((await res.json()) as FeedPost).youtube).toEqual({ videoId: vid('off1') });
      const list = await walk('/v1/feed?limit=25', tokens.labMember);
      expect(list.some((item) => item.id === short.id)).toBe(true);
    });
  });
});

describe('POST /v1/feed/posts/youtube: the guards (VID-14, VID-25; D-989)', () => {
  it('23. no token is 401, a member and a support user are 403 even with an invalid body', async () => {
    const before = await adminSql<{ n: string }[]>`
      select count(*)::text as n from public.feed_posts where media_kind = 'youtube'`;
    expect((await publish(null, { videoId: vid('g1') })).status).toBe(401);
    for (const token of [tokens.labMember, tokens.labSupport]) {
      const refused = await publish(token, { videoId: 'not-an-id', mediaKind: 'video' });
      expect(refused.status, await refused.clone().text()).toBe(403);
      const valid = await publish(token, { videoId: vid('g1') });
      expect(valid.status).toBe(403);
    }
    expect(youtube.state.calls.length).toBe(0);
    expect(await libraryRows(vid('g1'))).toBe(0);
    const [after] = await adminSql<{ n: string }[]>`
      select count(*)::text as n from public.feed_posts where media_kind = 'youtube'`;
    expect(after?.n).toBe(before[0]?.n);
  });

  it('24. the admin of a tenant with videos off gets 404 MODULE_DISABLED and nothing is written', async () => {
    await withLabModuleOff('videos', async () => {
      const res = await publish(tokens.labAdmin, { videoId: vid('g2') });
      expect(res.status).toBe(404);
      expect((await envelope(res)).code).toBe('MODULE_DISABLED');
    });
    expect(youtube.state.calls.length).toBe(0);
    expect(await libraryRows(vid('g2'))).toBe(0);
    expect((await publish(tokens.labAdmin, { videoId: vid('g2') })).status).toBe(201);
  });

  it('25. with the feed module off the route is 404 MODULE_DISABLED too', async () => {
    await withLabModuleOff('feed', async () => {
      const res = await publish(tokens.labAdmin, { videoId: vid('g3') });
      expect(res.status).toBe(404);
      expect((await envelope(res)).code).toBe('MODULE_DISABLED');
    });
    expect(await libraryRows(vid('g3'))).toBe(0);
  });

  it('26. the demo admin on the lab host is TENANT_HOST_MISMATCH, beside the lab admin 201', async () => {
    const mismatch = await publish(tokens.demoAdmin, { videoId: vid('g4') }, HOSTS.lab);
    expect(mismatch.status).toBe(403);
    expect((await envelope(mismatch)).code).toBe('TENANT_HOST_MISMATCH');
    expect(await libraryRows(vid('g4'))).toBe(0);
    expect(await libraryRows(vid('g4'), 'demo')).toBe(0);
    const control = await publish(tokens.labAdmin, { videoId: vid('g4') });
    expect(control.status, await control.clone().text()).toBe(201);
  });
});
