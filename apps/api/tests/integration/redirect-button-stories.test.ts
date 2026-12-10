import { randomUUID } from 'node:crypto';
import { sqlClient } from '@rede-social/core/db';
import { storyPublishLimiter } from '@rede-social/core/server/safety/limits';
import type { StoryPage, StorySummary } from '@rede-social/module-stories/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  adminSql,
  api,
  HOSTS,
  SEED_PASSWORD,
  signInAs,
  withCommunitiesEnabled,
  withSocialEnabled,
  withStoriesEnabled,
} from './setup';

/**
 * 12.10-04 (REDIR-15, REDIR-16, REDIR-21, REDIR-22, REDIR-23, REDIR-25, REDIR-27, REDIR-31, REDIR-32; D-966, D-967,
 * D-974, D-978, D-979, D-982) against the live local stack and the real seed: the STORY half of the redirect button,
 * through the existing story routes `POST /v1/stories`, `GET /v1/stories`, `GET /v1/stories/:id`,
 * `GET /v1/stories/mine` and the highlight reads. (Plan 03 proved the post half in `redirect-button.test.ts`.)
 *
 * Fixtures: rede-lab has `social` ON in the seed and `stories` and `communities` OFF; the suite turns the two it
 * needs on and puts them back. Every story this file writes carries `PREFIX` (or sits on an asset this file made),
 * so the sweep is exact. Test ORDER inside a describe is load-bearing (declaration order).
 */

type Envelope = { error: { code: string; message?: string; details?: Record<string, unknown> } };

const PREFIX = 'Teste 12.10-04 ';
/** A highlight title is at most 15 code points and trimmed, so its sweep prefix is its own. */
const HL_PREFIX = 'T1204 ';
const tokens = { labAdmin: '', labMember: '', helena: '' };
const userIds = { labAdmin: '', helena: '' };
let labTenantId = '';
let restoreSocial: () => Promise<void> = async () => {};
let restoreStories: () => Promise<void> = async () => {};
let restoreCommunities: () => Promise<void> = async () => {};
const createdAssets: string[] = [];
const createdStories: string[] = [];

