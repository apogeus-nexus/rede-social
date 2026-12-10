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
/** 12.10-05's own posts (the admin reads half); `afterAll` sweeps both prefixes. */
const PREFIX05 = 'Teste 12.10-05 ';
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
const redirectWord = async (res: Response) => (await envelope(res)).error.details?.redirect;
const memberWord = async (res: Response) => (await envelope(res)).error.details?.member;

type StoredRow = {
  caption: string;
  redirect_label: string | null;
  redirect_kind: string | null;
  redirect_page_key: string | null;
  redirect_url: string | null;
  edited_at: string | null;
  like_count: number;
  comment_count: number;
  visibility: string;
};

/** The post's stored columns, read as the table owner so the assertion never depends on a lane. */
async function stored(id: string): Promise<StoredRow> {
  const [row] = await adminSql<StoredRow[]>`
    select caption, redirect_label, redirect_kind, redirect_page_key, redirect_url,
           edited_at::text as edited_at, like_count, comment_count, visibility
      from public.feed_posts where id = ${id}::uuid`;
  if (!row) throw new Error(`post ${id} is gone`);
  return row;
}

const buttonOf = (row: StoredRow) => ({
  redirect_label: row.redirect_label,
  redirect_kind: row.redirect_kind,
  redirect_page_key: row.redirect_page_key,
  redirect_url: row.redirect_url,
});

const NO_BUTTON = {
  redirect_label: null,
  redirect_kind: null,
  redirect_page_key: null,
  redirect_url: null,
};

/** How many posts this file has written (the refusals assert it did not move). */
async function postCount(): Promise<number> {
  const [row] = await adminSql<{ n: string }[]>`
    select count(*)::text as n from public.feed_posts
     where tenant_id = ${tenantLab}::uuid and caption like ${`${PREFIX}%`}`;
  return Number(row?.n ?? 0);
}

/** Today's key set of an admin's button-less post answer (the contract's required keys plus the author's own riders). */
const PLAIN_POST_KEYS = [
  'author',
  'canBlock',
  'canManage',
  'canReport',
  'caption',
  'commentCount',
  'community',
  'communityId',
  'createdAt',
  'editedAt',
  'id',
  'likeCount',
  'linkPreview',
  'media',
  'mediaKind',
  'viewerLiked',
];

const PAGE = { label: 'Ver eventos', destinationKind: 'page', pageKey: 'eventos' } as const;
const LINK = {
  label: 'Saiba mais',
  destinationKind: 'link',
  linkUrl: 'https://exemplo.com.br/oferta',
} as const;

/** Runs `fn` with one module of rede-lab forced on or off, and puts the previous row back in `finally`. */
async function withLabModule<T>(key: string, enabled: boolean, fn: () => Promise<T>): Promise<T> {
  const [previous] = await adminSql<{ enabled: boolean }[]>`
    select enabled from public.tenant_modules
     where tenant_id = ${tenantLab}::uuid and module_key = ${key}`;
  await adminSql`
    insert into public.tenant_modules (tenant_id, module_key, enabled)
    values (${tenantLab}::uuid, ${key}, ${enabled})
    on conflict (tenant_id, module_key) do update set enabled = ${enabled}, updated_at = now()`;
  moduleFlags.invalidate(tenantLab);
  try {
    return await fn();
  } finally {
    if (previous) {
      await adminSql`
        update public.tenant_modules set enabled = ${previous.enabled}, updated_at = now()
         where tenant_id = ${tenantLab}::uuid and module_key = ${key}`;
    } else {
      await adminSql`
        delete from public.tenant_modules
         where tenant_id = ${tenantLab}::uuid and module_key = ${key}`;
    }
    moduleFlags.invalidate(tenantLab);
  }
}

/** One refusal beside its positive control: the defect is a 400 with the word and writes nothing, the control posts. */
async function refusedThenPosted(
  defect: Record<string, unknown>,
  control: Record<string, unknown>,
  word: string,
  label: string,
): Promise<void> {
  const before = await postCount();
  const refused = await createPost({ caption: `${PREFIX}${label}`, redirect: defect });
  const text = await refused.text();
  expect(refused.status, `${label}: ${text}`).toBe(400);
  const body = JSON.parse(text) as Envelope;
  expect(body.error.code, label).toBe('VALIDATION_FAILED');
  expect(body.error.details?.redirect, label).toBe(word);
  expect(await postCount(), `${label}: nothing written`).toBe(before);
  const ok = await createPost({ caption: `${PREFIX}${label} ok`, redirect: control });
  expect(ok.status, `${label}: positive control`).toBe(201);
  created.push(((await ok.json()) as FeedPost).id);
}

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
  await adminSql`delete from public.feed_posts where caption like ${`${PREFIX05}%`}`;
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

