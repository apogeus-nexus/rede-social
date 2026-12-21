// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Phase 14 plan 05 (GOOG-01, GOOG-09, GOOG-11; D-1053, D-1060, D-1061; UI-D-1066, UI-D-1067, UI-D-1072 to
 * UI-D-1075). `/cadastro` shows ONE Google button ABOVE the form, with its caption and one "ou" divider, only
 * on a tenant host whose by-host fact `googleEnabled` is exactly true; with the fact absent the page is the
 * page of today. `?erro=google` shows one plain failure line. A person whose account is Google-only is never
 * trapped: the button stands on the plain form whatever `?erro=` token the page was reached with, with no
 * join state involved.
 *
 * Real pt-BR catalog and the real `GoogleButton`; the form controls are stubs (the mock set of `page.test.tsx`).
 * The `@/lib/join-draft` mock below serves ONLY the describe named "ja-tem-conta state, retired by plan
 * 09.2-27": plan 09.2-27 deletes that describe (and this mock line) and nothing else of this file.
 */

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  draft: null as { email: string } | null,
  brand: {} as Record<string, unknown>,
  host: {} as Record<string, unknown>,
}));

vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const { join } = await import('node:path');
  const { loadMessages } = await import('@/i18n/messages');
  const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/lib/env', () => ({ env: { API_URL: 'http://api.test' } }));
vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));
vi.mock('@/lib/host-brand', () => ({ getHostBrand: async () => mocks.brand }));
// Serves only the "ja-tem-conta state, retired by plan 09.2-27" describe (see the header).
vi.mock('@/lib/join-draft', () => ({ readJoinDraft: async () => mocks.draft }));
vi.mock('@/lib/tenant-host', () => ({
  getHostTenant: async () => mocks.host,
  signupPath: () => '/cadastro',
}));
vi.mock('@/components/profile/RearmProfileNudge', () => ({ RearmProfileNudge: () => null }));
vi.mock('../../AuthInput', () => ({
  AuthInput: ({ id, name }: { id: string; name: string }) => <input id={id} name={name} />,
}));
vi.mock('../../ConsentFields', () => ({ ConsentFields: () => null }));
vi.mock('../../PasswordField', () => ({
  PasswordField: ({ id, name }: { id: string; name: string }) => (
    <input id={id} name={name} type="password" />
  ),
}));
vi.mock('../../SubmitButton', () => ({
  SubmitButton: ({ label }: { label: string }) => <button type="submit">{label}</button>,
}));
vi.mock('./actions', () => ({ signup: vi.fn(), joinFromSignup: vi.fn() }));

const { default: CadastroPage } = await import('./page');

const FAILED = 'Não foi possível entrar com o Google. Tente de novo ou use seu e-mail e senha.';
const CAPTION = 'Você confirma as regras da comunidade e os termos no próximo passo.';
const NOT_ALLOWED = 'Seu acesso ainda não foi liberado. Use o mesmo e-mail da compra.';
const WRONG_PASSWORD = 'Senha incorreta. Tente de novo ou use Esqueci a senha.';
const FORBIDDEN = /usa o google|conta google|sem senha|outra comunidade|gmail/i;

const tenantHost = {
  mode: 'tenant',
  host: 'demo.test',
  slug: 'rede-demo',
  displayName: 'Rede Demo',
};
const tenantBrand = (googleEnabled?: boolean, status = 'active') => ({
  mode: 'tenant',
  tenant: { status, ...(googleEnabled === undefined ? {} : { googleEnabled }) },
});
const publicTenant = {
  slug: 'rede-demo',
  displayName: 'Rede Demo',
  rulesText: 'Regras',
  rulesVersion: 1,
  termsVersion: 1,
};

async function show(searchParams: Record<string, string> = {}) {
  render(
    await CadastroPage({
      params: Promise.resolve({ slug: 'rede-demo' }),
      searchParams: Promise.resolve(searchParams),
    }),
  );
}

