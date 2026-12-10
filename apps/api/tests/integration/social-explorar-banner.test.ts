import { randomUUID } from 'node:crypto';
import { moduleFlags } from '@rede-social/core/server/modules/flags-cache';
import {
  EXPLORAR_BANNER_PAGES,
  explorarBannerAdminAnswerSchema,
  SOCIAL_BANNER_ISSUE_SET,
} from '@rede-social/module-social/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminSql, api, HOSTS, SEED_PASSWORD, signInAs } from './setup';

/**
 * 12.9-03 (BANNER-05..10, BANNER-19; D-946, D-951, D-953, D-954, D-956, D-958, D-959) against the live local stack and
 * the real seed: the two admin write routes of the Explorar banner, `PUT /v1/social/admin/explorar-banner` (the save)
 * and `PUT /v1/social/admin/explorar-banner/enabled` (the switch).
 *
 * The seed turns `social`, `feed`, `events` and `reels` ON for rede-lab and `store`, `courses` and `communities` OFF, so
 * `eventos` is an available page there and `loja` is not. `social` is OFF for rede-demo. Every case that changes a
 * module flag puts it back in `finally`, and `afterAll` puts the banner rows of both tenants back as the run found
 * them (none, in a clean seed), so the isolation sweep and the e2e read what the seed wrote. Test ORDER is
 * load-bearing (`fileParallelism: false`, declaration order).
 *
 * Each refusal sits beside its positive control: the same body with the one defect removed saves.
 */

type Envelope = { error: { code: string; message?: string; details?: Record<string, unknown> } };
type Content = {
  imageAssetId: string | null;
  text: string | null;
  label: string | null;
  destinationKind: 'page' | 'link' | null;
  pageKey: string | null;
  linkUrl: string | null;
};
type View = {
  enabled: boolean;
  showing: boolean;
  reason: 'page_off' | null;
  pages: { key: string; available: boolean }[];
  content: Content;
};
type StoredRow = {
  enabled: boolean;
  image_asset_id: string | null;
  text: string | null;
  action_label: string | null;
  destination_kind: string | null;
  page_key: string | null;
  link_url: string | null;
};

const SAVE = '/v1/social/admin/explorar-banner';
const tokens = {
  labAdmin: '',
  labSupport: '',
  labMember: '',
  demoAdmin: '',
};
const tenantIds = { lab: '', demo: '' };
const assetIds: string[] = [];
let snapshot: (StoredRow & { tenant_id: string })[] = [];

const call = (
  method: 'PUT' | 'GET',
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

const save = (body: unknown, token = tokens.labAdmin, host = HOSTS.lab) =>
  call('PUT', SAVE, token, body, host);
const flip = (enabled: boolean, token = tokens.labAdmin, host = HOSTS.lab) =>
  call('PUT', `${SAVE}/enabled`, token, { enabled }, host);

const envelope = async (res: Response) => (await res.json()) as Envelope;
const bannerWord = async (res: Response) => (await envelope(res)).error.details?.banner;

async function seedAsset(
  tenantId: string,
  email: string,
  opts: {
    purpose?: string;
    status?: string;
    kind?: string;
    removed?: boolean;
  } = {},
): Promise<string> {
  const purpose = opts.purpose ?? 'cover';
  const status = opts.status ?? 'ready';
  const kind = opts.kind ?? 'image';
  const [row] = await adminSql<{ id: string }[]>`
    insert into public.media_assets
      (tenant_id, owner_user_id, kind, purpose, status, provider, mime, bytes, width, height,
       variant_widths, filename, ready_at, deleted_at)
    select ${tenantId}::uuid, u.id, ${kind}, ${purpose}, ${status}, 'supabase',
           'image/webp', 262144, 1600, 700, '{320,640,960,1280}'::int[], 'banner-teste.webp',
           (case when ${status === 'ready'}::boolean then now() end),
           (case when ${opts.removed === true}::boolean then now() end)
      from public.users u where u.email = ${email}
    returning id::text as id`;
  if (!row) throw new Error(`could not seed an asset for ${email}`);
  assetIds.push(row.id);
  return row.id;
}

const labCover = (opts: Parameters<typeof seedAsset>[2] = {}) =>
  seedAsset(tenantIds.lab, 'admin@rede-lab.local', opts);

/** The whole valid body: `eventos` is an available page in rede-lab. */
const full = (imageAssetId: string, over: Partial<Content> = {}): Content => ({
  imageAssetId,
  text: 'Conheça a programação do mês',
  label: 'Ver eventos',
  destinationKind: 'page',
  pageKey: 'eventos',
  linkUrl: null,
  ...over,
});

const EMPTY: Content = {
  imageAssetId: null,
  text: null,
  label: null,
  destinationKind: null,
  pageKey: null,
  linkUrl: null,
};

async function stored(tenantId: string): Promise<StoredRow | null> {
  const [row] = await adminSql<StoredRow[]>`
    select enabled, image_asset_id::text as image_asset_id, text, action_label, destination_kind,
           page_key, link_url
      from public.social_explorar_banner where tenant_id = ${tenantId}::uuid`;
  return row ?? null;
}

async function rowCount(tenantId: string): Promise<number> {
  const [row] = await adminSql<{ n: number }[]>`
    select count(*)::int as n from public.social_explorar_banner where tenant_id = ${tenantId}::uuid`;
  return row?.n ?? 0;
}

async function clearBanner(tenantId: string): Promise<void> {
  await adminSql`delete from public.social_explorar_banner where tenant_id = ${tenantId}::uuid`;
}

/** A COMPLETE row, written through the privileged connection: the table's own CHECK refuses an ON row with a hole. */
async function plantBanner(tenantId: string, content: Content, enabled: boolean): Promise<void> {
  await adminSql`
    insert into public.social_explorar_banner
      (tenant_id, enabled, image_asset_id, text, action_label, destination_kind, page_key, link_url)
    values (${tenantId}::uuid, ${enabled}, ${content.imageAssetId}::uuid, ${content.text},
            ${content.label}, ${content.destinationKind}, ${content.pageKey}, ${content.linkUrl})
    on conflict (tenant_id) do update
       set enabled = excluded.enabled, image_asset_id = excluded.image_asset_id, text = excluded.text,
           action_label = excluded.action_label, destination_kind = excluded.destination_kind,
           page_key = excluded.page_key, link_url = excluded.link_url`;
}

/** Runs `fn` with one module of rede-lab forced on or off, and puts the previous row back in `finally`. */
async function withLabModule<T>(key: string, enabled: boolean, fn: () => Promise<T>): Promise<T> {
  const [previous] = await adminSql<{ enabled: boolean }[]>`
    select enabled from public.tenant_modules
     where tenant_id = ${tenantIds.lab}::uuid and module_key = ${key}`;
  await adminSql`
    insert into public.tenant_modules (tenant_id, module_key, enabled)
    values (${tenantIds.lab}::uuid, ${key}, ${enabled})
    on conflict (tenant_id, module_key) do update set enabled = ${enabled}, updated_at = now()`;
  moduleFlags.invalidate(tenantIds.lab);
  try {
    return await fn();
  } finally {
    if (previous) {
      await adminSql`
        update public.tenant_modules set enabled = ${previous.enabled}, updated_at = now()
         where tenant_id = ${tenantIds.lab}::uuid and module_key = ${key}`;
    } else {
      await adminSql`
        delete from public.tenant_modules
         where tenant_id = ${tenantIds.lab}::uuid and module_key = ${key}`;
    }
    moduleFlags.invalidate(tenantIds.lab);
  }
}

async function viewOf(res: Response): Promise<View> {
  const text = await res.text();
  expect(res.status, text).toBe(200);
  return explorarBannerAdminAnswerSchema.parse(JSON.parse(text)) as View;
}

/** One refusal beside its positive control: the defect is a 400 with the word, the control saves. */
async function refusedThenSaved(
  defect: Record<string, unknown>,
  control: Record<string, unknown>,
  word: string,
  label: string,
): Promise<void> {
  const before = await stored(tenantIds.lab);
  const refused = await save(defect);
  expect(refused.status, `${label}: refused`).toBe(400);
  const body = await envelope(refused);
  expect(body.error.code, label).toBe('VALIDATION_FAILED');
  expect(body.error.details?.banner, label).toBe(word);
  expect(await stored(tenantIds.lab), `${label}: nothing written`).toEqual(before);
  expect((await save(control)).status, `${label}: positive control`).toBe(200);
}

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  tokens.labAdmin = await signInAs('admin@rede-lab.local', SEED_PASSWORD);
  tokens.labSupport = await signInAs('support@rede-lab.local', SEED_PASSWORD);
  tokens.labMember = await signInAs('member@rede-lab.local', SEED_PASSWORD);
  tokens.demoAdmin = await signInAs('admin@rede-demo.local', SEED_PASSWORD);
  const tenants = await adminSql<{ id: string; slug: string }[]>`
    select id::text as id, slug from public.tenants where slug in ('rede-lab', 'rede-demo')`;
  tenantIds.lab = tenants.find((t) => t.slug === 'rede-lab')?.id ?? '';
  tenantIds.demo = tenants.find((t) => t.slug === 'rede-demo')?.id ?? '';
  expect(tenantIds.lab).not.toBe('');
  expect(tenantIds.demo).not.toBe('');
  snapshot = await adminSql<(StoredRow & { tenant_id: string })[]>`
    select tenant_id::text as tenant_id, enabled, image_asset_id::text as image_asset_id, text,
           action_label, destination_kind, page_key, link_url
      from public.social_explorar_banner
     where tenant_id in (${tenantIds.lab}::uuid, ${tenantIds.demo}::uuid)`;
  await clearBanner(tenantIds.lab);
  await clearBanner(tenantIds.demo);
  moduleFlags.invalidate(tenantIds.lab);
  moduleFlags.invalidate(tenantIds.demo);
});

