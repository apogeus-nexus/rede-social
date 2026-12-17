import { randomUUID } from 'node:crypto';
import {
  adminBrandingSchema,
  hostTenantSchema,
  loginBackgroundUploadSchema,
} from '@rede-social/contracts';
import { sqlClient } from '@rede-social/core/db';
import { stopBoss } from '@rede-social/core/server/jobs/boss';
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminSql, api, HOSTS, SEED_PASSWORD, signInAs } from './setup';

/**
 * Quick 261217-ody — the login screen's background against the live local stack: the tenant lane's
 * writes, the signed uploads into the public `login-background` bucket and the public by-host answer.
 *
 * The SEEDED tenants are the subjects (the admin-branding precedent). `beforeAll` takes any saved
 * background off the two rows, so a replacement never deletes a file this run did not upload;
 * `afterAll` puts both brand rows back exactly as they were, removes the objects the run added and
 * closes the derivation jobs the colour save queued. Every video id here is synthetic.
 */

type Envelope = { error: { code: string; details?: Record<string, unknown> } };
type BrandRow = { branding: Record<string, unknown> };

const SUPER_ADMIN_EMAIL = process.env.SUPER_ADMIN_EMAIL ?? 'superadmin@rede-social.test';
const SUPER_ADMIN_PASSWORD = process.env.SUPER_ADMIN_PASSWORD ?? '';
const VIDEO_ID = 'abcDEF123_-';
const YOUTUBE = { type: 'youtube', videoId: VIDEO_ID };
const PHONE_MENU = { bar: ['home', 'courses', 'store'], top: ['chat'], hidden: ['events'] };
const RUN_START = new Date();
const BUCKET = 'login-background';
const MIB = 1024 * 1024;
/** A real 1x1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
/** An `ftyp` box of the `isom` brand: Storage and the server check the signature only. */
const MP4 = Buffer.concat([
  Buffer.from([0, 0, 0, 0x18]),
  Buffer.from('ftypisom', 'ascii'),
  Buffer.from([0, 0, 2, 0]),
  Buffer.from('isommp41', 'ascii'),
]);
/** Storage objects each seed tenant had before this run: everything else under its prefix is ours. */
const seedObjects: Record<'demo' | 'lab', Set<string>> = { demo: new Set(), lab: new Set() };

const tokens = { admin: '', superAdmin: '' };
const ids = { demo: '', lab: '' };
const snapshot: Record<'demo' | 'lab', BrandRow | null> = { demo: null, lab: null };

