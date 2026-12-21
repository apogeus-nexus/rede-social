// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Phase 14 plan 05 (GOOG-01, GOOG-09, GOOG-11; D-1053, D-1054, D-1055, D-1061; UI-D-1065, UI-D-1069,
 * UI-D-1070). `/entrar` shows ONE Google button, inside the shipped "ou" group under the form, only on a
 * tenant host whose by-host fact `googleEnabled` is exactly true; everywhere else the page is the page of
 * today. `?erro=google` shows one plain failure line. Real pt-BR catalog and the real `GoogleButton`; the
 * form controls are stubs (the mock set of `page.test.tsx`).
 */

const mocks = vi.hoisted(() => ({
  brand: {} as Record<string, unknown>,
  fetch: vi.fn(),
  signupHref: '/cadastro' as string | null,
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
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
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
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getClaims: async () => ({ data: null }) } }),
}));
vi.mock('@/lib/tenant-host', () => ({ signupPath: () => mocks.signupHref }));
vi.mock('@/components/profile/RearmProfileNudge', () => ({ RearmProfileNudge: () => null }));
vi.mock('@/components/push/ForgetSignedOutDevice', () => ({ ForgetSignedOutDevice: () => null }));
vi.mock('../AuthBrand', () => ({ hasLogo: () => false }));
vi.mock('../AuthInput', () => ({
  AuthInput: ({ id, name }: { id: string; name: string }) => <input id={id} name={name} />,
}));
vi.mock('../SubmitButton', () => ({
  SubmitButton: ({ label }: { label: string }) => <button type="submit">{label}</button>,
}));
vi.mock('./actions', () => ({ login: vi.fn() }));

const { default: EntrarPage } = await import('./page');

const FAILED = 'Não foi possível entrar com o Google. Tente de novo ou use seu e-mail e senha.';
const NOT_ALLOWED = 'Seu acesso ainda não foi liberado. Use o mesmo e-mail da compra.';

const tenantWith = (googleEnabled?: boolean, status = 'active') => ({
  mode: 'tenant',
  displayName: 'Rede Demo',
  tenant: {
    slug: 'rede-demo',
    status,
    ...(googleEnabled === undefined ? {} : { googleEnabled }),
  },
  branding: {},
});

async function show(searchParams: Record<string, string> = {}) {
  render(await EntrarPage({ searchParams: Promise.resolve(searchParams) }));
}

const googleLink = () => screen.queryByRole('link', { name: 'Entrar com Google' });
const createAccount = () => screen.getByRole('link', { name: 'Criar nova conta' });
const form = () => document.querySelector('form') as HTMLFormElement;
const follows = (a: Node, b: Node) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  mocks.signupHref = '/cadastro';
  mocks.brand = tenantWith(true);
  mocks.fetch.mockReset();
  mocks.fetch.mockImplementation(async () =>
    Response.json({ slug: 'rede-demo', displayName: 'Rede Demo', accessCheckoutUrl: null }),
  );
  vi.stubGlobal('fetch', mocks.fetch);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('/entrar: the Google button on a tenant host with the fact on', () => {
  it('shows one Google link to the start route, after the form and before "Criar nova conta"', async () => {
    await show();
    const link = googleLink() as HTMLAnchorElement;
    expect(link).not.toBeNull();
    expect(screen.getAllByRole('link', { name: 'Entrar com Google' })).toHaveLength(1);
    expect(link.getAttribute('href')).toBe('/auth/google?origem=entrar');
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('rel')).toContain('nofollow');
    expect(follows(form(), link)).toBe(true);
    expect(follows(link, createAccount())).toBe(true);
    expect(document.body.textContent).not.toMatch(/gmail/i);
  });

  it('puts one "ou" divider, the Google link and "Criar nova conta" in one flex-col gap-4 group', async () => {
    await show();
    expect(screen.getAllByText('ou')).toHaveLength(1);
    const group = googleLink()?.parentElement as HTMLElement;
    expect(group.className).toContain('flex flex-col gap-4');
    expect(group.contains(createAccount())).toBe(true);
    expect(group.contains(screen.getByText('ou'))).toBe(true);
    expect(group.previousElementSibling).toBe(form());
    expect(group.children).toHaveLength(3);
  });

  it('without a sign-up link the group is the divider and the Google link', async () => {
    mocks.signupHref = null;
    await show();
    expect(screen.getAllByText('ou')).toHaveLength(1);
    expect(googleLink()).not.toBeNull();
    expect(screen.queryByRole('link', { name: 'Criar nova conta' })).toBeNull();
    expect((googleLink() as HTMLElement).parentElement?.children).toHaveLength(2);
  });

  it('computes nothing about the button from the URL', async () => {
    await show({ origem: 'cadastro', google: '1', href: 'https://evil.example/' });
    expect((googleLink() as HTMLAnchorElement).getAttribute('href')).toBe(
      '/auth/google?origem=entrar',
    );
    expect(document.body.innerHTML).not.toContain('evil.example');
  });
});

