import { youtubeReadLimiter } from '@rede-social/core/server/youtube/limits';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { adminSql, HOSTS, SEED_PASSWORD, signInAs } from './setup';
import {
  envelopeOf,
  insertLibraryVideo,
  setVideosModule,
  tenantIdOf,
  videoRow,
  videosCall,
} from './videos-fixtures';
import { installYoutubeFetch } from './youtube-fetch';

/**
 * Phase 12.12 plan 05 (VID-11, VID-20, VID-21, VID-37; D-995..D-998, D-1000, D-1001; T-12.12-25, T-12.12-29,
 * T-12.12-30) against the live local stack and the real seed: what a member reads of the Vídeos section (the list,
 * one video, the home facts) and the member's availability re-check.
 *
 * The real YouTube is NEVER called: `installYoutubeFetch()` answers oEmbed for `www.youtube.com` only. Every library
 * row this file adds carries a video id that starts with `m05`; the sweep removes them before and after. The
 * seeded lab tenant holds no library video of its own, which makes it the "empty tenant"; the precondition is
 * asserted, not assumed. Test ORDER is load-bearing (`fileParallelism: false`, declaration order).
 */

const DEMO_ADMIN = 'admin@rede-demo.local';
const DEMO_MEMBER = 'member@rede-demo.local';
const DEMO_SUPPORT = 'support@rede-demo.local';
const LAB_MEMBER = 'member@rede-lab.local';

/** An 11-character YouTube id of this file: `m05` plus eight characters. */
const vid = (tag: string) => `m05${tag.padEnd(8, '0').slice(0, 8)}`;

const tokens = { admin: '', member: '', support: '', labMember: '' };
const tenantIds = { demo: '', lab: '' };
const restores: Array<() => Promise<void>> = [];
let youtube: ReturnType<typeof installYoutubeFetch>;

const demo = (method: string, path: string, token: string | null, body?: unknown) =>
  videosCall(method, path, token, body, HOSTS.demo);
const lab = (method: string, path: string, token: string | null, body?: unknown) =>
  videosCall(method, path, token, body, HOSTS.lab);

type Item = {
  id: string;
  videoId: string;
  title: string;
  description?: string;
  unavailable?: true;
};
type Page = { items: Item[]; nextCursor: string | null };

const list = async (token: string, query = '') => {
  const res = await demo('GET', `/v1/videos${query}`, token);
  expect(res.status, await res.clone().text()).toBe(200);
  return (await res.json()) as Page;
};
const oembedCalls = () =>
  youtube.state.calls.filter((c) => c.url.startsWith('https://www.youtube.com/oembed?')).length;

async function sweep(): Promise<void> {
  await adminSql`
    delete from public.youtube_video_links
     where video_uuid in (select id from public.youtube_videos where video_id like 'm05%')`;
  await adminSql`delete from public.youtube_videos where video_id like 'm05%'`;
}

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  [tokens.admin, tokens.member, tokens.support, tokens.labMember] = await Promise.all([
    signInAs(DEMO_ADMIN, SEED_PASSWORD),
    signInAs(DEMO_MEMBER, SEED_PASSWORD),
    signInAs(DEMO_SUPPORT, SEED_PASSWORD),
    signInAs(LAB_MEMBER, SEED_PASSWORD),
  ]);
  tenantIds.demo = await tenantIdOf('rede-demo');
  tenantIds.lab = await tenantIdOf('rede-lab');
  youtube = installYoutubeFetch();
  await sweep();
  restores.push(await setVideosModule(tenantIds.demo, true));
  restores.push(await setVideosModule(tenantIds.lab, true));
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

