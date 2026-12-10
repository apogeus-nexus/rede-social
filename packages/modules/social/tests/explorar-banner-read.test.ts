import { beforeEach, describe, expect, it, vi } from 'vitest';
import { explorarBannerMemberAnswerSchema } from '../contracts/index';

/**
 * 12.9-04 (BANNER-13, BANNER-14, BANNER-16, BANNER-17; D-947, D-952, D-953, D-954): the member read of the Explorar
 * banner, without a database. Two things are proved here:
 *
 *  - `toMemberExplorarBanner`, the pure mapper, on CRAFTED rows. The table's own CHECK cannot store an ON row with a
 *    missing part, so the whole-or-nothing rule is proved by handing the mapper rows the database would refuse: a
 *    row written outside the API must still never reach a member half-drawn (T-12.9-19);
 *  - `getExplorarBannerForMember`: the module set is read BEFORE the transaction opens, and the transaction runs ONE
 *    statement (the seam is mocked, so the statement count is exact).
 *
 * The SQL (the policy, the `enabled` filter) is proved by pgTAP 246 and by `social-explorar-banner.test.ts`.
 */

const callOrder = vi.hoisted(() => ({ events: [] as string[], rows: [] as unknown[] }));
vi.mock('@rede-social/core/db/tenant-tx', () => ({
  withTenantTx: <T>(_ctx: unknown, fn: (tx: unknown) => Promise<T>): Promise<T> => {
    callOrder.events.push('tx-open');
    return fn({
      execute: async () => {
        callOrder.events.push('statement');
        return callOrder.rows;
      },
    });
  },
}));

const flags = vi.hoisted(() => ({ keys: new Set<string>() }));
vi.mock('@rede-social/core/server/modules/flags-cache', () => ({
  moduleFlags: {
    enabledKeys: async () => {
      callOrder.events.push('flags');
      return flags.keys;
    },
  },
}));

const { getExplorarBannerForMember, toMemberExplorarBanner } = await import('../server/service');

type Row = NonNullable<Parameters<typeof toMemberExplorarBanner>[0]>;

const IMAGE = '3f2b8c1e-5d4a-4b6f-9a7e-1c2d3e4f5a6b';
const ctx = {
  userId: '11111111-1111-4111-8111-111111111111',
  tenantId: '44444444-4444-4444-8444-444444444444',
  role: 'member' as const,
  requestId: 'req-1',
};

/** A complete, ON page row for `eventos`; each test overrides what it probes. */
const pageRow = (over: Partial<Row> = {}): Row => ({
  enabled: true,
  image_asset_id: IMAGE,
  text: 'Conheça a programação do mês',
  action_label: 'Ver eventos',
  destination_kind: 'page',
  page_key: 'eventos',
  link_url: null,
  ...over,
});

const linkRow = (over: Partial<Row> = {}): Row =>
  pageRow({
    destination_kind: 'link',
    page_key: null,
    link_url: 'https://example.com/colecao',
    ...over,
  });

const ON = new Set(['events', 'store', 'courses', 'communities', 'reels']);

beforeEach(() => {
  callOrder.events = [];
  callOrder.rows = [];
  flags.keys = new Set(ON);
});

