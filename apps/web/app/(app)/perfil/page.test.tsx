// @vitest-environment node

import { join } from 'node:path';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToReadableStream } from 'react-dom/server.browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';

/**
 * Quick 261117-n9r (2026-11-17): the account e-mail under the name on `/perfil` is the tenant
 * administrator's alone. The page decides it on the server, so a member's or a support agent's HTML
 * must never carry the string (not hidden by CSS: not there). Rendered through the real streaming
 * renderer, with the REAL `ProfileHero` (the subject), the real catalog and the real pure libs; only
 * the API boundary (bootstrap, own profile) and the sections under the hero are stubbed, since this
 * test does not care about them. The assertions read the WHOLE html string.
 */

const mocks = vi.hoisted(() => ({
  requireBootstrap: vi.fn(),
  loadOwnProfile: vi.fn(),
  loadProfileGrid: vi.fn(),
  getAuthorCount: vi.fn(),
  getSocialProfile: vi.fn(),
  apiFetch: vi.fn(),
  phoneShortcuts: vi.fn(),
}));
const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));

vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => mocks.apiFetch(...args) }));
// 12.6: the grid's two loaders are SPIED (a refused viewer must never call them). The default answers
// are set in `beforeEach`; one test hands the spy the REAL loader to prove the older-API mapping.
vi.mock('@/lib/feed', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/feed')>()),
  loadProfileGrid: (...args: unknown[]) => mocks.loadProfileGrid(...args),
  getAuthorCount: (...args: unknown[]) => mocks.getAuthorCount(...args),
}));
vi.mock('@/lib/social', () => ({
  getSocialProfile: (...args: unknown[]) => mocks.getSocialProfile(...args),
}));
vi.mock('@/app/(app)/perfil/profile-grid-actions', () => ({ loadMoreProfileGridAction: vi.fn() }));
vi.mock('@/lib/bootstrap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/bootstrap')>()),
  requireBootstrap: () => mocks.requireBootstrap(),
}));
vi.mock('@/lib/profile', () => ({ loadOwnProfile: () => mocks.loadOwnProfile() }));
vi.mock('@/lib/tenant-host', () => ({
  getHostTenant: async () => ({ mode: 'tenant', host: 'comunidade.exemplo.com.br' }),
}));
vi.mock('@/lib/admin-icon-cookie', () => ({ readAdminIconChoice: async () => null }));
// 15-03: the shortcuts helper is SPIED and calls through by default, so a case reads the layout the page
// handed it; the real `phoneShellNav` stays in use.
vi.mock('@/lib/phone-shortcuts', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/phone-shortcuts')>();
  return {
    ...original,
    phoneShortcuts: (...args: Parameters<typeof original.phoneShortcuts>) =>
      mocks.phoneShortcuts(...args),
  };
});
// 12.11-05: the menu is its own component and test; here only what the page hands it.
vi.mock('@/components/profile/ProfileMenu', () => ({
  ProfileMenu: ({
    groups,
    shortcuts = [],
  }: {
    groups: { rows: { href: string }[] }[];
    shortcuts?: { key: string; narrowOnly: boolean }[];
  }) => (
    <i
      data-menu-marker=""
      data-rows={groups.flatMap((group) => group.rows.map((row) => row.href)).join(' ')}
      data-shortcuts={shortcuts.map((row) => `${row.key}:${row.narrowOnly}`).join(' ')}
    />
  ),
}));
vi.mock('@/components/profile/ProfileCompletenessCard', () => ({
  ProfileCompletenessCard: () => <i data-completeness-marker="" />,
}));
vi.mock('@/components/profile-form/MyAnswersSection', () => ({
  MyAnswersSection: () => null,
  MyAnswersSkeleton: () => null,
}));
vi.mock('@/components/profile-form/NewQuestionsNotice', () => ({ NewQuestionsNotice: () => null }));
vi.mock('@/components/social/SocialProfileBlock', () => ({
  SocialProfileBlock: ({ postsCount }: { postsCount?: boolean }) => (
    <i data-counts-marker="" data-posts-count={String(postsCount === true)} />
  ),
}));
vi.mock('@/components/media/MediaImage', () => ({ MediaImage: () => null }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { default: ProfilePage } = await import('./page');
const { phoneShortcuts: realPhoneShortcuts } =
  await vi.importActual<typeof import('@/lib/phone-shortcuts')>('@/lib/phone-shortcuts');

const EMAIL = 'ana@example.com';

const bootstrapFor = (
  role: string,
  extra: { modules?: { key: string }[]; permissions?: string[] } = {},
) => ({
  membership: { role },
  modules: extra.modules ?? [],
  permissions: extra.permissions ?? [],
  tenant: { displayName: 'Ana Mentoria', timezone: 'America/Sao_Paulo', branding: {} },
});

async function html(query: Record<string, string | string[]> = {}): Promise<string> {
  const ui = await ProfilePage({ searchParams: Promise.resolve(query) });
  const stream = await renderToReadableStream(
    <NextIntlClientProvider locale="pt-BR" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
  await stream.allReady;
  return new Response(stream).text();
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.apiFetch.mockImplementation(async () => new Response(null, { status: 404 }));
  mocks.phoneShortcuts.mockImplementation(realPhoneShortcuts);
  mocks.loadProfileGrid.mockResolvedValue({
    status: 'open',
    page: { items: [], nextCursor: null },
  });
  mocks.getAuthorCount.mockResolvedValue({ status: 'ok', count: 58 });
  mocks.getSocialProfile.mockResolvedValue({ status: 'not-eligible' });
  mocks.loadOwnProfile.mockResolvedValue({
    membershipId: '00000000-0000-4000-8000-0000000000aa',
    displayName: 'Ana Souza',
    bio: 'Corro aos domingos.',
    avatarAssetId: null,
    avatarUrl: null,
    email: EMAIL,
    nudgeDismissedAt: null,
    needsNudge: false,
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('/perfil: the e-mail under the name is the administrator alone', () => {
  it('a member gets the name and the bio but never the e-mail anywhere in the html', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('member'));
    const out = await html();
    expect(out).toContain('Ana Souza');
    expect(out).toContain('Corro aos domingos.');
    expect(out).not.toContain(EMAIL);
  });

  it('support_tenant is held back on purpose (lowest-risk reading): no e-mail either', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('support_tenant'));
    const out = await html();
    expect(out).toContain('Ana Souza');
    expect(out).not.toContain(EMAIL);
  });

  it('admin_tenant sees the e-mail exactly once, after the name', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('admin_tenant'));
    const out = await html();
    expect(out).toContain('Ana Souza');
    expect(out.split(EMAIL)).toHaveLength(2);
    expect(out.indexOf('Ana Souza')).toBeLessThan(out.indexOf(EMAIL));
  });
});