const call = (method: string, path: string, token: string, body?: unknown) =>
  api.request(path, {
    method,
    headers: {
      'x-tenant-host': HOSTS.lab,
      authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const envelope = async (res: Response) => (await res.json()) as Envelope;

async function userOf(email: string): Promise<string> {
  const [row] = await adminSql<{ user_id: string }[]>`
    select m.user_id from public.memberships m
      join public.users u on u.id = m.user_id
     where u.email = ${email}`;
  if (!row) throw new Error(`${email} is not seeded`);
  return row.user_id;
}

/** A `purpose: 'story'` asset of rede-lab owned by `ownerId`, ready. */
async function makeAsset(ownerId: string): Promise<string> {
  const id = randomUUID();
  createdAssets.push(id);
  await adminSql`
    insert into public.media_assets
      (id, tenant_id, owner_user_id, kind, purpose, status, provider, mime, bytes, variant_widths)
    values (${id}::uuid, ${labTenantId}::uuid, ${ownerId}::uuid, 'image', 'story', 'ready', 'supabase',
            'image/webp', 1024, '{640,1080}'::int[])`;
  return id;
}

/** `POST /v1/stories` as `token`, on a fresh asset of `owner`. The caption always carries `PREFIX` and `tag`. */
async function publishAs(
  token: string,
  owner: string,
  tag: string,
  extra: Record<string, unknown> = {},
): Promise<Response> {
  const mediaAssetId = await makeAsset(owner);
  return call('POST', '/v1/stories', token, {
    mediaAssetId,
    mediaKind: 'image',
    caption: `${PREFIX}${tag}`,
    ...extra,
  });
}

/** Publishes as the admin, tracks the story for the sweep and returns the parsed answer. */
async function makeStory(tag: string, extra: Record<string, unknown> = {}): Promise<StorySummary> {
  const res = await publishAs(tokens.labAdmin, userIds.labAdmin, tag, extra);
  const text = await res.text();
  expect(res.status, text).toBe(201);
  const story = JSON.parse(text) as StorySummary;
  createdStories.push(story.id);
  return story;
}

async function storyCount(): Promise<number> {
  const [row] = await adminSql<{ n: string }[]>`
    select count(*)::text as n from public.stories
     where tenant_id = ${labTenantId}::uuid and caption like ${`${PREFIX}%`}`;
  return Number(row?.n ?? 0);
}

async function sweep(): Promise<void> {
  await adminSql`
    delete from public.story_highlights
     where tenant_id = ${labTenantId}::uuid and title like ${`${HL_PREFIX}%`}`;
  await adminSql`delete from public.stories where caption like ${`${PREFIX}%`}`;
  if (createdAssets.length > 0) {
    await adminSql`delete from public.stories where media_asset_id = any(${createdAssets}::uuid[])`;
    await adminSql`delete from public.media_assets where id = any(${createdAssets}::uuid[])`;
  }
}

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  restoreSocial = await withSocialEnabled('lab');
  restoreStories = await withStoriesEnabled('lab');
  restoreCommunities = await withCommunitiesEnabled('lab');
  tokens.labAdmin = await signInAs('admin@rede-lab.local', SEED_PASSWORD);
  tokens.labMember = await signInAs('member@rede-lab.local', SEED_PASSWORD);
  tokens.helena = await signInAs('helena.kuster@rede-lab.local', SEED_PASSWORD);
  userIds.labAdmin = await userOf('admin@rede-lab.local');
  userIds.helena = await userOf('helena.kuster@rede-lab.local');
  const [lab] = await adminSql<
    { id: string }[]
  >`select id from public.tenants where slug = 'rede-lab'`;
  labTenantId = lab?.id ?? '';
  await sweep();
});

beforeEach(() => {
  storyPublishLimiter.reset();
});

afterAll(async () => {
  await sweep();
  await restoreCommunities();
  await restoreStories();
  await restoreSocial();
  await adminSql.end();
  await sqlClient.end();
});

describe('12.10-04 tracer', () => {
  it('1. REDIR-21: the admin publishes a story with a button; the answer, the strip and the story page carry it', async () => {
    const story = await makeStory('tracer', {
      redirect: { label: 'Saiba mais', url: 'https://example.com/oferta' },
    });
    expect(story.redirect).toEqual({ label: 'Saiba mais', href: 'https://example.com/oferta' });
    expect(Object.keys(story.redirect ?? {}).sort()).toEqual(['href', 'label']);

    const strip = await call('GET', '/v1/stories', tokens.labMember);
    expect(strip.status).toBe(200);
    const page = (await strip.json()) as StoryPage;
    const onStrip = page.items.find((item) => item.id === story.id);
    expect(onStrip?.redirect).toEqual({ label: 'Saiba mais', href: 'https://example.com/oferta' });

    const detail = await call('GET', `/v1/stories/${story.id}`, tokens.labMember);
    expect(detail.status).toBe(200);
    expect(((await detail.json()) as StorySummary).redirect).toEqual({
      label: 'Saiba mais',
      href: 'https://example.com/oferta',
    });
  });
});

const BUTTON = { label: 'Saiba mais', url: 'https://example.com/oferta' };

type Stored = {
  redirect_label: string | null;
  redirect_url: string | null;
  deleted_at: string | null;
};

/** The story's stored button columns, read as the table owner. */
async function stored(id: string): Promise<Stored> {
  const [row] = await adminSql<Stored[]>`
    select redirect_label, redirect_url, deleted_at::text as deleted_at
      from public.stories where id = ${id}::uuid`;
  if (!row) throw new Error(`story ${id} is gone`);
  return row;
}

/** One refusal beside its positive control: the defect is a 400 with the word and writes nothing, the control publishes. */
async function refusedThenPublished(
  defect: Record<string, unknown>,
  control: Record<string, unknown>,
  word: string,
  tag: string,
  secrets: string[] = [],
): Promise<void> {
  const before = await storyCount();
  const refused = await publishAs(tokens.labAdmin, userIds.labAdmin, tag, { redirect: defect });
  const text = await refused.text();
  expect(refused.status, `${tag}: ${text}`).toBe(400);
  const body = JSON.parse(text) as Envelope;
  expect(body.error.code, tag).toBe('VALIDATION_FAILED');
  expect(body.error.details?.redirect, tag).toBe(word);
  for (const secret of secrets)
    expect(text, `${tag}: the body never echoes the input`).not.toContain(secret);
  expect(await storyCount(), `${tag}: nothing written`).toBe(before);
  const ok = await publishAs(tokens.labAdmin, userIds.labAdmin, `${tag} ok`, { redirect: control });
  const okText = await ok.text();
  expect(ok.status, `${tag}: positive control ${okText}`).toBe(201);
  createdStories.push((JSON.parse(okText) as StorySummary).id);
}

describe('12.10-04 invalid shapes (REDIR-22)', () => {
  it('2. each defective button is 400 details.redirect with the kernel word, beside the same body with the defect removed', async () => {
    const cases: [string, Record<string, unknown>, string][] = [
      ['label only', { label: 'Saiba mais' }, 'incomplete'],
      ['address only', { url: 'https://example.com/oferta' }, 'incomplete'],
      ['empty label', { label: '', url: 'https://example.com/oferta' }, 'label_required'],
      ['empty address', { label: 'Saiba mais', url: '' }, 'link_required'],
      [
        'label of 25',
        { label: 'a'.repeat(25), url: 'https://example.com/oferta' },
        'label_too_long',
      ],
      ['http scheme', { label: 'Saiba mais', url: 'http://x' }, 'link_invalid'],
      ['script scheme', { label: 'Saiba mais', url: 'javascript:alert(1)' }, 'link_invalid'],
      ['userinfo', { label: 'Saiba mais', url: 'https://user:pass@example.com/' }, 'link_invalid'],
      ['space', { label: 'Saiba mais', url: 'https://example.com/a b' }, 'link_invalid'],
      [
        'address of 2049',
        {
          label: 'Saiba mais',
          url: `https://example.com/${'a'.repeat(2049 - 'https://example.com/'.length)}`,
        },
        'link_invalid',
      ],
    ];
    for (const [tag, defect, word] of cases) {
      await refusedThenPublished(defect, BUTTON, word, tag, [
        'example.com',
        'Saiba mais',
        'user:pass',
        'a'.repeat(25),
      ]);
    }
  });

  it('3. the bounds are accepted: a label of 24 code points (emoji included) and an address of 2048 units', async () => {
    const long = `https://example.com/${'a'.repeat(2048 - 'https://example.com/'.length)}`;
    const a = await makeStory('bound a', { redirect: { label: 'a'.repeat(24), url: long } });
    expect(a.redirect?.href).toBe(long);
    const b = await makeStory('bound b', { redirect: { label: '😀'.repeat(24), url: BUTTON.url } });
    expect(b.redirect?.label).toBe('😀'.repeat(24));
    await refusedThenPublished(
      { label: '😀'.repeat(25), url: BUTTON.url },
      { label: '😀'.repeat(24), url: BUTTON.url },
      'label_too_long',
      'emoji 25',
    );
  });

  it('4. an accented label round-trips and a decomposed one is stored composed', async () => {
    const decomposed = 'Cafe\u0301 e promoc\u0327a\u0303o';
    const composed = decomposed.normalize('NFC');
    const story = await makeStory('nfc', { redirect: { label: decomposed, url: BUTTON.url } });
    expect(story.redirect?.label).toBe(composed);
    expect((await stored(story.id)).redirect_label).toBe(composed);
  });

  it('5. an explicit null publishes a story with no button, and the key is omitted on the answer', async () => {
    const story = await makeStory('null button', { redirect: null });
    expect('redirect' in story).toBe(false);
    expect(await stored(story.id)).toMatchObject({ redirect_label: null, redirect_url: null });
  });

  it('6. a surprise key under redirect (a kind, a page key, an href) is a 400 and nothing is stored', async () => {
    const before = await storyCount();
    for (const extra of [
      { kind: 'link' },
      { destinationKind: 'link' },
      { pageKey: 'loja' },
      { href: BUTTON.url },
    ]) {
      const res = await publishAs(tokens.labAdmin, userIds.labAdmin, 'surprise', {
        redirect: { ...BUTTON, ...extra },
      });
      expect(res.status, JSON.stringify(extra)).toBe(400);
      expect((await envelope(res)).error.code).toBe('VALIDATION_FAILED');
    }
    expect(await storyCount()).toBe(before);
  });
});

describe('12.10-04 the member lane (REDIR-23)', () => {
  it('7. a member publish naming a button, or an explicit null, is 400 member_no_redirect and writes nothing, beside the plain publish', async () => {
    const before = await storyCount();
    for (const redirect of [BUTTON, null]) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await publishAs(tokens.helena, userIds.helena, 'member refused', { redirect });
        const text = await res.text();
        expect(res.status, text).toBe(400);
        const body = JSON.parse(text) as Envelope;
        expect(body.error.code).toBe('VALIDATION_FAILED');
        expect(body.error.details?.story).toBe('member_no_redirect');
        expect(text).not.toContain('Saiba mais');
        expect(text).not.toContain('example.com');
      }
    }
    expect(await storyCount()).toBe(before);
    const control = await publishAs(tokens.helena, userIds.helena, 'member plain');
    const controlText = await control.text();
    expect(control.status, controlText).toBe(201);
    const story = JSON.parse(controlText) as StorySummary;
    createdStories.push(story.id);
    expect('redirect' in story).toBe(false);
    expect(await storyCount()).toBe(before + 1);
  });
});