describe('toMemberExplorarBanner: the whole banner or nothing (D-952)', () => {
  it('answers exactly the five keys the card draws, and the answer parses against the member schema', () => {
    const banner = toMemberExplorarBanner(pageRow(), ON);
    expect(banner).not.toBeNull();
    expect(Object.keys(banner ?? {}).sort()).toEqual(
      ['external', 'href', 'imageAssetId', 'label', 'text'].sort(),
    );
    expect(explorarBannerMemberAnswerSchema.safeParse({ banner }).success).toBe(true);
  });

  it('maps an app page to the closed list’s path, internal, and never reads the path from the row', () => {
    expect(toMemberExplorarBanner(pageRow(), ON)).toEqual({
      imageAssetId: IMAGE,
      text: 'Conheça a programação do mês',
      label: 'Ver eventos',
      href: '/eventos',
      external: false,
    });
    // A row that smuggles an address into a page destination does not change the path.
    expect(toMemberExplorarBanner(pageRow({ link_url: 'https://example.com/x' }), ON)?.href).toBe(
      '/eventos',
    );
  });

  it('maps every page of the closed list to its own path: cursos is /area-membros, never the admin hub', () => {
    const expected: Record<string, string> = {
      loja: '/loja',
      eventos: '/eventos',
      cursos: '/area-membros',
      comunidades: '/comunidades',
      reels: '/reels',
    };
    for (const [key, href] of Object.entries(expected)) {
      const banner = toMemberExplorarBanner(pageRow({ page_key: key }), ON);
      expect(banner?.href, key).toBe(href);
      expect(banner?.external, key).toBe(false);
      expect(banner?.href, key).not.toBe('/cursos');
    }
  });

  it('maps a link to the stored https address, external, and never answers a path for it', () => {
    expect(toMemberExplorarBanner(linkRow(), ON)).toEqual({
      imageAssetId: IMAGE,
      text: 'Conheça a programação do mês',
      label: 'Ver eventos',
      href: 'https://example.com/colecao',
      external: true,
    });
    // A page key left on a link row changes nothing.
    expect(toMemberExplorarBanner(linkRow({ page_key: 'loja' }), ON)?.href).toBe(
      'https://example.com/colecao',
    );
  });

  it('never answers an empty href for a page, nor a path for a link', () => {
    for (const row of [pageRow(), linkRow()]) {
      const banner = toMemberExplorarBanner(row, ON);
      expect(banner?.href).not.toBe('');
      expect(banner?.href.startsWith('/')).toBe(row.destination_kind === 'page');
    }
  });

  it.each([
    ['no image', { image_asset_id: null }],
    ['a null text', { text: null }],
    ['an empty text', { text: '' }],
    ['a null label', { action_label: null }],
    ['an empty label', { action_label: '' }],
    ['no destination kind', { destination_kind: null }],
    ['a page destination with no key', { page_key: null }],
    ['a page key outside the closed list', { page_key: 'admin' }],
    ['a page key in capitals', { page_key: 'EVENTOS' }],
  ] as const)('is nothing for a row with %s (each of the parts is needed)', (_name, over) => {
    expect(toMemberExplorarBanner(pageRow(over), ON)).toBeNull();
  });

  it.each([
    ['no address', { link_url: null }],
    ['an empty address', { link_url: '' }],
    ['an http address', { link_url: 'http://example.com/colecao' }],
    ['an address with userinfo', { link_url: 'https://usuario:senha@example.com/colecao' }],
    ['an address with a space', { link_url: 'https://example.com/a b' }],
    ['a javascript address', { link_url: 'javascript:alert(1)' }],
  ] as const)('is nothing for a link row with %s (re-checked at read time)', (_name, over) => {
    expect(toMemberExplorarBanner(linkRow(over), ON)).toBeNull();
  });

  it('is nothing for a row that is off, however complete, and for no row at all', () => {
    expect(toMemberExplorarBanner(pageRow({ enabled: false }), ON)).toBeNull();
    expect(toMemberExplorarBanner(linkRow({ enabled: false }), ON)).toBeNull();
    expect(toMemberExplorarBanner(null, ON)).toBeNull();
  });
});

describe('toMemberExplorarBanner: the read-time drop (D-954)', () => {
  it('drops a page banner exactly when its module is not in the set, and shows it when it is', () => {
    const without = new Set(ON);
    without.delete('events');
    expect(toMemberExplorarBanner(pageRow(), without)).toBeNull();
    expect(toMemberExplorarBanner(pageRow(), ON)).not.toBeNull();
    // A different module being off changes nothing for this page.
    const otherOff = new Set(ON);
    otherOff.delete('store');
    expect(toMemberExplorarBanner(pageRow(), otherOff)).not.toBeNull();
  });

  it('judges each page by its OWN module (cursos by courses, loja by store)', () => {
    const noCourses = new Set(ON);
    noCourses.delete('courses');
    expect(toMemberExplorarBanner(pageRow({ page_key: 'cursos' }), noCourses)).toBeNull();
    expect(toMemberExplorarBanner(pageRow({ page_key: 'loja' }), noCourses)).not.toBeNull();
  });

  it('never drops a link by a module switch: a link has no page', () => {
    expect(toMemberExplorarBanner(linkRow(), new Set())).not.toBeNull();
  });

  it('does not mutate the row it is handed (reading changes nothing)', () => {
    const row = pageRow();
    const copy = { ...row };
    toMemberExplorarBanner(row, new Set());
    toMemberExplorarBanner(row, ON);
    expect(row).toEqual(copy);
  });
});

describe('getExplorarBannerForMember (D-946: one statement, flags before the transaction)', () => {
  it('reads the module set first, then runs ONE statement in ONE transaction', async () => {
    callOrder.rows = [pageRow()];
    const banner = await getExplorarBannerForMember(ctx);
    expect(banner?.href).toBe('/eventos');
    expect(callOrder.events).toEqual(['flags', 'tx-open', 'statement']);
  });

  it('answers null for a tenant with no row, still with one statement and the flags first', async () => {
    callOrder.rows = [];
    await expect(getExplorarBannerForMember(ctx)).resolves.toBeNull();
    expect(callOrder.events).toEqual(['flags', 'tx-open', 'statement']);
  });

  it('answers null when the page module is off, with the same one statement', async () => {
    callOrder.rows = [pageRow()];
    flags.keys = new Set(['feed', 'social']);
    await expect(getExplorarBannerForMember(ctx)).resolves.toBeNull();
    expect(callOrder.events.filter((event) => event === 'statement')).toHaveLength(1);
  });
});