describe('12.12-05 tracer: a member lists and opens what the admin imported', () => {
  let sectionId = '';
  let sectionVideo = '';

  it('the admin imports into the Section and the member lists and opens it, seeing only the member fields', async () => {
    sectionVideo = vid('Section1');
    const imported = await demo('POST', '/v1/videos/manage', tokens.admin, {
      videoId: sectionVideo,
      title: 'Aula de abertura',
      description: 'A descrição completa do vídeo',
      destinations: { section: true, lessons: [], lives: [], events: [] },
    });
    expect(imported.status, await imported.clone().text()).toBe(201);
    sectionId = ((await imported.json()) as { id: string }).id;

    const page = await list(tokens.member, '?limit=50');
    const mine = page.items.find((item) => item.id === sectionId);
    expect(mine).toEqual({
      id: sectionId,
      videoId: sectionVideo,
      title: 'Aula de abertura',
      description: 'A descrição completa do vídeo',
    });

    const one = await demo('GET', `/v1/videos/${sectionId}`, tokens.member);
    expect(one.status).toBe(200);
    const raw = await one.text();
    expect(JSON.parse(raw)).toEqual(mine);
    // Nothing of the admin side leaks: no author, no Section flag, no link, no stamp.
    const [author] = await adminSql<{ id: string }[]>`
      select created_by_user_id::text as id from public.youtube_videos where id = ${sectionId}::uuid`;
    expect(raw).not.toContain(author?.id ?? 'x');
    for (const word of [
      'inSection',
      'in_section',
      'featured',
      'links',
      'availability',
      'createdBy',
    ]) {
      expect(raw).not.toContain(word);
    }
  });

  it('a destination-only long video, a Short, a removed row and another tenant’s row are absent from the list and the bare 404 by id, each beside the Section row that is present', async () => {
    const destinationOnly = await insertLibraryVideo(tenantIds.demo, vid('DestOnly'), {
      title: 'Só destino',
      createdAt: '2099-02-01T00:00:00Z',
    });
    const short = await insertLibraryVideo(tenantIds.demo, vid('ShortRow'), {
      kind: 'short',
      createdAt: '2099-02-02T00:00:00Z',
    });
    const removed = await insertLibraryVideo(tenantIds.demo, vid('Removed1'), {
      inSection: true,
      deleted: true,
      createdAt: '2099-02-03T00:00:00Z',
    });
    const foreign = await insertLibraryVideo(tenantIds.lab, vid('LabRow01'), {
      inSection: true,
      createdAt: '2099-02-04T00:00:00Z',
    });
    const present = await insertLibraryVideo(tenantIds.demo, vid('Present1'), {
      inSection: true,
      title: 'Presente',
      createdAt: '2099-02-05T00:00:00Z',
    });

    for (const token of [tokens.member, tokens.support, tokens.admin]) {
      const ids = (await list(token, '?limit=50')).items.map((item) => item.id);
      expect(ids).toContain(present);
      for (const hidden of [destinationOnly, short, removed, foreign]) {
        expect(ids).not.toContain(hidden);
      }
      expect((await demo('GET', `/v1/videos/${present}`, token)).status).toBe(200);
      for (const hidden of [destinationOnly, short, removed, foreign, crypto.randomUUID()]) {
        const res = await demo('GET', `/v1/videos/${hidden}`, token);
        expect(res.status).toBe(404);
        expect(Object.hasOwn(await envelopeOf(res), 'details')).toBe(false);
      }
    }
  });

  it('an unavailable video answers `unavailable: true`; an available one has no such key; an empty description has no key', async () => {
    const gone = await insertLibraryVideo(tenantIds.demo, vid('Gone0001'), {
      inSection: true,
      unavailable: true,
      title: 'Indisponível',
      createdAt: '2099-02-06T00:00:00Z',
    });
    const page = await list(tokens.member, '?limit=50');
    const flagged = page.items.find((item) => item.id === gone);
    expect(flagged).toEqual({
      id: gone,
      videoId: vid('Gone0001'),
      title: 'Indisponível',
      unavailable: true,
    });
    const available = page.items.find((item) => item.videoId === vid('Present1'));
    expect(available).not.toHaveProperty('unavailable');
    expect(available).not.toHaveProperty('description');
  });

  it('an empty Section lists `items: []` with no cursor', async () => {
    // The row this file put in the lab tenant to prove isolation is taken away first.
    await adminSql`
      delete from public.youtube_videos where tenant_id = ${tenantIds.lab}::uuid and video_id like 'm05%'`;
    const [count] = await adminSql<{ n: string }[]>`
      select count(*)::text as n from public.youtube_videos
       where tenant_id = ${tenantIds.lab}::uuid and in_section and deleted_at is null`;
    expect(count?.n, 'precondition: the seeded lab tenant has no Section video').toBe('0');
    const res = await lab('GET', '/v1/videos', tokens.labMember);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], nextCursor: null });
  });

  it('keyset paging: three rows with the same timestamp and a limit of 2 have no repeat and no gap', async () => {
    const at = '2099-05-01T10:00:00.123456Z';
    const ids = [
      await insertLibraryVideo(tenantIds.demo, vid('Page0001'), { inSection: true, createdAt: at }),
      await insertLibraryVideo(tenantIds.demo, vid('Page0002'), { inSection: true, createdAt: at }),
      await insertLibraryVideo(tenantIds.demo, vid('Page0003'), { inSection: true, createdAt: at }),
    ];
    const expected = [...ids].sort().reverse();
    const first = await list(tokens.member, '?limit=2');
    expect(first.items.map((item) => item.id)).toEqual(expected.slice(0, 2));
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = await list(
      tokens.member,
      `?limit=2&cursor=${encodeURIComponent(first.nextCursor ?? '')}`,
    );
    expect(second.items[0]?.id).toBe(expected[2]);
    const seen = [...first.items, ...second.items].map((item) => item.id);
    expect(new Set(seen).size).toBe(seen.length);
    // A tampered cursor is page 1, a limit past the cap is clamped, an unknown key is refused.
    expect((await demo('GET', '/v1/videos?cursor=not-a-cursor', tokens.member)).status).toBe(200);
    expect((await list(tokens.member, '?limit=9999')).items.length).toBeLessThanOrEqual(50);
    expect((await demo('GET', '/v1/videos?x=1', tokens.member)).status).toBe(400);
  });

  it('the ids of the routes cannot be taken for words: a member is 403 on /manage, a non-uuid id is 400, no token is 401', async () => {
    expect((await demo('GET', '/v1/videos/manage', tokens.member)).status).toBe(403);
    expect((await demo('GET', '/v1/videos/not-a-uuid', tokens.member)).status).toBe(400);
    expect((await demo('GET', '/v1/videos', null)).status).toBe(401);
    expect((await demo('GET', `/v1/videos/${sectionId}`, null)).status).toBe(401);
    expect((await demo('GET', '/v1/videos/home', null)).status).toBe(401);
    expect(
      (await demo('POST', '/v1/videos/recheck', null, { videoId: vid('Section1') })).status,
    ).toBe(401);
  });
});

