// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-12 Task 2 (VID-33; D-990, D-992, D-994, D-1000, UI-D-1046, UI-D-1047, UI-D-1048; E13): the edit screen. The
 * catalogs are the REAL `admin*.json` files through next-intl's own translator; the router, the toast and the server
 * actions are stubbed; the shared details fields and destinations editor are real.
 */

MotionGlobalConfig.skipAnimations = true;

const { messages, toast, router } = await vi.hoisted(async () => {
  const { loadMessages } = await import('@/i18n/messages');
  const { join } = await import('node:path');
  return {
    messages: loadMessages(join(process.cwd(), 'messages', 'pt-BR')),
    toast: { show: vi.fn(), dismiss: vi.fn() },
    router: { push: vi.fn(), refresh: vi.fn() },
  };
});

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  const byNamespace = new Map<string, ReturnType<typeof actual.createTranslator>>();
  return {
    ...actual,
    useTranslations: (namespace: string) => {
      let tr = byNamespace.get(namespace);
      if (!tr) {
        tr = actual.createTranslator({ locale: 'pt-BR', messages, namespace });
        byNamespace.set(namespace, tr);
      }
      return tr;
    },
  };
});
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@rede-social/ui', async (orig) => ({
  ...(await orig<typeof import('@rede-social/ui')>()),
  useToast: () => toast,
}));

const { EditForm } = await import('./EditForm');

const ID = '00000000-0000-4000-8000-000000000001';
const LESSON = '00000000-0000-4000-8000-0000000000e1';
const EVENT = '00000000-0000-4000-8000-0000000000e2';
const YT = 'dQw4w9WgXcQ';

const item = (over: Record<string, unknown> = {}) =>
  ({
    id: ID,
    videoId: YT,
    kind: 'long',
    title: 'Aula de abertura',
    inSection: true,
    featured: true,
    links: { lesson: 1, live: 0, event: 1 },
    description: 'Primeira linha\nSegunda linha',
    linkRows: [
      { kind: 'lesson', targetId: LESSON },
      { kind: 'event', targetId: EVENT },
    ],
    ...over,
  }) as never;

const VIEW = {
  section: true,
  featured: true,
  items: [
    { kind: 'lesson', id: LESSON, title: 'Aula 1', context: 'Curso A', gated: true },
    {
      kind: 'event',
      id: EVENT,
      title: 'Encontro',
      startsAt: '2026-12-21T15:00:00.000Z',
      gated: false,
    },
  ],
};
const view = (over: Record<string, unknown> = {}) => ({ ...VIEW, ...over }) as never;

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function setup(
  options: {
    item?: unknown;
    destinations?: unknown;
    save?: ReturnType<typeof vi.fn>;
    recheck?: ReturnType<typeof vi.fn>;
    remove?: ReturnType<typeof vi.fn>;
  } = {},
) {
  const saveAction = options.save ?? vi.fn().mockResolvedValue({ ok: true, destinations: VIEW });
  const recheckAction = options.recheck ?? vi.fn().mockResolvedValue({ ok: true, status: 'ok' });
  const deleteAction = options.remove ?? vi.fn().mockResolvedValue({ ok: true });
  const loadTargets = vi.fn().mockResolvedValue({ ok: true, items: [] });
  const element = (it: unknown = options.item ?? item()) => (
    <EditForm
      item={it as never}
      destinations={(options.destinations ?? view()) as never}
      saveAction={saveAction as never}
      recheckAction={recheckAction as never}
      deleteAction={deleteAction as never}
      loadTargets={loadTargets as never}
    />
  );
  const rendered = render(element());
  return {
    saveAction,
    recheckAction,
    deleteAction,
    loadTargets,
    rerender: (it: unknown) => rendered.rerender(element(it)),
  };
}

beforeEach(() => {
  toast.show.mockReset();
  router.push.mockReset();
  router.refresh.mockReset();
});
afterEach(cleanup);

const titleField = () => screen.getByLabelText('Título') as HTMLInputElement;
const descriptionField = () => screen.getByLabelText('Descrição (opcional)') as HTMLTextAreaElement;
const saveButton = () =>
  screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement;
