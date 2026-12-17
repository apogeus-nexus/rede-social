// @vitest-environment happy-dom
// The preview iframe must not be fetched: a unit test reaches no network.
// @vitest-environment-options {"settings":{"disableIframePageLoading":true}}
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

const transfer = vi.hoisted(() => ({ put: vi.fn() }));
vi.mock('@/lib/upload', async (orig) => ({
  ...(await orig<typeof import('@/lib/upload')>()),
  uploadToSignedUrl: transfer.put,
}));

const { LoginBackgroundCard } = await import('./LoginBackgroundCard');

const ID = 'abcDEF123_-';
const YOUTUBE: LoginBackground = { type: 'youtube', videoId: ID };
const LINK = `https://youtu.be/${ID}`;
const VIDEO: LoginBackground = { type: 'video', url: 'https://example.test/fundo.mp4' };
const UPLOAD = {
  uploadId: 'video-00000000-0000-4000-8000-000000000001.mp4',
  signedUrl: 'http://127.0.0.1:54321/storage/v1/object/upload/sign/login-background/x?token=t',
  token: 'signed-token',
  path: 'tenant/login-background/x.mp4',
  maxBytes: 20 * 1024 * 1024,
};

function actions() {
  return {
    saveYoutube: vi.fn(async () => ({ ok: true, background: YOUTUBE })),
    remove: vi.fn(async () => ({ ok: true, background: null })),
    startUpload: vi.fn(async () => ({ ok: true, upload: UPLOAD })),
    completeUpload: vi.fn(async () => ({ ok: true, background: VIDEO })),
  };
}

function pick(file: File) {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  return act(async () => fireEvent.change(input, { target: { files: [file] } }));
}

function sizedFile(name: string, type: string, size: number): File {
  const file = new File([new Uint8Array(1)], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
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

  it('offers the four types in order', () => {
    setup();
    const names = screen.getAllByRole('button').map((button) => button.textContent);
    expect(names).toEqual(['Nenhum', 'Foto', 'Vídeo', 'YouTube']);
  });

  it('Foto and Vídeo each show a drop zone with their format and size hint', () => {
    setup();
    fireEvent.click(segment('Foto'));
    expect(screen.getByText('JPG, PNG ou WebP de até 5 MB.')).toBeTruthy();
    expect(screen.getByText('Arraste a foto ou toque para escolher')).toBeTruthy();
    fireEvent.click(segment('Vídeo'));
    expect(screen.getByText(/Vídeo curto em MP4 \(H\.264\) de até 20 MB/)).toBeTruthy();
    expect(screen.getByText(/não é convertido/)).toBeTruthy();
    expect(screen.getByText('Arraste o vídeo ou toque para escolher')).toBeTruthy();
  });

  it('a refused video shows its message and sends nothing', async () => {
    const { given } = setup();
    fireEvent.click(segment('Vídeo'));
    await pick(sizedFile('a.mov', 'video/quicktime', 10));
    expect(screen.getByRole('alert').textContent).toContain('Envie um vídeo em MP4.');
    await pick(sizedFile('a.mp4', 'video/mp4', 20 * 1024 * 1024 + 1));
    expect(screen.getByRole('alert').textContent).toContain('O vídeo passa de 20 MB.');
    expect(given.startUpload).not.toHaveBeenCalled();
    expect(transfer.put).not.toHaveBeenCalled();
  });

  it('uploads a video, shows it muted and looping, and toasts', async () => {
    transfer.put.mockResolvedValue({ ok: true });
    const { container, given } = setup();
    fireEvent.click(segment('Vídeo'));
    await pick(sizedFile('a.mp4', 'video/mp4', 1024));
    expect(given.startUpload).toHaveBeenCalledWith({
      kind: 'video',
      mime: 'video/mp4',
      size: 1024,
    });
    expect(given.completeUpload).toHaveBeenCalledWith(UPLOAD.uploadId);
    const video = container.querySelector('video');
    expect(video?.getAttribute('src')).toBe('https://example.test/fundo.mp4');
    expect(video?.loop).toBe(true);
    expect(video?.muted).toBe(true);
    expect(toast.show).toHaveBeenCalledWith({ tone: 'success', message: 'Fundo salvo.' });
    expect(router.refresh).toHaveBeenCalled();
  });

  it('a failed transfer returns the zone to idle and keeps the saved background', async () => {
    transfer.put.mockResolvedValue({ ok: false, reason: 'transfer' });
    const { container, given } = setup(YOUTUBE);
    fireEvent.click(segment('Vídeo'));
    await pick(sizedFile('a.mp4', 'video/mp4', 1024));
    expect(screen.getByRole('alert').textContent).toContain('O envio falhou. Tente novamente.');
    expect(screen.getByText('Arraste o vídeo ou toque para escolher')).toBeTruthy();
    expect(container.querySelector('iframe')).not.toBeNull();
    expect(given.completeUpload).not.toHaveBeenCalled();
  });

  it('an unexpected throw is the generic message, and the zone works again', async () => {
    transfer.put.mockResolvedValue({ ok: true });
    const given = actions();
    given.startUpload = vi.fn(async () => {
      throw new Error('boom');
    }) as never;
    setup(null, given);
    fireEvent.click(segment('Vídeo'));
    await pick(sizedFile('a.mp4', 'video/mp4', 1024));
    expect(screen.getByRole('alert').textContent).toContain(
      'Não foi possível salvar o fundo. Tente novamente.',
    );
    await pick(sizedFile('a.mp4', 'video/mp4', 1024));
    expect(given.startUpload).toHaveBeenCalledTimes(2);
  });
});
