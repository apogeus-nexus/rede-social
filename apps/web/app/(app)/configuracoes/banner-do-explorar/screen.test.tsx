// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.9-08 Task 2 (BANNER-31, D-955; UI-D-945, UI-D-951, UI-D-952, UI-D-953): the whole admin screen over the REAL page
 * and the REAL form, with the API, the actions, the toast, the router and the upload hook stubbed and the catalogs the
 * real pt-BR files. Order, the loading skeleton, the load-error screen, the field refusals and the 320 px classes.
 */

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  save: vi.fn(),
  setEnabled: vi.fn(),
  toast: { show: vi.fn(), dismiss: vi.fn() },
  router: { push: vi.fn(), refresh: vi.fn() },
  upload: { current: null as { setState: (state: string) => void } | null },
}));
const { messages } = await vi.hoisted(async () => {
  const { loadMessages } = await import('@/i18n/messages');
  const { join: joinPath } = await import('node:path');
  return { messages: loadMessages(joinPath(process.cwd(), 'messages', 'pt-BR')) };
});

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound');
  },
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
  useRouter: () => mocks.router,
}));
vi.mock('@/lib/tenant-host', () => ({
  getHostTenant: async () => ({ mode: 'tenant', host: 'comunidade.exemplo.com.br' }),
}));
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => mocks.apiFetch(...args) }));
vi.mock('@/lib/bootstrap', () => {
  class ApiClientError extends Error {}
  return {
    ApiClientError,
    requireBootstrap: async () => ({ permissions: ['social.banner.manage'] }),
    bootstrapRedirectPath: () => null,
  };
});
vi.mock('./actions', () => ({
  saveExplorarBannerAction: (...args: unknown[]) => mocks.save(...args),
  setExplorarBannerEnabledAction: (...args: unknown[]) => mocks.setEnabled(...args),
}));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});
vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  const byNamespace = new Map<string, ReturnType<typeof actual.createTranslator>>();
  return {
    ...actual,
    useTranslations: (namespace: string) => {
      let translator = byNamespace.get(namespace);
      if (!translator) {
        translator = actual.createTranslator({ locale: 'pt-BR', messages, namespace });
        byNamespace.set(namespace, translator);
      }
      return translator;
    },
  };
});
vi.mock('@rede-social/ui', async (orig) => ({
  ...(await orig<typeof import('@rede-social/ui')>()),
  useToast: () => mocks.toast,
}));
vi.mock('@/components/media/useSignedUpload', async () => {
  const React = await import('react');
  return {
    useSignedUpload: () => {
      const [state, setState] = React.useState('idle');
      mocks.upload.current = { setState };
      return {
        state,
        progress: 0,
        error: null,
        pick: vi.fn(),
        reject: vi.fn(),
        cancel: vi.fn(),
        reset: vi.fn(),
      };
    },
  };
});

const { default: Page } = await import('./page');
const { default: Loading } = await import('./loading');
const { default: LoadError } = await import('./error');

const IMAGE = '0b000000-0000-4000-8000-000000000001';
const CONTENT = {
  imageAssetId: IMAGE,
  text: 'Novidade na loja',
  label: 'Saiba mais',
  destinationKind: 'page',
  pageKey: 'loja',
  linkUrl: null,
};
const VIEW = {
  enabled: false,
  showing: false,
  reason: null,
  pages: [
    { key: 'loja', available: true },
    { key: 'eventos', available: true },
  ],
  content: CONTENT,
};
const PAGE_OFF_VIEW = { ...VIEW, enabled: true, showing: false, reason: 'page_off' };

async function renderScreen(view: unknown = VIEW) {
  mocks.apiFetch.mockResolvedValue(new Response(JSON.stringify(view), { status: 200 }));
  return render(await Page());
}

