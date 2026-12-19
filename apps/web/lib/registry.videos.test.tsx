import type { Bootstrap } from '@rede-social/contracts';
import { isValidElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

/**
 * 12.12-14 (VID-30, VID-31, VID-38; D-996, D-1001; UI-D-1006 to UI-D-1010; T-12.12-85): the two home slots of the
 * `videos` module, rendered for real with the real catalog. Only the network edge (`apiFetch`) is faked, and
 * React's `cache` is replaced by a per-render memo that a test can "start anew", because outside a React render
 * `cache` does not memoise and the one-request-per-render rule could not be seen otherwise.
 */

const renders = vi.hoisted(() => ({ resets: [] as Array<() => void> }));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    cache: <F extends () => unknown>(fn: F): F => {
      let memo: { value: unknown } | null = null;
      renders.resets.push(() => {
        memo = null;
      });
      return (() => {
        if (memo === null) memo = { value: fn() };
        return memo.value;
      }) as F;
    },
  };
});

vi.mock('@/lib/env', () => ({
  env: {
    API_URL: 'http://api.test',
    PLATFORM_HOST: 'rede-social.test',
    NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
  },
}));
vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/stories', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/stories')>()),
  loadStories: vi.fn(async () => ({ items: [], nextCursor: null })),
  loadHighlights: vi.fn(async () => ({ items: [] })),
}));
vi.mock('@/lib/tenant-host', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/tenant-host')>()),
  primaryHostOrigin: vi.fn(async () => null),
}));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const { loadMessages } = await import('@/i18n/messages');
  const messages = loadMessages();
  return {
    getLocale: vi.fn(async () => 'pt-BR'),
    getTranslations: vi.fn(async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace } as never),
    ),
  };
});

const { apiFetch } = await import('@/lib/api');
const { FeaturedVideoCard } = await import('@/components/videos/FeaturedVideoCard');
const { FeedFilters } = await import('@/components/videos/FeedFilters');
const { WEB_MODULE_REGISTRY, homeSlotsFor } = await import('@/lib/registry');

const fetchMock = vi.mocked(apiFetch);
const FEATURED = {
  id: '3f1c7a52-8a43-4d0b-9d5e-2f6a1b9c0d11',
  videoId: 'dQw4w9WgXcQ',
  title: 'Aula aberta de dezembro',
  description: 'Uma conversa sobre o ano',
};
type Facts = Record<string, unknown>;

function answer(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}

/** A new render pass: the per-render memo starts empty again. */
function newRender(): void {
  for (const reset of renders.resets) reset();
}

function bootstrapWith(
  modules: Array<{ key: string; home?: Array<{ order: number }> }>,
  permissions: string[] = [],
): Bootstrap {
  return {
    permissions,
    modules,
    tenant: { displayName: 'Rede Demo', branding: { logoUrl: null } },
    membership: { profile: { avatarUrl: null } },
  } as unknown as Bootstrap;
}

const VIDEOS_MODULE = { key: 'videos', home: [{ order: 6 }, { order: 8 }] };
const COURSES_MODULE = { key: 'courses' };
const EVENTS_MODULE = { key: 'events', home: [{ order: 7 }] };

function facts(body: Facts) {
  fetchMock.mockResolvedValue(answer(200, body));
}