afterAll(async () => {
  await clearBanner(tenantIds.lab);
  await clearBanner(tenantIds.demo);
  for (const row of snapshot) {
    await adminSql`
      insert into public.social_explorar_banner
        (tenant_id, enabled, image_asset_id, text, action_label, destination_kind, page_key, link_url)
      values (${row.tenant_id}::uuid, ${row.enabled}, ${row.image_asset_id}::uuid, ${row.text},
              ${row.action_label}, ${row.destination_kind}, ${row.page_key}, ${row.link_url})`;
  }
  if (assetIds.length > 0) {
    await adminSql`delete from public.media_assets where id = any(${assetIds}::uuid[])`;
  }
  moduleFlags.invalidate(tenantIds.lab);
  moduleFlags.invalidate(tenantIds.demo);
  await adminSql.end();
});

describe('12.9-03 tracer: the admin saves the banner content', () => {
  it('1. a full valid body saves, answers the admin view, stores one row and sends no-store', async () => {
    const asset = await labCover();
    const res = await save(full(asset));
    expect(res.headers.get('cache-control')).toBe('no-store');
    const view = await viewOf(res);
    expect(view.enabled).toBe(false);
    expect(view.showing).toBe(false);
    expect(view.reason).toBeNull();
    expect(view.content).toEqual(full(asset));
    expect(view.pages.map((p) => p.key)).toEqual(EXPLORAR_BANNER_PAGES.map((p) => p.key));
    // rede-lab has events and reels on, store, courses and communities off.
    expect(Object.fromEntries(view.pages.map((p) => [p.key, p.available]))).toEqual({
      loja: false,
      eventos: true,
      cursos: false,
      comunidades: false,
      reels: true,
    });
    expect(await rowCount(tenantIds.lab)).toBe(1);
    expect(await stored(tenantIds.lab)).toEqual({
      enabled: false,
      image_asset_id: asset,
      text: 'Conheça a programação do mês',
      action_label: 'Ver eventos',
      destination_kind: 'page',
      page_key: 'eventos',
      link_url: null,
    });
  });

  it('2. the same body twice leaves one row and the same answer, and no answer carries a timestamp, count or editor', async () => {
    const asset = await labCover();
    const body = full(asset, { text: 'Idempotente', label: 'Abrir' });
    const first = await save(body);
    const firstRaw = await first.text();
    const second = await save(body);
    const secondRaw = await second.text();
    expect(first.status).toBe(200);
    expect(secondRaw).toBe(firstRaw);
    expect(await rowCount(tenantIds.lab)).toBe(1);
    for (const key of ['updatedAt', 'createdAt', 'editor', 'views', 'clicks', 'objectKey']) {
      expect(firstRaw, key).not.toContain(key);
    }
  });

  it('3. every refusal word of the contract, each beside the same body with the defect removed', async () => {
    const asset = await labCover();
    const good = full(asset);
    await refusedThenSaved(
      { ...good, text: 'a'.repeat(141) },
      { ...good, text: 'a'.repeat(140) },
      'text_too_long',
      'text 141 / 140',
    );
    await refusedThenSaved(
      { ...good, label: 'b'.repeat(25) },
      { ...good, label: 'b'.repeat(24) },
      'label_too_long',
      'label 25 / 24',
    );
    const link = { ...good, destinationKind: 'link', pageKey: null };
    for (const bad of [
      'http://example.com/colecao',
      'https://usuario:senha@example.com/colecao',
      'https://example.com/a b',
      `https://example.com/${'a'.repeat(2049 - 'https://example.com/'.length)}`,
    ]) {
      await refusedThenSaved(
        { ...link, linkUrl: bad },
        { ...link, linkUrl: 'https://example.com/colecao' },
        'link_invalid',
        `link ${bad.slice(0, 40)}`,
      );
    }
    for (const bad of ['Loja', 'lojas', ' loja', '/loja', 'LOJA', '']) {
      await refusedThenSaved(
        { ...good, pageKey: bad },
        { ...good, pageKey: 'eventos' },
        'page_invalid',
        `page ${JSON.stringify(bad)}`,
      );
    }
    // A key of the closed list whose module is off for the tenant (`loja`, store off in rede-lab).
    await refusedThenSaved(
      { ...good, pageKey: 'loja' },
      { ...good, pageKey: 'eventos' },
      'page_unavailable',
      'page loja off',
    );
    // page_invalid is decided before page_unavailable: an unknown key is never "unavailable".
    const unknownKey = await save({ ...good, pageKey: 'lojas' });
    expect(await bannerWord(unknownKey)).toBe('page_invalid');
    // A malformed image id is image_invalid at the schema.
    await refusedThenSaved(
      { ...good, imageAssetId: 'not-a-uuid' },
      good,
      'image_invalid',
      'image id not a uuid',
    );
    for (const word of ['page_invalid', 'link_invalid', 'text_too_long']) {
      expect(SOCIAL_BANNER_ISSUE_SET.has(word)).toBe(true);
    }
  });

  it('4. the image: unknown, another tenant’s and removed are ONE bare 404; any other asset is image_invalid; replacing leaves the old asset', async () => {
    const ready = await labCover();
    const good = full(ready);
    expect((await save(good)).status).toBe(200);

    const unknown = randomUUID();
    const foreign = await seedAsset(tenantIds.demo, 'admin@rede-demo.local');
    const removed = await labCover({ removed: true });
    const bodies: string[] = [];
    for (const [label, id] of [
      ['unknown', unknown],
      ['another tenant', foreign],
      ['removed', removed],
    ] as const) {
      const res = await save({ ...good, imageAssetId: id });
      const raw = await res.text();
      expect(res.status, label).toBe(404);
      const body = JSON.parse(raw) as Envelope & { error: { requestId?: string } };
      expect(body.error.code, label).toBe('NOT_FOUND');
      expect(body.error.details, label).toBeUndefined();
      const { requestId: _requestId, ...rest } = body.error;
      bodies.push(JSON.stringify(rest));
      // The raw upload object key never appears in an answer.
      expect(raw, label).not.toContain('banner-teste.webp');
    }
    expect(new Set(bodies).size, 'one body for all three').toBe(1);

    const wrongPurpose = await labCover({ purpose: 'post' });
    const processing = await labCover({ status: 'processing' });
    const video = await labCover({ kind: 'video' });
    for (const [label, id] of [
      ['wrong purpose', wrongPurpose],
      ['still processing', processing],
      ['wrong kind', video],
    ] as const) {
      const res = await save({ ...good, imageAssetId: id });
      expect(res.status, label).toBe(400);
      expect((await bannerWord(res)) ?? '', label).toBe('image_invalid');
    }
    // Nothing of the refused saves was written.
    expect((await stored(tenantIds.lab))?.image_asset_id).toBe(ready);

    // Positive control: another ready cover of this tenant replaces it; the old asset row is untouched.
    const replacement = await labCover();
    const replaced = await viewOf(await save({ ...good, imageAssetId: replacement }));
    expect(replaced.content.imageAssetId).toBe(replacement);
    const [old] = await adminSql<{ status: string; deleted_at: string | null }[]>`
      select status, deleted_at::text as deleted_at from public.media_assets where id = ${ready}::uuid`;
    expect(old).toEqual({ status: 'ready', deleted_at: null });
  });

  it('5. text and label: whitespace-only is stored null while off, an NFD text is stored NFC, line breaks fold to one space', async () => {
    const asset = await labCover();
    const blank = await viewOf(
      await save({ ...EMPTY, imageAssetId: asset, text: ' \t\r\n ', label: '   ' }),
    );
    expect(blank.content.text).toBeNull();
    expect(blank.content.label).toBeNull();
    const row = await stored(tenantIds.lab);
    expect(row?.text).toBeNull();
    expect(row?.action_label).toBeNull();

    const nfd = 'Promoção de vérao'; // c + cedilla, a + tilde, e + acute, all decomposed
    expect(nfd).not.toBe(nfd.normalize('NFC'));
    const composed = await viewOf(
      await save({ ...EMPTY, imageAssetId: asset, text: nfd, label: 'Ver\n\n  agora' }),
    );
    expect(composed.content.text).toBe(nfd.normalize('NFC'));
    expect(composed.content.label).toBe('Ver agora');
    expect((await stored(tenantIds.lab))?.text).toBe(nfd.normalize('NFC'));
  });

  it('6. a chosen destination kind with no value is stored as no kind while the banner is off, beside the same kinds with a value', async () => {
    const asset = await labCover();
    const base = full(asset);
    // The positive controls first: each kind with its value is stored as chosen.
    const page = await viewOf(
      await save({ ...base, destinationKind: 'page', pageKey: 'eventos', linkUrl: null }),
    );
    expect(page.content.destinationKind).toBe('page');
    expect((await stored(tenantIds.lab))?.page_key).toBe('eventos');
    const link = await viewOf(
      await save({
        ...base,
        destinationKind: 'link',
        pageKey: null,
        linkUrl: 'https://example.com/x',
      }),
    );
    expect(link.content.destinationKind).toBe('link');
    expect(await stored(tenantIds.lab)).toMatchObject({
      destination_kind: 'link',
      page_key: null,
      link_url: 'https://example.com/x',
    });
    // The value of the unchosen kind is dropped, so a row never holds a key and a link.
    const both = await viewOf(
      await save({
        ...base,
        destinationKind: 'page',
        pageKey: 'reels',
        linkUrl: 'https://example.com/y',
      }),
    );
    expect(both.content).toMatchObject({
      destinationKind: 'page',
      pageKey: 'reels',
      linkUrl: null,
    });
    expect(await stored(tenantIds.lab)).toMatchObject({ page_key: 'reels', link_url: null });

    const NO_KIND = { destination_kind: null, page_key: null, link_url: null };
    for (const [label, over] of [
      ['page with no key', { destinationKind: 'page', pageKey: null, linkUrl: null }],
      ['link with no address', { destinationKind: 'link', pageKey: null, linkUrl: null }],
      [
        'page with a link but no key',
        { destinationKind: 'page', pageKey: null, linkUrl: 'https://example.com/z' },
      ],
      [
        'link with a key but no address',
        { destinationKind: 'link', pageKey: 'eventos', linkUrl: null },
      ],
      [
        'no kind, with a key and a link',
        { destinationKind: null, pageKey: 'eventos', linkUrl: 'https://example.com/w' },
      ],
    ] as const) {
      const res = await save({ ...base, ...over });
      const view = await viewOf(res);
      expect(view.content.destinationKind, label).toBeNull();
      expect(view.content.pageKey, label).toBeNull();
      expect(view.content.linkUrl, label).toBeNull();
      expect(await stored(tenantIds.lab), label).toMatchObject(NO_KIND);
    }
  });

  it('7. the same chosen-kind bodies against a banner that is ON are refused with their ordered word and the row is unchanged', async () => {
    const asset = await labCover();
    const complete = full(asset);
    await plantBanner(tenantIds.lab, complete, true);
    const before = await stored(tenantIds.lab);
    expect(before?.enabled).toBe(true);
    for (const [word, over] of [
      ['page_required', { destinationKind: 'page', pageKey: null, linkUrl: null }],
      ['link_required', { destinationKind: 'link', pageKey: null, linkUrl: null }],
      [
        'incomplete',
        { destinationKind: null, pageKey: 'eventos', linkUrl: 'https://example.com/w' },
      ],
      ['incomplete', { destinationKind: null, pageKey: null, linkUrl: null }],
    ] as const) {
      const res = await save({ ...complete, ...over });
      expect(res.status, word).toBe(400);
      expect(await bannerWord(res), word).toBe(word);
      expect(await stored(tenantIds.lab), word).toEqual(before);
    }
    // The first failing part, in the order image, text, label, destination.
    let body: Content = { ...EMPTY };
    for (const [word, patch] of [
      ['image_required', { imageAssetId: asset }],
      ['text_required', { text: 'Texto' }],
      ['label_required', { label: 'Ver' }],
      ['incomplete', { destinationKind: 'link' as const }],
      ['link_required', { linkUrl: 'https://example.com/ok' }],
    ] as const) {
      const res = await save(body);
      expect(res.status, word).toBe(400);
      expect(await bannerWord(res), word).toBe(word);
      body = { ...body, ...patch };
    }
    // Positive control: with the last part in place the same body saves into the ON banner.
    const saved = await viewOf(await save(body));
    expect(saved.enabled).toBe(true);
    expect(saved.content.linkUrl).toBe('https://example.com/ok');
    await clearBanner(tenantIds.lab);
  });

  it('8. an empty string for the key is a 400 and for the address never a 500', async () => {
    const asset = await labCover();
    const good = full(asset);
    const emptyKey = await save({ ...good, pageKey: '' });
    expect(emptyKey.status).toBe(400);
    expect(await bannerWord(emptyKey)).toBe('page_invalid');
    // The shared contract (12.9-02) stores a blank address as null, so a chosen link with an empty address is the
    // "no address" case: stored as no kind while off, `link_required` while on. Never a 500 either way.
    const emptyLink = await save({ ...good, destinationKind: 'link', pageKey: null, linkUrl: '' });
    expect(emptyLink.status).toBe(200);
    expect((await viewOf(emptyLink)).content.destinationKind).toBeNull();
    await plantBanner(tenantIds.lab, good, true);
    const onEmpty = await save({ ...good, destinationKind: 'link', pageKey: null, linkUrl: '' });
    expect(onEmpty.status).toBe(400);
    expect(await bannerWord(onEmpty)).toBe('link_required');
    await clearBanner(tenantIds.lab);
  });

  it('9. the guards: member and support are 403 FORBIDDEN, no session 401, social off and feed off 404 MODULE_DISABLED, the wrong host 403 TENANT_HOST_MISMATCH, beside the admin 200', async () => {
    const asset = await labCover();
    const body = full(asset);
    await clearBanner(tenantIds.lab);
    for (const [label, token] of [
      ['member', tokens.labMember],
      ['support', tokens.labSupport],
    ] as const) {
      const res = await save(body, token);
      expect(res.status, label).toBe(403);
      expect((await envelope(res)).error.code, label).toBe('FORBIDDEN');
    }
    const anonymous = await save(body, '');
    expect(anonymous.status).toBe(401);
    expect(await rowCount(tenantIds.lab)).toBe(0);

    // social is OFF for rede-demo in the seed: its own admin on its own host.
    const demoOff = await save(body, tokens.demoAdmin, HOSTS.demo);
    expect(demoOff.status).toBe(404);
    expect((await envelope(demoOff)).error.code).toBe('MODULE_DISABLED');
    expect(await rowCount(tenantIds.demo)).toBe(0);

    await withLabModule('social', false, async () => {
      const res = await save(body);
      expect(res.status).toBe(404);
      expect((await envelope(res)).error.code).toBe('MODULE_DISABLED');
    });
    await withLabModule('feed', false, async () => {
      const res = await save(body);
      expect(res.status).toBe(404);
      expect((await envelope(res)).error.code).toBe('MODULE_DISABLED');
    });
    expect(await rowCount(tenantIds.lab)).toBe(0);

    // A session of the other tenant on this host.
    const wrongHost = await save(body, tokens.demoAdmin, HOSTS.lab);
    expect(wrongHost.status).toBe(403);
    expect((await envelope(wrongHost)).error.code).toBe('TENANT_HOST_MISMATCH');
    expect(await rowCount(tenantIds.lab)).toBe(0);

    // Positive control: the lab admin on the lab host saves.
    expect((await save(body)).status).toBe(200);
    expect(await rowCount(tenantIds.lab)).toBe(1);
  });
});

