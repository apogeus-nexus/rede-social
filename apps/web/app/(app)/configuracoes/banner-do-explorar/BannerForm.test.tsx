// @vitest-environment happy-dom
import type { ExplorarBannerAdminAnswer } from '@rede-social/module-social/contracts';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
      // The image field's words (`media.progress`, `media.cancel`) and the ideal-size line (`media.coverSize`).
      media: read('media').media,
      // The hidden suffix the member card carries (`social.explore.banner.newTab`); the preview is inert but takes it.
      social: read('social').social,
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

/**
 * One stateful stand-in for the image field's `useSignedUpload` (the TrackForm pattern): `uploads.current` lets a test
 * finish or hold the upload, read what the form asked of the hook and see the file the form picked.
 */
type UploadStub = {
  pick: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
  reset: ReturnType<typeof vi.fn>;
  options: {
    kind: string;
    purpose: string;
    successKey?: string | null;
    onPicked?: (file: File) => void;
    onCompleted: (asset: unknown) => void;
  };
  setState: (state: string) => void;
  setProgress: (percent: number) => void;
};
const uploads = vi.hoisted(() => ({ current: null as UploadStub | null }));

vi.mock('@/components/media/useSignedUpload', async () => {
  const React = await import('react');
  return {
    useSignedUpload: (options: UploadStub['options']) => {
      const [state, setState] = React.useState('idle');
      const [progress, setProgress] = React.useState(0);
      const own = React.useRef({
        pick: vi.fn(),
        reject: vi.fn(),
        cancel: vi.fn(),
        reset: vi.fn(),
      }).current;
      uploads.current = { ...own, options, setState, setProgress };
      return { state, progress, error: null, ...own };
    },
  };
});