const sectionSwitch = () => screen.getByRole('switch', { name: 'Seção Vídeos' });
const featuredSwitch = () => screen.queryByRole('switch', { name: 'Destacar no topo do Início' });

describe('EditForm: the first read', () => {
  it('is pre-filled: title, description, the current destinations with their labels and the Section', () => {
    setup();
    expect(titleField().value).toBe('Aula de abertura');
    expect(descriptionField().value).toBe('Primeira linha\nSegunda linha');
    expect(sectionSwitch().getAttribute('aria-checked')).toBe('true');
    expect(
      screen.getByRole('switch', { name: 'Aula de um curso' }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getByText('Curso A › Aula 1')).toBeTruthy();
    expect(screen.getByText(/^Encontro · \d{2}\/\d{2}\/2026$/)).toBeTruthy();
    expect(
      screen.getByRole('switch', { name: 'Gravação de uma live' }).getAttribute('aria-checked'),
    ).toBe('false');
  });

  it('draws the cards in order: Detalhes, Onde aparece, Destaque, then Salvar alterações', () => {
    setup();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent);
    expect(headings).toEqual(['Detalhes', 'Onde aparece', 'Destaque']);
    const order = [
      screen.getByText('Detalhes'),
      screen.getByText('Onde aparece'),
      screen.getByText('Destaque'),
      saveButton(),
    ];
    for (let i = 1; i < order.length; i += 1) {
      expect(
        (order[i - 1] as HTMLElement).compareDocumentPosition(order[i] as HTMLElement) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it('shows the gated notice of a restricted lesson while the condition holds, and never blocks the save', () => {
    setup();
    expect(screen.getAllByText(/Este conteúdo é restrito/)).toHaveLength(1);
    expect(saveButton().disabled).toBe(false);
  });

  it('has no kind control and no title or description for anything but a long video', () => {
    setup();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByText('Vídeo longo')).toBeNull();
    expect(screen.queryByLabelText('Tipo')).toBeNull();
  });
});

describe('EditForm: Destaque', () => {
  it('is on when the video is featured and drawn only while the Section switch is on', () => {
    setup();
    expect(featuredSwitch()?.getAttribute('aria-checked')).toBe('true');
    expect(
      screen.getByText(
        'Só um vídeo fica em destaque. Ao destacar este, o que estava em destaque sai do topo do Início.',
      ),
    ).toBeTruthy();
    fireEvent.click(sectionSwitch());
    expect(featuredSwitch()).toBeNull();
    expect(screen.queryByText('Destaque')).toBeNull();
  });

  it('resets when the Section is turned off and starts off when it is turned on again', () => {
    setup();
    fireEvent.click(sectionSwitch());
    fireEvent.click(sectionSwitch());
    expect(featuredSwitch()?.getAttribute('aria-checked')).toBe('false');
  });

  it('is off by default for a video that is not featured', () => {
    setup({ item: item({ featured: false }), destinations: view({ featured: false }) });
    expect(featuredSwitch()?.getAttribute('aria-checked')).toBe('false');
  });

  it('is not drawn for a video that is not in the Section', () => {
    setup({
      item: item({ inSection: false, featured: false }),
      destinations: view({ section: false, featured: false }),
    });
    expect(featuredSwitch()).toBeNull();
  });
});

describe('EditForm: the unavailable alert and "Verificar de novo"', () => {
  it('draws neither for a video YouTube still plays', () => {
    setup();
    expect(screen.queryByRole('button', { name: 'Verificar de novo' })).toBeNull();
    expect(screen.queryByText(/Este vídeo está indisponível no YouTube/)).toBeNull();
  });

  const flagged = () => item({ unavailable: true });

  it('draws the warning alert and the button for a flagged video', () => {
    setup({ item: flagged() });
    expect(
      screen.getByText(
        'Este vídeo está indisponível no YouTube. Os membros veem um aviso no lugar do player.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Verificar de novo' })).toBeTruthy();
  });

  it('is aria-busy "Verificando…" while it runs, calls the action once and clears the alert on ok', async () => {
    const pending = deferred<{ ok: true; status: 'ok' }>();
    const recheck = vi.fn().mockReturnValue(pending.promise);
    setup({ item: flagged(), recheck });
    fireEvent.click(screen.getByRole('button', { name: 'Verificar de novo' }));
    const busy = await screen.findByRole('button', { name: 'Verificando…' });
    expect(busy.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(busy);
    expect(recheck).toHaveBeenCalledTimes(1);
    expect(recheck).toHaveBeenCalledWith(ID);
    await act(async () => pending.resolve({ ok: true, status: 'ok' }));
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'success',
        message: 'Tudo certo: o vídeo voltou a funcionar.',
      }),
    );
    expect(screen.queryByText(/Este vídeo está indisponível no YouTube/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Verificar de novo' })).toBeNull();
  });

  it('keeps the alert and says so when the video is still unavailable', async () => {
    const recheck = vi.fn().mockResolvedValue({ ok: true, status: 'still_unavailable' });
    setup({ item: flagged(), recheck });
    fireEvent.click(screen.getByRole('button', { name: 'Verificar de novo' }));
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'info',
        message: 'O vídeo continua indisponível no YouTube.',
      }),
    );
    expect(screen.getByRole('button', { name: 'Verificar de novo' })).toBeTruthy();
  });

  it.each([
    ['could_not_read', { ok: true, status: 'could_not_read' }],
    ['unchanged', { ok: true, status: 'unchanged' }],
    ['a failure', { ok: false, code: 'generic' }],
    ['a rejection', undefined],
  ])('shows the failure toast for %s and keeps the alert', async (_name, answer) => {
    const recheck = answer
      ? vi.fn().mockResolvedValue(answer)
      : vi.fn().mockRejectedValue(new TypeError('network'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    setup({ item: flagged(), recheck });
    fireEvent.click(screen.getByRole('button', { name: 'Verificar de novo' }));
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'error',
        message: 'Não foi possível verificar agora. Tente novamente.',
      }),
    );
    expect(screen.getByRole('button', { name: 'Verificar de novo' })).toBeTruthy();
  });

  it('follows the server after a refresh: a new item with the flag set draws the alert', () => {
    const { rerender } = setup();
    expect(screen.queryByRole('button', { name: 'Verificar de novo' })).toBeNull();
    rerender(flagged());
    expect(screen.getByRole('button', { name: 'Verificar de novo' })).toBeTruthy();
  });
});