let errorLog: MockInstance<typeof console.error>;
beforeEach(() => {
  fetchMock.mockReset();
  newRender();
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

const homeCalls = () => fetchMock.mock.calls.filter(([path]) => path === '/v1/videos/home');

async function rowSlot(bootstrap: Bootstrap) {
  const render = WEB_MODULE_REGISTRY.videos?.home?.[0];
  if (!render) throw new Error('the videos row renderer is not registered');
  return render({ bootstrap });
}

describe('the Início videos pills slot (D-996, D-1001, UI-D-1006 to UI-D-1010)', () => {
  it('1. a visible Section video gives the row, whose Vídeos pill opens /videos', async () => {
    facts({ hasVisible: true });
    const node = await rowSlot(bootstrapWith([VIDEOS_MODULE, COURSES_MODULE, EVENTS_MODULE]));

    expect(isValidElement(node)).toBe(true);
    const element = node as ReactElement<{
      pills: Array<{ key: string; href: string; label: string }>;
      label: string;
    }>;
    expect(element.type).toBe(FeedFilters);
    expect(element.props.label).toBe('Conteúdos');
    expect(element.props.pills.map((pill) => pill.key)).toEqual([
      'all',
      'courses',
      'videos',
      'events',
      'lives',
    ]);
    expect(element.props.pills.find((pill) => pill.key === 'videos')?.href).toBe('/videos');
  });

  it('2. with the module on and no video the Vídeos pill is absent and the others follow their own gates', async () => {
    facts({});
    const node = (await rowSlot(
      bootstrapWith([VIDEOS_MODULE, COURSES_MODULE, EVENTS_MODULE]),
    )) as ReactElement<{ pills: Array<{ key: string }> }>;
    expect(node.props.pills.map((pill) => pill.key)).toEqual(['all', 'courses', 'events', 'lives']);
  });

  it('3. with only Tudo left the node is null: no row, no space', async () => {
    facts({});
    expect(await rowSlot(bootstrapWith([VIDEOS_MODULE]))).toBeNull();
    expect(await rowSlot(bootstrapWith([VIDEOS_MODULE, { key: 'feed' }]))).toBeNull();
  });

  it('4. a failed read omits ONLY the Vídeos pill, silently (nothing is drawn for the error)', async () => {
    fetchMock.mockRejectedValue(new TypeError('network down'));
    const node = (await rowSlot(
      bootstrapWith([VIDEOS_MODULE, COURSES_MODULE, EVENTS_MODULE]),
    )) as ReactElement<{ pills: Array<{ key: string }> }>;
    expect(node.props.pills.map((pill) => pill.key)).toEqual(['all', 'courses', 'events', 'lives']);

    newRender();
    fetchMock.mockRejectedValue(new TypeError('network down'));
    expect(await rowSlot(bootstrapWith([VIDEOS_MODULE]))).toBeNull();
  });

  it('5. the resolved node is a plain element tree: no promise, no pending boundary, serialisable props (UI-D-1010)', async () => {
    facts({ hasVisible: true });
    const node = (await rowSlot(bootstrapWith([VIDEOS_MODULE, EVENTS_MODULE]))) as ReactElement<{
      pills: unknown;
      label: string;
    }>;

    expect(typeof (node as unknown as { then?: unknown }).then).toBe('undefined');
    expect(node.type).toBe(FeedFilters);
    expect(JSON.parse(JSON.stringify(node.props))).toEqual(node.props);
    const typeName = typeof node.type === 'function' ? node.type.name : String(node.type);
    expect(typeName).not.toMatch(/Suspense/);
  });

  it('6. a manager of courses gets the manager hrefs for Cursos and Lives through the slot', async () => {
    facts({ hasVisible: true });
    const node = (await rowSlot(
      bootstrapWith([VIDEOS_MODULE, COURSES_MODULE], ['courses.manage']),
    )) as ReactElement<{ pills: Array<{ key: string; href: string }> }>;
    expect(node.props.pills.find((pill) => pill.key === 'courses')?.href).toBe('/cursos');
    expect(node.props.pills.find((pill) => pill.key === 'lives')?.href).toBe('/cursos/lives');
  });
});

describe('homeSlotsFor with the videos module (D-1001, T-12.12-85)', () => {
  it('7. with the module in the bootstrap the row resolves at order 6, keyed videos:0', async () => {
    facts({ hasVisible: true });
    const slots = await homeSlotsFor(bootstrapWith([VIDEOS_MODULE, COURSES_MODULE]));

    const row = slots.find((slot) => slot.key === 'videos:0');
    expect(row?.order).toBe(6);
    expect(isValidElement(row?.node)).toBe(true);
    // No featured video in this answer: the card's slot exists at order 8 and holds a null node (no space).
    expect(slots.find((slot) => slot.key === 'videos:1')).toMatchObject({ order: 8, node: null });
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('8. with the module absent from the bootstrap no videos slot exists and no request is made', async () => {
    facts({ hasVisible: true });
    const slots = await homeSlotsFor(bootstrapWith([COURSES_MODULE, EVENTS_MODULE]));

    expect(slots.filter((slot) => slot.key.startsWith('videos:'))).toEqual([]);
    expect(homeCalls()).toHaveLength(0);
  });

  it('9. an old API (404 on the home route) leaves the row without Vídeos and logs one shape', async () => {
    fetchMock.mockResolvedValue(answer(404, { error: { code: 'NOT_FOUND' } }));
    const slots = await homeSlotsFor(bootstrapWith([VIDEOS_MODULE, COURSES_MODULE, EVENTS_MODULE]));

    const row = slots.find((slot) => slot.key === 'videos:0')?.node as ReactElement<{
      pills: Array<{ key: string }>;
    }>;
    expect(row.props.pills.map((pill) => pill.key)).toEqual(['all', 'courses', 'events', 'lives']);
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledWith('videos_home_failed', { status: 404, code: 'http' });
  });
});

async function cardSlot(bootstrap: Bootstrap) {
  const render = WEB_MODULE_REGISTRY.videos?.home?.[1];
  if (!render) throw new Error('the videos featured renderer is not registered');
  return render({ bootstrap });
}

describe('the Início featured video slot (D-997, UI-D-1011, UI-D-1012)', () => {
  it('11. with a featured video the slot is the card, with the view and the catalog words', async () => {
    facts({ hasVisible: true, featured: FEATURED });
    const node = (await cardSlot(bootstrapWith([VIDEOS_MODULE]))) as ReactElement<{
      view: { href: string; name: string; title: string };
      region: string;
      eyebrow: string;
    }>;

    expect(node.type).toBe(FeaturedVideoCard);
    expect(node.props.view.href).toBe(`/videos/${FEATURED.id}`);
    expect(node.props.view.name).toBe('Assistir: Aula aberta de dezembro');
    expect(node.props.region).toBe('Vídeo em destaque');
    expect(node.props.eyebrow).toBe('Em destaque');
    expect(JSON.parse(JSON.stringify(node.props))).toEqual(node.props);
  });

  it('12. with no featured video the node is null: no card and no space, while the pill still draws', async () => {
    facts({ hasVisible: true });
    expect(await cardSlot(bootstrapWith([VIDEOS_MODULE]))).toBeNull();
    newRender();
    facts({});
    expect(await cardSlot(bootstrapWith([VIDEOS_MODULE]))).toBeNull();
  });

  it('13. a failed read, an old API and an id that is not a uuid all draw no card', async () => {
    fetchMock.mockRejectedValue(new TypeError('network down'));
    expect(await cardSlot(bootstrapWith([VIDEOS_MODULE]))).toBeNull();
    newRender();
    fetchMock.mockResolvedValue(answer(404, { error: { code: 'NOT_FOUND' } }));
    expect(await cardSlot(bootstrapWith([VIDEOS_MODULE]))).toBeNull();
    newRender();
    facts({ featured: { ...FEATURED, id: 'gerenciar' } });
    expect(await cardSlot(bootstrapWith([VIDEOS_MODULE]))).toBeNull();
  });

  it('14. the two slots of one homeSlotsFor call are keyed videos:0 and videos:1 at orders 6 and 8', async () => {
    facts({ hasVisible: true, featured: FEATURED });
    const slots = await homeSlotsFor(bootstrapWith([VIDEOS_MODULE, EVENTS_MODULE]));
    const mine = slots.filter((slot) => slot.key.startsWith('videos:'));
    expect(mine.map((slot) => [slot.key, slot.order])).toEqual([
      ['videos:0', 6],
      ['videos:1', 8],
    ]);
    expect(isValidElement(mine[1]?.node)).toBe(true);
  });
});

describe('ordering, one request and the next render (EDGE-VID-38)', () => {
  it('15. through the real HomeSlots the row comes first under the stories, then the card, then the feed', async () => {
    const { HomeSlots } = await import('@rede-social/core/ui');
    facts({ hasVisible: true, featured: FEATURED });
    const stories = { key: 'stories', home: [{ order: 5 }] };
    const slots = await homeSlotsFor(bootstrapWith([VIDEOS_MODULE, EVENTS_MODULE, stories], []));
    const feed = { key: 'feed:0', order: 10, node: <div data-slot="feed">feed</div> };

    const html = renderToStaticMarkup(
      <HomeSlots slots={[feed, ...[...slots].reverse()]} empty={null} />,
    );
    const rowAt = html.indexOf('<nav');
    const cardAt = html.indexOf('data-featured-photo');
    const feedAt = html.indexOf('data-slot="feed"');
    expect(rowAt).toBeGreaterThan(-1);
    expect(cardAt).toBeGreaterThan(rowAt);
    expect(feedAt).toBeGreaterThan(cardAt);
  });

  it('16. both slots of one homeSlotsFor call make ONE request, and a new render makes a new one', async () => {
    facts({ hasVisible: true, featured: FEATURED });
    await homeSlotsFor(bootstrapWith([VIDEOS_MODULE, COURSES_MODULE]));
    expect(homeCalls()).toHaveLength(1);

    newRender();
    await homeSlotsFor(bootstrapWith([VIDEOS_MODULE, COURSES_MODULE]));
    expect(homeCalls()).toHaveLength(2);
  });

  it('17. a video un-featured between two page loads gives the next page no card and nothing is carried over', async () => {
    facts({ hasVisible: true, featured: FEATURED });
    const first = await homeSlotsFor(bootstrapWith([VIDEOS_MODULE]));
    expect(first.find((slot) => slot.key === 'videos:1')?.node).not.toBeNull();

    newRender();
    facts({ hasVisible: true });
    const second = await homeSlotsFor(bootstrapWith([VIDEOS_MODULE]));
    expect(second.find((slot) => slot.key === 'videos:1')?.node).toBeNull();
    // The Vídeos pill still opens the list, so the row stays.
    expect(second.find((slot) => slot.key === 'videos:0')?.node).not.toBeNull();
  });

  it('18. with the module absent neither slot renders and the Videos routes are never asked', async () => {
    facts({ hasVisible: true, featured: FEATURED });
    const slots = await homeSlotsFor(bootstrapWith([COURSES_MODULE, EVENTS_MODULE]));
    expect(slots.some((slot) => slot.key.startsWith('videos:'))).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