const text = () => screen.getByLabelText('Texto') as HTMLTextAreaElement;
const label = () => screen.getByLabelText('Texto do botão') as HTMLInputElement;
const save = () =>
  screen.getByRole('button', { name: /Salvar banner|Salvando/ }) as HTMLButtonElement;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const precedes = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  mocks.save.mockReset();
  mocks.setEnabled.mockReset();
  mocks.toast.show.mockReset();
  mocks.router.refresh.mockReset();
});
afterEach(cleanup);

describe('the admin screen: order and frame (UI-D-945, UIC-E3 populated)', () => {
  it('draws, in DOM order, the switch, the page-off notice, the Prévia, the image, the text, the label, the destination and Save', async () => {
    await renderScreen(PAGE_OFF_VIEW);
    const parts = [
      screen.getByRole('switch', { name: 'Mostrar no Explorar' }),
      screen.getByRole('status'),
      screen.getByRole('group', { name: 'Prévia do banner' }),
      document.querySelector('[data-explorarbanner-cover-preview]') as HTMLElement,
      text(),
      label(),
      screen.getByRole('group', { name: 'Para onde o banner leva' }),
      save(),
    ];
    for (let i = 0; i < parts.length - 1; i++) {
      expect(precedes(parts[i] as Element, parts[i + 1] as Element), `part ${i}`).toBe(true);
    }
  });

  it('has no notice when the page is not off, and the Prévia follows the switch card directly', async () => {
    await renderScreen(VIEW);
    expect(screen.queryByRole('status')).toBeNull();
    expect(
      precedes(screen.getByRole('switch'), screen.getByRole('group', { name: 'Prévia do banner' })),
    ).toBe(true);
  });

  it('is one 680 px column of gap-4 cards with p-4 md:p-6, titled by group SectionTitles, never micro', async () => {
    const { container } = await renderScreen(VIEW);
    const column = container.firstElementChild as HTMLElement;
    expect(column.className).toContain('max-w-[680px]');
    expect(column.className).toContain('gap-4');
    expect(column.className).toContain('mx-auto');
    const form = container.querySelector('form') as HTMLFormElement;
    expect(form.className).toContain('gap-4');
    const cards = [...form.querySelectorAll('[class*="md:p-6"]')];
    // the switch card, "Imagem e texto" and "Botão"
    expect(cards).toHaveLength(3);
    for (const card of cards) expect(card.className).toContain('p-4');
    const titles = [...form.querySelectorAll('h2')].map((h) => h.textContent);
    expect(titles).toEqual(['Mostrar no Explorar', 'Prévia', 'Imagem e texto', 'Botão']);
    for (const title of form.querySelectorAll('h2')) {
      expect(title.className).not.toContain('uppercase');
      expect(title.className).not.toContain('text-brand');
    }
  });

  it('has exactly one brand-filled button: Salvar banner', async () => {
    const { container } = await renderScreen(PAGE_OFF_VIEW);
    const filled = [...container.querySelectorAll('button')].filter((b) =>
      b.classList.contains('ui-btn-brand'),
    );
    expect(filled.map((b) => b.textContent)).toEqual(['Salvar banner']);
  });
});

