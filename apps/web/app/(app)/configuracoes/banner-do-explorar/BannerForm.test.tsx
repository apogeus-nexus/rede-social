// @vitest-environment happy-dom
import type { ExplorarBannerAdminAnswer } from '@rede-social/module-social/contracts';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.9-06 (BANNER-31, D-946, D-951, D-958): the banner form. The catalogs are the REAL `admin.explorarBanner.json` and
 * `admin.json` (the RulesEditor pattern); the router, the toast and the server action are stubbed.
 *
 * Task 1 (tracer): a save sends the WHOLE content (the stored image id and destination ride along unchanged), a
 * success toasts and becomes the baseline, a failure toasts and keeps what was typed, a refusal word of the API shows
 * in its field, a lost permission toasts and refreshes.
 */

const { catalogs, toast, router } = await vi.hoisted(async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const read = (name: string) =>
    JSON.parse(readFileSync(join(process.cwd(), 'messages', 'pt-BR', `${name}.json`), 'utf8'));
  return {
    // Both files hold the `admin` root key: merge the subtrees the way `assembleMessages` does.
    catalogs: {
      admin: { ...read('admin').admin, ...read('admin.explorarBanner').admin },
    } as Record<string, unknown>,
    toast: { show: vi.fn(), dismiss: vi.fn() },
    router: { push: vi.fn(), refresh: vi.fn() },
  };
});

const lookup = (ns: string, key: string, values: Record<string, unknown> = {}) => {
  const path = [...ns.split('.'), ...key.split('.')];
  const raw = path.reduce<unknown>(
    (node, part) => (node as Record<string, unknown>)?.[part],
    catalogs,
  );
  return String(raw ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
};

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, values?: Record<string, unknown>) =>
    lookup(ns, key, values),
}));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@rede-social/ui', async (orig) => ({
  ...(await orig<typeof import('@rede-social/ui')>()),
  useToast: () => toast,
}));

const { BannerForm } = await import('./BannerForm');

type Content = ExplorarBannerAdminAnswer['content'];

const IMAGE = '0b000000-0000-4000-8000-000000000001';
const PAGE_LABELS = {
  loja: 'Loja',
  eventos: 'Eventos',
  cursos: 'Cursos',
  comunidades: 'Comunidades',
  reels: 'Reels',
};
const CONTENT: Content = {
  imageAssetId: IMAGE,
  text: 'Novidade na loja',
  label: 'Saiba mais',
  destinationKind: 'page',
  pageKey: 'loja',
  linkUrl: null,
};
const EMPTY: Content = {
  imageAssetId: null,
  text: null,
  label: null,
  destinationKind: null,
  pageKey: null,
  linkUrl: null,
};
const PAGES = [
  { key: 'loja', available: true },
  { key: 'eventos', available: true },
];
const viewOf = (
  content: Content,
  enabled = false,
  pages: { key: string; available: boolean }[] = PAGES,
) => ({
  enabled,
  showing: false,
  reason: null,
  pages,
  content,
});

function setup(
  content: Content = CONTENT,
  action = vi.fn(),
  enabled = false,
  pages: { key: string; available: boolean }[] = PAGES,
) {
  render(
    <BannerForm view={viewOf(content, enabled, pages)} pageLabels={PAGE_LABELS} action={action} />,
  );
  return action;
}

const text = () => screen.getByLabelText('Texto') as HTMLTextAreaElement;
const label = () => screen.getByLabelText('Texto do botão') as HTMLInputElement;
const save = () =>
  screen.getByRole('button', { name: /Salvar banner|Salvando/ }) as HTMLButtonElement;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

afterEach(() => {
  cleanup();
  toast.show.mockReset();
  router.refresh.mockReset();
});

