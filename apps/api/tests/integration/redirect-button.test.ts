import { moduleFlags } from '@rede-social/core/server/modules/flags-cache';
import type { FeedPage, FeedPost } from '@rede-social/module-feed/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminSql, api, HOSTS, SEED_PASSWORD, signInAs, withSocialEnabled } from './setup';

/**
 * 12.10-03 (REDIR-04..08, REDIR-10..12, REDIR-16, REDIR-31, REDIR-32; D-965, D-967, D-968, D-973, D-980..982) against
 * the live local stack and the real seed: the POST half of the redirect button, through the existing feed routes
 * `POST /v1/feed/posts`, `PATCH /v1/feed/posts/:id`, `GET /v1/feed/posts/:id` and `GET /v1/feed`. (Plan 04 adds the
 * story half in its own file.)
 *
 * The seed turns `social`, `feed`, `events` and `reels` ON for rede-lab and `store`, `courses` and `communities` OFF, so
 * `eventos` is an available page there and `loja` is not. Every case that changes a module flag puts it back in
 * `finally`, and `afterAll` removes every post this file made (they all carry `PREFIX`). Test ORDER is load-bearing
 * (`fileParallelism: false`, declaration order).
 */

type Envelope = { error: { code: string; message?: string; details?: Record<string, unknown> } };

const PREFIX = 'Teste 12.10-03 ';
const tokens = { labAdmin: '', labSupport: '', labMember: '' };
const created: string[] = [];
let tenantLab = '';
let restoreSocial: () => Promise<void> = async () => {};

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

const createPost = (body: Record<string, unknown>, token = tokens.labAdmin) =>
  call('POST', '/v1/feed/posts', token, body);
const patchPost = (id: string, body: Record<string, unknown>, token = tokens.labAdmin) =>
  call('PATCH', `/v1/feed/posts/${id}`, token, body);
const readPost = (id: string, token = tokens.labMember) =>
  call('GET', `/v1/feed/posts/${id}`, token);

const envelope = async (res: Response) => (await res.json()) as Envelope;

/** Creates a post as the admin, tracks it for the sweep and returns the parsed answer. */
async function makePost(body: Record<string, unknown>, token = tokens.labAdmin): Promise<FeedPost> {
  const res = await createPost(body, token);
  const text = await res.text();
  expect(res.status, text).toBe(201);
  const post = JSON.parse(text) as FeedPost;
  created.push(post.id);
  return post;
}

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  restoreSocial = await withSocialEnabled('lab');
  tokens.labAdmin = await signInAs('admin@rede-lab.local', SEED_PASSWORD);
  tokens.labSupport = await signInAs('support@rede-lab.local', SEED_PASSWORD);
  tokens.labMember = await signInAs('member@rede-lab.local', SEED_PASSWORD);
  const [lab] = await adminSql<
    { id: string }[]
  >`select id::text as id from public.tenants where slug = 'rede-lab'`;
  tenantLab = lab?.id ?? '';
  expect(tenantLab).not.toBe('');
  moduleFlags.invalidate(tenantLab);
});

afterAll(async () => {
  await adminSql`delete from public.feed_posts where caption like ${`${PREFIX}%`}`;
  moduleFlags.invalidate(tenantLab);
  await restoreSocial();
  await adminSql.end();
});

describe('12.10-03 tracer: the admin creates a post with a page button and a member reads it', () => {
  it('1. REDIR-04, REDIR-16: the create answer, the detail and the list carry the reduced button with exactly three keys', async () => {
    const post = await makePost({
      caption: `${PREFIX}tracer`,
      redirect: { label: 'Ver eventos', destinationKind: 'page', pageKey: 'eventos' },
    });
    expect(post.redirect).toEqual({ label: 'Ver eventos', href: '/eventos', external: false });
    expect(Object.keys(post.redirect ?? {}).sort()).toEqual(['external', 'href', 'label']);

    const detail = await readPost(post.id);
    expect(detail.status).toBe(200);
    const read = (await detail.json()) as FeedPost;
    expect(read.redirect).toEqual({ label: 'Ver eventos', href: '/eventos', external: false });

    const list = await call('GET', '/v1/feed?limit=25', tokens.labMember);
    expect(list.status).toBe(200);
    const found = ((await list.json()) as FeedPage).items.find((item) => item.id === post.id);
    expect(found?.redirect).toEqual({ label: 'Ver eventos', href: '/eventos', external: false });
  });
});
