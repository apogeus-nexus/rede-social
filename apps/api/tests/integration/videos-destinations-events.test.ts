import { moduleFlags } from '@rede-social/core/server/modules/flags-cache';
import type { EventDetail, EventPage, EventSummary } from '@rede-social/module-events/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminSql, api, HOSTS, SEED_PASSWORD, signInAs } from './setup';

/**
 * Phase 12.12 plan 08 (VID-24; D-992, D-994, D-1000, D-1001): an event is served from a YouTube video of the
 * library, to whoever can already read the event, against the live local stack and the real seed (rede-demo
 * and rede-lab both have `events` and `videos` on).
 *
 * The facts proved here:
 *  - the detail answers the card (`videoId`, `title`, never the library uuid and never a description), in the
 *    SAME single statement, and an event with no link, or any event with the module off, answers exactly the
 *    key set of today;
 *  - the card follows its link, its video (soft delete), its availability flag and the module switch on the
 *    very next read;
 *  - a paid event serves the card to a member who holds no ticket (the decided default, D-994) while the entry
 *    gate of the event is untouched;
 *  - a soft-deleted event is the bare 404, a cancelled one still answers with its card, another tenant never
 *    sees this tenant's card, and the lists carry no `youtube` key;
 *  - the admin's edit read and the write refusal (second block).
 *
 * Test ORDER is load-bearing (`fileParallelism: false`, declaration order). Every row this file adds carries a
 * YouTube id that starts with `p08` or a title that starts with the prefix, and the sweep removes them before
 * and after.
 */

type Envelope = { error: { code: string; details?: Record<string, unknown> } };

const PREFIX = 'vde08';
const DEMO_ADMIN = 'admin@rede-demo.local';
const DEMO_MEMBER = 'member@rede-demo.local';
const DEMO_SUPPORT = 'support@rede-demo.local';
const LAB_MEMBER = 'member@rede-lab.local';
/** A description that must never reach a member (D-998). */
const SECRET_DESCRIPTION = 'DESCRICAO-SECRETA-p08';

/** An 11-character YouTube id of this file: `p08` plus eight characters. */
const vid = (tag: string) => `p08${tag.padEnd(8, '0').slice(0, 8)}`;

const tokens = { admin: '', member: '', support: '', labMember: '' };
const tenantIds = { demo: '', lab: '' };
const restores: Array<() => Promise<void>> = [];

const request = (path: string, token: string, init: RequestInit = {}, host: string = HOSTS.demo) =>
  api.request(path, {
    ...init,
    headers: {
      'x-tenant-host': host,
      authorization: `Bearer ${token}`,
      ...(init.body ? { 'content-type': 'application/json' } : {}),
    },
  });

const envelope = async (res: Response) => ((await res.json()) as Envelope).error;

/** `YYYY-MM-DD` of the tenant-local calendar day `offsetDays` from now (the `en-CA` trick). */
function tenantDate(offsetDays: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + offsetDays * 86_400_000));
}

/** Creates an online event `days` from now at 19:00 through the admin API of a tenant. */
async function createEvent(
  suffix: string,
  options: { host?: string; token?: string } = {},
): Promise<EventSummary> {
  const date = tenantDate(3);
  const res = await request(
    '/v1/events',
    options.token ?? tokens.admin,
    {
      method: 'POST',
      body: JSON.stringify({
        title: `${PREFIX} ${suffix}`,
        format: 'online',
        meetingUrl: 'https://example.test/sala',
        start: { date, time: '19:00' },
        end: { date, time: '21:00' },
      }),
    },
    options.host ?? HOSTS.demo,
  );
  expect(res.status, JSON.stringify(await res.clone().json())).toBe(201);
  return (await res.json()) as EventSummary;
}

/** Reads the detail as a member and answers the raw text beside the parsed body. */
async function readDetail(
  eventId: string,
  token = tokens.member,
  host: string = HOSTS.demo,
): Promise<{ status: number; raw: string; body: EventDetail }> {
  const res = await request(`/v1/events/${eventId}`, token, {}, host);
  const raw = await res.text();
  return { status: res.status, raw, body: (raw ? JSON.parse(raw) : {}) as EventDetail };
}