describe('BannerForm: the text and the label (Task 1)', () => {
  it('opens on the saved values with Save disabled, and shows the two cards in order', () => {
    setup();
    expect(text().value).toBe('Novidade na loja');
    expect(label().value).toBe('Saiba mais');
    expect(save().disabled).toBe(true);
    const titles = screen.getAllByText(/^(Imagem e texto|Botão)$/).map((el) => el.textContent);
    expect(titles).toEqual(['Imagem e texto', 'Botão']);
  });

  it('a save sends the WHOLE content including the stored image id and destination, and toasts', async () => {
    const action = setup(
      CONTENT,
      vi.fn().mockResolvedValue({ ok: true, view: viewOf({ ...CONTENT, text: 'Nova' }) }),
    );
    type(text(), 'Nova');
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(action).toHaveBeenCalledWith({ ...CONTENT, text: 'Nova' });
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({ tone: 'success', message: 'Banner salvo.' }),
    );
    // the saved baseline became the draft
    await waitFor(() => expect(save().disabled).toBe(true));
    expect(text().value).toBe('Nova');
  });

  it('a never-configured tenant opens on empty fields and sends nulls beside what was typed', async () => {
    const action = setup(
      EMPTY,
      vi.fn().mockResolvedValue({ ok: true, view: viewOf({ ...EMPTY, text: 'Oi' }) }),
    );
    expect(text().value).toBe('');
    expect(label().value).toBe('');
    type(text(), 'Oi');
    fireEvent.click(save());
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(action).toHaveBeenCalledWith({ ...EMPTY, text: 'Oi' });
  });

  it('a failure toasts the save error and KEEPS every typed value', async () => {
    const action = setup(CONTENT, vi.fn().mockResolvedValue({ ok: false, code: 'failed' }));
    type(text(), 'Outro texto');
    type(label(), 'Ver agora');
    fireEvent.click(save());
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'error',
        message: 'Não foi possível salvar o banner. Tente novamente.',
      }),
    );
    expect(action).toHaveBeenCalledTimes(1);
    expect(text().value).toBe('Outro texto');
    expect(label().value).toBe('Ver agora');
  });

  it('a thrown action is a failure too', async () => {
    setup(CONTENT, vi.fn().mockRejectedValue(new Error('down')));
    type(text(), 'Outro');
    fireEvent.click(save());
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'error',
        message: 'Não foi possível salvar o banner. Tente novamente.',
      }),
    );
    expect(text().value).toBe('Outro');
  });

  it('a refusal word of the API shows in the field that caused it', async () => {
    setup(
      CONTENT,
      vi.fn().mockResolvedValue({ ok: false, code: 'invalid', word: 'label_too_long' }),
    );
    type(label(), 'Outro botão');
    fireEvent.click(save());
    expect(await screen.findByText('O texto do botão pode ter até 24 caracteres.')).toBeTruthy();
    expect(label().getAttribute('aria-invalid')).toBe('true');
    expect(label().value).toBe('Outro botão');
  });

  it('a lost permission toasts the shipped forbidden line and refreshes into the page notFound', async () => {
    setup(CONTENT, vi.fn().mockResolvedValue({ ok: false, code: 'forbidden' }));
    type(text(), 'Outro');
    fireEvent.click(save());
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'error',
        message: 'Você não tem mais permissão para esta ação.',
      }),
    );
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

/**
 * Task 2 (BANNER-31, D-953, D-954, UI-D-949; T-12.9-29): the destination card. The picker lists only the pages the
 * admin view marks available (the API's order, the nav catalog's words), the link uses the shared https rule, only
 * the chosen kind is sent, a chosen segment with no value is sent as no kind at all, and a refusal word lands on the
 * destination's own line.
 */
const ALL_PAGES = [
  { key: 'loja', available: true },
  { key: 'eventos', available: false },
  { key: 'cursos', available: true },
  { key: 'comunidades', available: true },
  { key: 'reels', available: false },
];
const LINK = 'https://example.org/a';
const segment = (name: 'Página do app' | 'Link externo') =>
  screen.getByRole('button', { name }) as HTMLButtonElement;
const picker = () => screen.getByLabelText('Página') as HTMLSelectElement;
const link = () => screen.getByLabelText('Endereço do link') as HTMLInputElement;
const optionTexts = () => [...picker().options].map((option) => option.textContent);
const CONTENT_LINK: Content = {
  ...CONTENT,
  destinationKind: 'link',
  pageKey: null,
  linkUrl: LINK,
};

