// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Phase 14 plan 05 (GOOG-10; D-1056, the one exception to D-311; UI-D-1076, UI-D-1077; T-14-19). On
 * `/participar`, when the join state is `joinable` and the session's `app_metadata.google_sub` is a string,
 * the name field starts with the Google name, cleaned on the server (`normalizeGoogleName`: trimmed, spaces
 * collapsed, NFC, cut by code points) and stays editable. Every other session sees the empty field as
 * before. Real pt-BR catalog; the form controls are stubs that expose the value they received.
 */

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  fetch: vi.fn(),
  claims: {} as Record<string, unknown>,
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
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => mocks.apiFetch(...args) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: { claims: mocks.claims } }) },
  }),
}));
vi.mock('@/lib/tenant-host', () => ({
  getHostTenant: async () => ({
    mode: 'tenant',
    host: 'demo.test',
    slug: 'rede-demo',
    displayName: 'Rede Demo',
  }),
}));
vi.mock('@/components/profile/RearmProfileNudge', () => ({ RearmProfileNudge: () => null }));
vi.mock('../AuthInput', () => ({
  AuthInput: ({
    id,
    name,
    defaultValue,
    readOnly,
    disabled,
    placeholder,
    error,
  }: {
    id: string;
    name: string;
    defaultValue?: string;
    readOnly?: boolean;
    disabled?: boolean;
    placeholder?: string;
    error?: string;
  }) => (
    <>
      <input
        id={id}
        name={name}
        defaultValue={defaultValue}
        readOnly={readOnly}
        disabled={disabled}
        placeholder={placeholder}
      />
      {error ? <span data-testid={`${id}-error`}>{error}</span> : null}
    </>
  ),
}));
vi.mock('../ConsentFields', () => ({
  ConsentFields: () => (
    <>
      <input type="checkbox" name="acceptRules" />
      <input type="checkbox" name="acceptTerms" />
    </>
  ),
}));
vi.mock('../SubmitButton', () => ({
  SubmitButton: ({ label }: { label: string }) => <button type="submit">{label}</button>,
}));
vi.mock('./actions', () => ({ join: vi.fn(), declineJoin: vi.fn() }));

const { default: ParticiparPage } = await import('./page');
const { GOOGLE_NAME_MAX } = await import('@rede-social/contracts/google');

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function show(searchParams: Record<string, string> = {}) {
  render(await ParticiparPage({ searchParams: Promise.resolve(searchParams) }));
}

const nameInput = () => document.querySelector('input[name="name"]') as HTMLInputElement;
const google = (name?: unknown, extra: Record<string, unknown> = {}) => ({
  email: 'ana@example.com',
  app_metadata: { google_sub: '1098765' },
  user_metadata: name === undefined ? {} : { name },
  ...extra,
});

