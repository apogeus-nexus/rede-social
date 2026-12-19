// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-11 (VID-33; D-988, D-989, UI-D-1039, UI-D-1040): the progressive import form. The catalogs are the REAL
 * `admin*.json` files; the router, the toast, the connectivity hook and the two server actions are stubbed.
 *
 * Task 1 (tracer): only the link card first; a read draws the preview, the details and the action row; with the
 * title cleared the submit is disabled; a submit calls the action once and navigates to the new video.
 */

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

function setup(
  options: { read?: ReturnType<typeof vi.fn>; importAction?: ReturnType<typeof vi.fn> } = {},
) {
  const readAction = options.read ?? vi.fn().mockResolvedValue(readOf());
  const importAction = options.importAction ?? vi.fn().mockResolvedValue({ ok: true, id: UUID });
  render(<ImportForm readAction={readAction as never} importAction={importAction as never} />);
  return { readAction, importAction };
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
