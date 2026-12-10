// @vitest-environment happy-dom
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

const IMAGE = '0b000000-0000-4000-8000-000000000001';
const PAGE_LABELS = {
  loja: 'Loja',
  eventos: 'Eventos',
  cursos: 'Cursos',
  comunidades: 'Comunidades',
  reels: 'Reels',
};
const CONTENT = {
  imageAssetId: IMAGE,
  text: 'Novidade na loja',
  label: 'Saiba mais',
  destinationKind: 'page' as const,
  pageKey: 'loja',
  linkUrl: null,
};
const EMPTY = {
  imageAssetId: null,
  text: null,
  label: null,
  destinationKind: null,
  pageKey: null,
  linkUrl: null,
};
const viewOf = (content: typeof CONTENT | typeof EMPTY, enabled = false) => ({
  enabled,
  showing: false,
  reason: null,
  pages: [
    { key: 'loja', available: true },
    { key: 'eventos', available: true },
  ],
  content,
});

function setup(
  content: typeof CONTENT | typeof EMPTY = CONTENT,
  action = vi.fn(),
  enabled = false,
) {
  render(<BannerForm view={viewOf(content, enabled)} pageLabels={PAGE_LABELS} action={action} />);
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