describe('BannerForm: the destination, the page picker (Task 2)', () => {
  it('lists only the available pages in the API order with the nav catalog words, after the empty option', () => {
    setup(CONTENT, vi.fn(), false, ALL_PAGES);
    expect(optionTexts()).toEqual(['Escolha uma página', 'Loja', 'Cursos', 'Comunidades']);
    expect([...picker().options].map((option) => option.value)).toEqual([
      '',
      'loja',
      'cursos',
      'comunidades',
    ]);
    expect(picker().value).toBe('loja');
    expect(
      screen.getByText('Só aparecem as páginas que a sua comunidade tem ligadas.'),
    ).toBeTruthy();
  });

  it('keeps a saved page whose module is off, selected and marked, and drops it once another is chosen', () => {
    setup({ ...CONTENT, pageKey: 'eventos' }, vi.fn(), false, ALL_PAGES);
    expect(optionTexts()).toEqual([
      'Escolha uma página',
      'Loja',
      'Eventos (desligada)',
      'Cursos',
      'Comunidades',
    ]);
    expect(picker().value).toBe('eventos');
    fireEvent.change(picker(), { target: { value: 'cursos' } });
    expect(optionTexts()).toEqual(['Escolha uma página', 'Loja', 'Cursos', 'Comunidades']);
    expect(picker().value).toBe('cursos');
  });

  it('with no page on, the list is only the empty option', () => {
    setup(EMPTY, vi.fn(), false, [
      { key: 'loja', available: false },
      { key: 'eventos', available: false },
    ]);
    expect(optionTexts()).toEqual(['Escolha uma página']);
  });

  it('opens on "Página do app" with an empty picker for a saved view without a kind, never a stale kind', () => {
    setup(EMPTY, vi.fn(), false, ALL_PAGES);
    expect(segment('Página do app').getAttribute('aria-pressed')).toBe('true');
    expect(segment('Link externo').getAttribute('aria-pressed')).toBe('false');
    expect(picker().value).toBe('');
    expect(screen.queryByLabelText('Endereço do link')).toBeNull();
  });

  it('the admin never sees a field for an app path', () => {
    setup(CONTENT, vi.fn(), false, ALL_PAGES);
    expect(screen.queryByText(/\/loja|\/area-membros|\/eventos/)).toBeNull();
    fireEvent.click(segment('Link externo'));
    // the link kind has ONE url field and nothing that takes a path
    expect(screen.getAllByRole('textbox').map((el) => el.id)).toEqual([
      'explorar-banner-text',
      'explorar-banner-label',
      'explorar-banner-link',
    ]);
  });
});

describe('BannerForm: the destination, the external link (Task 2)', () => {
  it('accepts a valid https link: no error, Save enabled once the kind is chosen', () => {
    setup(CONTENT, vi.fn(), false, ALL_PAGES);
    fireEvent.click(segment('Link externo'));
    type(link(), LINK);
    fireEvent.blur(link());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(link().getAttribute('type')).toBe('url');
    expect(link().getAttribute('inputmode')).toBe('url');
    expect(link().getAttribute('autocomplete')).toBe('off');
    expect(link().getAttribute('autocapitalize')).toBe('none');
    expect(save().disabled).toBe(false);
  });

  it.each([
    ['an http address', 'http://x.org', 'O endereço precisa começar com https://.'],
    ['an address without a scheme', 'example.org', 'O endereço precisa começar com https://.'],
    [
      'an address with userinfo',
      'https://user:pw@example.org',
      'Esse endereço não é válido. Confira e tente de novo.',
    ],
    [
      'an address with a space',
      'https://example.org/a b',
      'Esse endereço não é válido. Confira e tente de novo.',
    ],
    [
      'an address over the length bound',
      `https://example.org/${'a'.repeat(2048)}`,
      'Esse endereço não é válido. Confira e tente de novo.',
    ],
  ])('refuses %s with its own error line and keeps Save disabled', (_what, value, message) => {
    setup(CONTENT, vi.fn(), false, ALL_PAGES);
    fireEvent.click(segment('Link externo'));
    type(link(), value);
    fireEvent.blur(link());
    expect(screen.getByRole('alert').textContent).toBe(message);
    expect(link().getAttribute('aria-invalid')).toBe('true');
    expect(save().disabled).toBe(true);
  });

  it('an empty link is required while the saved banner is ON, and a valid draft while it is OFF', () => {
    setup(CONTENT_LINK, vi.fn(), true, ALL_PAGES);
    type(link(), '');
    fireEvent.blur(link());
    expect(screen.getByRole('alert').textContent).toBe('Informe o endereço do link.');
    expect(save().disabled).toBe(true);
    cleanup();
    setup(CONTENT_LINK, vi.fn(), false, ALL_PAGES);
    type(link(), '');
    fireEvent.blur(link());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(save().disabled).toBe(false);
  });

  it('the shared rule is the one in the payments contract (same verdicts as isCheckoutLink)', async () => {
    const { isCheckoutLink } = await import('@rede-social/contracts/payments');
    for (const value of [LINK, 'http://x.org', 'https://u:p@x.org', 'https://x.org/a b']) {
      cleanup();
      setup(CONTENT, vi.fn(), false, ALL_PAGES);
      fireEvent.click(segment('Link externo'));
      type(link(), value);
      fireEvent.blur(link());
      expect(screen.queryByRole('alert') === null, value).toBe(isCheckoutLink(value));
    }
  });
});