/** Inserts a library video through the admin lane of the test database and answers its uuid. */
async function insertVideo(
  tenantId: string,
  videoId: string,
  options: { title?: string } = {},
): Promise<string> {
  const [row] = await adminSql<{ id: string }[]>`
    insert into public.youtube_videos
      (tenant_id, video_id, kind, title, description, in_section, created_by_user_id)
    select ${tenantId}::uuid, ${videoId}, 'long',
           ${options.title ?? `${PREFIX} video ${videoId}`}, ${SECRET_DESCRIPTION},
           false, m.user_id
      from public.memberships m
     where m.tenant_id = ${tenantId}::uuid and m.role = 'admin_tenant'
     order by m.joined_at
     fetch first 1 rows only
    returning id::text as id`;
  if (!row) throw new Error(`could not insert the library video ${videoId}`);
  return row.id;
}

async function linkEvent(tenantId: string, videoUuid: string, eventId: string): Promise<void> {
  await adminSql`
    insert into public.youtube_video_links (tenant_id, video_uuid, target_kind, target_id)
    values (${tenantId}::uuid, ${videoUuid}::uuid, 'event', ${eventId}::uuid)`;
}

async function unlinkEvent(tenantId: string, eventId: string): Promise<void> {
  await adminSql`
    delete from public.youtube_video_links
     where tenant_id = ${tenantId}::uuid and target_kind = 'event' and target_id = ${eventId}::uuid`;
}

/** Writes the `videos` module row of a seed tenant and drops the flag cache; the returned function restores it. */
async function setVideosModule(
  slug: 'rede-demo' | 'rede-lab',
  enabled: boolean,
): Promise<() => Promise<void>> {
  const [tenant] = await adminSql<{ id: string }[]>`
    select id::text as id from public.tenants where slug = ${slug}`;
  if (!tenant) throw new Error(`tenant ${slug} is not seeded`);
  const [previous] = await adminSql<{ enabled: boolean }[]>`
    select enabled from public.tenant_modules
     where tenant_id = ${tenant.id}::uuid and module_key = 'videos'`;
  const write = async (value: boolean) => {
    await adminSql`
      insert into public.tenant_modules (tenant_id, module_key, enabled)
      values (${tenant.id}::uuid, 'videos', ${value})
      on conflict (tenant_id, module_key) do update set enabled = ${value}, updated_at = now()`;
    moduleFlags.invalidate(tenant.id);
  };
  await write(enabled);
  return async () => {
    if (previous) await write(previous.enabled);
    else {
      await adminSql`
        delete from public.tenant_modules
         where tenant_id = ${tenant.id}::uuid and module_key = 'videos'`;
      moduleFlags.invalidate(tenant.id);
    }
  };
}

/** Everything this file added: the payment mappings (and their routes), the events, then the library videos. */
async function sweep(): Promise<void> {
  await adminSql`
    delete from public.payment_products
     where event_id in (select id from public.events where title like ${`${PREFIX}%`})`;
  await adminSql`
    delete from platform.payment_product_routes where external_product_id like ${`${PREFIX}-%`}`;
  await adminSql`delete from public.events where title like ${`${PREFIX}%`}`;
  await adminSql`delete from public.youtube_videos where video_id like 'p08%'`;
}

beforeAll(async () => {
  if (!SEED_PASSWORD) throw new Error('SEED_PASSWORD is required (same value as `pnpm db:seed`)');
  [tokens.admin, tokens.member, tokens.support, tokens.labMember] = await Promise.all([
    signInAs(DEMO_ADMIN, SEED_PASSWORD),
    signInAs(DEMO_MEMBER, SEED_PASSWORD),
    signInAs(DEMO_SUPPORT, SEED_PASSWORD),
    signInAs(LAB_MEMBER, SEED_PASSWORD),
  ]);
  const rows = await adminSql<{ id: string; slug: string }[]>`
    select id::text as id, slug from public.tenants where slug in ('rede-demo', 'rede-lab')`;
  for (const row of rows) {
    if (row.slug === 'rede-demo') tenantIds.demo = row.id;
    if (row.slug === 'rede-lab') tenantIds.lab = row.id;
  }
  await sweep();
  restores.push(await setVideosModule('rede-demo', true));
  restores.push(await setVideosModule('rede-lab', true));
});

afterAll(async () => {
  await sweep();
  for (const restore of restores.reverse()) await restore();
  await adminSql.end();
});