describe('12.9-03 the switch: PUT /v1/social/admin/explorar-banner/enabled', () => {
  it('10. on with a complete saved banner is 200 and showing, off keeps every saved part, repeats answer the same', async () => {
    await clearBanner(tenantIds.lab);
    const asset = await labCover();
    const body = full(asset);
    expect((await save(body)).status).toBe(200);
    const on = await flip(true);
    expect(on.headers.get('cache-control')).toBe('no-store');
    const onRaw = await on.text();
    expect(on.status, onRaw).toBe(200);
    const onView = explorarBannerAdminAnswerSchema.parse(JSON.parse(onRaw));
    expect(onView).toMatchObject({ enabled: true, showing: true, reason: null, content: body });
    expect((await stored(tenantIds.lab))?.enabled).toBe(true);
    // Twice answers the same.
    expect(await (await flip(true)).text()).toBe(onRaw);
    expect(await rowCount(tenantIds.lab)).toBe(1);

    const off = await flip(false);
    const offRaw = await off.text();
    expect(off.status, offRaw).toBe(200);
    expect(JSON.parse(offRaw)).toMatchObject({ enabled: false, showing: false, content: body });
    expect(await stored(tenantIds.lab)).toMatchObject({
      enabled: false,
      image_asset_id: asset,
      text: body.text,
      action_label: body.label,
      destination_kind: 'page',
      page_key: 'eventos',
    });
    // A second off answers success and the same body.
    expect(await (await flip(false)).text()).toBe(offRaw);
    await clearBanner(tenantIds.lab);
  });

  it('11. on with any single part missing is `incomplete` and the row stays off; a tenant with no row is `incomplete` too', async () => {
    const asset = await labCover();
    const good = full(asset);
    // The positive control first: the complete draft turns on.
    expect((await save(good)).status).toBe(200);
    expect((await flip(true)).status).toBe(200);
    expect((await flip(false)).status).toBe(200);
    for (const [label, over] of [
      ['image', { imageAssetId: null }],
      ['text', { text: null }],
      ['label', { label: null }],
      ['destination kind', { destinationKind: null, pageKey: null, linkUrl: null }],
      // A draft saved with a page kind and no key is stored as a null kind (the stored shape), so it is missing too.
      ['page kind with no key', { destinationKind: 'page', pageKey: null }],
      ['link kind with no address', { destinationKind: 'link', pageKey: null, linkUrl: null }],
    ] as const) {
      expect((await save({ ...good, ...over })).status, `${label}: draft saved`).toBe(200);
      const before = await stored(tenantIds.lab);
      const res = await flip(true);
      expect(res.status, label).toBe(400);
      const envelopeBody = await envelope(res);
      expect(envelopeBody.error.code, label).toBe('VALIDATION_FAILED');
      expect(envelopeBody.error.details?.banner, label).toBe('incomplete');
      expect(await stored(tenantIds.lab), `${label}: unchanged`).toEqual(before);
      expect(before?.enabled, label).toBe(false);
    }
    // No row at all: the refusal leaves no shell row behind (the transaction rolls back).
    await clearBanner(tenantIds.lab);
    const none = await flip(true);
    expect(none.status).toBe(400);
    expect(await bannerWord(none)).toBe('incomplete');
    expect(await rowCount(tenantIds.lab)).toBe(0);
    // Turning off with no row answers success.
    expect((await flip(false)).status).toBe(200);
    await clearBanner(tenantIds.lab);
  });

  it('12. on with the page’s module off is accepted: on but not showing, with the reason; it shows again when the module returns', async () => {
    const asset = await labCover();
    expect((await save(full(asset))).status).toBe(200);
    await withLabModule('events', false, async () => {
      const on = await flip(true);
      const view = await viewOf(on);
      expect(view).toMatchObject({ enabled: true, showing: false, reason: 'page_off' });
      expect(view.pages.find((p) => p.key === 'eventos')?.available).toBe(false);
      expect((await stored(tenantIds.lab))?.enabled).toBe(true);
    });
    const back = await viewOf(await flip(true));
    expect(back).toMatchObject({ enabled: true, showing: true, reason: null });
    await clearBanner(tenantIds.lab);
  });

  it('13. a link destination shows whatever the modules say; the guards of the switch are the guards of the save', async () => {
    const asset = await labCover();
    const link = full(asset, {
      destinationKind: 'link',
      pageKey: null,
      linkUrl: 'https://example.com/x',
    });
    expect((await save(link)).status).toBe(200);
    await withLabModule('events', false, async () => {
      expect(await viewOf(await flip(true))).toMatchObject({
        enabled: true,
        showing: true,
        reason: null,
      });
    });
    expect((await flip(false)).status).toBe(200);

    for (const [label, token] of [
      ['member', tokens.labMember],
      ['support', tokens.labSupport],
    ] as const) {
      const res = await flip(true, token);
      expect(res.status, label).toBe(403);
      expect((await envelope(res)).error.code, label).toBe('FORBIDDEN');
    }
    expect((await flip(true, '')).status).toBe(401);
    await withLabModule('social', false, async () => {
      const res = await flip(true);
      expect(res.status).toBe(404);
      expect((await envelope(res)).error.code).toBe('MODULE_DISABLED');
    });
    await withLabModule('feed', false, async () => {
      const res = await flip(true);
      expect(res.status).toBe(404);
      expect((await envelope(res)).error.code).toBe('MODULE_DISABLED');
    });
    const wrongHost = await flip(true, tokens.demoAdmin, HOSTS.lab);
    expect(wrongHost.status).toBe(403);
    expect((await envelope(wrongHost)).error.code).toBe('TENANT_HOST_MISMATCH');
    const demoOff = await flip(true, tokens.demoAdmin, HOSTS.demo);
    expect(demoOff.status).toBe(404);
    expect((await envelope(demoOff)).error.code).toBe('MODULE_DISABLED');
    // None of the refused calls switched the banner on; the admin's own 200 is the positive control.
    expect((await stored(tenantIds.lab))?.enabled).toBe(false);
    expect((await flip(true)).status).toBe(200);
    expect((await stored(tenantIds.lab))?.enabled).toBe(true);
    await clearBanner(tenantIds.lab);
  });

  it('14. the switch body is exactly { enabled: boolean }', async () => {
    for (const bad of [{}, { enabled: 'yes' }, { enabled: true, extra: 1 }, { enabled: null }]) {
      const res = await call('PUT', `${SAVE}/enabled`, tokens.labAdmin, bad);
      expect(res.status, JSON.stringify(bad)).toBe(400);
      expect((await envelope(res)).error.code).toBe('VALIDATION_FAILED');
    }
    expect(await rowCount(tenantIds.lab)).toBe(0);
  });
});