describe('12.10-03 Test 1: the shapes of a button, link and bounds (REDIR-05, REDIR-06)', () => {
  it('1. REDIR-04: a link button reads external with the address as href, and the stored kind never reaches the wire', async () => {
    const post = await makePost({ caption: `${PREFIX}link`, redirect: LINK });
    expect(post.redirect).toEqual({
      label: 'Saiba mais',
      href: 'https://exemplo.com.br/oferta',
      external: true,
    });
    const row = await stored(post.id);
    expect(buttonOf(row)).toEqual({
      redirect_label: 'Saiba mais',
      redirect_kind: 'link',
      redirect_page_key: null,
      redirect_url: 'https://exemplo.com.br/oferta',
    });
    expect(row.visibility).toBe('tenant');
    const read = (await (await readPost(post.id)).json()) as FeedPost;
    expect(Object.keys(read.redirect ?? {}).sort()).toEqual(['external', 'href', 'label']);
  });

  it('2. EDGE-REDIR-04 adjacency and encoding: 24 code points are accepted, 25 are label_too_long, an emoji counts once and a decomposed accent is stored composed', async () => {
    const edge = await makePost({
      caption: `${PREFIX}24`,
      redirect: { ...PAGE, label: '🙂'.repeat(24) },
    });
    expect(edge.redirect?.label).toBe('🙂'.repeat(24));
    await refusedThenPosted(
      { ...PAGE, label: '🙂'.repeat(25) },
      { ...PAGE, label: '🙂'.repeat(24) },
      'label_too_long',
      'cap',
    );
    const decomposed = await makePost({
      caption: `${PREFIX}nfc`,
      redirect: { ...PAGE, label: 'Café \u{1F389}' },
    });
    expect(decomposed.redirect?.label).toBe('Café \u{1F389}');
    expect((await stored(decomposed.id)).redirect_label).toBe('Café \u{1F389}');
  });

  it('3. REDIR-05, REDIR-06: every half-filled or invalid shape is 400 details.redirect with the kernel word, beside the same body with the one defect removed', async () => {
    const cases: [string, Record<string, unknown>, string][] = [
      ['incomplete', { label: 'Ver' }, 'incomplete'],
      ['no label key', { destinationKind: 'page', pageKey: 'eventos' }, 'incomplete'],
      ['label_required', { ...PAGE, label: '   ' }, 'label_required'],
      ['page_required', { label: 'Ver', destinationKind: 'page' }, 'page_required'],
      ['page_invalid', { ...PAGE, pageKey: 'admin' }, 'page_invalid'],
      ['link_required', { label: 'Ver', destinationKind: 'link' }, 'link_required'],
      ['link_http', { ...LINK, linkUrl: 'http://exemplo.com.br' }, 'link_invalid'],
      ['link_script', { ...LINK, linkUrl: 'javascript:alert(1)' }, 'link_invalid'],
    ];
    for (const [label, defect, word] of cases) {
      await refusedThenPosted(defect, label.startsWith('link') ? LINK : PAGE, word, label);
    }
  });
});