const googleLink = (name = 'Criar conta com Google') => screen.queryByRole('link', { name });
const form = () => document.querySelector('form') as HTMLFormElement;
const follows = (a: Node, b: Node) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  mocks.draft = null;
  mocks.host = tenantHost;
  mocks.brand = tenantBrand(true);
  mocks.fetch.mockReset();
  mocks.fetch.mockImplementation(async () => Response.json(publicTenant));
  vi.stubGlobal('fetch', mocks.fetch);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('/cadastro: the Google button on the plain form, fact on (UI-D-1066, UI-D-1067)', () => {
  it('shows "Criar conta com Google" to the start route, first of every link and field', async () => {
    await show();
    const link = googleLink() as HTMLAnchorElement;
    expect(link).not.toBeNull();
    expect(screen.getAllByRole('link', { name: 'Criar conta com Google' })).toHaveLength(1);
    expect(link.getAttribute('href')).toBe('/auth/google?origem=cadastro');
    expect(link.getAttribute('rel')).toContain('nofollow');
    expect(follows(link, form())).toBe(true);
    for (const el of Array.from(document.querySelectorAll('a, input, button'))) {
      if (el !== link) expect(follows(link, el), `${el.tagName} after the Google link`).toBe(true);
    }
    expect(document.body.textContent).not.toMatch(/gmail/i);
  });

  it('orders title, tenant name, Google link, caption, one "ou", the form, then "Já tem conta? Entrar"', async () => {
    await show();
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.textContent).toBe('Criar conta');
    const name = screen.getByText('Rede Demo');
    const link = googleLink() as HTMLElement;
    const caption = screen.getByText(CAPTION);
    const divider = screen.getByText('ou');
    const enter = screen.getByRole('link', { name: 'Entrar' });
    expect(screen.getAllByText('ou')).toHaveLength(1);
    const chain = [h1, name, link, caption, divider, form(), enter];
    for (let i = 0; i < chain.length - 1; i += 1) {
      expect(follows(chain[i] as Node, chain[i + 1] as Node), `item ${i}`).toBe(true);
    }
  });

  it('holds the button and its caption in one flex-col gap-2 block, the caption small and wrapping', async () => {
    await show();
    const link = googleLink() as HTMLElement;
    const block = link.parentElement as HTMLElement;
    expect(block.className).toContain('flex flex-col gap-2');
    const caption = screen.getByText(CAPTION);
    expect(caption.parentElement).toBe(block);
    expect(caption.className).toContain('break-words');
    expect(caption.className).toContain('text-center text-xs text-text-secondary');
  });

  it('?erro=google puts one failure line above the Google link, which stays usable', async () => {
    await show({ erro: 'google' });
    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(1);
    const line = alerts[0] as HTMLElement;
    expect(line.textContent).toBe(FAILED);
    expect(line.className).toContain('text-center text-sm text-danger');
    const link = googleLink() as HTMLAnchorElement;
    expect(follows(line, link)).toBe(true);
    expect(link.getAttribute('aria-disabled')).toBeNull();
    expect(follows(link, form())).toBe(true);
  });

  it('?erro=nao-liberado shows the access notice above the Google link and no failure line', async () => {
    await show({ erro: 'nao-liberado' });
    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(1);
    expect((alerts[0] as HTMLElement).textContent).toContain(NOT_ALLOWED);
    expect(follows(alerts[0] as Node, googleLink() as Node)).toBe(true);
    expect(document.body.textContent).not.toContain(FAILED);
  });

  it('an unknown ?erro= value shows no alert', async () => {
    await show({ erro: 'qualquer-coisa' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(googleLink()).not.toBeNull();
  });
});

describe('/cadastro: where the Google block is absent, never disabled (UI-D-1060)', () => {
  const cases: Array<[string, () => void]> = [
    ['the fact is absent', () => (mocks.brand = tenantBrand(undefined))],
    ['the fact is false', () => (mocks.brand = tenantBrand(false))],
    [
      'the by-host record could not be read',
      () => (mocks.brand = { mode: 'tenant', tenant: null }),
    ],
    [
      'the host is generic, even with a record that says true',
      () => {
        mocks.host = { mode: 'generic', host: 'localhost' };
        mocks.brand = { mode: 'generic', tenant: { status: 'active', googleEnabled: true } };
      },
    ],
  ];

  it.each(cases)('renders the page of today when %s', async (_name, arrange) => {
    arrange();
    await show();
    expect(document.querySelector('a[href^="/auth/google"]')).toBeNull();
    expect(screen.queryByText(CAPTION)).toBeNull();
    expect(screen.queryByText('ou')).toBeNull();
    // Title, tenant name, then the form directly: nothing was added above it.
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.nextElementSibling?.textContent).toBe('Rede Demo');
    expect(h1.nextElementSibling?.nextElementSibling).toBe(form());
  });

  it('a held-out host shows the card and no Google link, whatever the fact says', async () => {
    mocks.brand = tenantBrand(true, 'suspended');
    await show({ erro: 'google' });
    expect(document.querySelector('a[href^="/auth/google"]')).toBeNull();
    expect(document.body.textContent).not.toContain(FAILED);
    expect(document.querySelector('form')).toBeNull();
  });

  it('the failure line still shows with Google off (a stale link must say something)', async () => {
    mocks.brand = tenantBrand(false);
    await show({ erro: 'google' });
    expect((screen.getByRole('alert') as HTMLElement).textContent).toBe(FAILED);
    expect(googleLink()).toBeNull();
  });
});