describe('12.9-03 the matrix: concurrency, ordering, newly chosen only, boundaries and storability', () => {
  it('15. two parallel saves with different whole bodies end as exactly one of them; two parallel first writes leave one row', async () => {
    await clearBanner(tenantIds.lab);
    const asset = await labCover();
    const a = full(asset, { text: 'Corrida A', label: 'Ver A', pageKey: 'eventos' });
    const b = full(asset, {
      text: 'Corrida B',
      label: 'Ver B',
      destinationKind: 'link',
      pageKey: null,
      linkUrl: 'https://example.com/b',
    });
    const asStored = (body: Content): StoredRow => ({
      enabled: false,
      image_asset_id: body.imageAssetId,
      text: body.text,
      action_label: body.label,
      destination_kind: body.destinationKind,
      page_key: body.destinationKind === 'page' ? body.pageKey : null,
      link_url: body.destinationKind === 'link' ? body.linkUrl : null,
    });
    // Two first writes at the same moment for a tenant with NO row: two 200 and one row.
    for (let round = 0; round < 5; round++) {
      await clearBanner(tenantIds.lab);
      const [first, second] = await Promise.all([save(a), save(b)]);
      expect([first.status, second.status], `round ${round}`).toEqual([200, 200]);
      expect(await rowCount(tenantIds.lab), `round ${round}: one row`).toBe(1);
      const row = await stored(tenantIds.lab);
      expect(
        [asStored(a), asStored(b)],
        `round ${round}: one whole body, never a mix`,
      ).toContainEqual(row);
    }
    // Two saves on an existing row, repeatedly.
    for (let round = 0; round < 5; round++) {
      const [first, second] = await Promise.all([save(round % 2 ? a : b), save(round % 2 ? b : a)]);
      expect([first.status, second.status]).toEqual([200, 200]);
      expect([asStored(a), asStored(b)], `existing row, round ${round}`).toContainEqual(
        await stored(tenantIds.lab),
      );
    }
    // A save racing a switch ends coherent: no 500, and the CHECK of the table never fires.
    await save(a);
    for (let round = 0; round < 5; round++) {
      const statuses = await Promise.all([
        save(round % 2 ? a : b),
        flip(true),
        save(b),
        flip(false),
      ]);
      for (const res of statuses) expect([200, 400], `race round ${round}`).toContain(res.status);
      const row = await stored(tenantIds.lab);
      expect(row, 'the row exists').not.toBeNull();
      if (row?.enabled) {
        expect(
          row.image_asset_id && row.text && row.action_label && row.destination_kind,
        ).toBeTruthy();
      }
    }
    await clearBanner(tenantIds.lab);
  });

  it('16. the first failing word, in the order image, text, label, destination; page_invalid wins over page_unavailable', async () => {
    const asset = await labCover();
    await plantBanner(tenantIds.lab, full(asset), true);
    // Every part wrong at once on a banner that is ON: image first; each defect removed moves the word down the order.
    const worst = { ...EMPTY, destinationKind: 'page', pageKey: 'loja' } as const;
    // Each entry is the word the body must answer and the one defect that is removed afterwards.
    const steps: [string, Partial<Content>][] = [
      ['image_required', { imageAssetId: asset }],
      ['text_required', { text: 'Texto' }],
      ['label_required', { label: 'Ver' }],
      ['page_unavailable', {}],
    ];
    let body: Content = { ...worst };
    for (const [word, patch] of steps) {
      const res = await save(body);
      expect(res.status, word).toBe(400);
      expect(await bannerWord(res), word).toBe(word);
      body = { ...body, ...patch };
    }
    // The last defect removed: the same body with a key that is on saves.
    expect((await save({ ...body, pageKey: 'reels' })).status).toBe(200);
    // page_invalid is decided before page_unavailable and before the row is read.
    const invalid = await save({ ...body, pageKey: 'lojas' });
    expect(await bannerWord(invalid)).toBe('page_invalid');
    await clearBanner(tenantIds.lab);
  });

  it('17. newly chosen only: the stored key whose module is now off is re-saved, a new or changed key is page_unavailable', async () => {
    const asset = await labCover();
    expect((await save(full(asset, { pageKey: 'eventos' }))).status).toBe(200);
    await withLabModule('events', false, async () => {
      // Re-saving the stored key with a different text passes.
      const same = await save(
        full(asset, { pageKey: 'eventos', text: 'Texto editado com a página desligada' }),
      );
      expect(same.status, await same.clone().text()).toBe(200);
      const view = await viewOf(same);
      expect(view.content.text).toBe('Texto editado com a página desligada');
      expect(view.pages.find((p) => p.key === 'eventos')?.available).toBe(false);
      // A CHANGED key whose module is off is refused (loja is off), and so is another off key.
      const changed = await save(full(asset, { pageKey: 'loja' }));
      expect(await bannerWord(changed)).toBe('page_unavailable');
      // A changed key whose module is on passes (reels).
      expect((await save(full(asset, { pageKey: 'reels' }))).status).toBe(200);
      // `eventos` chosen AFRESH (the stored destination is now `reels`) is refused while events is off.
      const afresh = await save(full(asset, { pageKey: 'eventos' }));
      expect(await bannerWord(afresh)).toBe('page_unavailable');
      // …and also when the stored destination was a link.
      expect(
        (
          await save(
            full(asset, {
              destinationKind: 'link',
              pageKey: null,
              linkUrl: 'https://example.com/ok',
            }),
          )
        ).status,
      ).toBe(200);
      expect(await bannerWord(await save(full(asset, { pageKey: 'eventos' })))).toBe(
        'page_unavailable',
      );
    });
    // Positive control: with the module back the same key is accepted.
    expect((await save(full(asset, { pageKey: 'eventos' }))).status).toBe(200);
    await clearBanner(tenantIds.lab);
  });

  it('18. the image: the stored id is not re-resolved when it comes back unchanged, a different id always is; the old asset is untouched', async () => {
    const asset = await labCover();
    expect((await save(full(asset))).status).toBe(200);
    // The stored asset is removed after it was saved: the write path still works for the unchanged id.
    await adminSql`update public.media_assets set deleted_at = now() where id = ${asset}::uuid`;
    const kept = await save(full(asset, { text: 'Imagem removida depois de salva' }));
    expect(kept.status, await kept.clone().text()).toBe(200);
    expect((await viewOf(kept)).content.imageAssetId).toBe(asset);
    // A different removed id is the bare 404 (not re-used), a different ready one replaces it.
    expect(
      (await save(full(asset, { imageAssetId: await labCover({ removed: true }) }))).status,
    ).toBe(404);
    const next = await labCover();
    expect((await viewOf(await save(full(next)))).content.imageAssetId).toBe(next);
    const [old] = await adminSql<{ status: string; kind: string; purpose: string }[]>`
      select status, kind, purpose from public.media_assets where id = ${asset}::uuid`;
    expect(old).toEqual({ status: 'ready', kind: 'image', purpose: 'cover' });
    await clearBanner(tenantIds.lab);
  });

  it('19. the limits: exactly 140 and 24 code points save, turn on and are stored whole; one more is refused; counted after normalisation', async () => {
    const asset = await labCover();
    const text140 = 'é'.repeat(140);
    const label24 = 'ú'.repeat(24);
    const res = await save(full(asset, { text: text140, label: label24 }));
    expect((await viewOf(res)).content).toMatchObject({ text: text140, label: label24 });
    expect(await stored(tenantIds.lab)).toMatchObject({ text: text140, action_label: label24 });
    expect((await viewOf(await flip(true))).enabled).toBe(true);
    // Code points, not UTF-16 units: 140 astral characters pass, 141 do not.
    const astral = '😀'.repeat(140);
    expect((await save(full(asset, { text: astral }))).status).toBe(200);
    expect((await stored(tenantIds.lab))?.text).toBe(astral);
    expect(await bannerWord(await save(full(asset, { text: '😀'.repeat(141) })))).toBe(
      'text_too_long',
    );
    expect(await bannerWord(await save(full(asset, { label: 'ú'.repeat(25) })))).toBe(
      'label_too_long',
    );
    // Decomposed (NFD) letters count after composition: 140 passes whether it arrives composed or not.
    const decomposed = 'e\u0301'.repeat(140);
    expect([...decomposed].length).toBe(280);
    expect((await save(full(asset, { text: decomposed }))).status).toBe(200);
    expect((await stored(tenantIds.lab))?.text).toBe('é'.repeat(140));
    // The stored row still ON and whole after the refusals above.
    expect((await stored(tenantIds.lab))?.enabled).toBe(true);
    await clearBanner(tenantIds.lab);
  });

  it('20. every write answers no-store and none of updatedAt, createdAt, editor, views or clicks', async () => {
    const asset = await labCover();
    await clearBanner(tenantIds.lab);
    for (const res of [await save(full(asset)), await flip(true), await flip(false)]) {
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const raw = await res.text();
      for (const key of ['updatedAt', 'createdAt', 'editor', 'views', 'clicks', 'updated_at']) {
        expect(raw, key).not.toContain(key);
      }
    }
    await clearBanner(tenantIds.lab);
  });

  it('21. storability: no body accepted while the banner is off can reach SQLSTATE 23514 (never a 500), and the stored row has the stated shape', async () => {
    await clearBanner(tenantIds.lab);
    const asset = await labCover();
    const blanks = [
      '',
      ' ',
      '\t',
      '\r\n',
      '\u00a0',
      '\u2028',
      '\u0085',
      ' \t\r\n\u00a0\u2028\u0085 ',
    ];
    const nfd141 = `e\u0301${'a'.repeat(139)}`;
    expect([...nfd141].length).toBe(141);
    expect([...nfd141.normalize('NFC')].length).toBe(140);
    const textVariants: (string | null)[] = [null, ...blanks, nfd141, 'Texto normal'];
    const labelVariants: (string | null)[] = [null, ...blanks, 'Ver'];
    const destinations: Pick<Content, 'destinationKind' | 'pageKey' | 'linkUrl'>[] = [];
    for (const kind of ['page', 'link', null] as const) {
      for (const pageKey of [null, 'eventos', 'reels']) {
        for (const linkUrl of [null, 'https://example.com/d']) {
          destinations.push({ destinationKind: kind, pageKey, linkUrl });
        }
      }
    }
    const words = new Set<string>();
    let accepted = 0;
    const attempt = async (body: Content, label: string) => {
      const res = await save(body);
      expect(res.status, `${label}: ${JSON.stringify(body)}`).not.toBe(500);
      if (res.status === 200) {
        accepted++;
        const row = await stored(tenantIds.lab);
        const wantsPage = body.destinationKind === 'page' && body.pageKey !== null;
        const wantsLink = body.destinationKind === 'link' && body.linkUrl !== null;
        expect(row, label).toMatchObject({
          destination_kind: wantsPage ? 'page' : wantsLink ? 'link' : null,
          page_key: wantsPage ? body.pageKey : null,
          link_url: wantsLink ? body.linkUrl : null,
        });
        // No text or label that survived is blank: the table's own CHECK says the same.
        expect(row?.text == null || row.text.trim().length > 0, label).toBe(true);
      } else {
        expect(res.status, label).toBe(400);
        const word = await bannerWord(res);
        expect(SOCIAL_BANNER_ISSUE_SET.has(String(word)), `${label}: word ${String(word)}`).toBe(
          true,
        );
        words.add(String(word));
      }
    };
    for (const destination of destinations) {
      await attempt(
        { ...EMPTY, imageAssetId: asset, text: 'Texto', label: 'Ver', ...destination },
        'destination',
      );
    }
    for (const text of textVariants) {
      await attempt(full(asset, { text }), `text ${JSON.stringify(text)}`);
    }
    for (const label of labelVariants) {
      await attempt(full(asset, { label }), `label ${JSON.stringify(label)}`);
    }
    expect(accepted, 'the table is not vacuous: many bodies were accepted').toBeGreaterThan(20);
    // The only 400 the off-state matrix may produce is a page the tenant has not got (loja is not in it) or none.
    expect([...words]).toEqual([]);
    await clearBanner(tenantIds.lab);
  });
});

