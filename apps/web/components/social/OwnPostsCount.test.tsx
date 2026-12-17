// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.6 (D-910, UI-D-907, UIC-08, UIC-13): the admin's lone "Publicações" cell against the REAL pt-BR
 * catalog. One cell for an answered count; NOTHING for a locked, absent or failed read (the shipped
 * counts error sentence speaks of followers, which the admin has none of); a one-cell skeleton that
 * never prints a 0.
 */

const { getAuthorCount } = vi.hoisted(() => ({ getAuthorCount: vi.fn() }));

vi.mock('@/lib/feed', () => ({ getAuthorCount }));

vi.mock('next-intl/server', async () => {
  const actual = await vi.importActual<typeof import('next-intl')>('next-intl');
  const { join } = await import('node:path');
  const { loadMessages } = await import('@/i18n/messages');
  const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
  return {
    getTranslations: async (namespace?: string) =>
      actual.createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

const { OwnPostsCount, OwnPostsCountData, OwnPostsCountSkeleton } = await import('./OwnPostsCount');

const ID = '11111111-1111-4111-8111-111111111111';

async function renderData() {
  const element = (await OwnPostsCountData({ membershipId: ID })) as ReactElement | null;
  return render(<div>{element}</div>);
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('OwnPostsCount', () => {
  it('O1: an answered count with no totals is ONE centred cell in the card (an older API)', async () => {
    getAuthorCount.mockResolvedValue({ status: 'ok', count: 12 });
    const { container } = await renderData();
    expect(getAuthorCount).toHaveBeenCalledWith(ID);
    const card = container.firstElementChild?.firstElementChild as HTMLElement;
    expect(card.getAttribute('data-slot')).toBe('profile-totals');
    expect(card.className).toContain('py-4');
    const row = card.firstElementChild as HTMLElement;
    expect(row.className).toContain('grid-cols-1');
    expect(row.children).toHaveLength(1);
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getByText('Publicações')).toBeTruthy();
    expect(container.querySelector('a, button')).toBeNull();
  });

  it.each([
    [0, '0', 'Publicações'],
    [1, '1', 'Publicação'],
  ])('O2 (EP-056): %i reads "%s" with "%s"', async (count, value, label) => {
    getAuthorCount.mockResolvedValue({ status: 'ok', count });
    await renderData();
    expect(screen.getByText(value)).toBeTruthy();
    expect(screen.getByText(label)).toBeTruthy();
  });

  it('O3: 10 000 and up use the compact form', async () => {
    getAuthorCount.mockResolvedValue({ status: 'ok', count: 12_345 });
    await renderData();
    expect(screen.getByText(/^12\s?mil$/)).toBeTruthy();
  });

  it('O1b (tracer, 12.11): publications, likes and comments, singular and plural, a real zero shown', async () => {
    getAuthorCount.mockResolvedValue({ status: 'ok', count: 2, likes: 1, comments: 0 });
    const { container } = await renderData();
    const row = container.querySelector('[data-slot="profile-totals"]')?.firstElementChild;
    expect(Array.from(row?.children ?? []).map((cell) => cell.textContent)).toEqual([
      '2Publicações',
      '1Curtida',
      '0Comentários',
    ]);
    expect(container.querySelector('a, button')).toBeNull();
  });

  it.each(['locked', 'absent', 'error'])(
    'O4 (UIC-13): a %s read renders nothing at all',
    async (status) => {
      getAuthorCount.mockResolvedValue({ status });
      const { container } = await renderData();
      expect(container.textContent).toBe('');
      expect(container.firstElementChild?.children).toHaveLength(0);
    },
  );

  it('O5 (UIC-08): the skeleton is a busy card of three cells and never prints a 0', () => {
    const { container } = render(<OwnPostsCountSkeleton />);
    const row = container.firstElementChild as HTMLElement;
    expect(row.getAttribute('aria-busy')).toBe('true');
    expect(row.className).toContain('grid-cols-3');
    expect(row.className).toContain('rounded-2xl');
    expect(row.children).toHaveLength(3);
    expect(container.textContent).toBe('');
  });

  it('O6: the wrapper streams the awaited half behind its own Suspense with the card fallback', () => {
    const element = OwnPostsCount({ membershipId: ID }) as ReactElement<{
      fallback: ReactElement;
    }>;
    expect(element.props.fallback.type).toBe(OwnPostsCountSkeleton);
  });
});
