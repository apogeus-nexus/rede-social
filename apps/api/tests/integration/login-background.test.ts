import { adminBrandingSchema, hostTenantSchema } from '@rede-social/contracts';
import { sqlClient } from '@rede-social/core/db';
import { stopBoss } from '@rede-social/core/server/jobs/boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminSql, api, HOSTS, SEED_PASSWORD, signInAs } from './setup';

/**
 * Quick 261217-ody — the login screen's background against the live local stack: the tenant lane's
 * writes and the public by-host answer.
 *
 * The SEEDED tenants are the subjects (the admin-branding precedent), so `afterAll` puts both brand
 * rows back exactly as they were and closes the derivation jobs the colour save queued. Every video id
 * here is synthetic.
 */

type Envelope = { error: { code: string; details?: Record<string, unknown> } };
type BrandRow = { branding: Record<string, unknown> };

const SUPER_ADMIN_EMAIL = process.env.SUPER_ADMIN_EMAIL ?? 'superadmin@rede-social.test';
const SUPER_ADMIN_PASSWORD = process.env.SUPER_ADMIN_PASSWORD ?? '';
const VIDEO_ID = 'abcDEF123_-';
const YOUTUBE = { type: 'youtube', videoId: VIDEO_ID };
const PHONE_MENU = { bar: ['home', 'courses', 'store'], top: ['chat'], hidden: ['events'] };
const RUN_START = new Date();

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