describe('never trapped: a Google-only person on /cadastro', () => {
  it.each([
    ['no error token', {}],
    ['the duplicate answer ?erro=email-existente', { erro: 'email-existente' }],
    ['an unknown ?erro= token', { erro: 'qualquer-coisa' }],
  ])(
    'keeps the Google link before the form with %s, and names no method or community',
    async (_n, query) => {
      await show(query);
      const link = googleLink() as HTMLElement;
      expect(link).not.toBeNull();
      expect(link.getAttribute('href')).toBe('/auth/google?origem=cadastro');
      expect(follows(link, form())).toBe(true);
      expect(document.body.textContent).not.toMatch(FORBIDDEN);
    },
  );

  it.each([
    ['no error token', {}],
    ['the duplicate answer ?erro=email-existente', { erro: 'email-existente' }],
    ['an unknown ?erro= token', { erro: 'qualquer-coisa' }],
  ])('with Google off the same page holds no Google link (%s)', async (_n, query) => {
    mocks.brand = tenantBrand(undefined);
    await show(query);
    expect(googleLink()).toBeNull();
    expect(document.querySelector('a[href^="/auth/google"]')).toBeNull();
  });
});

describe('ja-tem-conta state, retired by plan 09.2-27', () => {
  const draft = { email: 'ana@example.com' };
  const submit = () => screen.getByRole('button', { name: 'Participar' });

  it('keeps the shipped frame and adds one group below the submit: divider, Google link, the two text links', async () => {
    mocks.draft = draft;
    await show({ estado: 'ja-tem-conta' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Rede Demo');
    expect(screen.getByText('ana@example.com')).toBeTruthy();
    const link = googleLink('Entrar com Google') as HTMLAnchorElement;
    expect(link).not.toBeNull();
    expect(link.getAttribute('href')).toBe('/auth/google?origem=cadastro');
    const group = link.parentElement as HTMLElement;
    expect(group.className).toContain('flex flex-col gap-4');
    expect(group.previousElementSibling).toBe(form());
    expect(screen.getAllByText('ou')).toHaveLength(1);
    const forgot = screen.getByRole('link', { name: 'Esqueci a senha' });
    const other = screen.getByRole('link', { name: 'Usar outro e-mail' });
    const chain = [submit(), screen.getByText('ou'), link, forgot, other];
    for (let i = 0; i < chain.length - 1; i += 1) {
      expect(follows(chain[i] as Node, chain[i + 1] as Node), `item ${i}`).toBe(true);
    }
    expect(group.contains(forgot) && group.contains(other)).toBe(true);
    expect(screen.queryByText(CAPTION)).toBeNull();
    expect(document.body.textContent).not.toMatch(FORBIDDEN);
  });

  it('with Google off the state is today: no group, the links paragraph follows the form', async () => {
    mocks.draft = draft;
    mocks.brand = tenantBrand(undefined);
    await show({ estado: 'ja-tem-conta' });
    expect(document.querySelector('a[href^="/auth/google"]')).toBeNull();
    expect(screen.queryByText('ou')).toBeNull();
    const paragraph = form().nextElementSibling as HTMLElement;
    expect(paragraph.tagName).toBe('P');
    expect(paragraph.textContent).toBe('Esqueci a senha · Usar outro e-mail');
  });

  it('without a readable draft returns the plain form with the expired notice, plus the Google block when on', async () => {
    mocks.draft = null;
    await show({ estado: 'ja-tem-conta' });
    expect((screen.getByRole('status') as HTMLElement).textContent).toBe(
      'Por segurança, preencha o cadastro novamente.',
    );
    expect(googleLink()).not.toBeNull();
    expect(screen.getByText(CAPTION)).toBeTruthy();
    cleanup();
    mocks.brand = tenantBrand(undefined);
    await show({ estado: 'ja-tem-conta' });
    expect(screen.getByRole('status')).toBeTruthy();
    expect(googleLink()).toBeNull();
  });

  it('keeps the shipped wrong-password line and adds no failure line of its own', async () => {
    mocks.draft = draft;
    await show({ estado: 'ja-tem-conta', erro: 'senha' });
    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(1);
    expect((alerts[0] as HTMLElement).textContent).toBe(WRONG_PASSWORD);
    expect(document.body.textContent).not.toContain(FAILED);
    cleanup();
    await show({ estado: 'ja-tem-conta', erro: 'google' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(googleLink('Entrar com Google')).not.toBeNull();
  });
});