describe('12.10-03 Test 2: availability at write time (REDIR-06, D-973)', () => {
  it('4. a page whose module is off is page_unavailable on create, beside an available page', async () => {
    // rede-lab has `store` off in the seed, so `loja` is unavailable and `eventos` is available.
    await refusedThenPosted(
      { label: 'Loja', destinationKind: 'page', pageKey: 'loja' },
      PAGE,
      'page_unavailable',
      'loja',
    );
  });

  it('5. an update that CHANGES the saved page to an off page is refused; re-saving the stored page after its module went off passes', async () => {
    const post = await makePost({ caption: `${PREFIX}disp`, redirect: PAGE });
    const refused = await patchPost(post.id, {
      redirect: { label: 'Loja', destinationKind: 'page', pageKey: 'loja' },
    });
    expect(refused.status).toBe(400);
    expect(await redirectWord(refused)).toBe('page_unavailable');
    expect(buttonOf(await stored(post.id))).toMatchObject({ redirect_page_key: 'eventos' });

    await withLabModule('events', false, async () => {
      // The stored page is now off: re-saving it (even with a new label) is not a change of destination.
      const resave = await patchPost(post.id, { redirect: { ...PAGE, label: 'Eventos' } });
      expect(resave.status, await resave.clone().text()).toBe(200);
      expect(buttonOf(await stored(post.id))).toMatchObject({
        redirect_label: 'Eventos',
        redirect_page_key: 'eventos',
      });
      // Changing to ANOTHER off page is still refused, and a link is never judged by a module.
      const other = await patchPost(post.id, {
        redirect: { label: 'Cursos', destinationKind: 'page', pageKey: 'cursos' },
      });
      expect(await redirectWord(other)).toBe('page_unavailable');
      const toLink = await patchPost(post.id, { redirect: LINK });
      expect(toLink.status).toBe(200);
    });
  });

  it('6. the reading half: a page whose module is off yields no redirect key on the detail and the list, and a link is never dropped', async () => {
    const page = await makePost({ caption: `${PREFIX}leitura pagina`, redirect: PAGE });
    const link = await makePost({ caption: `${PREFIX}leitura link`, redirect: LINK });
    await withLabModule('events', false, async () => {
      const pageRead = (await (await readPost(page.id)).json()) as FeedPost;
      expect('redirect' in pageRead).toBe(false);
      const linkRead = (await (await readPost(link.id)).json()) as FeedPost;
      expect(linkRead.redirect?.external).toBe(true);
      const list = await call('GET', '/v1/feed?limit=25', tokens.labMember);
      const items = ((await list.json()) as FeedPage).items;
      expect('redirect' in (items.find((item) => item.id === page.id) ?? { redirect: 1 })).toBe(
        false,
      );
      expect(items.find((item) => item.id === link.id)?.redirect?.external).toBe(true);
    });
    const back = (await (await readPost(page.id)).json()) as FeedPost;
    expect(back.redirect?.href).toBe('/eventos');
  });
});

describe('12.10-03 Test 3: a button never rescues an empty post (EDGE-REDIR-06)', () => {
  it('7. create: no caption, no media and a complete button is empty_post, beside the same body with a caption', async () => {
    const before = await postCount();
    const refused = await createPost({ caption: '', redirect: PAGE });
    expect(refused.status).toBe(400);
    const body = await envelope(refused);
    expect(JSON.stringify(body.error.details)).toContain('empty_post');
    expect(await postCount()).toBe(before);
    await makePost({ caption: `${PREFIX}com legenda`, redirect: PAGE });
  });

  it('8. update: a patch that would leave no caption and no media is empty_post whatever the button says', async () => {
    const post = await makePost({ caption: `${PREFIX}vazio`, redirect: PAGE });
    const before = await stored(post.id);
    for (const body of [{ caption: '' }, { caption: '', redirect: LINK }]) {
      const refused = await patchPost(post.id, body);
      expect(refused.status).toBe(400);
      expect(JSON.stringify((await envelope(refused)).error.details)).toContain('empty_post');
    }
    expect(await stored(post.id)).toEqual(before);
  });
});

