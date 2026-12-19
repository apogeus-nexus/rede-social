// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManageRowView } from '@/lib/videos-manage-view';

/**
 * 12.12-12 Task 1 (VID-33; D-991, UI-D-1036, UI-D-1038; E11): the management list's state machine. The catalog is the
 * REAL pt-BR one through next-intl's own translator; the server actions are mocks; only `InfiniteScroll` is swapped for
 * a button (happy-dom has no scroll sentinel) and the connectivity hook is a switch.
 */

const { messages, net } = await vi.hoisted(async () => {
  const { loadMessages } = await import('@/i18n/messages');
  const { join } = await import('node:path');
  return {
    messages: loadMessages(join(process.cwd(), 'messages', 'pt-BR')),
    net: { offline: false },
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
vi.mock('next/offline', () => ({ useOffline: () => net.offline }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('./actions', () => ({ loadMoreManageAction: vi.fn(), refreshManageAction: vi.fn() }));
vi.mock('@rede-social/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@rede-social/ui')>();
  const { createElement } = await import('react');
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
  };
});

const { loadMoreManageAction, refreshManageAction } = await import('./actions');
const { ManageList } = await import('./ManageList');
const more = vi.mocked(loadMoreManageAction);
const refresh = vi.mocked(refreshManageAction);

let seq = 0;
function row(over: Partial<ManageRowView> = {}): ManageRowView {
  seq += 1;
  const id = `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`;
  const title = over.title ?? `Vídeo ${seq}`;
  return {
    id,
    videoId: 'abcDEF123_-',
    href: `/videos/gerenciar/${id}`,
    title,
    meta: 'Vídeo longo',
    pills: [],
    unavailable: false,
    name: title,
    ...over,
  };
}

const flagged = (over: Partial<ManageRowView> = {}) =>
  row({ unavailable: true, name: 'x, indisponível no YouTube', ...over });

const props = (over: Partial<Parameters<typeof ManageList>[0]> = {}) => ({
  initialItems: [] as ManageRowView[],
  initialCursor: null as string | null,
  ...over,
});

beforeEach(() => {
  seq = 0;
  more.mockReset();
  refresh.mockReset();
  net.offline = false;
});
afterEach(cleanup);

const titles = () =>
  screen.getAllByTestId('video-manage-title').map((node) => node.textContent ?? '');

describe('ManageList: rows and ordering', () => {
  it('renders the rows in the order given and the one brand import link to the import screen', () => {
    render(<ManageList {...props({ initialItems: [row({ title: 'B' }), row({ title: 'A' })] })} />);
    expect(titles()).toEqual(['B', 'A']);
    const cta = screen.getByRole('link', { name: 'Importar do YouTube' });
    expect(cta.getAttribute('href')).toBe('/videos/gerenciar/importar');
    expect(screen.getAllByRole('link', { name: 'Importar do YouTube' })).toHaveLength(1);
    expect(screen.getByRole('list', { name: 'Vídeos importados' })).toBeTruthy();
  });

  it('appends a loaded page without re-sorting and drops a repeated id', async () => {
    const a = row({ title: 'Z first' });
    const b = row({ title: 'A second' });
    const c = row({ title: 'M third' });
    more.mockResolvedValue({ ok: true, items: [b, c], nextCursor: null });
    render(<ManageList {...props({ initialItems: [a, b], initialCursor: 'c1' })} />);
    fireEvent.click(screen.getByTestId('load-more'));
    await waitFor(() => expect(titles()).toEqual(['Z first', 'A second', 'M third']));
    expect(more).toHaveBeenCalledWith('c1');
    expect(screen.queryByTestId('load-more')).toBeNull();
  });
});

describe('ManageList: the notice', () => {
  it('is absent while no loaded row is flagged', () => {
    render(<ManageList {...props({ initialItems: [row()] })} />);
    expect(document.querySelector('[data-videos-manage-notice]')).toBeNull();
  });

  it('counts the flagged rows loaded so far, singular and plural, role status, and can grow', async () => {
    more.mockResolvedValue({ ok: true, items: [flagged()], nextCursor: null });
    render(<ManageList {...props({ initialItems: [flagged(), row()], initialCursor: 'c1' })} />);
    const notice = () => document.querySelector('[data-videos-manage-notice]') as HTMLElement;
    expect(notice().getAttribute('role')).toBe('status');
    expect(notice().textContent).toBe(
      '1 vídeo está indisponível no YouTube. Os membros veem um aviso no lugar do player.',
    );
    fireEvent.click(screen.getByTestId('load-more'));
    await waitFor(() =>
      expect(notice().textContent).toContain('2 vídeos estão indisponíveis no YouTube.'),
    );
    expect(within(notice()).queryByRole('button')).toBeNull();
  });
});

describe('ManageList: empty, error and failed pages', () => {
  it('shows the empty card with ONE import button (the header button is not drawn twice)', () => {
    render(<ManageList {...props()} />);
    expect(screen.getByText('Nenhum vídeo importado')).toBeTruthy();
    expect(screen.getByText(/Cole o link de um vídeo do canal do YouTube/)).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Importar do YouTube' })).toHaveLength(1);
  });

  it('shows the error card with a retry that re-reads page 1', async () => {
    refresh.mockResolvedValue({ ok: true, items: [row({ title: 'Voltou' })], nextCursor: null });
    render(<ManageList {...props({ initialError: true })} />);
    expect(screen.getByText('Não foi possível carregar os vídeos. Tente novamente.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() => expect(titles()).toEqual(['Voltou']));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('keeps the loaded rows and draws the retry line under them when a page is refused', async () => {
    more.mockResolvedValue({ ok: false, code: 'generic' });
    render(<ManageList {...props({ initialItems: [row({ title: 'A' })], initialCursor: 'c1' })} />);
    fireEvent.click(screen.getByTestId('load-more'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Não foi possível carregar mais vídeos.');
    expect(titles()).toEqual(['A']);
    // the sentinel stands down until the retry
    expect(screen.queryByTestId('load-more')).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Tentar novamente' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('load-more')).toBeTruthy();
  });

  it('treats a rejected page like a refused one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    more.mockRejectedValue(new TypeError('offline'));
    render(<ManageList {...props({ initialItems: [row()], initialCursor: 'c1' })} />);
    fireEvent.click(screen.getByTestId('load-more'));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});

describe('ManageList: offline', () => {
  it('keeps the loaded rows and disables the import button with its reason', () => {
    net.offline = true;
    render(<ManageList {...props({ initialItems: [row({ title: 'A' })] })} />);
    expect(titles()).toEqual(['A']);
    expect(screen.queryByRole('link', { name: 'Importar do YouTube' })).toBeNull();
    expect(
      (screen.getByRole('button', { name: 'Importar do YouTube' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText('Conecte-se para importar vídeos.')).toBeTruthy();
  });
});

describe('ManageList: EDGE-VID-33 cases (12.12-12 task 3)', () => {
  it('a page boundary: the last page ends the list, a repeated click asks nothing more', async () => {
    const a = row({ title: 'A' });
    const b = row({ title: 'B' });
    more.mockResolvedValue({ ok: true, items: [b], nextCursor: null });
    render(<ManageList {...props({ initialItems: [a], initialCursor: 'c1' })} />);
    fireEvent.click(screen.getByTestId('load-more'));
    await waitFor(() => expect(titles()).toEqual(['A', 'B']));
    expect(screen.queryByTestId('load-more')).toBeNull();
    expect(more).toHaveBeenCalledTimes(1);
  });

  it('an empty list offline still draws the empty card and one disabled import button with its reason', () => {
    net.offline = true;
    render(<ManageList {...props()} />);
    expect(screen.getByText('Nenhum vídeo importado')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Importar do YouTube' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Importar do YouTube' })).toHaveLength(1);
  });

  it('keeps the notice count to the flagged rows alone, whatever else the list holds', () => {
    render(
      <ManageList
        {...props({ initialItems: [row(), flagged(), row({ pills: [] }), flagged()] })}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('2 vídeos estão indisponíveis');
  });
});
