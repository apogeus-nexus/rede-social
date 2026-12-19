import { youtubeReadKey, youtubeReadLimiter } from '@rede-social/core/server/youtube/limits';
import type { FeedPage, FeedPost } from '@rede-social/module-feed/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  adminSql,
  api,
  HOSTS,
  SEED_PASSWORD,
  signInAs,
  withCommunitiesEnabled,
  withModuleEnabled,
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
  await adminSql`delete from public.communities where name like ${`${CAPTION}%`}`;
  await adminSql`delete from public.media_assets where filename = 'shorts-reel.mp4'`;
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