describe('12.10-03 Test 4: the role is the control (REDIR-07, REDIR-08)', () => {
  let ownPost = '';

  it('9. EDGE-REDIR-07: a member create naming a button or an explicit null is member_no_redirect before any write, beside the same create without the key', async () => {
    const before = await postCount();
    for (const redirect of [PAGE, null]) {
      const res = await createPost({ caption: `${PREFIX}membro`, redirect }, tokens.labMember);
      const text = await res.text();
      expect(res.status, text).toBe(400);
      expect(JSON.parse(text).error.details.member).toBe('member_no_redirect');
      // The body carries the machine word, never the label or the address.
      expect(text).not.toContain('Ver eventos');
      // Repeating the same refused request refuses again.
      const again = await createPost({ caption: `${PREFIX}membro`, redirect }, tokens.labMember);
      expect(again.status).toBe(400);
      expect(await memberWord(again)).toBe('member_no_redirect');
    }
    expect(await postCount()).toBe(before);
    const control = await createPost({ caption: `${PREFIX}membro ok` }, tokens.labMember);
    expect(control.status, await control.clone().text()).toBe(201);
    const post = (await control.json()) as FeedPost;
    created.push(post.id);
    ownPost = post.id;
    expect('redirect' in post).toBe(false);
  });

  it('10. EDGE-REDIR-08: the member update lane repeats it on an own post, beside a caption-only edit of the same post', async () => {
    const before = await stored(ownPost);
    for (const redirect of [LINK, null]) {
      const res = await patchPost(ownPost, { redirect }, tokens.labMember);
      const text = await res.text();
      expect(res.status, text).toBe(400);
      expect(JSON.parse(text).error.details.member).toBe('member_no_redirect');
      expect(text).not.toContain('exemplo.com.br');
    }
    const afterRefusal = await stored(ownPost);
    expect(buttonOf(afterRefusal)).toEqual(NO_BUTTON);
    expect(afterRefusal.edited_at).toBe(before.edited_at);
    const ok = await patchPost(ownPost, { caption: `${PREFIX}membro editado` }, tokens.labMember);
    expect(ok.status, await ok.clone().text()).toBe(200);
    expect(buttonOf(await stored(ownPost))).toEqual(NO_BUTTON);
  });

  it('11. the check is "not admin_tenant", not "is member": a support user naming a button writes nothing (the route permission stops them first; the service check is unit-tested)', async () => {
    const before = await postCount();
    const res = await createPost(
      { caption: `${PREFIX}suporte`, redirect: PAGE },
      tokens.labSupport,
    );
    expect([400, 403]).toContain(res.status);
    if (res.status === 400) expect(await memberWord(res)).toBe('member_no_redirect');
    expect(await postCount()).toBe(before);
  });
});