describe('EditForm: "Abrir no YouTube"', () => {
  it('is a new-tab link with noopener noreferrer, the hidden suffix and an address built from the validated id', () => {
    setup();
    const link = screen.getByRole('link', { name: /Abrir no YouTube/ }) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(`https://www.youtube.com/watch?v=${YT}`);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.textContent).toContain('(abre em uma nova aba)');
    expect(link.querySelector('.sr-only')?.textContent).toContain('(abre em uma nova aba)');
  });

  it('draws no link for a stored id that fails the shared rule', () => {
    setup({ item: item({ videoId: 'x"><script>' }) });
    expect(screen.queryByRole('link', { name: /Abrir no YouTube/ })).toBeNull();
  });
});

describe('EditForm: saving', () => {
  it('sends the body of the screen once, toasts, re-reads the server answer and refreshes the route', async () => {
    const saved = {
      ok: true,
      destinations: { section: true, featured: false, items: [VIEW.items[0]] },
    };
    const save = vi.fn().mockResolvedValue(saved);
    setup({ save });
    fireEvent.change(titleField(), { target: { value: '  Novo título  ' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith(ID, {
      title: 'Novo título',
      description: 'Primeira linha\nSegunda linha',
      destinations: { section: true, lessons: [LESSON], lives: [], events: [EVENT] },
      featured: true,
    });
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({ tone: 'success', message: 'Vídeo salvo.' }),
    );
    expect(router.refresh).toHaveBeenCalledTimes(1);
    // the form now shows what the server answered: the event is gone and the video is no longer featured
    expect(screen.queryByText(/^Encontro/)).toBeNull();
    expect(
      screen.getByRole('switch', { name: 'Vídeo de um evento' }).getAttribute('aria-checked'),
    ).toBe('false');
    expect(featuredSwitch()?.getAttribute('aria-checked')).toBe('false');
  });

  it('keeps every typed value and shows the failure toast when the save fails', async () => {
    const save = vi.fn().mockResolvedValue({ ok: false, code: 'unknown_target' });
    setup({ save });
    fireEvent.change(titleField(), { target: { value: 'Título que fica' } });
    fireEvent.change(descriptionField(), { target: { value: 'Descrição que fica' } });
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'error',
        message: 'Não foi possível salvar o vídeo. Tente novamente.',
      }),
    );
    expect(titleField().value).toBe('Título que fica');
    expect(descriptionField().value).toBe('Descrição que fica');
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('shows the shared forbidden line for a refused permission', async () => {
    const save = vi.fn().mockResolvedValue({ ok: false, code: 'forbidden' });
    setup({ save });
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'error',
        message: 'Você não tem mais permissão para esta ação.',
      }),
    );
  });

  it('shows the failure toast, with values kept, when the action rejects', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const save = vi.fn().mockRejectedValue(new TypeError('network'));
    setup({ save });
    fireEvent.change(titleField(), { target: { value: 'Digitado' } });
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'error',
        message: 'Não foi possível salvar o vídeo. Tente novamente.',
      }),
    );
    expect(titleField().value).toBe('Digitado');
  });

  it('disables the button while a save is in flight, so a double click is ONE request', async () => {
    const pending = deferred<{ ok: true; destinations: unknown }>();
    const save = vi.fn().mockReturnValue(pending.promise);
    setup({ save });
    fireEvent.click(saveButton());
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveButton().disabled).toBe(true));
    expect(saveButton().getAttribute('aria-busy')).toBe('true');
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve({ ok: true, destinations: VIEW }));
    await waitFor(() => expect(saveButton().disabled).toBe(false));
  });

  it('keeps the submit disabled with the helper when no place is left, and when the title is empty or over the cap', () => {
    setup();
    fireEvent.click(sectionSwitch());
    fireEvent.click(screen.getByRole('switch', { name: 'Aula de um curso' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Vídeo de um evento' }));
    expect(screen.getByText('Escolha pelo menos um lugar para o vídeo aparecer.')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    fireEvent.click(sectionSwitch());
    expect(saveButton().disabled).toBe(false);
    fireEvent.change(titleField(), { target: { value: '   ' } });
    expect(saveButton().disabled).toBe(true);
    fireEvent.change(titleField(), { target: { value: 'ok' } });
    expect(saveButton().disabled).toBe(false);
    fireEvent.change(descriptionField(), { target: { value: 'x'.repeat(1001) } });
    expect(saveButton().disabled).toBe(true);
  });

  it('sends no destination that was switched off and no featured flag once the Section is off', async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, destinations: VIEW });
    setup({ save });
    fireEvent.click(sectionSwitch());
    fireEvent.click(saveButton());
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[1]).toMatchObject({
      destinations: { section: false, lessons: [LESSON], lives: [], events: [EVENT] },
      featured: false,
    });
  });
});