describe('/entrar: where the Google button is absent, never disabled', () => {
  const cases: Array<[string, () => Record<string, unknown>]> = [
    ['the fact is absent', () => tenantWith(undefined)],
    ['the fact is false', () => tenantWith(false)],
    ['the by-host record could not be read', () => ({ ...tenantWith(true), tenant: null })],
    [
      'the host is the platform host',
      () => ({ mode: 'platform', displayName: null, tenant: null, branding: {} }),
    ],
    [
      'the platform host carries a record that says true',
      () => ({
        mode: 'platform',
        displayName: null,
        tenant: { slug: 'x', status: 'active', googleEnabled: true },
        branding: {},
      }),
    ],
    [
      'the host is generic even with a record that says true',
      () => ({
        mode: 'generic',
        displayName: null,
        tenant: { slug: 'x', status: 'active', googleEnabled: true },
        branding: {},
      }),
    ],
    ['the host is suspended', () => tenantWith(true, 'suspended')],
    ['the host is updating', () => tenantWith(true, 'updating')],
    ['the host is preparing', () => tenantWith(true, 'preparing')],
    ['the host is unavailable', () => tenantWith(true, 'unavailable')],
  ];

  it.each(cases)('renders no Google link and no extra divider when %s', async (_name, brand) => {
    mocks.brand = brand();
    await show();
    expect(googleLink()).toBeNull();
    expect(screen.queryByText(/google/i)).toBeNull();
    expect(document.querySelector('a[href^="/auth/google"]')).toBeNull();
    expect(screen.queryAllByText('ou').length).toBeLessThanOrEqual(1);
  });

  it('with the fact absent the divider and "Criar nova conta" are direct siblings of the form, as before', async () => {
    mocks.brand = tenantWith(undefined);
    await show();
    const divider = form().nextElementSibling as HTMLElement;
    expect(divider.textContent).toBe('ou');
    expect(divider.nextElementSibling).toBe(createAccount());
    expect(createAccount().nextElementSibling).toBeNull();
  });
});

describe('/entrar: the failure line (D-1061, UI-D-1069)', () => {
  it('?erro=google shows exactly one alert with the sentence, above the form, and the button stays', async () => {
    await show({ erro: 'google' });
    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(1);
    const line = alerts[0] as HTMLElement;
    expect(line.textContent).toBe(FAILED);
    expect(line.tagName).toBe('P');
    expect(line.className).toContain('text-center text-sm text-danger');
    expect(follows(line, form())).toBe(true);
    const link = googleLink() as HTMLAnchorElement;
    expect(link).not.toBeNull();
    expect(link.getAttribute('aria-disabled')).toBeNull();
    expect(document.querySelector('input[name="email"]')).not.toBeNull();
  });

  it('names no cause', async () => {
    await show({ erro: 'google' });
    expect((screen.getByRole('alert') as HTMLElement).textContent).not.toMatch(
      /cancel|verific|expir|c[oó]digo|invalid|recus/i,
    );
  });

  it('?erro=nao-liberado shows only the access notice', async () => {
    await show({ erro: 'nao-liberado' });
    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(1);
    expect((alerts[0] as HTMLElement).textContent).toContain(NOT_ALLOWED);
    expect(document.body.textContent).not.toContain(FAILED);
  });

  it('an unknown ?erro= value shows nothing', async () => {
    await show({ erro: 'qualquer-coisa' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.body.textContent).not.toContain(FAILED);
  });

  it('is not drawn in the held-out card', async () => {
    mocks.brand = tenantWith(true, 'suspended');
    await show({ erro: 'google' });
    expect(document.body.textContent).not.toContain(FAILED);
  });

  it('shows the failure line even when Google is off (a stale link must say something)', async () => {
    mocks.brand = tenantWith(false);
    await show({ erro: 'google' });
    expect((screen.getByRole('alert') as HTMLElement).textContent).toBe(FAILED);
    expect(googleLink()).toBeNull();
  });
});

describe('never trapped: a Google-only person on /entrar', () => {
  it('has the Google link and the "Esqueceu a senha?" link on the same screen, with no join state or draft involved', async () => {
    await show();
    const google = screen.getByRole('link', { name: 'Entrar com Google' });
    const forgot = screen.getByRole('link', { name: 'Esqueceu a senha?' });
    expect(google.getAttribute('href')).toBe('/auth/google?origem=entrar');
    expect(forgot.getAttribute('href')).toBe('/esqueci-senha');
  });

  it('keeps both ways after a failed round trip, and names no method and no other community', async () => {
    await show({ erro: 'google', comunidade: 'Outra Comunidade' });
    expect(screen.getByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Esqueceu a senha?' })).toBeTruthy();
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/usa o google|conta google|sem senha|outra comunidade/i);
  });
});