/* ── 12.6 (GRID-21, D-897, D-898, D-899, D-900): the grid composed under the hero ─────────────────── */

const ID = '00000000-0000-4000-8000-0000000000aa';
const MODULES = [{ key: 'feed' }, { key: 'social' }];
const MEMBER = bootstrapFor('member', { modules: MODULES, permissions: ['social.participate'] });

function post(n: number) {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    createdAt: '2026-11-27T12:00:00.000Z',
    editedAt: null,
    caption: `Legenda ${n}`,
    author: { membershipId: ID, displayName: 'Ana Souza', avatarAssetId: null },
    likeCount: 0,
    commentCount: 0,
    viewerLiked: false,
    communityId: null,
    community: null,
    canManage: false,
    mediaKind: 'none',
    media: [],
    linkPreview: null,
  };
}

const openWith = (count: number) => ({
  status: 'open',
  page: { items: Array.from({ length: count }, (_, i) => post(i + 1)), nextCursor: null },
});

const GRID = 'data-testid="profile-grid-section"';
const GROUP = 'flex flex-col gap-4 empty:hidden';

/** The HTML the shell flushes plus whatever settles within a short idle window (a never-settling grid
 *  keeps its boundary open forever, so `allReady` cannot be awaited for it). */
async function shellHtml(): Promise<string> {
  const ui = await ProfilePage({ searchParams: Promise.resolve({}) });
  const stream = await renderToReadableStream(
    <NextIntlClientProvider locale="pt-BR" messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let out = '';
  for (;;) {
    const next = await Promise.race([
      reader.read(),
      new Promise<'idle'>((resolve) => setTimeout(() => resolve('idle'), 250)),
    ]);
    if (next === 'idle' || next.done) break;
    out += decoder.decode(next.value, { stream: true });
  }
  await reader.cancel().catch(() => {});
  return out;
}

describe('/perfil: the publications grid (12.6)', () => {
  it('a member with social on: hero, counts (with the posts cell asked), grid, then the later sections, in that order', async () => {
    mocks.requireBootstrap.mockResolvedValue(MEMBER);
    mocks.loadProfileGrid.mockResolvedValue(openWith(3));
    const out = await html();

    expect(mocks.loadProfileGrid).toHaveBeenCalledWith(ID);
    expect(out).toContain('data-posts-count="true"');
    const hero = out.indexOf('Ana Souza');
    const counts = out.indexOf('data-counts-marker');
    const grid = out.indexOf(GRID);
    const completeness = out.indexOf('data-completeness-marker');
    expect(hero).toBeGreaterThan(-1);
    expect(hero).toBeLessThan(counts);
    expect(counts).toBeLessThan(grid);
    expect(grid).toBeLessThan(completeness);
    // One group holds the counts and the grid (16px between them), the grid outside any px-4 wrapper.
    expect(out).toContain(GROUP);
    expect(out.indexOf(GROUP)).toBeLessThan(counts);
    expect(out.split('data-testid="profile-post-tile"')).toHaveLength(4);
    // The heading is the section's own: exactly one, and the page adds no second one (D-900).
    expect(out.split('profile-grid-heading-').length - 1).toBeGreaterThanOrEqual(1);
    expect(out.split(GRID)).toHaveLength(2);
  });

  it("a member with social OFF gets today's profile: no request, no group, no cell, no grid, no skeleton", async () => {
    mocks.requireBootstrap.mockResolvedValue(
      bootstrapFor('member', { modules: [{ key: 'feed' }], permissions: [] }),
    );
    const out = await html();

    expect(mocks.loadProfileGrid).not.toHaveBeenCalled();
    expect(mocks.getAuthorCount).not.toHaveBeenCalled();
    expect(out).not.toContain(GRID);
    expect(out).not.toContain(GROUP);
    expect(out).not.toContain('Carregando publicações');
    expect(out).not.toContain('profile-post-tile');
    expect(out).not.toContain('Você ainda não publicou');
    // The counts wrapper is today's, without the posts cell.
    expect(out).toContain('data-posts-count="false"');
    expect(out).toContain('px-4 empty:hidden');
  });

  it('a member with the feed module OFF asks nothing either', async () => {
    mocks.requireBootstrap.mockResolvedValue(
      bootstrapFor('member', { modules: [{ key: 'social' }], permissions: ['social.participate'] }),
    );
    const out = await html();
    expect(mocks.loadProfileGrid).not.toHaveBeenCalled();
    expect(out).not.toContain(GRID);
    expect(out).not.toContain(GROUP);
  });

  it('the admin: the lone Publicações cell, then the grid (social off does not stop it), and no panel here', async () => {
    mocks.requireBootstrap.mockResolvedValue(
      bootstrapFor('admin_tenant', { modules: [{ key: 'feed' }], permissions: [] }),
    );
    mocks.loadProfileGrid.mockResolvedValue(openWith(2));
    const out = await html();

    expect(mocks.getAuthorCount).toHaveBeenCalledWith(ID);
    expect(mocks.loadProfileGrid).toHaveBeenCalledWith(ID);
    const cell = out.indexOf('grid-cols-1');
    const grid = out.indexOf(GRID);
    expect(out.indexOf('Ana Souza')).toBeLessThan(cell);
    expect(cell).toBeGreaterThan(-1);
    expect(cell).toBeLessThan(grid);
    // 12.11-05: the owner panel lives on /perfil/insights; the menu is the way there.
    expect(out).not.toContain('data-profile-section="owner"');
    expect(out).toContain('/perfil/insights');
    // The admin has no follower counts (D-467): the social block is not mounted for that role.
    expect(out).not.toContain('data-counts-marker');
    expect(out).toContain('58');
  });

  it('a support user with an empty open answer renders no grid markup at all', async () => {
    mocks.requireBootstrap.mockResolvedValue(
      bootstrapFor('support_tenant', { modules: [{ key: 'feed' }], permissions: [] }),
    );
    const out = await html();
    expect(mocks.loadProfileGrid).toHaveBeenCalledWith(ID);
    expect(out).not.toContain(GRID);
    expect(out).not.toContain('Você ainda não publicou');
    expect(out).not.toContain('data-counts-marker');
  });

  it('a failing grid (the unavailable answer) keeps the hero, the counts and every later section, with the inline error line', async () => {
    mocks.requireBootstrap.mockResolvedValue(MEMBER);
    mocks.loadProfileGrid.mockResolvedValue({ status: 'unavailable' });
    const out = await html();

    expect(out).toContain('Ana Souza');
    expect(out).toContain('data-counts-marker');
    expect(out).toContain('data-completeness-marker');
    expect(out).toContain('Não foi possível carregar as publicações.');
    expect(out).toContain('href="/perfil"');
    expect(out).not.toContain('Algo deu errado');
  });

  it('a grid read that REJECTS (a contract breach) still streams the hero and every later section', async () => {
    mocks.requireBootstrap.mockResolvedValue(MEMBER);
    mocks.loadProfileGrid.mockRejectedValue(new Error('boom'));
    const out = await html();
    expect(out).toContain('Ana Souza');
    expect(out).toContain('data-counts-marker');
    expect(out).toContain('data-completeness-marker');
  });

  it('a grid read that NEVER settles does not delay the hero, the counts or the later sections (EP-054)', async () => {
    mocks.requireBootstrap.mockResolvedValue(MEMBER);
    mocks.loadProfileGrid.mockReturnValue(new Promise(() => {}));
    const out = await shellHtml();

    expect(out).toContain('Ana Souza');
    expect(out).toContain('data-counts-marker');
    expect(out).toContain('data-completeness-marker');
    expect(out).toContain('Carregando publicações');
    expect(out).not.toContain(GRID);
  });

  it('an API older than the web (a 400 on the author read) renders no grid and no error screen', async () => {
    mocks.requireBootstrap.mockResolvedValue(MEMBER);
    const actual = await vi.importActual<typeof import('@/lib/feed')>('@/lib/feed');
    mocks.loadProfileGrid.mockImplementation(actual.loadProfileGrid);
    mocks.apiFetch.mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'x' } }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const out = await html();

    expect(mocks.apiFetch).toHaveBeenCalled();
    expect(out).toContain('Ana Souza');
    expect(out).toContain('data-completeness-marker');
    expect(out).not.toContain(GRID);
    expect(out).not.toContain('Não foi possível carregar as publicações.');
    expect(out).not.toContain('Algo deu errado');
  });
});