beforeEach(() => {
  mocks.claims = { email: 'ana@example.com' };
  mocks.apiFetch.mockReset();
  mocks.apiFetch.mockImplementation(async () => json(200, { state: 'joinable' }));
  mocks.fetch.mockReset();
  mocks.fetch.mockImplementation(async () =>
    Response.json({
      slug: 'rede-demo',
      displayName: 'Rede Demo',
      rulesText: 'Regras',
      rulesVersion: 1,
      termsVersion: 1,
    }),
  );
  vi.stubGlobal('fetch', mocks.fetch);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('/participar: the name from Google (D-1056)', () => {
  it('prefills the name of a Google session and leaves the field editable', async () => {
    mocks.claims = google('Maria da Silva');
    await show();
    const input = nameInput();
    expect(input.value).toBe('Maria da Silva');
    expect(input.getAttribute('value')).toBe('Maria da Silva');
    expect(input.readOnly).toBe(false);
    expect(input.disabled).toBe(false);
  });

  it('leaves the field empty for a session with no Google marker, even when a name is set', async () => {
    mocks.claims = {
      email: 'ana@example.com',
      app_metadata: { provider: 'email' },
      user_metadata: { name: 'Maria da Silva' },
    };
    await show();
    expect(nameInput().value).toBe('');
    cleanup();
    mocks.claims = { email: 'ana@example.com', user_metadata: { name: 'Maria da Silva' } };
    await show();
    expect(nameInput().value).toBe('');
  });

  it('does not trust a marker that is not a string', async () => {
    for (const marker of [true, 123, null, { sub: 'x' }]) {
      mocks.claims = { ...google('Maria da Silva'), app_metadata: { google_sub: marker } };
      await show();
      expect(nameInput().value, JSON.stringify(marker)).toBe('');
      cleanup();
    }
  });

  it('never carries the consent ticks: both stay unchecked', async () => {
    mocks.claims = google('Maria da Silva');
    await show({ aceitou: '1', acceptRules: 'on', acceptTerms: 'on' });
    for (const box of Array.from(document.querySelectorAll('input[type="checkbox"]'))) {
      expect((box as HTMLInputElement).checked).toBe(false);
    }
  });
});

describe('/participar: a Google name that is empty (UI-D-1076)', () => {
  it.each([
    ['absent', undefined],
    ['null', null],
    ['a number', 42],
    ['an object', { given: 'Maria' }],
    ['an empty string', ''],
    ['spaces only', '   \t  '],
  ])('leaves the field empty when the name is %s, with no placeholder name', async (_n, value) => {
    mocks.claims = google(value);
    await show();
    expect(nameInput().value).toBe('');
    // never the local part of the e-mail
    expect(document.body.innerHTML).not.toMatch(/value="ana"/);
    expect(nameInput().value).not.toBe('ana');
  });

  it('a marker with no user_metadata at all leaves the field empty', async () => {
    mocks.claims = { email: 'ana@example.com', app_metadata: { google_sub: '1' } };
    await show();
    expect(nameInput().value).toBe('');
  });
});

describe('/participar: how the Google name is cleaned (UI-D-1076, T-14-19)', () => {
  it('turns a decomposed accent into NFC', async () => {
    mocks.claims = google('José da Silva');
    await show();
    expect(nameInput().value).toBe('José da Silva');
    expect(nameInput().value.normalize('NFC')).toBe(nameInput().value);
  });

  it('cuts a 300-character name at the field maximum with no lone surrogate', async () => {
    const long = `${'a'.repeat(119)}\u{1F600}${'b'.repeat(180)}`;
    expect(Array.from(long)).toHaveLength(300);
    mocks.claims = google(long);
    await show();
    const value = nameInput().value;
    expect(Array.from(value).length).toBeLessThanOrEqual(GOOGLE_NAME_MAX);
    expect(value).toBe(`${'a'.repeat(119)}\u{1F600}`);
    expect(/\p{Surrogate}/u.test(value)).toBe(false);
  });

  it('writes a name that looks like markup as plain text in a value attribute, never as an element', async () => {
    mocks.claims = google('<b>x</b>');
    await show();
    expect(nameInput().value).toBe('<b>x</b>');
    expect(document.querySelector('b')).toBeNull();
    expect(nameInput().getAttribute('value')).toBe('<b>x</b>');
    expect(nameInput().children).toHaveLength(0);
  });

  it('keeps a one-word name', async () => {
    mocks.claims = google('Maria');
    await show();
    expect(nameInput().value).toBe('Maria');
  });

  it('trims leading and trailing spaces and collapses repeated spaces', async () => {
    mocks.claims = google('   Maria    da \n  Silva  ');
    await show();
    expect(nameInput().value).toBe('Maria da Silva');
  });
});

describe('/participar: the rest of the screen is unchanged (UI-D-1077)', () => {
  it('keeps the title, the e-mail line, the hint, both consents, Participar and Não participar', async () => {
    mocks.claims = google('Maria da Silva');
    await show();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Participar de Rede Demo');
    expect(document.body.textContent).toContain('Você entrou como ana@example.com.');
    expect(document.body.textContent).toContain('Os membros de Rede Demo verão este nome.');
    expect(nameInput().getAttribute('placeholder')).toBe('Seu nome nesta comunidade');
    expect(document.querySelector('input[name="acceptRules"]')).not.toBeNull();
    expect(document.querySelector('input[name="acceptTerms"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Participar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Não participar' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/gmail|conta google/i);
  });

  it('?erro=validacao&campos=name still shows the field message on the prefilled field', async () => {
    mocks.claims = google('Maria da Silva');
    await show({ erro: 'validacao', campos: 'name' });
    expect(screen.getByTestId('name-error').textContent).toBe('Informe seu nome.');
    expect(screen.getByRole('alert').textContent).toBe(
      'Confira os campos destacados e tente novamente.',
    );
    expect(nameInput().value).toBe('Maria da Silva');
  });

  it('a Google session in any state but joinable gets no form and no prefill', async () => {
    mocks.claims = google('Maria da Silva');
    mocks.apiFetch.mockImplementation(async () => json(200, { state: 'access_required' }));
    await show();
    expect(document.querySelector('input[name="name"]')).toBeNull();
  });
});