const { BannerForm } = await import('./BannerForm');
const { ExplorarBannerCard } = await import('@/components/explorar-banner/ExplorarBannerCard');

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
  setEnabled = vi.fn(),
  flags: { showing?: boolean; reason?: 'page_off' | null } = {},
) {
  render(
    <BannerForm
      view={{ ...viewOf(content, enabled, pages), ...flags }}
      pageLabels={PAGE_LABELS}
      action={action}
      setEnabledAction={setEnabled}
    />,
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

/**
 * Task 3 (BANNER-31, D-951, UI-D-948, UI-D-951, UI-D-953, A-UI-11; EDGE-BANNER-31): the draft rules, the counters and
 * the layout. Save is enabled only for a valid change; while the saved banner is ON no part can be left empty; a
 * partly filled draft saves while it is OFF; the counters count code points after the shared normaliser, exactly as
 * the API does; the markup is one column of full-width fields with no fixed width.
 */
const form = () => document.querySelector('form') as HTMLFormElement;
const PARTIAL: Content = { ...EMPTY, imageAssetId: IMAGE, text: 'Só o texto' };

describe('BannerForm: when Save is enabled (Task 3)', () => {
  it('is disabled for an unchanged draft, for an invalid filled field and while a save runs, and enabled for a valid change', async () => {
    // Held, then settled at the end: React entangles async transitions, so a save left pending forever would keep the
    // `pending` flag of every LATER test's transition true.
    const held = deferred<unknown>();
    const action = setup(CONTENT, vi.fn().mockReturnValue(held.promise), false, ALL_PAGES);
    expect(save().disabled).toBe(true);
    type(text(), 'a'.repeat(141));
    expect(save().disabled).toBe(true);
    type(text(), 'Texto novo');
    expect(save().disabled).toBe(false);
    type(label(), 'b'.repeat(25));
    expect(save().disabled).toBe(true);
    type(label(), 'Ver agora');
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    await waitFor(() => expect(save().textContent).toBe('Salvando…'));
    expect(save().disabled).toBe(true);
    // a second click and a second submit start no second save
    fireEvent.click(save());
    fireEvent.submit(form());
    expect(action).toHaveBeenCalledTimes(1);
    held.resolve({ ok: false, code: 'failed' });
    await waitFor(() => expect(save().textContent).toBe('Salvar banner'));
  });

  it('a draft equal to the saved content after typing and undoing is not a change', () => {
    setup(CONTENT, vi.fn(), false, ALL_PAGES);
    type(text(), 'Outro');
    expect(save().disabled).toBe(false);
    type(text(), 'Novidade na loja');
    expect(save().disabled).toBe(true);
    // padding and a pasted line break normalise to the saved text: still not a change
    type(text(), '  Novidade\nna   loja ');
    expect(save().disabled).toBe(true);
  });

  it('a chosen segment with no value equals a saved null kind, so it is not a change', () => {
    setup(EMPTY, vi.fn(), false, ALL_PAGES);
    fireEvent.click(segment('Link externo'));
    expect(save().disabled).toBe(true);
    fireEvent.click(segment('Página do app'));
    expect(save().disabled).toBe(true);
  });

  it('a never-configured tenant opens on empty fields with Save disabled, and an all-empty draft is never sent', () => {
    const action = setup(EMPTY, vi.fn(), false, ALL_PAGES);
    expect(save().disabled).toBe(true);
    type(text(), 'a');
    expect(save().disabled).toBe(false);
    type(text(), '');
    expect(save().disabled).toBe(true);
    fireEvent.submit(form());
    expect(action).not.toHaveBeenCalled();
    // even from a saved text, clearing the last thing is not a body the form sends
    cleanup();
    setup({ ...EMPTY, text: 'x' }, action, false, ALL_PAGES);
    type(text(), '');
    expect(save().disabled).toBe(true);
    fireEvent.submit(form());
    expect(action).not.toHaveBeenCalled();
  });
});

describe('BannerForm: the draft rules while the banner is off or on (Task 3)', () => {
  it('with the saved banner OFF a draft with only the text is saved with every other part null and the image id unchanged', async () => {
    const action = setup(
      EMPTY,
      vi.fn().mockResolvedValue({
        ok: true,
        view: viewOf({ ...EMPTY, text: 'Só o texto' }, false, ALL_PAGES),
      }),
      false,
      ALL_PAGES,
    );
    type(text(), 'Só o texto');
    fireEvent.click(save());
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(action).toHaveBeenCalledWith({
      imageAssetId: null,
      text: 'Só o texto',
      label: null,
      destinationKind: null,
      pageKey: null,
      linkUrl: null,
    });
    // after the success the baseline equals the draft
    await waitFor(() => expect(save().disabled).toBe(true));
  });

  it('keeps the stored image id in the body of a partial save', async () => {
    const action = setup(
      PARTIAL,
      vi.fn().mockResolvedValue({
        ok: true,
        view: viewOf({ ...PARTIAL, label: 'Ver' }, false, ALL_PAGES),
      }),
      false,
      ALL_PAGES,
    );
    type(label(), 'Ver');
    fireEvent.click(save());
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(action).toHaveBeenCalledWith({ ...PARTIAL, label: 'Ver' });
  });

  it('a fresh render of a view whose kind is null opens on the first segment with an empty destination', () => {
    setup(PARTIAL, vi.fn(), false, ALL_PAGES);
    expect(segment('Página do app').getAttribute('aria-pressed')).toBe('true');
    expect(picker().value).toBe('');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('with the saved banner ON, clearing the text, the label or the destination shows its required error and disables Save', () => {
    setup(CONTENT, vi.fn(), true, ALL_PAGES);
    type(text(), '');
    fireEvent.blur(text());
    expect(screen.getByRole('alert').textContent).toBe('Escreva o texto do banner.');
    expect(save().disabled).toBe(true);
    type(text(), 'Voltou');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(save().disabled).toBe(false);
    type(label(), '');
    fireEvent.blur(label());
    expect(screen.getByRole('alert').textContent).toBe('Escreva o texto do botão.');
    expect(save().disabled).toBe(true);
    type(label(), 'Ver');
    fireEvent.change(picker(), { target: { value: '' } });
    fireEvent.blur(picker());
    expect(screen.getByRole('alert').textContent).toBe('Escolha uma página.');
    expect(save().disabled).toBe(true);
  });

  it('with the saved banner OFF, an empty text or label is a valid draft and shows no error', () => {
    setup(CONTENT, vi.fn(), false, ALL_PAGES);
    type(text(), '');
    fireEvent.blur(text());
    type(label(), '');
    fireEvent.blur(label());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(save().disabled).toBe(false);
  });

  it('an error never shows while the admin is still typing, only after the field is left or on a save attempt', () => {
    setup(CONTENT, vi.fn(), true, ALL_PAGES);
    type(label(), '');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.blur(label());
    expect(screen.getByRole('alert')).toBeTruthy();
    cleanup();
    const action = setup(CONTENT, vi.fn(), true, ALL_PAGES);
    type(text(), '');
    expect(screen.queryByRole('alert')).toBeNull();
    // a save attempt (the form's own submit) shows what is wrong and sends nothing
    fireEvent.submit(form());
    expect(screen.getByRole('alert').textContent).toBe('Escreva o texto do banner.');
    expect(action).not.toHaveBeenCalled();
  });
});

describe('BannerForm: the counters and the long-text errors (Task 3)', () => {
  it('count the saved values on open', () => {
    setup(CONTENT, vi.fn(), false, ALL_PAGES);
    expect(screen.getByText('16/140')).toBeTruthy();
    expect(screen.getByText('10/24')).toBeTruthy();
  });

  it('count code points after normalisation: a decomposed accent and an emoji are one, a pasted line break is a space', () => {
    setup(EMPTY, vi.fn(), false, ALL_PAGES);
    type(text(), 'é');
    expect(screen.getByText('1/140')).toBeTruthy();
    type(text(), '😀');
    expect(screen.getByText('1/140')).toBeTruthy();
    type(text(), 'a\nb');
    expect(screen.getByText('3/140')).toBeTruthy();
    type(text(), '  a \n\n  b  ');
    expect(screen.getByText('3/140')).toBeTruthy();
    type(label(), 'café 😀');
    expect(screen.getByText('6/24')).toBeTruthy();
  });

  it('the label counter turns text-danger at 24 and not before, and the counters are right-aligned', () => {
    setup(EMPTY, vi.fn(), false, ALL_PAGES);
    type(label(), 'a'.repeat(23));
    const counter = () => screen.getByText(/^\d+\/24$/);
    expect(counter().className).not.toContain('text-danger');
    expect(counter().className).toContain('text-right');
    expect(counter().getAttribute('aria-live')).toBe('off');
    type(label(), 'a'.repeat(24));
    expect(counter().textContent).toBe('24/24');
    expect(counter().className).toContain('text-danger');
    expect(screen.getByText('0/140').className).toContain('text-right');
  });

  it('shows the catalog line for an over-long text and label after the field is left', () => {
    setup(EMPTY, vi.fn(), false, ALL_PAGES);
    type(text(), 'a'.repeat(141));
    fireEvent.blur(text());
    expect(screen.getByRole('alert').textContent).toBe('O texto pode ter até 140 caracteres.');
    expect(text().getAttribute('aria-invalid')).toBe('true');
    expect(text().getAttribute('aria-describedby')).toContain('explorar-banner-text-error');
    type(text(), 'ok');
    type(label(), 'b'.repeat(25));
    fireEvent.blur(label());
    expect(screen.getByRole('alert').textContent).toBe(
      'O texto do botão pode ter até 24 caracteres.',
    );
    expect(label().getAttribute('aria-describedby')).toContain('explorar-banner-label-error');
  });
});

describe('BannerForm: the layout at 320 px and what the screen never offers (Task 3)', () => {
  it('draws full-width fields, two segments on one row, controls of at least 44 px and no fixed width', () => {
    setup(CONTENT, vi.fn(), false, ALL_PAGES);
    for (const field of [text(), label(), picker()]) expect(field.className).toContain('w-full');
    expect(save().className).toContain('w-full');
    const group = screen.getByRole('group', { name: 'Para onde o banner leva' });
    expect(group.className).toContain('grid-cols-2');
    for (const name of ['Página do app', 'Link externo'] as const) {
      expect(segment(name).className).toMatch(/\b(min-h-11|h-11)\b/);
    }
    expect(picker().className).toContain('py-3');
    const html = (document.body.innerHTML ?? '').replace(/\s+/g, ' ');
    // A fixed width is refused; the image frame's `max-w-[360px]` cap (under `w-full`) is not one.
    expect(html).not.toMatch(/(?<!max-)\b(min-)?w-\[\d+(px|rem)\]/);
    expect(html).not.toMatch(/style="[^"]*width/);
  });

  it('offers no draft or Publicar step, no confirmation dialog, no schedule and no remove action', () => {
    setup(CONTENT, vi.fn(), true, ALL_PAGES);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByText(/publicar|rascunho|agendar|remover|excluir/i)).toBeNull();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      // The image frame (12.9-07), the only control above the destination.
      'Trocar imagem',
      'Página do app',
      'Link externo',
      'Salvar banner',
    ]);
  });
});

