// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-11 (VID-33; D-988, D-989, UI-D-1039, UI-D-1040): the progressive import form. The catalogs are the REAL
 * `admin*.json` files; the router, the toast, the connectivity hook and the two server actions are stubbed.
 *
 * Task 1 (tracer): only the link card first; a read draws the preview, the details and the action row; with the
 * title cleared the submit is disabled; a submit calls the action once and navigates to the new video.
 */

MotionGlobalConfig.skipAnimations = true;

const { catalogs, toast, router, net } = await vi.hoisted(async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const read = (name: string) =>
    JSON.parse(readFileSync(join(process.cwd(), 'messages', 'pt-BR', `${name}.json`), 'utf8'));
  return {
    catalogs: {
      admin: {
        ...read('admin').admin,
        ...read('admin.videosImport').admin,
        ...read('admin.videosForm').admin,
      },
      communities: read('communities').communities,
    } as Record<string, unknown>,
    toast: { show: vi.fn(), dismiss: vi.fn() },
    router: { push: vi.fn(), refresh: vi.fn() },
    net: { offline: false },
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
vi.mock('next/offline', () => ({ useOffline: () => net.offline }));
vi.mock('@rede-social/ui', async (orig) => ({
  ...(await orig<typeof import('@rede-social/ui')>()),
  useToast: () => toast,
}));

const { ImportForm } = await import('./ImportForm');

const ID = 'dQw4w9WgXcQ';
const LINK = `https://youtu.be/${ID}`;
const UUID = '00000000-0000-4000-8000-000000000001';
const LESSON_ID = '00000000-0000-4000-8000-0000000000e1';
const LESSON_ID_2 = '00000000-0000-4000-8000-0000000000e2';

const readOf = (extra: Record<string, unknown> = {}) => ({
  ok: true as const,
  read: {
    videoId: ID,
    coverId: ID,
    title: 'Aula de abertura',
    channelName: 'Canal da Escola',
    suggestedKind: 'long' as const,
    certainty: 'url' as const,
    ...extra,
  },
});

type Community = {
  id: string;
  name: string;
  coverAssetId: string | null;
  coverVariantWidths: number[];
};
const COMMUNITIES: Community[] = [
  {
    id: '00000000-0000-4000-8000-0000000000c1',
    name: 'Turma A',
    coverAssetId: null,
    coverVariantWidths: [],
  },
];

function setup(
  options: {
    read?: ReturnType<typeof vi.fn>;
    importAction?: ReturnType<typeof vi.fn>;
    publish?: ReturnType<typeof vi.fn>;
    loadTargets?: ReturnType<typeof vi.fn>;
    canShort?: boolean;
    communities?: Community[] | null;
  } = {},
) {
  const readAction = options.read ?? vi.fn().mockResolvedValue(readOf());
  const importAction = options.importAction ?? vi.fn().mockResolvedValue({ ok: true, id: UUID });
  const publishAction = options.publish ?? vi.fn().mockResolvedValue({ ok: true, id: UUID });
  const loadTargets =
    options.loadTargets ??
    vi.fn().mockResolvedValue({
      ok: true,
      items: [
        { id: LESSON_ID, title: 'Aula 1', context: 'Curso A', gated: true },
        { id: LESSON_ID_2, title: 'Aula 2', context: 'Curso A', gated: false },
      ],
    });
  const element = () => (
    <ImportForm
      readAction={readAction as never}
      importAction={importAction as never}
      publishAction={publishAction as never}
      loadTargets={loadTargets as never}
      canShort={options.canShort ?? true}
      communities={options.communities === undefined ? COMMUNITIES : options.communities}
    />
  );
  const view = render(element());
  return {
    readAction,
    importAction,
    publishAction,
    loadTargets,
    rerender: () => view.rerender(element()),
  };
}

const typeLink = (value = LINK) =>
  fireEvent.change(screen.getByLabelText('Link do vídeo do YouTube'), { target: { value } });
const search = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Buscar vídeo' }));
};

beforeEach(() => {
  net.offline = false;
  toast.show.mockReset();
  router.push.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => cleanup());

describe('ImportForm: the link card and the first path', () => {
  it('draws only the link card at first, with the field attributes of UI-D-1040', () => {
    setup();
    const field = screen.getByLabelText('Link do vídeo do YouTube');
    expect(field.getAttribute('type')).toBe('url');
    expect(field.getAttribute('inputmode')).toBe('url');
    expect(field.getAttribute('autocapitalize')).toBe('off');
    expect(field.getAttribute('placeholder')).toBe('https://youtu.be/…');
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Importar vídeo' })).toBeNull();
  });

  it('refuses a link the shared parser rejects BEFORE any request and shows the invalid line', async () => {
    const { readAction } = setup();
    typeLink('https://evil.example/watch?v=dQw4w9WgXcQ');
    await search();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Esse link não é de um vídeo do YouTube',
    );
    expect(readAction).not.toHaveBeenCalled();
  });

  it('after a read draws the cover, the title and the channel line, then the details and the action row', async () => {
    const { readAction } = setup();
    typeLink();
    await search();
    await screen.findByText('Aula de abertura', { selector: 'p' });
    expect(readAction).toHaveBeenCalledWith(LINK);
    expect(screen.getByText('Canal: Canal da Escola')).toBeTruthy();
    const cover = document.querySelector('img');
    expect(cover?.getAttribute('src')).toBe(`https://i.ytimg.com/vi/${ID}/maxresdefault.jpg`);
    expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe('Aula de abertura');
    expect(screen.getByRole('button', { name: 'Importar vídeo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy();
  });

  it('disables the submit while the title is empty and enables it with a valid title', async () => {
    setup();
    typeLink();
    await search();
    await screen.findByLabelText('Título');
    const submit = screen.getByRole('button', { name: 'Importar vídeo' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: '   ' } });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Outro' } });
    expect(submit.disabled).toBe(false);
  });

  it('calls the action ONCE with the section default and navigates to the new video', async () => {
    const { importAction } = setup();
    typeLink();
    await search();
    await screen.findByLabelText('Título');
    fireEvent.click(screen.getByRole('button', { name: 'Importar vídeo' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/videos/gerenciar/${UUID}`));
    expect(importAction).toHaveBeenCalledTimes(1);
    expect(importAction).toHaveBeenCalledWith({
      videoId: ID,
      title: 'Aula de abertura',
      destinations: { section: true, lessons: [], lives: [], events: [] },
    });
    expect(toast.show).toHaveBeenCalledWith({ tone: 'success', message: 'Vídeo importado.' });
  });
});

const readAndWait = async () => {
  typeLink();
  await search();
  await screen.findByRole('button', { name: 'Importar vídeo' });
};

describe('ImportForm: the kind card (UI-D-1041)', () => {
  it('preselects the suggestion with "Sugerido" when the certainty is not none', async () => {
    setup({
      read: vi.fn().mockResolvedValue(readOf({ suggestedKind: 'short', certainty: 'url' })),
    });
    await readAndWait();
    expect(screen.getByRole('button', { name: 'Short' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Vídeo longo/ }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(screen.getByText('Sugerido')).toBeTruthy();
    expect(screen.getByText('Vira uma publicação no Início e no Reels.')).toBeTruthy();
  });

  it('shows no tag when the certainty is none and preselects the long video', async () => {
    setup({
      read: vi.fn().mockResolvedValue(readOf({ suggestedKind: 'long', certainty: 'none' })),
    });
    await readAndWait();
    expect(screen.queryByText('Sugerido')).toBeNull();
    expect(screen.getByText('Aparece onde você escolher abaixo.')).toBeTruthy();
  });

  it('swaps the details to the caption on Short and restores the typed title on the way back', async () => {
    setup();
    await readAndWait();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Meu título' } });
    fireEvent.click(screen.getByRole('button', { name: 'Short' }));
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.getByLabelText('Legenda (opcional)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Vídeo longo' }));
    expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe('Meu título');
  });

  it('draws no Short option without feed.post.create, only a read-only statement', async () => {
    setup({ canShort: false, read: vi.fn().mockResolvedValue(readOf({ suggestedKind: 'short' })) });
    await readAndWait();
    expect(screen.queryByRole('button', { name: 'Short' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Vídeo longo' })).toBeNull();
    expect(screen.getByText('Este vídeo será importado como vídeo longo.')).toBeTruthy();
    expect(screen.getByLabelText('Título')).toBeTruthy();
  });

  it('draws no community row without the communities module and one with it', async () => {
    const off = setup({ communities: null });
    await readAndWait();
    fireEvent.click(screen.getByRole('button', { name: 'Short' }));
    expect(screen.queryByText('Comunidade (opcional)')).toBeNull();
    cleanup();
    off.readAction.mockClear();
    setup();
    await readAndWait();
    fireEvent.click(screen.getByRole('button', { name: 'Short' }));
    expect(screen.getByText('Comunidade (opcional)')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Escolher comunidade/ }).textContent).toContain(
      'Nenhuma',
    );
  });
});

describe('ImportForm: long video details in the body', () => {
  it('disables the submit for a 101 code point title and enables it at 100', async () => {
    setup();
    await readAndWait();
    const submit = screen.getByRole('button', { name: 'Importar vídeo' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: '😀'.repeat(101) } });
    expect(submit.disabled).toBe(true);
    expect(screen.getByText('O título pode ter até 100 caracteres.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: '😀'.repeat(100) } });
    expect(submit.disabled).toBe(false);
  });

  it('disables the submit for a 1001 character description and keeps newlines in the posted body', async () => {
    const { importAction } = setup();
    await readAndWait();
    const submit = screen.getByRole('button', { name: 'Importar vídeo' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Descrição (opcional)'), {
      target: { value: 'x'.repeat(1001) },
    });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Descrição (opcional)'), {
      target: { value: 'linha 1\n\nlinha 3' },
    });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(importAction).toHaveBeenCalled());
    expect(importAction.mock.calls[0]?.[0].description).toBe('linha 1\n\nlinha 3');
  });
});

describe('ImportForm: a Short', () => {
  it('publishes with the caption and the community and goes to the post', async () => {
    const { publishAction, importAction } = setup({
      read: vi.fn().mockResolvedValue(readOf({ suggestedKind: 'short', certainty: 'url' })),
    });
    await readAndWait();
    fireEvent.change(screen.getByLabelText('Legenda (opcional)'), { target: { value: 'Olha só' } });
    fireEvent.click(screen.getByRole('button', { name: /Escolher comunidade/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Escolher Turma A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Importar vídeo' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(`/post/${UUID}`));
    expect(publishAction).toHaveBeenCalledWith({
      videoId: ID,
      caption: 'Olha só',
      communityId: COMMUNITIES[0]?.id,
    });
    expect(importAction).not.toHaveBeenCalled();
  });

  it('omits an empty caption and no community', async () => {
    const { publishAction } = setup({
      read: vi.fn().mockResolvedValue(readOf({ suggestedKind: 'short', certainty: 'url' })),
    });
    await readAndWait();
    fireEvent.click(screen.getByRole('button', { name: 'Importar vídeo' }));
    await waitFor(() => expect(publishAction).toHaveBeenCalled());
    expect(publishAction).toHaveBeenCalledWith({ videoId: ID });
  });
});

describe('ImportForm: every refusal has its own line', () => {
  it.each([
    ['invalid_link', 'Esse link não é de um vídeo do YouTube'],
    ['not_found', 'Não encontramos esse vídeo no YouTube'],
    ['embedding_off', 'Este vídeo é privado ou não permite incorporação'],
  ])('%s', async (code, text) => {
    setup({ read: vi.fn().mockResolvedValue({ ok: false, code }) });
    typeLink();
    await search();
    expect((await screen.findByRole('alert')).textContent).toContain(text);
    expect(screen.queryByLabelText('Título')).toBeNull();
  });

  it('a duplicate shows its line with "Abrir" to the edit screen and offers nothing to import', async () => {
    setup({
      read: vi.fn().mockResolvedValue(readOf({ duplicate: { id: UUID, kind: 'long' } })),
    });
    typeLink();
    await search();
    expect(await screen.findByText('Este vídeo já foi importado.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Abrir' }).getAttribute('href')).toBe(
      `/videos/gerenciar/${UUID}`,
    );
    expect(screen.queryByRole('button', { name: 'Importar vídeo' })).toBeNull();
  });

  it('a duplicate Short opens its post', async () => {
    const postId = '00000000-0000-4000-8000-0000000000aa';
    setup({
      read: vi.fn().mockResolvedValue(readOf({ duplicate: { id: UUID, kind: 'short', postId } })),
    });
    typeLink();
    await search();
    expect((await screen.findByRole('link', { name: 'Abrir' })).getAttribute('href')).toBe(
      `/post/${postId}`,
    );
  });

  it('a read that failed for a reason that is not the video shows the cover, the notice and an empty required title', async () => {
    const { readAction } = setup({
      read: vi.fn().mockResolvedValue({ ok: false, code: 'generic' }),
    });
    typeLink();
    await search();
    expect(
      await screen.findByText('Não foi possível ler o título agora. Digite o título abaixo.'),
    ).toBeTruthy();
    expect(readAction).toHaveBeenCalledTimes(1);
    expect(document.querySelector('img')?.getAttribute('src')).toContain(`/vi/${ID}/`);
    expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe('');
    expect(
      (screen.getByRole('button', { name: 'Importar vídeo' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('a title the server could not read (titleUnavailable) behaves the same way', async () => {
    setup({
      read: vi.fn().mockResolvedValue(readOf({ title: undefined, titleUnavailable: true })),
    });
    typeLink();
    await search();
    expect(await screen.findByText(/Digite o título abaixo/)).toBeTruthy();
    expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe('');
  });
});

describe('ImportForm: a failed write', () => {
  it('keeps every typed value and shows the failure toast', async () => {
    const importAction = vi.fn().mockResolvedValue({ ok: false, code: 'generic' });
    setup({ importAction });
    await readAndWait();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Meu título' } });
    fireEvent.change(screen.getByLabelText('Descrição (opcional)'), { target: { value: 'Texto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Importar vídeo' }));
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith({
        tone: 'error',
        message: 'Não foi possível importar o vídeo. Tente novamente.',
      }),
    );
    expect((screen.getByLabelText('Título') as HTMLInputElement).value).toBe('Meu título');
    expect((screen.getByLabelText('Descrição (opcional)') as HTMLTextAreaElement).value).toBe(
      'Texto',
    );
    expect(router.push).not.toHaveBeenCalled();
  });

  it('forbidden shows the shipped forbidden line', async () => {
    setup({ importAction: vi.fn().mockResolvedValue({ ok: false, code: 'forbidden' }) });
    await readAndWait();
    fireEvent.click(screen.getByRole('button', { name: 'Importar vídeo' }));
    await waitFor(() => expect(toast.show).toHaveBeenCalled());
    const message = toast.show.mock.calls[0]?.[0].message as string;
    expect(message).not.toContain('Não foi possível importar');
    expect(message.length).toBeGreaterThan(0);
  });

  it('a duplicate raced in between shows the duplicate line with "Abrir"', async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce(readOf())
      .mockResolvedValueOnce(readOf({ duplicate: { id: UUID, kind: 'long' } }));
    setup({
      read,
      importAction: vi.fn().mockResolvedValue({ ok: false, code: 'already_imported' }),
    });
    await readAndWait();
    fireEvent.click(screen.getByRole('button', { name: 'Importar vídeo' }));
    expect(await screen.findByRole('link', { name: 'Abrir' })).toBeTruthy();
    expect(screen.getByText('Este vídeo já foi importado.')).toBeTruthy();
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe('ImportForm: offline (UI-D-1038)', () => {
  it('disables "Buscar vídeo" and "Importar vídeo" with the reason, and enables them again online', async () => {
    const view = setup();
    typeLink();
    net.offline = true;
    view.rerender();
    const searchButton = screen.getByRole('button', { name: 'Buscar vídeo' }) as HTMLButtonElement;
    expect(searchButton.disabled).toBe(true);
    expect(screen.getByText('Conecte-se para importar vídeos.')).toBeTruthy();
    net.offline = false;
    view.rerender();
    expect(searchButton.disabled).toBe(false);
    expect(screen.queryByText('Conecte-se para importar vídeos.')).toBeNull();
    await search();
    await screen.findByRole('button', { name: 'Importar vídeo' });
    net.offline = true;
    view.rerender();
    expect(
      (screen.getByRole('button', { name: 'Importar vídeo' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getAllByText('Conecte-se para importar vídeos.').length).toBeGreaterThan(0);
  });
});

describe('ImportForm: where it appears (UI-D-1043, UI-D-1044)', () => {
  const toggleOn = (label: string) => fireEvent.click(screen.getByRole('switch', { name: label }));

  it('draws the destinations card for a long video only, with the Section on by default', async () => {
    setup();
    await readAndWait();
    expect(screen.getByRole('switch', { name: 'Seção Vídeos' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Short' }));
    expect(screen.queryByRole('switch', { name: 'Seção Vídeos' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Vídeo longo' }));
    expect(screen.getByRole('switch', { name: 'Seção Vídeos' })).toBeTruthy();
  });

  it('keeps the submit disabled with no destination and shows the group helper', async () => {
    setup();
    await readAndWait();
    const submit = screen.getByRole('button', { name: 'Importar vídeo' }) as HTMLButtonElement;
    fireEvent.click(screen.getByRole('switch', { name: 'Seção Vídeos' }));
    expect(screen.getByText('Escolha pelo menos um lugar para o vídeo aparecer.')).toBeTruthy();
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole('switch', { name: 'Seção Vídeos' }));
    expect(submit.disabled).toBe(false);
  });

  it('posts the exact { section, lessons, lives, events } with the chosen targets, and the gated notice never blocks', async () => {
    const { importAction, loadTargets } = setup();
    await readAndWait();
    toggleOn('Aula de um curso');
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar aula' }));
    fireEvent.click(await screen.findByRole('radio', { name: /Aula 1/ }));
    expect(await screen.findByText('Curso A › Aula 1')).toBeTruthy();
    expect(screen.getByText(/Este conteúdo é restrito/)).toBeTruthy();
    expect(loadTargets).toHaveBeenCalledWith({ kind: 'lesson', q: '' });
    fireEvent.click(screen.getByRole('button', { name: 'Importar vídeo' }));
    await waitFor(() => expect(importAction).toHaveBeenCalledTimes(1));
    expect(importAction).toHaveBeenCalledWith({
      videoId: ID,
      title: 'Aula de abertura',
      destinations: { section: true, lessons: [LESSON_ID], lives: [], events: [] },
    });
  });

  it('can import with the Section off and one lesson only', async () => {
    const { importAction } = setup();
    await readAndWait();
    fireEvent.click(screen.getByRole('switch', { name: 'Seção Vídeos' }));
    toggleOn('Aula de um curso');
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar aula' }));
    fireEvent.click(await screen.findByRole('radio', { name: /Aula 2/ }));
    await screen.findByText('Curso A › Aula 2');
    fireEvent.click(screen.getByRole('button', { name: 'Importar vídeo' }));
    await waitFor(() => expect(importAction).toHaveBeenCalled());
    expect(importAction.mock.calls[0]?.[0].destinations).toEqual({
      section: false,
      lessons: [LESSON_ID_2],
      lives: [],
      events: [],
    });
  });
});
