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

/** `POST /v1/stories` as `token`, on a fresh asset of `owner`. The caption always carries `PREFIX`. */
async function publishAs(
  token: string,
  owner: string,
  body: Record<string, unknown> = {},
): Promise<Response> {
  const mediaAssetId = await makeAsset(owner);
  return call('POST', '/v1/stories', token, {
    mediaAssetId,
    mediaKind: 'image',
    caption: `${PREFIX}${String(body.label ?? 'story')}`,
    ...Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'label')),
  });
}

/** Publishes as the admin, tracks the story for the sweep and returns the parsed answer. */
async function makeStory(body: Record<string, unknown> = {}): Promise<StorySummary> {
  const res = await publishAs(tokens.labAdmin, userIds.labAdmin, body);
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
    const story = await makeStory({
      label: 'tracer',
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