describe('12.12-05 task 3: home, the member re-check and the module off', () => {
  /** Section rows the file adds to the lab tenant, removed after each case so `{}` stays the empty answer. */
  const clearLab = () =>
    adminSql`delete from public.youtube_videos where tenant_id = ${tenantIds.lab}::uuid and video_id like 'm05%'`;

  it('an empty tenant answers `{}`; one Section row adds `hasVisible: true` and deleting it takes the key away', async () => {
    await clearLab();
    const empty = await lab('GET', '/v1/videos/home', tokens.labMember);
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({});

    const row = await insertLibraryVideo(tenantIds.lab, vid('Home0001'), { inSection: true });
    expect(await (await lab('GET', '/v1/videos/home', tokens.labMember)).json()).toEqual({
      hasVisible: true,
    });
    await adminSql`update public.youtube_videos set deleted_at = now() where id = ${row}::uuid`;
    expect(await (await lab('GET', '/v1/videos/home', tokens.labMember)).json()).toEqual({});
    await clearLab();
  });

  it('featured appears for a featured Section row, with `unavailable: true` when flagged, and is absent for a deleted or demoted row', async () => {
    await clearLab();
    const hero = await insertLibraryVideo(tenantIds.lab, vid('Home0002'), {
      inSection: true,
      featured: true,
      title: 'Destaque',
      description: 'Descrição do destaque',
    });
    const home = async () =>
      (await (await lab('GET', '/v1/videos/home', tokens.labMember)).json()) as Record<
        string,
        unknown
      >;
    expect(await home()).toEqual({
      hasVisible: true,
      featured: {
        id: hero,
        videoId: vid('Home0002'),
        title: 'Destaque',
        description: 'Descrição do destaque',
      },
    });
    await adminSql`update public.youtube_videos set unavailable_at = now() where id = ${hero}::uuid`;
    expect((await home()).featured).toMatchObject({ id: hero, unavailable: true });
    // A featured row that is soft-deleted (featured left on by hand) is not the featured answer.
    await adminSql`update public.youtube_videos set deleted_at = now() where id = ${hero}::uuid`;
    expect(await home()).toEqual({});
    await clearLab();
    // A row taken out of the Section is not featured either.
    const demoted = await insertLibraryVideo(tenantIds.lab, vid('Home0003'), {
      inSection: true,
      featured: true,
    });
    await adminSql`update public.youtube_videos set in_section = false, featured = false where id = ${demoted}::uuid`;
    expect(await home()).toEqual({});
    // Another tenant's featured row never answers here.
    await insertLibraryVideo(tenantIds.demo, vid('Home0005'), { inSection: true, featured: true });
    expect(await home()).toEqual({});
    await clearLab();
  });

  it('the answer does not depend on how many Section rows exist: thirty rows, the same two keys', async () => {
    await clearLab();
    const hero = await insertLibraryVideo(tenantIds.lab, vid('Home0004'), {
      inSection: true,
      featured: true,
      title: 'Destaque',
    });
    const before = await (await lab('GET', '/v1/videos/home', tokens.labMember)).json();
    await adminSql`
      insert into public.youtube_videos
        (tenant_id, video_id, kind, title, in_section, created_by_user_id)
      select ${tenantIds.lab}::uuid, 'm05Many' || lpad(g::text, 4, '0'), 'long', 'Muitos ' || g, true, m.user_id
        from generate_series(1, 30) g
        cross join lateral (
          select user_id from public.memberships
           where tenant_id = ${tenantIds.lab}::uuid and role = 'admin_tenant'
           order by joined_at limit 1) m`;
    const after = (await (await lab('GET', '/v1/videos/home', tokens.labMember)).json()) as Record<
      string,
      unknown
    >;
    expect(Object.keys(after).sort()).toEqual(['featured', 'hasVisible']);
    expect(after).toEqual(before);
    expect((after.featured as { id: string }).id).toBe(hero);
    await clearLab();
  });

  it('the recheck: 404 sets the flag, a second call inside the cooldown makes no request, 301 seconds later it reads again and 200 clears the flag', async () => {
    const id = vid('Chk00001');
    const uuid = await insertLibraryVideo(tenantIds.demo, id, { inSection: true });
    const recheck = (videoId: string, token = tokens.member) =>
      demo('POST', '/v1/videos/recheck', token, { videoId });

    youtube.state.oembed.set(id, 404);
    const first = await recheck(id);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ status: 'still_unavailable' });
    expect((await videoRow(uuid))?.unavailable_at).not.toBeNull();
    expect(oembedCalls()).toBe(1);

    // The cooldown: the second call answers `unchanged` and makes NO second oEmbed request.
    youtube.state.oembed.set(id, 200);
    const second = await recheck(id);
    expect(await second.json()).toEqual({ status: 'unchanged' });
    expect(oembedCalls()).toBe(1);
    expect((await videoRow(uuid))?.unavailable_at).not.toBeNull();

    // 301 seconds later the claim is free again and the server's own read clears the flag.
    await adminSql`
      update public.youtube_videos
         set availability_checked_at = now() - interval '301 seconds' where id = ${uuid}::uuid`;
    const third = await recheck(id);
    expect(await third.json()).toEqual({ status: 'ok' });
    expect(oembedCalls()).toBe(2);
    expect((await videoRow(uuid))?.unavailable_at).toBeNull();

    // A 503 changes nothing and says so.
    await adminSql`
      update public.youtube_videos
         set availability_checked_at = now() - interval '301 seconds', unavailable_at = now()
       where id = ${uuid}::uuid`;
    youtube.state.oembed.set(id, 503);
    expect(await (await recheck(id)).json()).toEqual({ status: 'could_not_read' });
    expect((await videoRow(uuid))?.unavailable_at).not.toBeNull();
  });

  it('the recheck takes only an id: an unimported id is `unchanged` with no request, a verdict or an extra key is 400', async () => {
    const before = oembedCalls();
    const unknown = await demo('POST', '/v1/videos/recheck', tokens.member, {
      videoId: vid('Nobody01'),
    });
    expect(await unknown.json()).toEqual({ status: 'unchanged' });
    expect(oembedCalls()).toBe(before);

    const known = vid('Chk00001');
    for (const body of [
      { videoId: known, unavailable: true },
      { videoId: known, status: 'ok' },
      { videoId: 'curto' },
      { videoId: `${known}x` },
      {},
    ]) {
      const res = await demo('POST', '/v1/videos/recheck', tokens.member, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(oembedCalls()).toBe(before);
  });

  it('thirty reads drain the tenant budget: the thirty-first recheck answers `unchanged`, makes no request and stamps nothing', async () => {
    const id = vid('Chk00002');
    const uuid = await insertLibraryVideo(tenantIds.demo, id, { inSection: true });
    youtubeReadLimiter.reset();
    for (let n = 0; n < 30; n += 1) {
      const res = await demo('POST', '/v1/videos/recheck', tokens.member, {
        videoId: vid(`Drain${String(n).padStart(3, '0')}`),
      });
      expect(res.status).toBe(200);
    }
    const before = oembedCalls();
    const drained = await demo('POST', '/v1/videos/recheck', tokens.member, { videoId: id });
    expect(await drained.json()).toEqual({ status: 'unchanged' });
    expect(oembedCalls()).toBe(before);
    expect((await videoRow(uuid))?.availability_checked_at).toBeNull();
  });

  it('with the module off every route is 404 MODULE_DISABLED for a member and 401 without a token', async () => {
    const restore = await setVideosModule(tenantIds.demo, false);
    try {
      const probes: Array<[string, string, unknown?]> = [
        ['GET', '/v1/videos'],
        ['GET', `/v1/videos/${crypto.randomUUID()}`],
        ['GET', '/v1/videos/home'],
        ['POST', '/v1/videos/recheck', { videoId: vid('Chk00001') }],
      ];
      for (const [method, path, body] of probes) {
        const res = await demo(method, path, tokens.member, body);
        expect(res.status, `${method} ${path}`).toBe(404);
        expect((await envelopeOf(res)).code, `${method} ${path}`).toBe('MODULE_DISABLED');
        expect((await demo(method, path, null, body)).status, `${method} ${path}: no token`).toBe(
          401,
        );
      }
    } finally {
      await restore();
    }
    // The module back on, the list answers again.
    expect((await demo('GET', '/v1/videos', tokens.member)).status).toBe(200);
  });
});
