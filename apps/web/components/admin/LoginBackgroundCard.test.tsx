// @vitest-environment happy-dom
import type { LoginBackground } from '@rede-social/contracts/branding';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Quick 261217-ody — the Marca screen's login background card. The catalog is the REAL
 * `admin.loginBackground.json`; the router, the toast and the server actions are stubbed. Every id is
 * synthetic.
 */

const { admin, toast, router } = await vi.hoisted(async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const catalog = JSON.parse(
    readFileSync(join(process.cwd(), 'messages', 'pt-BR', 'admin.loginBackground.json'), 'utf8'),
  );
  return {
    admin: catalog.admin as Record<string, unknown>,
    toast: { show: vi.fn(), dismiss: vi.fn() },
    router: { push: vi.fn(), refresh: vi.fn() },
  };
});

const lookup = (ns: string, key: string, values?: Record<string, unknown>) => {
  const path = [...ns.split('.').slice(1), ...key.split('.')];
  const raw = path.reduce<unknown>(
    (node, part) => (node as Record<string, unknown>)?.[part],
    admin,
  );
  return String(raw ?? key).replace(/\{(\w+)\}/g, (_m, name) => String(values?.[name] ?? ''));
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

const { LoginBackgroundCard } = await import('./LoginBackgroundCard');

const ID = 'abcDEF123_-';
const YOUTUBE: LoginBackground = { type: 'youtube', videoId: ID };
const LINK = `https://youtu.be/${ID}`;

function actions() {
  return {
    saveYoutube: vi.fn(async () => ({ ok: true, background: YOUTUBE })),
    remove: vi.fn(async () => ({ ok: true, background: null })),
  };
}

function setup(initial: LoginBackground | null = null, given = actions()) {
  const view = render(<LoginBackgroundCard initial={initial} actions={given as never} />);
  return { ...view, given };
}

const segment = (name: string) => screen.getByRole('button', { name });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('LoginBackgroundCard', () => {
  it('with none saved: the title, the helper, no preview frame and no remove button', () => {
    const { container } = setup();
    expect(screen.getByText('Fundo da tela de login')).toBeTruthy();
    expect(segment('Nenhum').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Nenhum fundo salvo.')).toBeTruthy();
    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remover fundo' })).toBeNull();
    expect(screen.queryByLabelText('Link do vídeo no YouTube')).toBeNull();
  });

  it('choosing a segment writes nothing', () => {
    const { given } = setup(YOUTUBE);
    fireEvent.click(segment('Nenhum'));
    fireEvent.click(segment('YouTube'));
    expect(given.saveYoutube).not.toHaveBeenCalled();
    expect(given.remove).not.toHaveBeenCalled();
  });

  it('saves a pasted link, shows the preview and toasts', async () => {
    const { container, given } = setup();
    fireEvent.click(segment('YouTube'));
    fireEvent.change(screen.getByLabelText('Link do vídeo no YouTube'), {
      target: { value: `  ${LINK}  ` },
    });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Salvar link' })));
    expect(given.saveYoutube).toHaveBeenCalledWith(LINK);
    expect(container.querySelector('iframe')?.getAttribute('src')).toContain(
      `youtube-nocookie.com/embed/${ID}`,
    );
    expect(toast.show).toHaveBeenCalledWith({ tone: 'success', message: 'Fundo salvo.' });
  });

  it('an empty link cannot be saved', () => {
    setup();
    fireEvent.click(segment('YouTube'));
    const save = screen.getByRole('button', { name: 'Salvar link' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });

  it('a refused link shows its message and keeps what was typed and saved', async () => {
    const given = actions();
    given.saveYoutube = vi.fn(async () => ({ ok: false, code: 'invalidYoutubeUrl' })) as never;
    const { container } = setup(YOUTUBE, given);
    const input = screen.getByLabelText('Link do vídeo no YouTube') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'https://vimeo.com/1' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Salvar link' })));
    expect(screen.getByRole('alert').textContent).toContain(
      'Cole um link válido de um vídeo do YouTube.',
    );
    expect(input.value).toBe('https://vimeo.com/1');
    expect(container.querySelector('iframe')).not.toBeNull();
  });

  it('removing asks first, then clears the preview', async () => {
    const { container, given } = setup(YOUTUBE);
    fireEvent.click(screen.getByRole('button', { name: 'Remover fundo' }));
    expect(given.remove).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Remover' })));
    expect(given.remove).toHaveBeenCalled();
    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remover fundo' })).toBeNull();
    expect(toast.show).toHaveBeenCalledWith({ tone: 'success', message: 'Fundo removido.' });
  });

  it('a failed removal keeps the saved background', async () => {
    const given = actions();
    given.remove = vi.fn(async () => ({ ok: false, code: 'generic' })) as never;
    const { container } = setup(YOUTUBE, given);
    fireEvent.click(screen.getByRole('button', { name: 'Remover fundo' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Remover' })));
    expect(container.querySelector('iframe')).not.toBeNull();
    expect(toast.show).toHaveBeenCalledWith({
      tone: 'error',
      message: 'Não foi possível remover o fundo. Tente novamente.',
    });
  });
});