const request = (
  path: string,
  token: string,
  init: { method?: string; body?: unknown; host?: string } = {},
) =>
  api.request(path, {
    method: init.method ?? 'GET',
    headers: {
      authorization: `Bearer ${token}`,
      'x-tenant-host': init.host ?? HOSTS.demo,
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });

const putYoutube = (url: string) =>
  request('/v1/admin/branding/login-background/youtube', tokens.admin, {
    method: 'PUT',
    body: { url },
  });

const removeBackground = () =>
  request('/v1/admin/branding/login-background', tokens.admin, { method: 'DELETE' });

async function storedBranding(tenantId: string): Promise<Record<string, unknown>> {
  const [row] = await adminSql<BrandRow[]>`
    select branding from public.tenants where id = ${tenantId}::uuid`;
  if (!row) throw new Error(`tenant ${tenantId} not found`);
  return row.branding;
}

async function objectNames(tenantId: string): Promise<string[]> {
  const rows = await adminSql<{ name: string }[]>`
    select name from storage.objects where bucket_id = ${BUCKET} and name like ${`${tenantId}/%`}`;
  return rows.map((row) => row.name);
}

/** Service-key Storage client for fixture cleanup only (direct deletes from the schema are refused). */
function storageAdmin() {
  return createClient(process.env.SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_KEY ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage;
}

const startUpload = (kind: string, mime: string, size: number) =>
  request('/v1/admin/branding/login-background/uploads', tokens.admin, {
    method: 'POST',
    body: { kind, mime, size },
  });

const completeUpload = (uploadId: string) =>
  request(`/v1/admin/branding/login-background/uploads/${uploadId}/complete`, tokens.admin, {
    method: 'POST',
  });

async function put(signedUrl: string, mime: string, bytes: Buffer): Promise<void> {
  const res = await fetch(signedUrl, {
    method: 'PUT',
    body: new Uint8Array(bytes),
    headers: { 'content-type': mime, 'x-upsert': 'false' },
  });
  expect(res.ok).toBe(true);
}

/** Start, then PUT the bytes straight to Storage (never through the API). */
async function upload(kind: 'photo' | 'video', mime: string, bytes: Buffer, declared = bytes) {
  const started = await startUpload(kind, mime, declared.length);
  expect(started.status).toBe(201);
  expect(started.headers.get('cache-control')).toBe('no-store');
  const body = loginBackgroundUploadSchema.parse(await started.json());
  expect(body.path.startsWith(`${ids.demo}/${BUCKET}/`)).toBe(true);
  expect(body.token.length).toBeGreaterThan(0);
  await put(body.signedUrl, mime, bytes);
  return body;
}

const stored = async () => (await storedBranding(ids.demo)).loginBackground;
const exists = async (key: string) => (await objectNames(ids.demo)).includes(key);

/** The public by-host answer of the demo host, parsed with the web's own strict schema. */
async function byHost(include: boolean) {
  const res = await api.request(
    `/v1/public/tenants/by-host?host=${HOSTS.demo}${include ? '&include=loginBackground' : ''}`,
  );
  expect(res.status).toBe(200);
  return hostTenantSchema.parse(await res.json());
}

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  const tenants = await adminSql<{ id: string; slug: string }[]>`
    select id::text, slug from public.tenants where slug in ('rede-demo', 'rede-lab')`;
  ids.demo = tenants.find((t) => t.slug === 'rede-demo')?.id ?? '';
  ids.lab = tenants.find((t) => t.slug === 'rede-lab')?.id ?? '';
  snapshot.demo = { branding: await storedBranding(ids.demo) };
  snapshot.lab = { branding: await storedBranding(ids.lab) };
  await adminSql`
    update public.tenants set branding = branding - 'loginBackground'
     where id in (${ids.demo}::uuid, ${ids.lab}::uuid)`;
  seedObjects.demo = new Set(await objectNames(ids.demo));
  seedObjects.lab = new Set(await objectNames(ids.lab));
  tokens.admin = await signInAs('admin@rede-demo.local', SEED_PASSWORD);
  if (SUPER_ADMIN_PASSWORD) {
    tokens.superAdmin = await signInAs(SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD);
  }
});

afterAll(async () => {
  for (const key of ['demo', 'lab'] as const) {
    const row = snapshot[key];
    if (!row) continue;
    await adminSql`
      update public.tenants set branding = ${adminSql.json(row.branding as never)}
       where id = ${ids[key]}::uuid`;
  }
  await adminSql`
    update pgboss.job_common set state = 'completed', completed_on = now()
     where name = 'kernel.branding-derive-icons' and state = 'created'
       and singleton_key in (${ids.demo}, ${ids.lab}) and created_on >= ${RUN_START}`;
  for (const key of ['demo', 'lab'] as const) {
    const added = (await objectNames(ids[key])).filter((name) => !seedObjects[key].has(name));
    if (added.length > 0) await storageAdmin().from(BUCKET).remove(added);
  }
  await stopBoss();
  await adminSql.end();
  await sqlClient.end();
});

