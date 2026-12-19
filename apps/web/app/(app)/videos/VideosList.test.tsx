// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VideoCardView } from '@/lib/videos-view';

/**
 * 12.12-10 Task 2 (VID-32; D-995, UI-D-1015, UI-D-1017; E3): the Vídeos list's state machine. The catalog is the REAL
 * pt-BR one through next-intl's own translator; the server actions are mocks; only `InfiniteScroll` and
 * `PullToRefresh` are swapped for buttons (happy-dom has no scroll sentinel and no touch pull).
 */

const { messages } = await vi.hoisted(async () => {
  const { loadMessages } = await import('@/i18n/messages');
  const { join } = await import('node:path');
  return { messages: loadMessages(join(process.cwd(), 'messages', 'pt-BR')) };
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

vi.mock('./actions', () => ({ loadMoreVideosAction: vi.fn(), refreshVideosAction: vi.fn() }));

vi.mock('@rede-social/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@rede-social/ui')>();
  const { createElement, Fragment } = await import('react');
  return {
    ...actual,
    InfiniteScroll: ({
      hasMore,
      enabled = true,
      onLoadMore,
    }: {
      hasMore: boolean;
      enabled?: boolean;
      onLoadMore: () => void | Promise<void>;
    }) =>
      hasMore && enabled
        ? createElement(
            'button',
            { type: 'button', 'data-testid': 'load-more', onClick: () => void onLoadMore() },
            'load-more',
          )
        : null,
    PullToRefresh: ({
      children,
      onRefresh,
    }: {
      children: ReactNode;
      onRefresh: () => Promise<void> | void;
    }) =>
      createElement(
        Fragment,
        null,
        createElement(
          'button',
          { type: 'button', 'data-testid': 'pull', onClick: () => void onRefresh() },
          'pull',
        ),
        children,
      ),
  };
});

const { loadMoreVideosAction, refreshVideosAction } = await import('./actions');
const { VideosList } = await import('./VideosList');
const more = vi.mocked(loadMoreVideosAction);
const refresh = vi.mocked(refreshVideosAction);

let seq = 0;
function card(over: Partial<VideoCardView> = {}): VideoCardView {
  seq += 1;
  const id = `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`;
  const title = over.title ?? `Vídeo ${seq}`;
  return {
    id,
    href: `/videos/${id}`,
    videoId: 'abcDEF123_-',
    title,
    description: null,
    unavailable: false,
    name: title,
    ...over,
  };
}

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { value, configurable: true });
}

const props = (over: Partial<Parameters<typeof VideosList>[0]> = {}) => ({
  initialItems: [] as VideoCardView[],
  initialCursor: null as string | null,
  tenantName: 'Rede Demo',
  canManage: false,
  ...over,
});

beforeEach(() => {
  seq = 0;
  more.mockReset();
  refresh.mockReset();
  setOnline(true);
});
afterEach(cleanup);

const names = () =>
  Array.from(document.querySelectorAll('a[data-video-card]')).map((a) =>
    a.getAttribute('aria-label'),
  );

describe('the grid', () => {
  it('draws the cards in the order the server sent, in a labelled list with the three-column geometry', () => {
    const items = [card({ title: 'B' }), card({ title: 'A' }), card({ title: 'C' })];
    render(<VideosList {...props({ initialItems: items })} />);
    expect(names()).toEqual(['B', 'A', 'C']);
    const list = screen.getByRole('list', { name: 'Vídeos de Rede Demo' });
    for (const klass of [
      'grid-cols-1',
      'md:grid-cols-2',
      'xl:grid-cols-3',
      'gap-x-4',
      'gap-y-6',
      'px-4',
    ]) {
      expect(list.className).toContain(klass);
    }
  });

  it('one card is a list of one', () => {
    render(<VideosList {...props({ initialItems: [card()] })} />);
    expect(names()).toHaveLength(1);
  });
});