/* ── 12.9-07 Task 1: the image field (BANNER-31, BANNER-34, BANNER-40; D-949, D-958, D-959; UI-D-947) ────────── */

const NEW_IMAGE = '0b000000-0000-4000-8000-0000000000aa';
const frame = () => document.querySelector('[data-explorarbanner-cover-preview]') as HTMLElement;
const fileInput = () => document.querySelector('input[type="file"]') as HTMLInputElement;

/** The hook's completion path: the picked file, then the completed asset (the real hook calls them in this order). */
function completeUpload(
  id = NEW_IMAGE,
  file = new File(['x'], 'banner.png', { type: 'image/png' }),
) {
  act(() => {
    uploads.current?.options.onPicked?.(file);
  });
  act(() => {
    uploads.current?.options.onCompleted({ id, variants: [{ width: 640 }, { width: 1080 }] });
  });
}

describe('BannerForm: the image field (12.9-07 Task 1)', () => {
  it('hosts the shipped CoverField in the 16:9 frame, labelled Imagem, at the top of the Imagem e texto card', () => {
    setup(EMPTY);
    expect(screen.getByText('Imagem')).toBeTruthy();
    // The 16:9 frame, never the 4:1 banner one.
    expect(frame().className).toContain('aspect-video');
    expect(frame().className).not.toContain('aspect-[4/1]');
    expect(frame().getAttribute('aria-label')).toBe('Adicionar imagem');
    // The image sits ABOVE the text inside the same card.
    const card = frame().closest('form > div') as HTMLElement;
    expect(card.textContent).toContain('Imagem e texto');
    expect(frame().compareDocumentPosition(text()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says "Trocar imagem" for a saved image, with the catalog preview alt on the picture', () => {
    setup(CONTENT);
    expect(frame().getAttribute('aria-label')).toBe('Trocar imagem');
    expect(fileInput().getAttribute('aria-label')).toBe('Trocar imagem');
  });

  it('prints the ideal size under the field and no keep-the-subject-in-the-middle line', () => {
    setup(EMPTY);
    const hint = document.querySelector('[data-cover-size="explorarBanner"]') as HTMLElement;
    expect(hint.textContent).toBe('Medida ideal: 1600 × 900 px (16:9)');
    expect(hint.textContent).not.toContain('Deixe o principal no centro');
    expect(hint.textContent).not.toContain('1.600');
    // under the frame, before the text
    expect(frame().compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(hint.compareDocumentPosition(text()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('offers no remove control, with or without an image', () => {
    setup(CONTENT);
    expect(document.querySelector('[data-explorarbanner-cover-remove]')).toBeNull();
    expect(screen.queryByRole('button', { name: /remover/i })).toBeNull();
    cleanup();
    setup(EMPTY);
    expect(screen.queryByRole('button', { name: /remover/i })).toBeNull();
  });

  it('uploads through the signed upload with the image kind and the cover purpose, and never through the action', () => {
    const action = setup(EMPTY);
    expect(uploads.current?.options.kind).toBe('image');
    expect(uploads.current?.options.purpose).toBe('cover');
    // the picked file goes to the hook, never to the save action
    const file = new File(['x'], 'banner.png', { type: 'image/png' });
    fireEvent.change(fileInput(), { target: { files: [file] } });
    expect(uploads.current?.pick).toHaveBeenCalledWith(file);
    expect(action).not.toHaveBeenCalled();
  });

  it('a completed upload becomes the draft asset id and a save sends it with the other five values unchanged', async () => {
    const action = setup(
      CONTENT,
      vi
        .fn()
        .mockResolvedValue({ ok: true, view: viewOf({ ...CONTENT, imageAssetId: NEW_IMAGE }) }),
    );
    expect(save().disabled).toBe(true);
    completeUpload();
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(action).toHaveBeenCalledWith({ ...CONTENT, imageAssetId: NEW_IMAGE });
    await waitFor(() => expect(save().disabled).toBe(true));
  });

  it('shows the picked image at once through the local object URL', () => {
    const create = vi.fn(() => 'blob:banner-preview');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
    setup(EMPTY);
    completeUpload();
    const local = document.querySelector('[data-explorarbanner-cover-local]') as HTMLImageElement;
    expect(local.getAttribute('src')).toBe('blob:banner-preview');
    expect(local.getAttribute('alt')).toBe('Prévia da imagem do banner');
    vi.unstubAllGlobals();
  });

  it.each(['preparing', 'progress', 'processing'])(
    'disables Salvar banner while the upload is %s, and enables it again once it is not',
    (state) => {
      setup(CONTENT);
      type(text(), 'Outro texto');
      expect(save().disabled).toBe(false);
      act(() => uploads.current?.setState(state));
      expect(save().disabled).toBe(true);
      act(() => uploads.current?.setState('idle'));
      expect(save().disabled).toBe(false);
    },
  );

  it('does not let a save start from a submit while an upload is in flight', () => {
    const action = setup(CONTENT);
    type(text(), 'Outro texto');
    act(() => uploads.current?.setState('progress'));
    fireEvent.submit(save().closest('form') as HTMLFormElement);
    expect(action).not.toHaveBeenCalled();
  });

  it('while an upload runs the frame is disabled, so a second pick cannot start; a failed upload leaves the draft id alone', () => {
    setup(CONTENT);
    act(() => uploads.current?.setState('progress'));
    expect(frame().hasAttribute('disabled')).toBe(true);
    act(() => uploads.current?.setState('error'));
    // nothing completed: the draft still holds the saved id, so nothing is dirty
    expect(save().disabled).toBe(true);
    expect(frame().hasAttribute('disabled')).toBe(false);
  });

  it('an image_invalid answer shows the field line, keeps every typed value and toasts nothing', async () => {
    const action = setup(
      CONTENT,
      vi.fn().mockResolvedValue({ ok: false, code: 'invalid', word: 'image_invalid' }),
    );
    completeUpload();
    type(text(), 'Texto digitado');
    fireEvent.click(save());
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(
        'Não foi possível usar essa imagem. Escolha outra.',
      ),
    );
    expect(action).toHaveBeenCalledTimes(1);
    expect(toast.show).not.toHaveBeenCalled();
    expect(text().value).toBe('Texto digitado');
    // a new image clears the line
    completeUpload('0b000000-0000-4000-8000-0000000000bb');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('after a save the draft id is the saved one and the field reads the new image', async () => {
    setup(
      CONTENT,
      vi
        .fn()
        .mockResolvedValue({ ok: true, view: viewOf({ ...CONTENT, imageAssetId: NEW_IMAGE }) }),
    );
    completeUpload();
    fireEvent.click(save());
    await waitFor(() => expect(toast.show).toHaveBeenCalled());
    expect(frame().getAttribute('aria-label')).toBe('Trocar imagem');
  });
});

/* ── 12.9-07 Task 2: the switch card, its statuses and toasts, and the page-off notice (D-946, D-954, D-958) ────── */

const toggle = () =>
  screen.getByRole('switch', { name: 'Mostrar no Explorar' }) as HTMLButtonElement;
const SWITCH_OFF = 'Desligado. Os membros não veem o banner.';
const SWITCH_ON = 'Ligado. Os membros veem o banner no topo do Explorar.';
const SWITCH_INCOMPLETE = 'Preencha a imagem, o texto, o botão e o destino, e salve, para ligar.';
const UNSAVED = 'Há alterações sem salvar. O Explorar mostra a versão salva.';
const ON_VIEW = { ...viewOf(CONTENT, true), showing: true };

/** A request the test settles by hand, so the "busy" window can be observed. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('BannerForm: the switch card (12.9-07 Task 2)', () => {
  it('is the first card: the title, the switch named the same, one polite status line', () => {
    setup(CONTENT);
    const form = document.querySelector('form') as HTMLFormElement;
    expect((form.firstElementChild as HTMLElement).textContent).toContain('Mostrar no Explorar');
    expect(form.firstElementChild?.contains(toggle())).toBe(true);
    const status = screen.getByText(SWITCH_OFF).closest('[aria-live]') as HTMLElement;
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(toggle().getAttribute('aria-describedby')).toBe(status.id);
  });

  it('a saved banner that is off and complete: the switch is enabled, unchecked, with the off line', () => {
    setup(CONTENT);
    expect(toggle().disabled).toBe(false);
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText(SWITCH_OFF)).toBeTruthy();
    expect(screen.queryByText(SWITCH_INCOMPLETE)).toBeNull();
  });

  it.each([
    ['nothing saved', EMPTY],
    ['no image', { ...CONTENT, imageAssetId: null }],
    ['no text', { ...CONTENT, text: null }],
    ['no label', { ...CONTENT, label: null }],
    ['no destination', { ...CONTENT, destinationKind: null, pageKey: null }],
    ['a page destination without a page', { ...CONTENT, pageKey: null }],
    [
      'a link destination without a link',
      { ...CONTENT, destinationKind: 'link' as const, pageKey: null },
    ],
    ['a page key outside the closed list', { ...CONTENT, pageKey: '/admin' }],
    [
      'a link that is not https',
      { ...CONTENT, destinationKind: 'link' as const, pageKey: null, linkUrl: 'http://x.org' },
    ],
  ])('%s: the switch is disabled and the reason is next to it', (_what, content) => {
    setup(content);
    expect(toggle().disabled).toBe(true);
    expect(screen.getByText(SWITCH_INCOMPLETE)).toBeTruthy();
    expect(screen.queryByText(SWITCH_OFF)).toBeNull();
  });

  it('a saved banner that is on and showing: checked, enabled, with the on line', () => {
    render(
      <BannerForm
        view={ON_VIEW}
        pageLabels={PAGE_LABELS}
        action={vi.fn()}
        setEnabledAction={vi.fn()}
      />,
    );
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(toggle().disabled).toBe(false);
    expect(screen.getByText(SWITCH_ON)).toBeTruthy();
  });

  it('judges "valid to turn on" from the SAVED content, never from the typed draft', () => {
    setup(EMPTY);
    type(text(), 'Digitado');
    type(label(), 'Botão');
    expect(toggle().disabled).toBe(true);
    expect(screen.getByText(SWITCH_INCOMPLETE)).toBeTruthy();
  });
});

describe('BannerForm: the switch writes at once (12.9-07 Task 2)', () => {
  it('turning on calls the action once with { enabled: true }, toasts, and checks the switch with the on line', async () => {
    const setEnabled = vi.fn().mockResolvedValue({ ok: true, view: ON_VIEW });
    setup(CONTENT, vi.fn(), false, PAGES, setEnabled);
    fireEvent.click(toggle());
    await waitFor(() => expect(setEnabled).toHaveBeenCalledTimes(1));
    expect(setEnabled).toHaveBeenCalledWith({ enabled: true });
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'success',
        message: 'Banner ligado no Explorar.',
      }),
    );
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText(SWITCH_ON)).toBeTruthy();
  });

  it('turning off calls the action with { enabled: false }, toasts, and keeps every saved value in the fields', async () => {
    const setEnabled = vi.fn().mockResolvedValue({ ok: true, view: viewOf(CONTENT, false) });
    render(
      <BannerForm
        view={ON_VIEW}
        pageLabels={PAGE_LABELS}
        action={vi.fn()}
        setEnabledAction={setEnabled}
      />,
    );
    fireEvent.click(toggle());
    await waitFor(() => expect(setEnabled).toHaveBeenCalledWith({ enabled: false }));
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({ tone: 'success', message: 'Banner desligado.' }),
    );
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText(SWITCH_OFF)).toBeTruthy();
    expect(text().value).toBe('Novidade na loja');
    expect(label().value).toBe('Saiba mais');
    expect(picker().value).toBe('loja');
    expect(frame().getAttribute('aria-label')).toBe('Trocar imagem');
  });

  it('is busy while the request runs: aria-busy, a second click starts no second request, the status keeps its old words', async () => {
    const pending = deferred<unknown>();
    const setEnabled = vi.fn().mockReturnValue(pending.promise);
    setup(CONTENT, vi.fn(), false, PAGES, setEnabled);
    fireEvent.click(toggle());
    await waitFor(() => expect(toggle().getAttribute('aria-busy')).toBe('true'));
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    expect(setEnabled).toHaveBeenCalledTimes(1);
    expect(screen.getByText(SWITCH_OFF)).toBeTruthy();
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    pending.resolve({ ok: true, view: ON_VIEW });
    await waitFor(() => expect(toggle().getAttribute('aria-busy')).toBeNull());
    expect(screen.getByText(SWITCH_ON)).toBeTruthy();
  });

  it.each([
    ['failed', { ok: false, code: 'failed' }],
    ['incomplete', { ok: false, code: 'invalid', word: 'incomplete' }],
  ])(
    'a %s answer toasts the error and the switch returns to its old position',
    async (_what, answer) => {
      const setEnabled = vi.fn().mockResolvedValue(answer);
      setup(CONTENT, vi.fn(), false, PAGES, setEnabled);
      fireEvent.click(toggle());
      await waitFor(() =>
        expect(toast.show).toHaveBeenCalledWith({
          tone: 'error',
          message: 'Não foi possível ligar o banner. Tente novamente.',
        }),
      );
      expect(toggle().getAttribute('aria-checked')).toBe('false');
      expect(toggle().getAttribute('aria-busy')).toBeNull();
      expect(screen.getByText(SWITCH_OFF)).toBeTruthy();
    },
  );

  it('a thrown request is a failure too, and turning OFF says "desligar"', async () => {
    const setEnabled = vi.fn().mockRejectedValue(new Error('network'));
    render(
      <BannerForm
        view={ON_VIEW}
        pageLabels={PAGE_LABELS}
        action={vi.fn()}
        setEnabledAction={setEnabled}
      />,
    );
    fireEvent.click(toggle());
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'error',
        message: 'Não foi possível desligar o banner. Tente novamente.',
      }),
    );
    expect(toggle().getAttribute('aria-checked')).toBe('true');
  });

  it("a forbidden answer toasts the permission line and refreshes into the page's notFound()", async () => {
    const setEnabled = vi.fn().mockResolvedValue({ ok: false, code: 'forbidden' });
    setup(CONTENT, vi.fn(), false, PAGES, setEnabled);
    fireEvent.click(toggle());
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' }));
    expect(toggle().getAttribute('aria-checked')).toBe('false');
  });
});

describe('BannerForm: the switch and the unsaved draft (12.9-07 Task 2)', () => {
  it('shows the second status line only while there are unsaved edits, and the switch still acts on the saved content', async () => {
    const setEnabled = vi.fn().mockResolvedValue({ ok: true, view: ON_VIEW });
    setup(CONTENT, vi.fn(), false, PAGES, setEnabled);
    expect(screen.queryByText(UNSAVED)).toBeNull();
    type(text(), 'Ainda sem salvar');
    expect(screen.getByText(UNSAVED)).toBeTruthy();
    expect(toggle().disabled).toBe(false);
    fireEvent.click(toggle());
    await waitFor(() => expect(setEnabled).toHaveBeenCalledWith({ enabled: true }));
    // the draft is untouched by the switch
    await waitFor(() => expect(toggle().getAttribute('aria-checked')).toBe('true'));
    expect(text().value).toBe('Ainda sem salvar');
    expect(screen.getByText(UNSAVED)).toBeTruthy();
    await waitFor(() => expect(save().disabled).toBe(false));
  });

  it('Salvar banner is disabled while a switch request runs', async () => {
    const pending = deferred<unknown>();
    setup(CONTENT, vi.fn(), false, PAGES, vi.fn().mockReturnValue(pending.promise));
    type(text(), 'Outro texto');
    expect(save().disabled).toBe(false);
    fireEvent.click(toggle());
    await waitFor(() => expect(save().disabled).toBe(true));
    fireEvent.submit(save().closest('form') as HTMLFormElement);
    pending.resolve({ ok: true, view: ON_VIEW });
    await waitFor(() => expect(save().disabled).toBe(false));
  });

  it('the switch is busy while a save runs, so a click starts no request', async () => {
    const pending = deferred<unknown>();
    const setEnabled = vi.fn();
    setup(CONTENT, vi.fn().mockReturnValue(pending.promise), false, PAGES, setEnabled);
    type(text(), 'Outro texto');
    fireEvent.click(save());
    await waitFor(() => expect(toggle().getAttribute('aria-busy')).toBe('true'));
    fireEvent.click(toggle());
    expect(setEnabled).not.toHaveBeenCalled();
    pending.resolve({ ok: true, view: viewOf({ ...CONTENT, text: 'Outro texto' }) });
    await waitFor(() => expect(toggle().getAttribute('aria-busy')).toBeNull());
  });

  it('draws no draft, Publicar or confirmation step around the switch', () => {
    setup(CONTENT);
    fireEvent.click(toggle());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('BannerForm: the page-off notice (12.9-07 Task 2, D-954)', () => {
  const PAGE_OFF = { ...ON_VIEW, showing: false, reason: 'page_off' as const };
  const notice = () => screen.queryByText(/O banner não está aparecendo para os membros/);

  it('on but the page is off: a status card under the switch card names the page, warning tint, neutral ink, switch on', () => {
    render(
      <BannerForm
        view={PAGE_OFF}
        pageLabels={PAGE_LABELS}
        action={vi.fn()}
        setEnabledAction={vi.fn()}
      />,
    );
    const line = notice() as HTMLElement;
    expect(line.textContent).toBe(
      'O banner não está aparecendo para os membros: a página “Loja” está desligada na sua comunidade. Ligue-a de novo ou escolha outra página.',
    );
    const card = line.closest('[role="status"]') as HTMLElement;
    expect(card.className).toContain('border-warning/40');
    expect(card.className).toContain('bg-warning/10');
    expect(line.className).toContain('text-text');
    expect(line.className).not.toMatch(/text-(warning|danger)/);
    expect(card.querySelector('svg')?.getAttribute('class')).toContain('text-warning');
    expect(card.querySelector('svg')?.getAttribute('class')).toContain('shrink-0');
    // directly under the switch card
    const form = document.querySelector('form') as HTMLFormElement;
    expect(form.children[1]).toBe(card);
    // nothing is deleted, nothing is disabled, not a danger state
    expect(toggle().getAttribute('aria-checked')).toBe('true');
    expect(toggle().disabled).toBe(false);
    expect(card.className).not.toContain('danger');
  });

  it('shows no notice for a showing banner, an off banner, or an off banner with a stale page_off reason', () => {
    render(
      <BannerForm
        view={ON_VIEW}
        pageLabels={PAGE_LABELS}
        action={vi.fn()}
        setEnabledAction={vi.fn()}
      />,
    );
    expect(notice()).toBeNull();
    cleanup();
    setup(CONTENT);
    expect(notice()).toBeNull();
  });

  it('follows the latest view: a switch answer that adds or removes the reason adds or removes the notice', async () => {
    const setEnabled = vi.fn().mockResolvedValue({ ok: true, view: PAGE_OFF });
    setup(CONTENT, vi.fn(), false, PAGES, setEnabled);
    expect(notice()).toBeNull();
    fireEvent.click(toggle());
    await waitFor(() => expect(notice()).not.toBeNull());
    expect(toggle().getAttribute('aria-checked')).toBe('true');
  });

  it('follows a save answer too (the page came back, or went away)', async () => {
    const action = vi.fn().mockResolvedValue({
      ok: true,
      view: { ...ON_VIEW, content: { ...CONTENT, text: 'Nova' } },
    });
    render(
      <BannerForm
        view={PAGE_OFF}
        pageLabels={PAGE_LABELS}
        action={action}
        setEnabledAction={vi.fn()}
      />,
    );
    expect(notice()).not.toBeNull();
    type(text(), 'Nova');
    fireEvent.click(save());
    await waitFor(() => expect(notice()).toBeNull());
  });

  it('follows a fresh server render: re-rendering with a refreshed view removes the notice', () => {
    const { rerender } = render(
      <BannerForm
        view={PAGE_OFF}
        pageLabels={PAGE_LABELS}
        action={vi.fn()}
        setEnabledAction={vi.fn()}
      />,
    );
    expect(notice()).not.toBeNull();
    rerender(
      <BannerForm
        view={ON_VIEW}
        pageLabels={PAGE_LABELS}
        action={vi.fn()}
        setEnabledAction={vi.fn()}
      />,
    );
    expect(notice()).toBeNull();
  });
});

/* ── 12.9-08 Task 1: the Prévia is the member's card fed from the draft (BANNER-32; D-957; UI-D-942, UI-D-950) ── */

const previewGroup = () => screen.getByRole('group', { name: 'Prévia do banner' });
const TEXT_PLACEHOLDER = 'O texto do banner aparece aqui.';
const EMPTY_TITLE = 'Ainda sem banner';

describe('BannerForm: the Prévia section (12.9-08 Task 1)', () => {
  it('sits between the switch card and the Imagem e texto card, titled Prévia with its caption, in a named group', () => {
    setup(CONTENT, vi.fn(), true);
    const group = previewGroup();
    expect(within(group).getByText('Prévia')).toBeTruthy();
    expect(
      within(group).getByText(
        'É assim que os membros veem o banner, com o que você digitou agora.',
      ),
    ).toBeTruthy();
    const switchEl = toggle();
    const content = screen.getByText('Imagem e texto');
    expect(switchEl.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(group.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // outside the padded admin cards: the card is not a child of any `p-4` card
    expect(group.closest('[class*="md:p-6"]')).toBeNull();
  });

  it('draws the shipped card capped at 360 px, left-aligned from md', () => {
    setup(CONTENT);
    const slot = previewGroup().querySelector('[data-explorarbanner-preview]') as HTMLElement;
    expect(slot.className).toContain('max-w-[360px]');
    expect(slot.className).toContain('w-full');
    expect(slot.querySelector('.aspect-video')).not.toBeNull();
  });

  it('updates the text while the admin types, before any save, and never shows the saved text instead', () => {
    const action = setup(CONTENT);
    const group = previewGroup();
    expect(within(group).getByText(/Novidade na loja/)).toBeTruthy();
    type(text(), 'Texto digitado agora');
    expect(within(group).getByText(/Texto digitado agora/)).toBeTruthy();
    expect(within(group).queryByText(/Novidade na loja/)).toBeNull();
    type(label(), 'Ver já');
    expect(within(group).getByText('Ver já')).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
  });

  it('draws the text as the API will save it: one paragraph, spaces collapsed', () => {
    setup(CONTENT);
    type(text(), 'linha um\n\n   linha   dois');
    expect(within(previewGroup()).getByText(/linha um linha dois/)).toBeTruthy();
  });

  it('a missing label and a missing text draw the placeholders in tertiary ink, never the brand ink', () => {
    setup({ ...CONTENT, label: null, text: null });
    const group = previewGroup();
    const placeholder = within(group).getByText('Texto do botão');
    expect(placeholder.className).toContain('text-text-tertiary');
    expect(placeholder.className).not.toContain('text-brand');
    expect(within(group).getByText(TEXT_PLACEHOLDER).className).toContain('text-text-tertiary');
  });

  it('nothing filled and nothing saved shows the empty state with no action instead of the card', () => {
    setup(EMPTY);
    const group = previewGroup();
    expect(within(group).getByText(EMPTY_TITLE)).toBeTruthy();
    expect(
      within(group).getByText(
        'Adicione uma imagem, um texto e um botão. Depois é só ligar para os membros verem no topo do Explorar.',
      ),
    ).toBeTruthy();
    expect(within(group).queryByRole('button')).toBeNull();
    expect(group.querySelector('.aspect-video')).toBeNull();
    expect(within(group).queryByText(TEXT_PLACEHOLDER)).toBeNull();
  });

  it('the first thing typed replaces the empty state with the card, its other parts as placeholders', () => {
    setup(EMPTY);
    type(text(), 'Oi');
    const group = previewGroup();
    expect(within(group).queryByText(EMPTY_TITLE)).toBeNull();
    expect(within(group).getByText(/Oi/)).toBeTruthy();
    expect(within(group).getByText('Texto do botão').className).toContain('text-text-tertiary');
    expect(group.querySelector('.bg-brand.aspect-video')).not.toBeNull();
  });

  it('a saved banner whose fields were all cleared still shows the card (placeholders), not the empty state', () => {
    setup(CONTENT);
    type(text(), '');
    type(label(), '');
    const group = previewGroup();
    expect(within(group).queryByText(EMPTY_TITLE)).toBeNull();
    expect(within(group).getByText(TEXT_PLACEHOLDER)).toBeTruthy();
  });

  it('is inert: no anchor, no href, no tabindex, no control and no hover class', () => {
    setup(CONTENT);
    const group = previewGroup();
    expect(
      group.querySelectorAll('a, [href], [tabindex], button, input, select, textarea'),
    ).toHaveLength(0);
    expect(group.innerHTML).not.toContain('hover:');
    // a link destination does not make it navigable either
    fireEvent.click(screen.getByRole('button', { name: 'Link externo' }));
    type(screen.getByLabelText('Endereço do link'), 'https://exemplo.com/oferta');
    expect(group.querySelectorAll('a, [href]')).toHaveLength(0);
  });

  it('is not announced while typing: no live region in or on the group', () => {
    setup(CONTENT);
    const group = previewGroup();
    type(text(), 'Outro');
    expect(group.getAttribute('aria-live')).toBeNull();
    expect(group.querySelectorAll('[aria-live], [role="status"], [role="alert"]')).toHaveLength(0);
  });

  it('shows the picked picture through the local object URL, the card keeping its box', () => {
    const create = vi.fn(() => 'blob:banner-preview');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
    setup(EMPTY);
    completeUpload();
    const img = previewGroup().querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('blob:banner-preview');
    expect(img.getAttribute('alt')).toBe('');
    expect(previewGroup().querySelector('.aspect-video')).not.toBeNull();
    vi.unstubAllGlobals();
  });

  it('is drawn by the very module the member page imports, and its markup is the member card minus the hover', () => {
    const member = render(
      <ExplorarBannerCard
        view={{ ...CONTENT, href: '/loja', external: false } as never}
        mode="live"
        newTabLabel="(abre em uma nova aba)"
      />,
    ).container;
    const memberInner = (member.querySelector('a') as HTMLElement).innerHTML;
    cleanup();
    setup(CONTENT);
    const slot = previewGroup().querySelector('[data-explorarbanner-preview]') as HTMLElement;
    const hover = /\s*transition-colors group-hover:bg-card-hover motion-reduce:transition-none/g;
    expect(slot.firstElementChild?.innerHTML.replace(hover, '')).toBe(
      memberInner.replace(hover, ''),
    );
  });

  it('imports the card from the same module path as the member page, never a copy', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const path = "'@/components/explorar-banner/ExplorarBannerCard'";
    const form = readFileSync(join(__dirname, 'BannerForm.tsx'), 'utf8');
    const memberPage = readFileSync(join(__dirname, '..', '..', 'explorar', 'page.tsx'), 'utf8');
    expect(form).toContain(`from ${path}`);
    expect(memberPage).toContain(`from ${path}`);
  });
});