/* ── 12.11-05 (AJU-15, UI-D-1003): the owner panel's old links ────────────────────────────────────── */

describe('/perfil: a saved panel link follows the panel to /perfil/insights', () => {
  it('/perfil?area=membros redirects to /perfil/insights?area=membros, before the profile is read', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('admin_tenant'));
    await expect(html({ area: 'membros' })).rejects.toThrow(
      /^REDIRECT \/perfil\/insights\?area=membros$/,
    );
    expect(mocks.loadOwnProfile).not.toHaveBeenCalled();
  });

  it('carries the whole query, repeated keys included, onto the fixed path', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('member'));
    await expect(html({ area: 'conteudo', post: 'x y', quem: ['a', 'b'] })).rejects.toThrow(
      'REDIRECT /perfil/insights?area=conteudo&post=x+y&quem=a&quem=b',
    );
  });

  it('a role without insights stays on the profile', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('support_tenant'));
    expect(await html({ area: 'membros' })).toContain('Ana Souza');
  });

  it('a query without area stays on the profile', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('admin_tenant'));
    expect(await html({ post: 'x' })).toContain('Ana Souza');
  });
});

/* ── 15-03 (MENU-11; D-1085, D-1086, UI-D-1095): the profile menu's shortcuts ─────────────────────── */