describe('login background: YouTube', () => {
  it('a pasted link is stored as type and id only and by-host carries it when asked', async () => {
    const labBefore = await storedBranding(ids.lab);

    const res = await putYoutube(`https://youtu.be/${VIDEO_ID}?si=tracking`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = adminBrandingSchema.parse(await res.json());
    expect(body.tenant.branding.loginBackground).toEqual(YOUTUBE);
    expect((await storedBranding(ids.demo)).loginBackground).toEqual(YOUTUBE);
    expect(await storedBranding(ids.lab)).toEqual(labBefore);

    expect((await byHost(true)).branding.loginBackground).toEqual(YOUTUBE);
    expect('loginBackground' in (await byHost(false)).branding).toBe(false);

    const removed = await removeBackground();
    expect(removed.status).toBe(200);
    expect('loginBackground' in (await storedBranding(ids.demo))).toBe(false);
    expect('loginBackground' in (await byHost(true)).branding).toBe(false);
    // Removing what is not there is the same 200.
    expect((await removeBackground()).status).toBe(200);
  });

  it('a link that is not a YouTube video is 400 and nothing is saved', async () => {
    const before = await storedBranding(ids.demo);
    const res = await putYoutube('https://vimeo.com/123456');
    expect(res.status).toBe(400);
    const { error } = (await res.json()) as Envelope;
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.details).toEqual({ loginBackground: 'invalid_youtube_url' });
    expect(await storedBranding(ids.demo)).toEqual(before);
  });

  it('the other brand saves keep the background, and removing it keeps them', async () => {
    if (!tokens.superAdmin) throw new Error('SUPER_ADMIN_PASSWORD is required for this case');
    expect((await putYoutube(`https://www.youtube.com/watch?v=${VIDEO_ID}`)).status).toBe(200);

    const colors = await request('/v1/admin/branding/colors', tokens.admin, {
      method: 'PUT',
      body: { primary: '#1d4ed8', secondary: '#60a5fa' },
    });
    expect(colors.status).toBe(200);
    expect((await storedBranding(ids.demo)).loginBackground).toEqual(YOUTUBE);

    const menu = await request('/v1/admin/branding/phone-menu', tokens.admin, {
      method: 'PUT',
      body: PHONE_MENU,
    });
    expect(menu.status).toBe(200);
    expect((await storedBranding(ids.demo)).loginBackground).toEqual(YOUTUBE);

    const look = await api.request(`/v1/platform/tenants/${ids.demo}/branding/look`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${tokens.superAdmin}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ lightTone: 'azulado' }),
    });
    expect(look.status).toBe(200);
    expect((await storedBranding(ids.demo)).loginBackground).toEqual(YOUTUBE);
    expect((await byHost(true)).branding.loginBackground).toEqual(YOUTUBE);

    expect((await removeBackground()).status).toBe(200);
    const after = await storedBranding(ids.demo);
    expect('loginBackground' in after).toBe(false);
    expect(after.phoneMenu).toEqual(PHONE_MENU);
    expect((after.colors as { primary?: string }).primary).toBe('#1d4ed8');
    expect((after.look as { lightTone?: string }).lightTone).toBe('azulado');
  });
});