/* ── 12.9-04: the READ half (BANNER-12..18; D-946, D-947, D-952..D-954, D-956, D-958) ───────────────────────────── */

const MEMBER_READ = '/v1/social/explorar-banner';
const ADMIN_READ = '/v1/social/admin/explorar-banner';
type MemberBanner = {
  imageAssetId: string;
  text: string;
  label: string;
  href: string;
  external: boolean;
};

const read = (token: string | null, host: string = HOSTS.lab) =>
  call('GET', MEMBER_READ, token, undefined, host);
const readAdmin = (token: string | null, host: string = HOSTS.lab) =>
  call('GET', ADMIN_READ, token, undefined, host);

/** The member answer as raw text and parsed, with the status asserted. */
async function memberBody(res: Response): Promise<{ raw: string; banner: MemberBanner | null }> {
  const raw = await res.text();
  expect(res.status, raw).toBe(200);
  expect(res.headers.get('cache-control'), 'no-store').toBe('no-store');
  const parsed = JSON.parse(raw) as { banner: MemberBanner | null };
  expect(Object.keys(parsed), 'the answer has the one key banner').toEqual(['banner']);
  return { raw, banner: parsed.banner };
}

/** Sum of `calls` over the statements whose text matches `pattern` since the last reset (a filtered sum, never a total). */
async function callsOn(pattern: string): Promise<number> {
  const [measured] = await adminSql<{ calls: number }[]>`
    select coalesce(sum(calls), 0)::int as calls from pg_stat_statements where query ~ ${pattern}`;
  return measured?.calls ?? 0;
}