describe('12.10-03 Test 5: the patch rule (REDIR-11, REDIR-12; D-980, D-981)', () => {
  it('12. a caption-only patch keeps the button, a button-only patch keeps the caption, both set edited_at', async () => {
    const post = await makePost({ caption: `${PREFIX}patch`, redirect: PAGE });
    expect((await stored(post.id)).edited_at).toBeNull();

    const captionOnly = await patchPost(post.id, { caption: `${PREFIX}patch legenda` });
    expect(captionOnly.status).toBe(200);
    const afterCaption = await stored(post.id);
    expect(buttonOf(afterCaption)).toMatchObject({
      redirect_label: 'Ver eventos',
      redirect_kind: 'page',
    });
    expect(afterCaption.edited_at).not.toBeNull();
    const answer = (await captionOnly.json()) as FeedPost;
    expect(answer.redirect?.href).toBe('/eventos');

    const buttonOnly = await patchPost(post.id, { redirect: LINK });
    expect(buttonOnly.status).toBe(200);
    const afterButton = await stored(post.id);
    expect(afterButton.caption).toBe(`${PREFIX}patch legenda`);
    expect(buttonOf(afterButton)).toEqual({
      redirect_label: 'Saiba mais',
      redirect_kind: 'link',
      redirect_page_key: null,
      redirect_url: 'https://exemplo.com.br/oferta',
    });
    expect(afterButton.edited_at).not.toBe(afterCaption.edited_at);

    const both = await patchPost(post.id, { caption: `${PREFIX}patch ambos`, redirect: PAGE });
    expect(both.status).toBe(200);
    const afterBoth = await stored(post.id);
    expect(afterBoth.caption).toBe(`${PREFIX}patch ambos`);
    expect(buttonOf(afterBoth)).toMatchObject({ redirect_kind: 'page', redirect_url: null });
  });

  it('13. EDGE-REDIR-12: redirect null clears the four columns and nothing else (caption, media, counts, comments)', async () => {
    const post = await makePost({ caption: `${PREFIX}remover`, redirect: PAGE });
    // A like and a comment from the member, so the counters and the comment row are real.
    expect((await call('POST', `/v1/feed/posts/${post.id}/like`, tokens.labMember)).status).toBe(
      200,
    );
    const comment = await call('POST', `/v1/feed/posts/${post.id}/comments`, tokens.labMember, {
      body: 'Teste 12.10-03 comentário',
    });
    expect(comment.status, await comment.clone().text()).toBe(201);
    const [mediaBefore] = await adminSql<{ n: string }[]>`
      select count(*)::text as n from public.feed_post_media where post_id = ${post.id}::uuid`;
    const commentsBefore = await adminSql<{ id: string; body: string }[]>`
      select id::text as id, body from public.feed_comments where post_id = ${post.id}::uuid order by id`;
    const before = await stored(post.id);
    expect(before.like_count).toBe(1);
    expect(before.comment_count).toBe(1);

    const cleared = await patchPost(post.id, { redirect: null });
    expect(cleared.status, await cleared.clone().text()).toBe(200);
    expect('redirect' in ((await cleared.json()) as FeedPost)).toBe(false);

    const after = await stored(post.id);
    expect(buttonOf(after)).toEqual(NO_BUTTON);
    expect(after.caption).toBe(before.caption);
    expect(after.like_count).toBe(before.like_count);
    expect(after.comment_count).toBe(before.comment_count);
    expect(after.edited_at).not.toBeNull();
    const [mediaAfter] = await adminSql<{ n: string }[]>`
      select count(*)::text as n from public.feed_post_media where post_id = ${post.id}::uuid`;
    expect(mediaAfter?.n).toBe(mediaBefore?.n);
    const commentsAfter = await adminSql<{ id: string; body: string }[]>`
      select id::text as id, body from public.feed_comments where post_id = ${post.id}::uuid order by id`;
    expect(commentsAfter).toEqual(commentsBefore);
  });

  it('14. EDGE-REDIR-11 empty: redirect null on a post with no button is a no-op that still sets edited_at', async () => {
    const post = await makePost({ caption: `${PREFIX}sem botao` });
    expect((await stored(post.id)).edited_at).toBeNull();
    const res = await patchPost(post.id, { redirect: null });
    expect(res.status).toBe(200);
    const row = await stored(post.id);
    expect(buttonOf(row)).toEqual(NO_BUTTON);
    expect(row.edited_at).not.toBeNull();
  });

  it('15. EDGE-REDIR-11 ordering: a valid caption with an INVALID button is a 400 and the caption is unchanged', async () => {
    const post = await makePost({ caption: `${PREFIX}ordem`, redirect: PAGE });
    const before = await stored(post.id);
    const refused = await patchPost(post.id, {
      caption: `${PREFIX}ordem nova`,
      redirect: { label: 'Ver' },
    });
    expect(refused.status).toBe(400);
    expect(await redirectWord(refused)).toBe('incomplete');
    expect(await stored(post.id)).toEqual(before);
    const ok = await patchPost(post.id, { caption: `${PREFIX}ordem nova`, redirect: PAGE });
    expect(ok.status).toBe(200);
  });

  it('16. idempotency and concurrency: the same patch twice leaves the same columns, and two concurrent patches leave ONE whole button', async () => {
    const post = await makePost({ caption: `${PREFIX}conc`, redirect: PAGE });
    await patchPost(post.id, { redirect: LINK });
    const once = buttonOf(await stored(post.id));
    await patchPost(post.id, { redirect: LINK });
    expect(buttonOf(await stored(post.id))).toEqual(once);

    const other = { label: 'Outro', destinationKind: 'page', pageKey: 'reels' } as const;
    const [a, b] = await Promise.all([
      patchPost(post.id, { redirect: PAGE }),
      patchPost(post.id, { redirect: other }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const final = buttonOf(await stored(post.id));
    const first = {
      redirect_label: 'Ver eventos',
      redirect_kind: 'page',
      redirect_page_key: 'eventos',
      redirect_url: null,
    };
    const second = {
      redirect_label: 'Outro',
      redirect_kind: 'page',
      redirect_page_key: 'reels',
      redirect_url: null,
    };
    expect([first, second]).toContainEqual(final);
  });
});

describe('12.10-03 Test 6: the surface and the order (REDIR-10, REDIR-16, REDIR-31)', () => {
  it('17. REDIR-10: a surprise key (href, audience, a page path) is a 400 on create and update', async () => {
    const before = await postCount();
    for (const extra of [{ href: '/eventos' }, { audience: 'followers' }, { path: '/eventos' }]) {
      const res = await createPost({ caption: `${PREFIX}surpresa`, redirect: PAGE, ...extra });
      expect(res.status).toBe(400);
    }
    const nested = await createPost({
      caption: `${PREFIX}surpresa`,
      redirect: { ...PAGE, href: '/eventos' },
    });
    expect(nested.status).toBe(400);
    expect(await postCount()).toBe(before);
    const post = await makePost({ caption: `${PREFIX}surpresa ok` });
    const upd = await patchPost(post.id, { redirect: { ...PAGE, audience: 'tenant' } });
    expect(upd.status).toBe(400);
  });

  it('18. EDGE-REDIR-04 ordering: a button changes neither the feed order nor the cursor', async () => {
    const one = await makePost({ caption: `${PREFIX}ordem um` });
    const two = await makePost({ caption: `${PREFIX}ordem dois` });
    const idsOf = async () => {
      const res = await call('GET', '/v1/feed?limit=5', tokens.labMember);
      const page = (await res.json()) as FeedPage;
      return { ids: page.items.map((item) => item.id), cursor: page.nextCursor };
    };
    const before = await idsOf();
    expect(before.ids.slice(0, 2)).toEqual([two.id, one.id]);
    await patchPost(one.id, { redirect: PAGE });
    const after = await idsOf();
    expect(after).toEqual(before);
  });

  it('19. EDGE-REDIR-31, REDIR-16: a button-less post keeps its key set on the create answer, the detail and the list, and the new key appears only with a button', async () => {
    const plain = await makePost({ caption: `${PREFIX}chaves` });
    const withButton = await makePost({ caption: `${PREFIX}chaves botao`, redirect: PAGE });
    const keysOf = (post: object) => Object.keys(post).sort();
    // The create answer of an admin post: today's literal key set, no `redirect`.
    expect(keysOf(plain)).toEqual(PLAIN_POST_KEYS);
    expect(keysOf(withButton)).toEqual([...PLAIN_POST_KEYS, 'redirect'].sort());
    // The member's detail and list of the same plain post agree on their keys and carry no `redirect`.
    const detail = (await (await readPost(plain.id)).json()) as FeedPost;
    const list = (
      (await (await call('GET', '/v1/feed?limit=25', tokens.labMember)).json()) as FeedPage
    ).items;
    const listed = list.find((item) => item.id === plain.id);
    expect(listed).toBeDefined();
    expect(keysOf(detail)).toEqual(keysOf(listed ?? {}));
    expect(keysOf(detail)).not.toContain('redirect');
  });
});

describe('12.10-05 tracer: the admin asks which pages the button may point at (REDIR-35)', () => {
  it('1. REDIR-35: GET /v1/feed/redirect-pages answers the closed list in order with the tenant availability, no-store, to the admin only', async () => {
    const res = await call('GET', '/v1/feed/redirect-pages', tokens.labAdmin);
    const text = await res.text();
    expect(res.status, text).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = JSON.parse(text) as { pages: { key: string; available: boolean }[] };
    expect(Object.keys(body)).toEqual(['pages']);
    for (const entry of body.pages) expect(Object.keys(entry).sort()).toEqual(['available', 'key']);
    expect(body.pages.map((entry) => entry.key)).toEqual([
      'loja',
      'eventos',
      'cursos',
      'comunidades',
      'reels',
    ]);
    // The seed turns events and reels ON for rede-lab and store, courses and communities OFF.
    expect(Object.fromEntries(body.pages.map((entry) => [entry.key, entry.available]))).toEqual({
      loja: false,
      eventos: true,
      cursos: false,
      comunidades: false,
      reels: true,
    });

    for (const token of [tokens.labMember, tokens.labSupport]) {
      const refused = await call('GET', '/v1/feed/redirect-pages', token);
      expect(refused.status).toBe(403);
      expect((await envelope(refused)).error.code).toBe('FORBIDDEN');
    }
  });
});

/** The names a member-side body must never carry (REDIR-16, D-982). */
const MEMBER_FORBIDDEN_NAMES = ['pageKey', 'destinationKind', 'linkUrl', 'redirectDraft'];
/** The literal key set of the admin's draft (REDIR-34): a key added later is a red test. */
const DRAFT_KEYS = ['destinationKind', 'label', 'linkUrl', 'pageAvailable', 'pageKey'];
const SEARCH_WORD = 'zqxredirbusca';

/** Runs `fn` with `store`, `courses`, `communities`, `events` and `reels` ALL forced off (nested, each restored). */
async function withEveryPageOff<T>(fn: () => Promise<T>): Promise<T> {
  const keys = ['store', 'courses', 'communities', 'events', 'reels'];
  const run = (index: number): Promise<T> =>
    index === keys.length ? fn() : withLabModule(keys[index] ?? '', false, () => run(index + 1));
  return run(0);
}

/** The author-less sweep of the member reads of ONE post: detail, list, search and Explorar, as raw bodies. */
async function memberBodies(
  postId: string,
): Promise<{ detail: string; list: string; search: string; explorar: string }> {
  const detail = await readPost(postId, tokens.labMember);
  expect(detail.status).toBe(200);
  const list = await call('GET', '/v1/feed?limit=25', tokens.labMember);
  expect(list.status).toBe(200);
  const search = await call('GET', `/v1/feed?q=${SEARCH_WORD}`, tokens.labMember);
  expect(search.status).toBe(200);
  const explorar = await call('GET', '/v1/feed?scope=explorar&limit=25', tokens.labMember);
  expect(explorar.status).toBe(200);
  return {
    detail: await detail.text(),
    list: await list.text(),
    search: await search.text(),
    explorar: await explorar.text(),
  };
}

const itemOf = (body: string, id: string): FeedPost | undefined =>
  (JSON.parse(body) as FeedPage).items.find((item) => item.id === id);

describe('12.10-05 Test 1: the edit pre-fill goes to the admin author only (REDIR-34; D-980)', () => {
  it('1. EDGE-REDIR-34: the admin author reads the draft with the literal key set, pageAvailable false with the module off, and a link carries its address', async () => {
    const page = await makePost({ caption: `${PREFIX05}rascunho pagina`, redirect: PAGE });
    const link = await makePost({ caption: `${PREFIX05}rascunho link`, redirect: LINK });

    const read = (await (await readPost(page.id, tokens.labAdmin)).json()) as FeedPost;
    expect(read.redirectDraft).toEqual({
      label: 'Ver eventos',
      destinationKind: 'page',
      pageKey: 'eventos',
      linkUrl: null,
      pageAvailable: true,
    });
    expect(Object.keys(read.redirectDraft ?? {}).sort()).toEqual(DRAFT_KEYS);

    await withLabModule('events', false, async () => {
      const off = (await (await readPost(page.id, tokens.labAdmin)).json()) as FeedPost;
      expect('redirect' in off).toBe(false);
      expect(off.redirectDraft).toEqual({
        label: 'Ver eventos',
        destinationKind: 'page',
        pageKey: 'eventos',
        linkUrl: null,
        pageAvailable: false,
      });
    });

    const linkRead = (await (await readPost(link.id, tokens.labAdmin)).json()) as FeedPost;
    expect(linkRead.redirectDraft).toEqual({
      label: 'Saiba mais',
      destinationKind: 'link',
      pageKey: null,
      linkUrl: 'https://exemplo.com.br/oferta',
      pageAvailable: true,
    });
    expect(Object.keys(linkRead.redirectDraft ?? {}).sort()).toEqual(DRAFT_KEYS);
  });

  it('2. EDGE-REDIR-34: a member and the support user reading the same post get no draft, a post without a button has none, and no list carries one', async () => {
    const withButton = await makePost({ caption: `${PREFIX05}sem rascunho`, redirect: PAGE });
    const plain = await makePost({ caption: `${PREFIX05}sem botao` });

    const memberRead = await readPost(withButton.id, tokens.labMember);
    const memberText = await memberRead.text();
    expect(memberRead.status).toBe(200);
    expect(memberText).not.toContain('redirectDraft');

    const supportRead = await readPost(withButton.id, tokens.labSupport);
    expect(await supportRead.text()).not.toContain('redirectDraft');

    const plainRead = (await (await readPost(plain.id, tokens.labAdmin)).json()) as FeedPost;
    expect('redirectDraft' in plainRead).toBe(false);

    // The admin's own list never carries the draft, on any page the admin walks.
    const list = await call('GET', '/v1/feed?limit=25', tokens.labAdmin);
    expect(list.status).toBe(200);
    expect(await list.text()).not.toContain('redirectDraft');
    const search = await call(
      'GET',
      `/v1/feed?q=${encodeURIComponent('sem rascunho')}`,
      tokens.labAdmin,
    );
    expect(search.status).toBe(200);
    expect(await search.text()).not.toContain('redirectDraft');
  });

  it("3. REDIR-34: the draft is the AUTHOR's: an admin reading a post a colleague wrote gets the button but no draft", async () => {
    const [colleague] = await adminSql<{ id: string }[]>`
      select u.id::text as id from public.users u
        join public.memberships m on m.user_id = u.id
       where m.tenant_id = ${tenantLab}::uuid and m.role = 'support_tenant' and m.deleted_at is null
       limit 1`;
    expect(colleague?.id).toBeDefined();
    const [row] = await adminSql<{ id: string }[]>`
      insert into public.feed_posts
        (tenant_id, caption, author_user_id, redirect_label, redirect_kind, redirect_page_key)
      values (${tenantLab}::uuid, ${`${PREFIX05}de um colega`}, ${colleague?.id ?? null}::uuid,
              'Ver eventos', 'page', 'eventos')
      returning id::text as id`;
    const res = await readPost(row?.id ?? '', tokens.labAdmin);
    expect(res.status).toBe(200);
    const read = (await res.json()) as FeedPost;
    expect(read.redirect?.href).toBe('/eventos');
    expect('redirectDraft' in read).toBe(false);
  });
});

describe('12.10-05 Test 2: the read-time drop against the live flags (REDIR-13; D-973)', () => {
  it('4. EDGE-REDIR-13: with the page module off a member reads no button on the detail, list and search, the four stored columns are untouched, and the button returns with the module', async () => {
    const post = await makePost({
      caption: `${PREFIX05}queda ${SEARCH_WORD}`,
      redirect: PAGE,
    });
    const before = buttonOf(await stored(post.id));
    expect(before.redirect_kind).toBe('page');

    const on = await memberBodies(post.id);
    expect(itemOf(on.list, post.id)?.redirect?.href).toBe('/eventos');
    expect(itemOf(on.search, post.id)?.redirect?.href).toBe('/eventos');

    await withLabModule('events', false, async () => {
      const off = await memberBodies(post.id);
      expect('redirect' in (JSON.parse(off.detail) as FeedPost)).toBe(false);
      for (const body of [off.list, off.search]) {
        const item = itemOf(body, post.id);
        expect(item, 'the post is still on the page').toBeDefined();
        expect('redirect' in (item ?? {})).toBe(false);
      }
      // Dropped at READ time only: nothing was written to the row.
      expect(buttonOf(await stored(post.id))).toEqual(before);
    });

    const back = await memberBodies(post.id);
    expect((JSON.parse(back.detail) as FeedPost).redirect).toEqual({
      label: 'Ver eventos',
      href: '/eventos',
      external: false,
    });
    expect(itemOf(back.list, post.id)?.redirect?.href).toBe('/eventos');
    expect(buttonOf(await stored(post.id))).toEqual(before);
  });
});

describe('12.10-05 Test 3: a link is never dropped by a flag (REDIR-14; D-973)', () => {
  it('5. EDGE-REDIR-14: with store, courses, communities, events and reels all off, the external button is still returned', async () => {
    const post = await makePost({
      caption: `${PREFIX05}link sempre ${SEARCH_WORD}`,
      redirect: LINK,
    });
    await withEveryPageOff(async () => {
      const bodies = await memberBodies(post.id);
      const expected = {
        label: 'Saiba mais',
        href: 'https://exemplo.com.br/oferta',
        external: true,
      };
      expect((JSON.parse(bodies.detail) as FeedPost).redirect).toEqual(expected);
      expect(itemOf(bodies.list, post.id)?.redirect).toEqual(expected);
      expect(itemOf(bodies.search, post.id)?.redirect).toEqual(expected);
      // The picker follows the same flags: nothing is available, and the admin still asks it.
      const pages = await call('GET', '/v1/feed/redirect-pages', tokens.labAdmin);
      expect(pages.status).toBe(200);
      const answer = (await pages.json()) as { pages: { available: boolean }[] };
      expect(answer.pages.every((entry) => entry.available === false)).toBe(true);
    });
  });
});

describe('12.10-05 Test 4: a member receives the anchor and nothing else (REDIR-16; D-982)', () => {
  it('6. EDGE-REDIR-16: the member redirect key set is the literal external, href, label and no raw body carries the kind, page key, address field or draft', async () => {
    const page = await makePost({
      caption: `${PREFIX05}forma ${SEARCH_WORD} pagina`,
      redirect: PAGE,
    });
    const link = await makePost({
      caption: `${PREFIX05}forma ${SEARCH_WORD} link`,
      redirect: LINK,
    });
    for (const post of [page, link]) {
      const bodies = await memberBodies(post.id);
      const detail = JSON.parse(bodies.detail) as FeedPost;
      expect(Object.keys(detail.redirect ?? {}).sort()).toEqual(['external', 'href', 'label']);
      expect(Object.keys(itemOf(bodies.list, post.id)?.redirect ?? {}).sort()).toEqual([
        'external',
        'href',
        'label',
      ]);
      for (const [surface, body] of Object.entries(bodies)) {
        for (const name of MEMBER_FORBIDDEN_NAMES) {
          expect(body, `${surface} must not carry ${name}`).not.toContain(name);
        }
      }
    }
  });
});