describe('paging (D-995)', () => {
  it('appends a loaded page after the existing cards without reordering', async () => {
    const first = [card({ title: 'um' }), card({ title: 'dois' })];
    const second = [card({ title: 'três' })];
    more.mockResolvedValue({ ok: true, items: second, nextCursor: null });
    render(<VideosList {...props({ initialItems: first, initialCursor: 'c2' })} />);

    fireEvent.click(screen.getByTestId('load-more'));
    await waitFor(() => expect(names()).toEqual(['um', 'dois', 'três']));
    expect(more).toHaveBeenCalledWith('c2');
    expect(screen.queryByTestId('load-more')).toBeNull();
  });

  it('drops an id already shown when a page boundary moved', async () => {
    const first = [card({ title: 'um' }), card({ title: 'dois' })];
    more.mockResolvedValue({
      ok: true,
      items: [first[1] as VideoCardView, card({ title: 'três' })],
      nextCursor: null,
    });
    render(<VideosList {...props({ initialItems: first, initialCursor: 'c2' })} />);
    fireEvent.click(screen.getByTestId('load-more'));
    await waitFor(() => expect(names()).toEqual(['um', 'dois', 'três']));
  });

  it('a failed page keeps the loaded cards, draws the retry under them and stands the sentinel down', async () => {
    more.mockResolvedValue({ ok: false, code: 'generic' });
    render(
      <VideosList {...props({ initialItems: [card({ title: 'um' })], initialCursor: 'c2' })} />,
    );
    fireEvent.click(screen.getByTestId('load-more'));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Não foi possível carregar mais vídeos.');
    expect(names()).toEqual(['um']);
    expect(screen.queryByTestId('load-more')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('load-more')).toBeTruthy();
  });

  it('a rejected page request is the same failed-page state', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    more.mockRejectedValue(new Error('down'));
    render(
      <VideosList {...props({ initialItems: [card({ title: 'um' })], initialCursor: 'c2' })} />,
    );
    fireEvent.click(screen.getByTestId('load-more'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(names()).toEqual(['um']);
    log.mockRestore();
  });

  it('re-seeds (does not merge) when the server sends a different first page', () => {
    const { rerender } = render(
      <VideosList {...props({ initialItems: [card({ title: 'velho' })], initialCursor: 'c2' })} />,
    );
    rerender(
      <VideosList {...props({ initialItems: [card({ title: 'novo' })], initialCursor: null })} />,
    );
    expect(names()).toEqual(['novo']);
    expect(screen.queryByTestId('load-more')).toBeNull();
  });
});

describe('pull to refresh', () => {
  it('replaces the list with page 1', async () => {
    refresh.mockResolvedValue({ ok: true, items: [card({ title: 'fresco' })], nextCursor: 'c9' });
    render(<VideosList {...props({ initialItems: [card({ title: 'velho' })] })} />);
    fireEvent.click(screen.getByTestId('pull'));
    await waitFor(() => expect(names()).toEqual(['fresco']));
    expect(screen.getByTestId('load-more')).toBeTruthy();
  });

  it('a failed pull on a list with cards keeps the cards and draws no error card', async () => {
    refresh.mockResolvedValue({ ok: false, code: 'generic' });
    render(<VideosList {...props({ initialItems: [card({ title: 'velho' })] })} />);
    fireEvent.click(screen.getByTestId('pull'));
    await act(async () => {});
    expect(names()).toEqual(['velho']);
    expect(screen.queryByText('Não foi possível carregar os vídeos. Tente novamente.')).toBeNull();
  });
});

describe('the empty state (UI-D-1017)', () => {
  it('a member sees the heading and the member body, no CTA', () => {
    render(<VideosList {...props()} />);
    expect(screen.getByRole('heading', { name: 'Nenhum vídeo por aqui ainda' })).toBeTruthy();
    expect(screen.getByText('Os vídeos de Rede Demo vão aparecer aqui.')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('a manager sees the admin body and the CTA to the import screen', () => {
    render(<VideosList {...props({ canManage: true })} />);
    expect(
      screen.getByText(
        'Cole o link de um vídeo do canal do YouTube da sua comunidade para mostrá-lo aos membros.',
      ),
    ).toBeTruthy();
    const cta = screen.getByRole('link', { name: 'Importar do YouTube' });
    expect(cta.getAttribute('href')).toBe('/videos/gerenciar/importar');
  });
});

describe('the error state (UI-D-1017)', () => {
  it('a failed first read is the card with "Tentar novamente", which re-reads page 1', async () => {
    refresh.mockResolvedValue({ ok: true, items: [card({ title: 'voltou' })], nextCursor: null });
    render(<VideosList {...props({ initialError: true })} />);
    expect(screen.getByText('Não foi possível carregar os vídeos. Tente novamente.')).toBeTruthy();
    expect(screen.queryByText('Nenhum vídeo por aqui ainda')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() => expect(names()).toEqual(['voltou']));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('a retry that fails again returns to the error card', async () => {
    refresh.mockResolvedValue({ ok: false, code: 'generic' });
    render(<VideosList {...props({ initialError: true })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText('Não foi possível carregar os vídeos. Tente novamente.'),
    ).toBeTruthy();
  });

  it('while the device is offline the card reads the offline sentence instead', () => {
    setOnline(false);
    render(<VideosList {...props({ initialError: true })} />);
    expect(screen.getByText('Sem conexão. Conecte-se para ver os vídeos.')).toBeTruthy();
    expect(screen.queryByText('Não foi possível carregar os vídeos. Tente novamente.')).toBeNull();
  });
});