describe("the profile menu's shortcuts (MENU-11)", () => {
  const shortcutsOf = (out: string) => /data-shortcuts="([^"]*)"/.exec(out)?.[1];

  it('a member with the default brand gets no shortcut, and the helper read no saved layout', async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('member'));
    const out = await html();
    expect(shortcutsOf(out)).toBe('');
    expect(mocks.phoneShortcuts).toHaveBeenCalledTimes(1);
    expect(mocks.phoneShortcuts.mock.calls[0]?.[1]).toBeNull();
  });

  it('hands the helper the SAVED menu as the layout, never a re-derived one', async () => {
    const phoneMenu = { bar: ['home', 'store', 'profile'], top: ['feed', 'chat'], hidden: [] };
    mocks.requireBootstrap.mockResolvedValue({
      ...bootstrapFor('member'),
      tenant: {
        displayName: 'Ana Mentoria',
        timezone: 'America/Sao_Paulo',
        branding: { phoneMenu },
      },
    });
    await html();
    expect(mocks.phoneShortcuts.mock.calls[0]?.[1]).toEqual(phoneMenu);
  });

  it("hands the helper's answer to the menu", async () => {
    mocks.requireBootstrap.mockResolvedValue(bootstrapFor('member'));
    mocks.phoneShortcuts.mockReturnValue([
      { key: 'store', href: '/loja', icon: 'store', label: 'Loja', narrowOnly: true },
    ]);
    expect(shortcutsOf(await html())).toBe('store:true');
  });

  it('keeps the menu rows of the three roles as they were', async () => {
    const rowsOf = async (role: string, permissions: string[] = []) => {
      mocks.requireBootstrap.mockResolvedValue(bootstrapFor(role, { permissions }));
      return /data-rows="([^"]*)"/.exec(await html())?.[1] ?? '';
    };
    expect(await rowsOf('member')).toContain('/perfil/insights');
    expect(await rowsOf('support_tenant')).not.toContain('/configuracoes/membros');
    expect(await rowsOf('admin_tenant')).toContain('/perfil/insights');
  });
});