describe('BannerForm: the destination, what is sent (Task 2)', () => {
  it('switching the segment keeps the other value in memory and sends only the chosen kind', async () => {
    const action = setup(
      CONTENT,
      vi.fn().mockResolvedValue({ ok: true, view: viewOf(CONTENT_LINK, false, ALL_PAGES) }),
      false,
      ALL_PAGES,
    );
    fireEvent.click(segment('Link externo'));
    type(link(), LINK);
    fireEvent.click(save());
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(action).toHaveBeenLastCalledWith({
      ...CONTENT,
      destinationKind: 'link',
      pageKey: null,
      linkUrl: LINK,
    });
    // back to the page segment: the saved page is still in the picker, the link is only kept in memory
    await waitFor(() => expect(save().disabled).toBe(true));
    fireEvent.click(segment('Página do app'));
    expect(picker().value).toBe('loja');
    fireEvent.click(segment('Link externo'));
    expect(link().value).toBe(LINK);
  });

  it('sends the page kind with a null link even when a link was typed and then abandoned', async () => {
    const action = setup(
      CONTENT,
      vi.fn().mockResolvedValue({ ok: true, view: viewOf({ ...CONTENT, pageKey: 'eventos' }) }),
    );
    fireEvent.click(segment('Link externo'));
    type(link(), LINK);
    fireEvent.click(segment('Página do app'));
    fireEvent.change(picker(), { target: { value: 'eventos' } });
    fireEvent.click(save());
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(action).toHaveBeenCalledWith({ ...CONTENT, pageKey: 'eventos' });
  });

  it('a chosen segment with no value is sent as no kind at all, never a kind with no value', async () => {
    const action = setup(
      CONTENT,
      vi.fn().mockResolvedValue({
        ok: true,
        view: viewOf({ ...CONTENT, destinationKind: null, pageKey: null }),
      }),
    );
    fireEvent.change(picker(), { target: { value: '' } });
    fireEvent.click(save());
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(action).toHaveBeenCalledWith({
      ...CONTENT,
      destinationKind: null,
      pageKey: null,
      linkUrl: null,
    });
  });

  it('a page kind with no choice shows "Escolha uma página." while the saved banner is ON, nothing while OFF', () => {
    setup(CONTENT, vi.fn(), true, ALL_PAGES);
    fireEvent.change(picker(), { target: { value: '' } });
    fireEvent.blur(picker());
    expect(screen.getByRole('alert').textContent).toBe('Escolha uma página.');
    expect(save().disabled).toBe(true);
    cleanup();
    setup(CONTENT, vi.fn(), false, ALL_PAGES);
    fireEvent.change(picker(), { target: { value: '' } });
    fireEvent.blur(picker());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(save().disabled).toBe(false);
  });
});

describe('BannerForm: the destination, refusal words (Task 2)', () => {
  it.each([
    ['page_unavailable', 'Essa página não está ligada na sua comunidade.'],
    ['page_invalid', 'Escolha uma página.'],
    ['page_required', 'Escolha uma página.'],
  ])('%s shows in the page field and keeps the typed values', async (word, message) => {
    setup(
      CONTENT,
      vi.fn().mockResolvedValue({ ok: false, code: 'invalid', word }),
      false,
      ALL_PAGES,
    );
    type(text(), 'Texto digitado');
    fireEvent.change(picker(), { target: { value: 'cursos' } });
    fireEvent.click(save());
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(picker().getAttribute('aria-invalid')).toBe('true');
    expect(picker().value).toBe('cursos');
    expect(text().value).toBe('Texto digitado');
    expect(toast.show).not.toHaveBeenCalled();
  });

  it.each([
    ['link_invalid', 'Esse endereço não é válido. Confira e tente de novo.'],
    ['link_required', 'Informe o endereço do link.'],
  ])('%s shows in the link field and keeps the typed values', async (word, message) => {
    setup(
      CONTENT,
      vi.fn().mockResolvedValue({ ok: false, code: 'invalid', word }),
      false,
      ALL_PAGES,
    );
    fireEvent.click(segment('Link externo'));
    type(link(), LINK);
    fireEvent.click(save());
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(link().getAttribute('aria-invalid')).toBe('true');
    expect(link().value).toBe(LINK);
  });

  it('editing the destination clears its refusal', async () => {
    setup(
      CONTENT,
      vi.fn().mockResolvedValue({ ok: false, code: 'invalid', word: 'page_unavailable' }),
      false,
      ALL_PAGES,
    );
    fireEvent.change(picker(), { target: { value: 'cursos' } });
    fireEvent.click(save());
    await screen.findByRole('alert');
    fireEvent.change(picker(), { target: { value: 'loja' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