describe('12.10-04 the surfaces (REDIR-21, REDIR-27, REDIR-15)', () => {
  const made: { withButton?: StorySummary; plain?: StorySummary; later?: StorySummary } = {};
  let highlightId = '';

  it('8. the strip keeps its order and its cursor with and without a button, and two adjacent stories never bleed', async () => {
    made.plain = await makeStory('surface plain');
    made.withButton = await makeStory('surface button', { redirect: BUTTON });
    const ours = [made.withButton.id, made.plain.id];
    const [expected] = await adminSql<{ ids: string[] }[]>`
      select array_agg(id::text order by published_at desc, id desc) as ids
        from public.stories where id = any(${ours}::uuid[])`;
    const seen: StorySummary[] = [];
    let cursor: string | null = null;
    for (let guard = 0; guard < 40; guard++) {
      const query: string = cursor ? `?limit=1&cursor=${encodeURIComponent(cursor)}` : '?limit=1';
      const res = await call('GET', `/v1/stories${query}`, tokens.labMember);
      expect(res.status).toBe(200);
      const page = (await res.json()) as StoryPage;
      seen.push(...page.items);
      cursor = page.nextCursor;
      if (cursor === null) break;
    }
    expect(cursor).toBeNull();
    const mine = seen.filter((item) => ours.includes(item.id));
    expect(mine.map((item) => item.id)).toEqual(expected?.ids);
    const button = mine.find((item) => item.id === made.withButton?.id);
    const plain = mine.find((item) => item.id === made.plain?.id);
    expect(button?.redirect).toEqual({ label: BUTTON.label, href: BUTTON.url });
    expect(plain && 'redirect' in plain).toBe(false);
  });

  it('9. the story page and the admin history carry the same button, and a member history carries none', async () => {
    const detail = await call('GET', `/v1/stories/${made.withButton?.id}`, tokens.labMember);
    expect(((await detail.json()) as StorySummary).redirect).toEqual({
      label: BUTTON.label,
      href: BUTTON.url,
    });
    const plainDetail = await call('GET', `/v1/stories/${made.plain?.id}`, tokens.labMember);
    expect('redirect' in ((await plainDetail.json()) as StorySummary)).toBe(false);

    const history = await call('GET', '/v1/stories/mine?limit=50', tokens.labAdmin);
    expect(history.status).toBe(200);
    const items = ((await history.json()) as StoryPage).items;
    expect(items.find((item) => item.id === made.withButton?.id)?.redirect).toEqual({
      label: BUTTON.label,
      href: BUTTON.url,
    });
    expect('redirect' in (items.find((item) => item.id === made.plain?.id) ?? {})).toBe(false);

    const mineAsMember = await call('GET', '/v1/stories/mine?limit=50', tokens.helena);
    expect(mineAsMember.status).toBe(200);
    for (const item of ((await mineAsMember.json()) as StoryPage).items) {
      expect('redirect' in item).toBe(false);
    }
  });

  it('10. the author read answers a member story without the key', async () => {
    const [membership] = await adminSql<{ id: string }[]>`
      select id from public.memberships
       where tenant_id = ${labTenantId}::uuid and user_id = ${userIds.helena}::uuid`;
    const control = await publishAs(tokens.helena, userIds.helena, 'author read');
    expect(control.status).toBe(201);
    createdStories.push(((await control.json()) as StorySummary).id);
    const res = await call('GET', `/v1/stories/authors/${membership?.id}`, tokens.labAdmin);
    expect(res.status).toBe(200);
    const items = ((await res.json()) as { items: StorySummary[] }).items;
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) expect('redirect' in item).toBe(false);
  });

  it('11. REDIR-27: a story with a button saved into a highlight (at publish and later) reads back with it, beside one without', async () => {
    const title = `${HL_PREFIX}destaque`;
    const created = await makeStory('hl at publish', {
      redirect: BUTTON,
      newHighlight: { communityId: null, title },
    });
    const [row] = await adminSql<{ id: string }[]>`
      select id from public.story_highlights
       where tenant_id = ${labTenantId}::uuid and title = ${title}`;
    highlightId = row?.id ?? '';
    expect(highlightId).not.toBe('');

    const added = await call(
      'PUT',
      `/v1/stories/highlights/${highlightId}/stories/${made.plain?.id}`,
      tokens.labAdmin,
    );
    expect(added.status).toBe(200);
    made.later = await makeStory('hl later', {
      redirect: { label: 'Depois', url: 'https://example.com/depois' },
    });
    const later = await call(
      'PUT',
      `/v1/stories/highlights/${highlightId}/stories/${made.later.id}`,
      tokens.labAdmin,
    );
    expect(later.status).toBe(200);

    for (const token of [tokens.labMember, tokens.labAdmin]) {
      const res = await call('GET', `/v1/stories/highlights/${highlightId}`, token);
      expect(res.status).toBe(200);
      const items = ((await res.json()) as { items: StorySummary[] }).items;
      expect(items.map((item) => item.id).sort()).toEqual(
        [created.id, made.plain?.id, made.later.id].sort(),
      );
      expect(items.find((item) => item.id === created.id)?.redirect).toEqual({
        label: BUTTON.label,
        href: BUTTON.url,
      });
      expect(items.find((item) => item.id === made.later?.id)?.redirect).toEqual({
        label: 'Depois',
        href: 'https://example.com/depois',
      });
      const plain = items.find((item) => item.id === made.plain?.id);
      expect(plain && 'redirect' in plain).toBe(false);
    }
  });
});

describe('12.10-04 no story edit (REDIR-25)', () => {
  it('12. PATCH and PUT on a story id are not routes and change nothing; DELETE removes it and a corrected publish works', async () => {
    const story = await makeStory('no edit', { redirect: BUTTON });
    const before = await stored(story.id);
    for (const method of ['PATCH', 'PUT']) {
      const res = await call(method, `/v1/stories/${story.id}`, tokens.labAdmin, {
        redirect: { label: 'Outro', url: 'https://example.com/outro' },
      });
      expect([404, 405], `${method} answered ${res.status}`).toContain(res.status);
    }
    expect(await stored(story.id)).toEqual(before);

    const removed = await call('DELETE', `/v1/stories/${story.id}`, tokens.labAdmin);
    expect(removed.status).toBe(204);
    expect((await stored(story.id)).deleted_at).not.toBeNull();

    const fixed = await makeStory('fixed', {
      redirect: { label: 'Corrigido', url: 'https://example.com/certo' },
    });
    expect(fixed.redirect).toEqual({ label: 'Corrigido', href: 'https://example.com/certo' });
  });
});