describe('12.9-04 tracer: a member’s Explorar asks for the banner', () => {
  it('22. a member and the tenant admin (who holds moderation.manage, the moderator of this seed) read an enabled page banner: the whole body is exactly the five keys with the closed list’s path', async () => {
    await clearBanner(tenantIds.lab);
    const asset = await labCover();
    await plantBanner(tenantIds.lab, full(asset), true);
    const expected = {
      imageAssetId: asset,
      text: 'Conheça a programação do mês',
      label: 'Ver eventos',
      href: '/eventos',
      external: false,
    };
    for (const [who, token] of [
      ['member', tokens.labMember],
      ['admin (moderator)', tokens.labAdmin],
    ] as const) {
      const { raw, banner } = await memberBody(await read(token));
      expect(banner, who).toEqual(expected);
      expect(Object.keys(banner ?? {}).sort(), who).toEqual(
        ['external', 'href', 'imageAssetId', 'label', 'text'].sort(),
      );
      // The page key, the stored kind, the switch and any timestamp or editor never reach the card.
      for (const leaked of ['pageKey', 'destinationKind', 'enabled', 'linkUrl', 'updatedAt']) {
        expect(raw, `${who}: ${leaked}`).not.toContain(leaked);
      }
      expect(raw, who).not.toContain('"eventos"');
    }
    await clearBanner(tenantIds.lab);
  });

  it('23. a link banner answers the stored https address, external true, and never a path', async () => {
    const asset = await labCover();
    await plantBanner(
      tenantIds.lab,
      full(asset, {
        destinationKind: 'link',
        pageKey: null,
        linkUrl: 'https://example.com/colecao',
      }),
      true,
    );
    const { banner } = await memberBody(await read(tokens.labMember));
    expect(banner).toEqual({
      imageAssetId: asset,
      text: 'Conheça a programação do mês',
      label: 'Ver eventos',
      href: 'https://example.com/colecao',
      external: true,
    });
    await clearBanner(tenantIds.lab);
  });

  it('24. nothing to show is a 200 `{ banner: null }`, never a 404: no row, and a complete banner that is off', async () => {
    await clearBanner(tenantIds.lab);
    const empty = await memberBody(await read(tokens.labMember));
    expect(empty.raw).toBe('{"banner":null}');
    const asset = await labCover();
    await plantBanner(tenantIds.lab, full(asset), false);
    const off = await memberBody(await read(tokens.labMember));
    expect(off.raw).toBe('{"banner":null}');
    // Positive control: the same row switched on shows.
    await adminSql`
      update public.social_explorar_banner set enabled = true where tenant_id = ${tenantIds.lab}::uuid`;
    expect((await memberBody(await read(tokens.labMember))).banner?.href).toBe('/eventos');
    await clearBanner(tenantIds.lab);
  });

  it('25. the guards: support is 403 FORBIDDEN, no session 401, social off and feed off are 404 MODULE_DISABLED, the wrong host is 403 TENANT_HOST_MISMATCH, beside the member 200', async () => {
    const asset = await labCover();
    await plantBanner(tenantIds.lab, full(asset), true);
    const support = await read(tokens.labSupport);
    expect(support.status).toBe(403);
    expect((await envelope(support)).error.code).toBe('FORBIDDEN');
    const anonymous = await read(null);
    expect(anonymous.status).toBe(401);
    await withLabModule('social', false, async () => {
      const res = await read(tokens.labMember);
      expect(res.status).toBe(404);
      expect((await envelope(res)).error.code).toBe('MODULE_DISABLED');
    });
    await withLabModule('feed', false, async () => {
      const res = await read(tokens.labMember);
      expect(res.status).toBe(404);
      expect((await envelope(res)).error.code).toBe('MODULE_DISABLED');
    });
    // A session of the other tenant on this host, and the lab member on the demo host.
    const wrongHost = await read(tokens.demoAdmin, HOSTS.lab);
    expect(wrongHost.status).toBe(403);
    expect((await envelope(wrongHost)).error.code).toBe('TENANT_HOST_MISMATCH');
    // Positive control: the member on the lab host reads the banner.
    expect((await memberBody(await read(tokens.labMember))).banner).not.toBeNull();
    await clearBanner(tenantIds.lab);
  });

  it('26. the read costs ONE statement on the banner table and none on a feed table or media_assets, with a row and without one', async () => {
    const asset = await labCover();
    for (const [label, plant] of [
      ['with an enabled row', true],
      ['with no row', false],
    ] as const) {
      await clearBanner(tenantIds.lab);
      if (plant) await plantBanner(tenantIds.lab, full(asset), true);
      // Cold flags cache: the module set is read in ITS OWN lane before the banner's, one after the other, never nested.
      moduleFlags.invalidate(tenantIds.lab);
      await adminSql`select pg_stat_statements_reset()`;
      const cold = await memberBody(await read(tokens.labMember));
      expect(cold.banner !== null, label).toBe(plant);
      expect(await callsOn('social_explorar_banner'), `${label}: cold, one banner statement`).toBe(
        1,
      );
      expect(
        await callsOn('set local role authenticated'),
        `${label}: cold, the flags lane then the banner lane`,
      ).toBe(2);
      // Warm cache: the whole read is ONE tenant-lane transaction (one switch to the `authenticated` role).
      await adminSql`select pg_stat_statements_reset()`;
      const { banner } = await memberBody(await read(tokens.labMember));
      expect(banner !== null, label).toBe(plant);
      const bannerCalls = await callsOn('social_explorar_banner');
      expect(bannerCalls, `${label}: the floor, so a zero cannot pass vacuously`).toBeGreaterThan(
        0,
      );
      expect(bannerCalls, `${label}: the ceiling`).toBeLessThanOrEqual(1);
      expect(await callsOn('feed_(posts|post_media|comments|likes|link_previews)'), label).toBe(0);
      expect(await callsOn('media_assets'), `${label}: no join on the image`).toBe(0);
      expect(
        await callsOn('set local role authenticated'),
        `${label}: one tenant transaction`,
      ).toBe(1);
    }
    await clearBanner(tenantIds.lab);
  });
});