describe('the admin screen: loading and the load error (UI-D-952, UIC-E3 loading and error)', () => {
  it('loading draws aria-hidden skeletons at the heights of the real cards inside the same 680 px column', async () => {
    const { container } = render(await Loading());
    const column = container.firstElementChild as HTMLElement;
    expect(column.className).toContain('max-w-[680px]');
    expect(screen.getByRole('heading', { name: 'Banner do Explorar' })).toBeTruthy();
    const blocks = [...container.querySelectorAll('.animate-shimmer')];
    expect(blocks.map((b) => b.className.match(/\bh-(24|72|80|96)\b/)?.[0])).toEqual([
      'h-24',
      'h-72',
      'h-80',
      'h-96',
    ]);
    const wrapper = blocks[0]?.parentElement as HTMLElement;
    expect(wrapper.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll('button, input, a[href="/inicio"]')).toHaveLength(0);
  });

  it('the load error shows the catalog line with a retry that calls the boundary retry, and logs the digest only', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const retry = vi.fn();
    const error = Object.assign(new Error('boom: texto do tenant'), { digest: 'abc123' });
    render(<LoadError error={error} retry={retry} />);
    expect(screen.getByText('Não foi possível carregar o banner. Tente novamente.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(spy.mock.calls)).not.toContain('texto do tenant');
    expect(JSON.stringify(spy.mock.calls)).toContain('abc123');
    spy.mockRestore();
  });
});

describe('the admin screen: refusals and failures (UI-D-947, UI-D-951, UIC-E3 error)', () => {
  it.each([
    ['text_too_long', 'O texto pode ter até 140 caracteres.'],
    ['label_required', 'Escreva o texto do botão.'],
    ['page_unavailable', 'Essa página não está ligada na sua comunidade.'],
    ['image_invalid', 'Não foi possível usar essa imagem. Escolha outra.'],
  ])('a %s refusal shows on its own field and keeps every typed value', async (word, line) => {
    mocks.save.mockResolvedValue({ ok: false, code: 'invalid', word });
    await renderScreen(VIEW);
    type(text(), 'Texto digitado');
    type(label(), 'Ver já');
    fireEvent.click(save());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(line));
    expect(text().value).toBe('Texto digitado');
    expect(label().value).toBe('Ver já');
    expect(mocks.toast.show).not.toHaveBeenCalled();
  });

  it('a 403 toasts the shipped forbidden line and refreshes into the page notFound()', async () => {
    mocks.save.mockResolvedValue({ ok: false, code: 'forbidden' });
    await renderScreen(VIEW);
    type(text(), 'Outro');
    fireEvent.click(save());
    await waitFor(() =>
      expect(mocks.toast.show).toHaveBeenCalledWith({
        tone: 'error',
        message: 'Você não tem mais permissão para esta ação.',
      }),
    );
    expect(mocks.router.refresh).toHaveBeenCalled();
  });

  it('any other failure toasts the save error and keeps the typed values', async () => {
    mocks.save.mockResolvedValue({ ok: false, code: 'failed' });
    await renderScreen(VIEW);
    type(text(), 'Outro');
    fireEvent.click(save());
    await waitFor(() =>
      expect(mocks.toast.show).toHaveBeenCalledWith({
        tone: 'error',
        message: 'Não foi possível salvar o banner. Tente novamente.',
      }),
    );
    expect(text().value).toBe('Outro');
  });

  it('Save is disabled while an upload runs', async () => {
    await renderScreen(VIEW);
    type(text(), 'Outro');
    expect(save().disabled).toBe(false);
    act(() => mocks.upload.current?.setState('progress'));
    expect(save().disabled).toBe(true);
  });
});

describe('the admin screen at 320 px (UI-D-953, UIC-E3 overflow)', () => {
  it('has full-width fields, two segments on one row, right-aligned counters and no fixed width past the column', async () => {
    const { container } = await renderScreen(VIEW);
    for (const field of [text(), label(), screen.getByLabelText('Página')]) {
      expect(field.className).toContain('w-full');
    }
    expect(screen.getByRole('group', { name: 'Para onde o banner leva' }).className).toContain(
      'grid-cols-2',
    );
    expect(container.querySelector('#explorar-banner-label-counter')?.className).toContain(
      'text-right',
    );
    expect(within(container).getByText('16/140').className).toContain('text-right');
    expect(save().className).toContain('w-full');
    // the form only: the page header's 44 px tap target is a minimum, not a width
    const html = (container.querySelector('form') as HTMLFormElement).innerHTML.replace(
      /\s+/g,
      ' ',
    );
    expect(html).not.toMatch(/(?<!max-)\b(min-)?w-\[\d+(px|rem)\]/);
  });
});