describe('login background: photo and video files', () => {
  it('start takes each kind up to its own cap; a wrong mime is 400 and one byte over is 413', async () => {
    for (const [kind, mime, cap] of [
      ['photo', 'image/jpeg', 5 * MIB],
      ['photo', 'image/png', 5 * MIB],
      ['photo', 'image/webp', 5 * MIB],
      ['video', 'video/mp4', 20 * MIB],
    ] as const) {
      const ok = await startUpload(kind, mime, cap);
      expect(ok.status).toBe(201);
      expect(((await ok.json()) as { maxBytes: number }).maxBytes).toBe(cap);
      const over = await startUpload(kind, mime, cap + 1);
      expect(over.status).toBe(413);
      expect(((await over.json()) as Envelope).error.details).toMatchObject({
        size: 'too_large',
        maxBytes: cap,
      });
    }
    for (const [kind, mime] of [
      ['photo', 'video/mp4'],
      ['video', 'image/png'],
      ['photo', 'image/svg+xml'],
      ['video', 'video/quicktime'],
    ] as const) {
      expect((await startUpload(kind, mime, 10)).status).toBe(400);
    }
  });

  it('a real photo and an mp4 are recorded and served; each replacement and removal drops the old file', async () => {
    const photo = await upload('photo', 'image/png', PNG);
    const completed = await completeUpload(photo.uploadId);
    expect(completed.status).toBe(200);
    expect(completed.headers.get('cache-control')).toBe('no-store');
    const brand = adminBrandingSchema.parse(await completed.json());
    expect(brand.tenant.branding.loginBackground?.type).toBe('photo');
    const served = (await byHost(true)).branding.loginBackground;
    expect(served).toEqual(brand.tenant.branding.loginBackground);
    expect((await fetch((served as { url: string }).url)).status).toBe(200);
    expect('loginBackground' in (await byHost(false)).branding).toBe(false);

    const video = await upload('video', 'video/mp4', MP4);
    expect((await completeUpload(video.uploadId)).status).toBe(200);
    expect(await stored()).toMatchObject({ type: 'video' });
    expect((await byHost(true)).branding.loginBackground).toEqual(await stored());
    expect(await exists(photo.path)).toBe(false);
    expect(await exists(video.path)).toBe(true);

    expect((await putYoutube(`https://youtu.be/${VIDEO_ID}`)).status).toBe(200);
    expect(await exists(video.path)).toBe(false);

    const second = await upload('photo', 'image/png', PNG);
    expect((await completeUpload(second.uploadId)).status).toBe(200);
    expect((await removeBackground()).status).toBe(200);
    expect(await stored()).toBeUndefined();
    expect(await exists(second.path)).toBe(false);
  });

  it('bytes that are not what was declared are 400, the object goes and the saved one stays', async () => {
    const saved = await upload('photo', 'image/png', PNG);
    expect((await completeUpload(saved.uploadId)).status).toBe(200);
    const before = await stored();

    for (const [kind, mime, bytes] of [
      ['photo', 'image/jpeg', PNG],
      ['photo', 'image/png', Buffer.from('not an image at all')],
      ['video', 'video/mp4', PNG],
    ] as const) {
      const bad = await upload(kind, mime, bytes);
      const res = await completeUpload(bad.uploadId);
      expect(res.status).toBe(400);
      const { error } = (await res.json()) as Envelope;
      expect(['not_an_image', 'format_mismatch']).toContain(error.details?.upload);
      expect(await exists(bad.path)).toBe(false);
    }
    expect(await stored()).toEqual(before);
    expect(await exists(saved.path)).toBe(true);
  });

  it('a missing upload is 404 object_missing and nothing changes', async () => {
    const before = await stored();
    for (const id of [`photo-${randomUUID()}.png`, `video-${randomUUID()}.mp4`]) {
      const res = await completeUpload(id);
      expect(res.status).toBe(404);
      expect(((await res.json()) as Envelope).error.details).toEqual({ upload: 'object_missing' });
    }
    expect(await stored()).toEqual(before);
  });

  it('completing the same upload twice succeeds twice and the saved file is still served', async () => {
    const video = await upload('video', 'video/mp4', MP4);
    expect((await completeUpload(video.uploadId)).status).toBe(200);
    const again = await completeUpload(video.uploadId);
    expect(again.status).toBe(200);
    expect(await exists(video.path)).toBe(true);
    const served = (await byHost(true)).branding.loginBackground as { url: string };
    expect(served.url.endsWith(video.path)).toBe(true);
    expect((await fetch(served.url)).status).toBe(200);
  });

  it('complete judges the stored object by the kind in the id: an extension of the other kind is 400', async () => {
    const video = await upload('video', 'video/mp4', MP4);
    const uuid = video.uploadId.slice('video-'.length, -'.mp4'.length);
    const before = await storedBranding(ids.demo);
    for (const id of [`photo-${uuid}.mp4`, `video-${uuid}.jpg`]) {
      expect((await completeUpload(id)).status).toBe(400);
    }
    expect(await storedBranding(ids.demo)).toEqual(before);
  });

  it('a photo declared small but stored above 5 MiB is too_large, removed and not recorded', async () => {
    const before = await storedBranding(ids.demo);
    const big = Buffer.concat([PNG, Buffer.alloc(5 * MIB)]);
    const photo = await upload('photo', 'image/png', big, PNG);
    expect(await exists(photo.path)).toBe(true);
    const res = await completeUpload(photo.uploadId);
    expect(res.status).toBe(400);
    expect(((await res.json()) as Envelope).error.details).toEqual({ upload: 'too_large' });
    expect(await exists(photo.path)).toBe(false);
    expect(await storedBranding(ids.demo)).toEqual(before);
  });
});