describe('12.12-08 tracer: an event detail serves its YouTube card in one statement', () => {
  it('a linked event answers the card: video id and title, no library uuid, no description', async () => {
    const event = await createEvent('tracer');
    const videoUuid = await insertVideo(tenantIds.demo, vid('Tracer01'), {
      title: `${PREFIX} palestra de abertura`,
    });
    await linkEvent(tenantIds.demo, videoUuid, event.id);

    const { status, raw, body } = await readDetail(event.id);
    expect(status).toBe(200);
    expect(body.youtube).toEqual({
      videoId: vid('Tracer01'),
      title: `${PREFIX} palestra de abertura`,
    });
    expect(raw).not.toContain(videoUuid);
    expect(raw).not.toContain(SECRET_DESCRIPTION);
  });

  it('an event with no link has exactly the key set of an event with the module off, and of today', async () => {
    const plain = await createEvent('plain');
    const on = await readDetail(plain.id);
    expect(on.status).toBe(200);
    expect(on.body).not.toHaveProperty('youtube');
    const keysOn = Object.keys(on.body).sort();

    const restore = await setVideosModule('rede-demo', false);
    try {
      const off = await readDetail(plain.id);
      expect(Object.keys(off.body).sort()).toEqual(keysOn);
    } finally {
      await restore();
    }
  });

  it('a linked event reads the older answer when the module is off: no card, same keys as unlinked', async () => {
    const event = await createEvent('module-off');
    const plain = await createEvent('module-off-plain');
    const videoUuid = await insertVideo(tenantIds.demo, vid('ModOff01'));
    await linkEvent(tenantIds.demo, videoUuid, event.id);

    const withCard = await readDetail(event.id);
    expect(withCard.body.youtube?.videoId).toBe(vid('ModOff01'));

    const restore = await setVideosModule('rede-demo', false);
    try {
      const off = await readDetail(event.id);
      const offPlain = await readDetail(plain.id);
      expect(off.status).toBe(200);
      expect(off.body).not.toHaveProperty('youtube');
      expect(Object.keys(off.body).sort()).toEqual(Object.keys(offPlain.body).sort());
    } finally {
      await restore();
    }
    // Back on: the card returns at once, nothing was lost.
    expect((await readDetail(event.id)).body.youtube?.videoId).toBe(vid('ModOff01'));
  });

  it('is ONE statement: the detail read touches the destination function exactly once', async () => {
    const event = await createEvent('budget');
    const videoUuid = await insertVideo(tenantIds.demo, vid('Budget01'));
    await linkEvent(tenantIds.demo, videoUuid, event.id);
    // Drop the flag cache so the (separate, unrelated) flag read does not decide what is measured.
    moduleFlags.invalidate(tenantIds.demo);

    await adminSql`select pg_stat_statements_reset()`;
    const { status, body } = await readDetail(event.id);
    expect(status).toBe(200);
    expect(body.youtube?.videoId).toBe(vid('Budget01'));

    const [measured] = await adminSql<{ card: number; detail: number }[]>`
      select coalesce(sum(calls) filter (where query ~ 'youtube_destination_card'), 0)::int as card,
             coalesce(sum(calls) filter (where query ~ 'event_checkout_url'), 0)::int as detail
        from pg_stat_statements`;
    // Floor AND ceiling: the card rides the detail's own statement, so both counts are exactly one.
    expect(measured?.card).toBe(1);
    expect(measured?.detail).toBe(1);
  });

  it('the lists carry no card for a linked event: the list and the next-event statements are untouched', async () => {
    const event = await createEvent('lists');
    const videoUuid = await insertVideo(tenantIds.demo, vid('Lists001'));
    await linkEvent(tenantIds.demo, videoUuid, event.id);

    const page = await request('/v1/events?period=upcoming&limit=25', tokens.member);
    expect(page.status).toBe(200);
    const items = ((await page.json()) as EventPage).items;
    const mine = items.find((item) => item.id === event.id);
    expect(mine, 'the linked event is on the first page of the upcoming list').toBeDefined();
    for (const item of items) expect(item).not.toHaveProperty('youtube');

    const next = await request('/v1/events/next', tokens.member);
    expect(next.status).toBe(200);
    expect(await next.text()).not.toContain('youtube');
  });

  it('the card follows its availability flag, its link and its video on the very next read', async () => {
    const event = await createEvent('follows');
    const videoUuid = await insertVideo(tenantIds.demo, vid('Follows01'));
    await linkEvent(tenantIds.demo, videoUuid, event.id);

    expect((await readDetail(event.id)).body.youtube).toMatchObject({ videoId: vid('Follows01') });
    expect((await readDetail(event.id)).body.youtube).not.toHaveProperty('unavailable');

    await adminSql`
      update public.youtube_videos set unavailable_at = now() where id = ${videoUuid}::uuid`;
    expect((await readDetail(event.id)).body.youtube).toMatchObject({
      videoId: vid('Follows01'),
      unavailable: true,
    });

    await adminSql`update public.youtube_videos set unavailable_at = null where id = ${videoUuid}::uuid`;
    await unlinkEvent(tenantIds.demo, event.id);
    expect((await readDetail(event.id)).body).not.toHaveProperty('youtube');

    await linkEvent(tenantIds.demo, videoUuid, event.id);
    expect((await readDetail(event.id)).body.youtube?.videoId).toBe(vid('Follows01'));
    await adminSql`update public.youtube_videos set deleted_at = now() where id = ${videoUuid}::uuid`;
    expect((await readDetail(event.id)).body).not.toHaveProperty('youtube');
  });

  it('a paid event serves the card to a member with no ticket (D-994) while the entry gate is untouched', async () => {
    const event = await createEvent('paid');
    const videoUuid = await insertVideo(tenantIds.demo, vid('PaidEvt01'));
    await linkEvent(tenantIds.demo, videoUuid, event.id);
    const external = `${PREFIX}-${crypto.randomUUID()}`;
    await adminSql`
      insert into public.payment_products (tenant_id, provider, kind, external_product_id, event_id)
      values (${tenantIds.demo}::uuid, 'fake', 'event', ${external}, ${event.id}::uuid)`;
    await adminSql`
      insert into platform.payment_product_routes (provider, external_product_id, tenant_id)
      values ('fake', ${external}, ${tenantIds.demo}::uuid)
      on conflict do nothing`;

    const read = await readDetail(event.id);
    expect(read.status).toBe(200);
    expect(read.body.paid).toBe(true);
    expect(read.body.viewerStatus).toBeNull();
    expect(read.body.youtube).toEqual({
      videoId: vid('PaidEvt01'),
      title: `${PREFIX} video ${vid('PaidEvt01')}`,
    });

    // The entry gate answers as it always did: no meeting link for a member who holds no presence.
    const enter = await request(`/v1/events/${event.id}/enter`, tokens.member, { method: 'POST' });
    expect(enter.status).toBe(200);
    const entered = (await enter.json()) as { outcome?: string; meetingUrl: string | null };
    expect(entered.meetingUrl).toBeNull();
  });

  it('a soft-deleted event is the bare 404 and a cancelled event still answers with its card', async () => {
    const deleted = await createEvent('deleted');
    const cancelled = await createEvent('cancelled');
    for (const [event, tag] of [
      [deleted, 'Deleted01'],
      [cancelled, 'Cancel001'],
    ] as const) {
      await linkEvent(tenantIds.demo, await insertVideo(tenantIds.demo, vid(tag)), event.id);
    }
    await adminSql`update public.events set deleted_at = now() where id = ${deleted.id}::uuid`;
    await adminSql`
      update public.events set status = 'cancelled', cancelled_at = now() where id = ${cancelled.id}::uuid`;

    const gone = await request(`/v1/events/${deleted.id}`, tokens.member);
    expect(gone.status).toBe(404);
    const err = await envelope(gone);
    expect(err.code).toBe('NOT_FOUND');
    expect(err.details).toBeUndefined();

    const still = await readDetail(cancelled.id);
    expect(still.status).toBe(200);
    expect(still.body.status).toBe('cancelled');
    expect(still.body.youtube?.videoId).toBe(vid('Cancel001'));
  });

  it("another tenant never sees this tenant's card, and a stray link naming a foreign event is inert", async () => {
    const demoEvent = await createEvent('foreign');
    const demoVideo = await insertVideo(tenantIds.demo, vid('Foreign01'));
    await linkEvent(tenantIds.demo, demoVideo, demoEvent.id);

    // The lab member asking for the demo event answers the bare 404 on the lab host.
    const cross = await request(`/v1/events/${demoEvent.id}`, tokens.labMember, {}, HOSTS.lab);
    expect(cross.status).toBe(404);
    expect(await cross.text()).not.toContain(vid('Foreign01'));

    // A lab event with NO link of its own, plus a demo-tenant link whose free target id names that lab event:
    // the function pins the caller's tenant, so the lab member reads no card.
    const labAdmin = await signInAs('admin@rede-lab.local', SEED_PASSWORD);
    const labEvent = await createEvent('foreign-lab', { host: HOSTS.lab, token: labAdmin });
    // `target_id` carries no foreign key on purpose, so the stray row can exist; a refusal here would be a finding.
    await linkEvent(tenantIds.demo, demoVideo, labEvent.id);
    const labRead = await readDetail(labEvent.id, tokens.labMember, HOSTS.lab);
    expect(labRead.status).toBe(200);
    expect(labRead.body).not.toHaveProperty('youtube');
    expect(labRead.raw).not.toContain(vid('Foreign01'));

    // The lab event with its OWN link reads its own card, never the demo one.
    const labVideo = await insertVideo(tenantIds.lab, vid('LabVid001'));
    await linkEvent(tenantIds.lab, labVideo, labEvent.id);
    const own = await readDetail(labEvent.id, tokens.labMember, HOSTS.lab);
    expect(own.body.youtube?.videoId).toBe(vid('LabVid001'));
  });
});