/** The whole row as the database holds it, timestamps included: a byte-level "nothing changed" witness. */
async function rowFingerprint(tenantId: string): Promise<string | null> {
  const [row] = await adminSql<{ j: string }[]>`
    select to_jsonb(b)::text as j from public.social_explorar_banner b where b.tenant_id = ${tenantId}::uuid`;
  return row?.j ?? null;
}

const noStore = (res: Response, label: string) =>
  expect(res.headers.get('cache-control'), `${label}: no-store`).toBe('no-store');

describe('12.9-04 the admin read and the cross-cutting proofs', () => {
  it('27. drop and return: a page banner whose module is switched off vanishes for members and returns with the module, the stored row byte-identical, the admin told why; a link is never dropped', async () => {
    await clearBanner(tenantIds.lab);
    const asset = await labCover();
    await plantBanner(tenantIds.lab, full(asset), true);
    const before = await rowFingerprint(tenantIds.lab);

    // The module is on: the member sees it and the admin view says showing.
    expect((await memberBody(await read(tokens.labMember))).banner?.href).toBe('/eventos');
    const onView = await viewOf(await readAdmin(tokens.labAdmin));
    expect(onView).toMatchObject({ enabled: true, showing: true, reason: null });
    expect(onView.pages.find((p) => p.key === 'eventos')?.available).toBe(true);

    await withLabModule('events', false, async () => {
      // Dropped for the member, with the same `{ banner: null }` a missing banner answers (no module-state oracle).
      const dropped = await memberBody(await read(tokens.labMember));
      expect(dropped.raw).toBe('{"banner":null}');
      // The admin sees why; the content is still there.
      const offView = await viewOf(await readAdmin(tokens.labAdmin));
      expect(offView).toMatchObject({ enabled: true, showing: false, reason: 'page_off' });
      expect(offView.pages.find((p) => p.key === 'eventos')?.available).toBe(false);
      expect(offView.content).toEqual(full(asset));
      // Nothing was deleted or changed by the read-time drop.
      expect(await rowFingerprint(tenantIds.lab), 'the row is byte-identical while dropped').toBe(
        before,
      );
    });

    // The module is back: the banner returns with no admin action and the same row.
    const back = await memberBody(await read(tokens.labMember));
    expect(back.banner?.href).toBe('/eventos');
    expect(await rowFingerprint(tenantIds.lab), 'the row is byte-identical after').toBe(before);

    // A link banner has no page: no module switch drops it.
    await plantBanner(
      tenantIds.lab,
      full(asset, {
        destinationKind: 'link',
        pageKey: null,
        linkUrl: 'https://example.com/ofertas',
      }),
      true,
    );
    await withLabModule('events', false, async () => {
      expect((await memberBody(await read(tokens.labMember))).banner?.href).toBe(
        'https://example.com/ofertas',
      );
      expect(await viewOf(await readAdmin(tokens.labAdmin))).toMatchObject({
        showing: true,
        reason: null,
      });
    });
    await clearBanner(tenantIds.lab);
  });

  it('28. a switched-on banner whose page module is off from the start is dropped and the admin read says so; a page that is `store` (off in the seed) reads available false while `eventos` reads true', async () => {
    const asset = await labCover();
    // Saved while `store` was on, then the module went off: a row the save refuses today but the read must survive.
    await withLabModule('store', true, async () => {
      await clearBanner(tenantIds.lab);
      await plantBanner(tenantIds.lab, full(asset, { pageKey: 'loja' }), true);
      const shown = await memberBody(await read(tokens.labMember));
      expect(shown.banner?.href).toBe('/loja');
    });
    // `withLabModule` put `store` back off.
    const dropped = await memberBody(await read(tokens.labMember));
    expect(dropped.raw).toBe('{"banner":null}');
    const view = await viewOf(await readAdmin(tokens.labAdmin));
    expect(view).toMatchObject({ enabled: true, showing: false, reason: 'page_off' });
    expect(Object.fromEntries(view.pages.map((p) => [p.key, p.available]))).toEqual({
      loja: false,
      eventos: true,
      cursos: false,
      comunidades: false,
      reels: true,
    });
    expect(view.pages.map((p) => p.key)).toEqual(EXPLORAR_BANNER_PAGES.map((p) => p.key));
    await clearBanner(tenantIds.lab);
  });

  it('29. read-your-writes: a read right after a save and after a switch sees the new state, two reads with no write between are byte-identical, and reading changes nothing', async () => {
    await clearBanner(tenantIds.lab);
    const asset = await labCover();
    await plantBanner(tenantIds.lab, full(asset), true);

    const first = await memberBody(await read(tokens.labMember));
    const second = await memberBody(await read(tokens.labMember));
    expect(second.raw, 'two reads, one body').toBe(first.raw);
    const adminFirst = await (await readAdmin(tokens.labAdmin)).text();
    const adminSecond = await (await readAdmin(tokens.labAdmin)).text();
    expect(adminSecond, 'two admin reads, one body').toBe(adminFirst);

    // After a save (whole body, banner ON): the very next read has the new text and label.
    const saved = await save(full(asset, { text: 'Texto salvo agora', label: 'Abrir já' }));
    expect(saved.status, await saved.clone().text()).toBe(200);
    const afterSave = await memberBody(await read(tokens.labMember));
    expect(afterSave.banner).toMatchObject({ text: 'Texto salvo agora', label: 'Abrir já' });
    expect((await viewOf(await readAdmin(tokens.labAdmin))).content.text).toBe('Texto salvo agora');

    // After a switch off and on: the next read is empty, then the banner.
    expect((await flip(false)).status).toBe(200);
    expect((await memberBody(await read(tokens.labMember))).raw).toBe('{"banner":null}');
    expect((await flip(true)).status).toBe(200);
    expect((await memberBody(await read(tokens.labMember))).banner?.text).toBe('Texto salvo agora');

    // Reading N times changes nothing (no read writes, not even the shell row of a tenant without one).
    const witness = await rowFingerprint(tenantIds.lab);
    for (let i = 0; i < 10; i++) {
      await memberBody(await read(tokens.labMember));
      await readAdmin(tokens.labAdmin);
    }
    expect(await rowFingerprint(tenantIds.lab), 'ten reads, same row').toBe(witness);
    await clearBanner(tenantIds.lab);
    for (let i = 0; i < 3; i++) {
      await memberBody(await read(tokens.labMember));
      expect((await readAdmin(tokens.labAdmin)).status).toBe(200);
    }
    expect(await rowCount(tenantIds.lab), 'reads never create the shell row').toBe(0);
  });

  it('30. a read racing a save returns the whole old banner or the whole new one, never a mix', async () => {
    await clearBanner(tenantIds.lab);
    const asset = await labCover();
    const oldBody = full(asset, { text: 'Texto antigo inteiro', label: 'Antigo' });
    const newBody = full(asset, { text: 'Texto novo inteiro', label: 'Novo' });
    await plantBanner(tenantIds.lab, oldBody, true);
    const whole = new Set(['Texto antigo inteiro|Antigo', 'Texto novo inteiro|Novo']);
    for (let round = 0; round < 8; round++) {
      const target = round % 2 === 0 ? newBody : oldBody;
      const results = await Promise.all([
        save(target),
        ...Array.from({ length: 6 }, () => read(tokens.labMember)),
      ]);
      const [saveRes, ...reads] = results;
      expect(saveRes?.status, `round ${round}: the save`).toBe(200);
      for (const res of reads) {
        const { banner } = await memberBody(res);
        expect(banner, `round ${round}`).not.toBeNull();
        expect(
          whole.has(`${banner?.text}|${banner?.label}`),
          `round ${round}: ${banner?.text}`,
        ).toBe(true);
      }
    }
    await clearBanner(tenantIds.lab);
  });

  it('31. every answer of the four routes carries no-store: the 200, the empty answer and the 400, 401, 403 and 404 ones', async () => {
    await clearBanner(tenantIds.lab);
    const asset = await labCover();
    await plantBanner(tenantIds.lab, full(asset), true);
    const good = full(asset);

    // 200s (the member read twice: a banner, then the empty answer of a tenant with none).
    noStore(await read(tokens.labMember), 'member read, banner');
    noStore(await readAdmin(tokens.labAdmin), 'admin read');
    noStore(await save(good), 'save');
    noStore(await flip(true), 'switch');
    await clearBanner(tenantIds.lab);
    noStore(await read(tokens.labMember), 'member read, empty');
    noStore(await readAdmin(tokens.labAdmin), 'admin read, empty');

    // 400s.
    const badSave = await save({ ...good, text: 'a'.repeat(141) });
    expect(badSave.status).toBe(400);
    noStore(badSave, 'save 400');
    const badSwitch = await flip(true);
    expect(badSwitch.status).toBe(400);
    noStore(badSwitch, 'switch 400');

    // 401s.
    const unauth: [string, Response][] = [
      ['member read', await read(null)],
      ['admin read', await readAdmin(null)],
      ['save', await save(good, '')],
      ['switch', await flip(true, '')],
    ];
    for (const [label, res] of unauth) {
      expect(res.status, `${label} 401`).toBe(401);
      noStore(res, `${label} 401`);
    }

    // 403s: support on the member read, a member on the three admin routes, the wrong host on all four.
    const forbidden: [string, Response][] = [
      ['member read, support', await read(tokens.labSupport)],
      ['admin read, member', await readAdmin(tokens.labMember)],
      ['save, member', await save(good, tokens.labMember)],
      ['switch, member', await flip(true, tokens.labMember)],
      ['member read, wrong host', await read(tokens.demoAdmin, HOSTS.lab)],
      ['admin read, wrong host', await readAdmin(tokens.demoAdmin, HOSTS.lab)],
      ['save, wrong host', await save(good, tokens.demoAdmin, HOSTS.lab)],
      ['switch, wrong host', await flip(true, tokens.demoAdmin, HOSTS.lab)],
    ];
    for (const [label, res] of forbidden) {
      expect(res.status, `${label} 403`).toBe(403);
      noStore(res, `${label} 403`);
    }

    // 404s: `social` off, and separately `feed` off, on all four routes.
    for (const key of ['social', 'feed']) {
      await withLabModule(key, false, async () => {
        const gone: [string, Response][] = [
          ['member read', await read(tokens.labMember)],
          ['admin read', await readAdmin(tokens.labAdmin)],
          ['save', await save(good)],
          ['switch', await flip(false)],
        ];
        for (const [label, res] of gone) {
          expect(res.status, `${key} off, ${label}`).toBe(404);
          expect((await envelope(res)).error.code, `${key} off, ${label}`).toBe('MODULE_DISABLED');
          noStore(res, `${key} off, ${label} 404`);
        }
      });
    }
    await clearBanner(tenantIds.lab);
  });

  it('32. the admin read: the saved content and the pages in list order, the empty view for a tenant with no row, 403 for member and support, 404 for social or feed off', async () => {
    await clearBanner(tenantIds.lab);
    // Empty: no row.
    const empty = await viewOf(await readAdmin(tokens.labAdmin));
    expect(empty).toMatchObject({ enabled: false, showing: false, reason: null, content: EMPTY });
    expect(empty.pages.map((p) => p.key)).toEqual(EXPLORAR_BANNER_PAGES.map((p) => p.key));
    expect(await rowCount(tenantIds.lab)).toBe(0);

    // Saved, off: the content comes back whole and `showing` is false.
    const asset = await labCover();
    expect((await save(full(asset))).status).toBe(200);
    const saved = await viewOf(await readAdmin(tokens.labAdmin));
    expect(saved).toMatchObject({ enabled: false, showing: false, reason: null });
    expect(saved.content).toEqual(full(asset));
    // The answer carries no timestamp, count or editor.
    const raw = await (await readAdmin(tokens.labAdmin)).text();
    for (const key of ['updatedAt', 'createdAt', 'editor', 'views', 'clicks']) {
      expect(raw, key).not.toContain(key);
    }
    // On and complete: showing.
    expect((await flip(true)).status).toBe(200);
    expect(await viewOf(await readAdmin(tokens.labAdmin))).toMatchObject({
      enabled: true,
      showing: true,
      reason: null,
    });

    for (const [label, token] of [
      ['member', tokens.labMember],
      ['support', tokens.labSupport],
    ] as const) {
      const res = await readAdmin(token);
      expect(res.status, label).toBe(403);
      expect((await envelope(res)).error.code, label).toBe('FORBIDDEN');
    }
    // social is OFF for rede-demo in the seed.
    const demoOff = await readAdmin(tokens.demoAdmin, HOSTS.demo);
    expect(demoOff.status).toBe(404);
    expect((await envelope(demoOff)).error.code).toBe('MODULE_DISABLED');
    await withLabModule('feed', false, async () => {
      expect((await readAdmin(tokens.labAdmin)).status).toBe(404);
    });
    await clearBanner(tenantIds.lab);
  });
});

describe('12.9-04 the module’s own OpenAPI document (BANNER-39)', () => {
  it('33. documents the four banner paths and methods with their 403 and 404 (and 400 on the writes) answers', async () => {
    const { socialRoutes } = await import('@rede-social/module-social/server');
    const doc = socialRoutes.getOpenAPIDocument({
      openapi: '3.0.0',
      info: { title: 'social', version: '1' },
    });
    const paths = doc.paths as Record<
      string,
      Record<string, { responses: Record<string, unknown> }>
    >;
    const want: [string, string, string[]][] = [
      ['/explorar-banner', 'get', ['200', '403', '404']],
      ['/admin/explorar-banner', 'get', ['200', '403', '404']],
      ['/admin/explorar-banner', 'put', ['200', '400', '403', '404']],
      ['/admin/explorar-banner/enabled', 'put', ['200', '400', '403', '404']],
    ];
    for (const [path, method, statuses] of want) {
      const operation = paths[path]?.[method];
      expect(operation, `${method.toUpperCase()} ${path} is documented`).toBeDefined();
      for (const status of statuses) {
        expect(
          operation?.responses[status],
          `${method.toUpperCase()} ${path} ${status}`,
        ).toBeDefined();
      }
    }
  });
});
