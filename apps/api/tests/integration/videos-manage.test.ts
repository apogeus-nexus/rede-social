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