describe('12.12-08 the admin edit read, the write refusal and the destination invariants', () => {
  const readEdit = async (eventId: string, token = tokens.admin, host: string = HOSTS.demo) => {
    const res = await request(`/v1/events/${eventId}/edit`, token, {}, host);
    const raw = await res.text();
    return {
      status: res.status,
      raw,
      body: (raw ? JSON.parse(raw) : {}) as Record<string, unknown>,
    };
  };

  it('the admin edit read carries the library uuid; the member detail of the same event never does', async () => {
    const event = await createEvent('edit-read');
    const videoUuid = await insertVideo(tenantIds.demo, vid('EditRead1'), {
      title: `${PREFIX} edit read`,
    });
    await linkEvent(tenantIds.demo, videoUuid, event.id);

    const edit = await readEdit(event.id);
    expect(edit.status, edit.raw).toBe(200);
    expect(edit.body.youtube).toEqual({
      id: videoUuid,
      videoId: vid('EditRead1'),
      title: `${PREFIX} edit read`,
    });

    const member = await readDetail(event.id);
    expect(member.body.youtube).toEqual({
      videoId: vid('EditRead1'),
      title: `${PREFIX} edit read`,
    });
    expect(member.raw).not.toContain(videoUuid);

    // The flag follows the library row on the edit read too.
    await adminSql`update public.youtube_videos set unavailable_at = now() where id = ${videoUuid}::uuid`;
    expect((await readEdit(event.id)).body.youtube).toMatchObject({
      id: videoUuid,
      unavailable: true,
    });
  });

  it('removing the library video removes the key from the edit read and from the member read', async () => {
    const event = await createEvent('edit-removed');
    const videoUuid = await insertVideo(tenantIds.demo, vid('EditGone1'));
    await linkEvent(tenantIds.demo, videoUuid, event.id);
    expect((await readEdit(event.id)).body.youtube).toBeDefined();
    expect((await readDetail(event.id)).body.youtube).toBeDefined();

    await adminSql`update public.youtube_videos set deleted_at = now() where id = ${videoUuid}::uuid`;
    expect((await readEdit(event.id)).body).not.toHaveProperty('youtube');
    expect((await readDetail(event.id)).body).not.toHaveProperty('youtube');
  });

  it('the edit read has no key for an unlinked event, for the module off, and no card of another tenant', async () => {
    const plain = await createEvent('edit-plain');
    expect((await readEdit(plain.id)).body).not.toHaveProperty('youtube');

    const event = await createEvent('edit-module-off');
    await linkEvent(tenantIds.demo, await insertVideo(tenantIds.demo, vid('EditOff01')), event.id);
    const restore = await setVideosModule('rede-demo', false);
    try {
      const off = await readEdit(event.id);
      expect(off.status).toBe(200);
      expect(off.body).not.toHaveProperty('youtube');
    } finally {
      await restore();
    }

    // The demo admin asking for the edit read of a lab event on the demo host: the bare 404.
    const labAdmin = await signInAs('admin@rede-lab.local', SEED_PASSWORD);
    const labEvent = await createEvent('edit-lab', { host: HOSTS.lab, token: labAdmin });
    await linkEvent(tenantIds.lab, await insertVideo(tenantIds.lab, vid('EditLab01')), labEvent.id);
    const cross = await readEdit(labEvent.id, tokens.admin, HOSTS.demo);
    expect(cross.status).toBe(404);
    expect(cross.raw).not.toContain(vid('EditLab01'));
    expect((cross.body as unknown as Envelope).error.details).toBeUndefined();
  });

  it('a member and a support user keep the refusal they get today, with no card in it', async () => {
    const linked = await createEvent('edit-roles');
    await linkEvent(tenantIds.demo, await insertVideo(tenantIds.demo, vid('EditRole1')), linked.id);
    const plain = await createEvent('edit-roles-plain');
    for (const token of [tokens.member, tokens.support]) {
      const withLink = await readEdit(linked.id, token);
      const without = await readEdit(plain.id, token);
      expect(withLink.status).toBe(without.status);
      expect(withLink.status).toBe(403);
      expect(withLink.raw).not.toContain(vid('EditRole1'));
    }
  });

  it('the event form has no write path for the card: a `youtube` key on the update or the status write is a 400', async () => {
    const event = await createEvent('write-refusal');
    const videoUuid = await insertVideo(tenantIds.demo, vid('WriteRef1'));
    const date = tenantDate(4);
    const base = {
      title: `${PREFIX} write-refusal`,
      format: 'online',
      meetingUrl: 'https://example.test/sala',
      start: { date, time: '19:00' },
      end: { date, time: '21:00' },
    };
    // Positive control: the very same body WITHOUT the key is a valid update, so the 400s below are the key's.
    const control = await request(`/v1/events/${event.id}`, tokens.admin, {
      method: 'PUT',
      body: JSON.stringify(base),
    });
    expect(control.status, await control.clone().text()).toBe(200);
    const before = await readEdit(event.id);

    for (const youtube of [
      { videoId: vid('WriteRef1') },
      { id: videoUuid, videoId: vid('WriteRef1') },
      videoUuid,
    ]) {
      const put = await request(`/v1/events/${event.id}`, tokens.admin, {
        method: 'PUT',
        body: JSON.stringify({ ...base, youtube }),
      });
      expect(put.status, 'PUT with a youtube key').toBe(400);
    }
    const patch = await request(`/v1/events/${event.id}`, tokens.admin, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'cancelled', youtube: { videoId: vid('WriteRef1') } }),
    });
    expect(patch.status, 'PATCH with a youtube key').toBe(400);
    const create = await request('/v1/events', tokens.admin, {
      method: 'POST',
      body: JSON.stringify({ ...base, title: `${PREFIX} write-refusal-create`, youtube: {} }),
    });
    expect(create.status, 'POST with a youtube key').toBe(400);

    // Nothing changed: the event reads as before, with no link and no new event.
    const after = await readEdit(event.id);
    expect(after.body).toEqual(before.body);
    const [links] = await adminSql<{ n: number }[]>`
      select count(*)::int as n from public.youtube_video_links where target_id = ${event.id}::uuid`;
    expect(links?.n).toBe(0);
    const [created] = await adminSql<{ n: number }[]>`
      select count(*)::int as n from public.events where title = ${`${PREFIX} write-refusal-create`}`;
    expect(created?.n).toBe(0);
  });

  it("the kernel function answers no row for another tenant's event, with an own-tenant positive control", async () => {
    const event = await createEvent('function-pin');
    await linkEvent(tenantIds.demo, await insertVideo(tenantIds.demo, vid('FnPin001')), event.id);
    const callAs = async (tenantId: string): Promise<number> =>
      adminSql.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ tenant_id: tenantId, role: 'authenticated' })}, true)`;
        await tx`set local role authenticated`;
        const rows =
          await tx`select * from app.youtube_destination_card('event', ${event.id}::uuid)`;
        return rows.length;
      });
    expect(await callAs(tenantIds.demo)).toBe(1);
    expect(await callAs(tenantIds.lab)).toBe(0);
    // A lesson id can never leave through this function, whatever the link table holds.
    const lessonKind = await adminSql.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ tenant_id: tenantIds.demo, role: 'authenticated' })}, true)`;
      await tx`set local role authenticated`;
      return (await tx`select * from app.youtube_destination_card('lesson', ${event.id}::uuid)`)
        .length;
    });
    expect(lessonKind).toBe(0);
  });

  it('two reads racing a link removal each answer with or without the key and never an error', async () => {
    const event = await createEvent('race');
    const videoUuid = await insertVideo(tenantIds.demo, vid('RaceEvt01'));
    await linkEvent(tenantIds.demo, videoUuid, event.id);

    const reads = Promise.all([
      readDetail(event.id),
      readEdit(event.id),
      readDetail(event.id),
      readEdit(event.id),
    ]);
    const removal = unlinkEvent(tenantIds.demo, event.id);
    const [results] = await Promise.all([reads, removal]);
    for (const result of results) {
      expect(result.status).toBe(200);
      const youtube = (result.body as { youtube?: { videoId: string } }).youtube;
      if (youtube !== undefined) expect(youtube.videoId).toBe(vid('RaceEvt01'));
    }
    expect((await readDetail(event.id)).body).not.toHaveProperty('youtube');
  });
});