describe('EditForm: nothing besides title, description, places and featured can be changed', () => {
  it('sends no key besides the four of the screen', async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, destinations: VIEW });
    setup({ save });
    fireEvent.click(saveButton());
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(Object.keys(save.mock.calls[0]?.[1] as object).sort()).toEqual([
      'description',
      'destinations',
      'featured',
      'title',
    ]);
  });

  it('shows the cover through the shared image gate and draws the title row of the saved title', () => {
    setup();
    const cover = document.querySelector('img');
    expect(cover?.getAttribute('src')).toContain('i.ytimg.com');
    expect(within(document.body).getByText('Aula de abertura', { selector: 'p' })).toBeTruthy();
  });
});

const removeButton = () =>
  screen.getByRole('button', { name: 'Remover vídeo' }) as HTMLButtonElement;
const dialog = () => screen.getByRole('dialog');

describe('EditForm: removing the video', () => {
  it('draws a full-width danger "Remover vídeo" button under the save button', () => {
    setup();
    expect(removeButton().className).toContain('text-danger');
    expect(removeButton().className).toContain('w-full');
    expect(
      saveButton().compareDocumentPosition(removeButton()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the confirmation with the plural body counting the places the video is attached to', () => {
    setup();
    fireEvent.click(removeButton());
    expect(within(dialog()).getByText('Remover este vídeo?')).toBeTruthy();
    expect(dialog().textContent).toContain(
      'Ele sai da seção Vídeos e dos lugares onde aparece: 2 aulas, lives e eventos voltam a ficar sem vídeo. O vídeo continua no YouTube.',
    );
  });

  it('uses the singular for one place and the "nenhum outro lugar" form for none', () => {
    const { rerender } = setup({
      item: item({ linkRows: [{ kind: 'lesson', targetId: LESSON }] }),
    });
    fireEvent.click(removeButton());
    expect(dialog().textContent).toContain('1 aula, live ou evento volta a ficar sem vídeo');
    cleanup();
    setup({ item: item({ linkRows: [] }) });
    fireEvent.click(removeButton());
    expect(dialog().textContent).toContain('nenhum outro lugar');
    expect(rerender).toBeTruthy();
  });

  it('cancel closes the dialog and sends nothing', async () => {
    const { deleteAction } = setup();
    fireEvent.click(removeButton());
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(deleteAction).not.toHaveBeenCalled();
  });

  it('confirming deletes once, toasts, and goes back to the list', async () => {
    const { deleteAction } = setup();
    fireEvent.click(removeButton());
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Remover vídeo' }));
    await waitFor(() => expect(deleteAction).toHaveBeenCalledTimes(1));
    expect(deleteAction).toHaveBeenCalledWith(ID);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/videos/gerenciar'));
    expect(toast.show).toHaveBeenCalledWith({ tone: 'success', message: 'Vídeo removido.' });
  });

  it('two clicks on the confirm button are ONE request', async () => {
    const pending = deferred<{ ok: true }>();
    const remove = vi.fn().mockReturnValue(pending.promise);
    setup({ remove });
    fireEvent.click(removeButton());
    const confirm = within(dialog()).getByRole('button', { name: 'Remover vídeo' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(remove).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve({ ok: true }));
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
  });

  it.each([
    ['a refusal', { ok: false, code: 'generic' }],
    ['a forbidden', { ok: false, code: 'forbidden' }],
  ])(
    'shows the failure toast for %s, stays on the screen and keeps the values',
    async (_name, answer) => {
      const remove = vi.fn().mockResolvedValue(answer);
      setup({ remove });
      fireEvent.change(titleField(), { target: { value: 'Fica' } });
      fireEvent.click(removeButton());
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Remover vídeo' }));
      await waitFor(() => expect(toast.show).toHaveBeenCalled());
      const call = toast.show.mock.calls[0]?.[0] as { tone: string; message: string };
      expect(call.tone).toBe('error');
      expect(call.message).toBe(
        (answer as { code: string }).code === 'forbidden'
          ? 'Você não tem mais permissão para esta ação.'
          : 'Não foi possível remover o vídeo. Tente novamente.',
      );
      expect(router.push).not.toHaveBeenCalled();
      expect(titleField().value).toBe('Fica');
    },
  );

  it('shows the failure toast when the action rejects', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const remove = vi.fn().mockRejectedValue(new TypeError('network'));
    setup({ remove });
    fireEvent.click(removeButton());
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Remover vídeo' }));
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'error',
        message: 'Não foi possível remover o vídeo. Tente novamente.',
      }),
    );
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('EditForm: EDGE-VID-33 cases of the edit screen', () => {
  it('draws an empty description as an empty field and saves it as an empty string', async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, destinations: VIEW });
    setup({ item: item({ description: '' }), save });
    expect(descriptionField().value).toBe('');
    fireEvent.click(saveButton());
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[1]).toMatchObject({ description: '' });
  });

  it('a repeated save after a finished one is a second, separate request', async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, destinations: VIEW });
    setup({ save });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveButton().disabled).toBe(false));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    fireEvent.click(saveButton());
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  });

  it('never draws the remove button as the submit of the form', () => {
    setup();
    expect(removeButton().getAttribute('type')).toBe('button');
  });
});
