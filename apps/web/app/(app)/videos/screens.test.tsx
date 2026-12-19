// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-10 Task 2 (VID-32; UI-D-1017, UI-D-1020; E3, E4; T-12.12-61): the four boundary files of the two segments.
 * `loading.tsx` of the list draws six skeleton cards of the real geometry, the one's draws the 16:9 box and the bars;
 * both `error.tsx` draw the header and the shipped card with the boundary's `retry` and log only the digest.
 */

const { messages } = await vi.hoisted(async () => {
  const { loadMessages } = await import('@/i18n/messages');
  const { join } = await import('node:path');
  return { messages: loadMessages(join(process.cwd(), 'messages', 'pt-BR')) };
});

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: (namespace: string) =>
      actual.createTranslator({ locale: 'pt-BR', messages, namespace }),
  };
});
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

const { default: ListLoading } = await import('./loading');
const { default: ListError } = await import('./error');
const { default: OneLoading } = await import('./[videoId]/loading');
const { default: OneError } = await import('./[videoId]/error');

let errorLog: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  errorLog.mockRestore();
});

describe('/videos loading', () => {
  it('draws the header "Vídeos" and six skeleton cards of the real geometry', async () => {
    const { container } = render(await ListLoading());
    expect(screen.getByRole('heading', { level: 1, name: 'Vídeos' })).toBeTruthy();
    const cards = container.querySelectorAll('[data-video-card-skeleton]');
    expect(cards).toHaveLength(6);
    const first = cards[0] as HTMLElement;
    expect(first.querySelector('.aspect-video')).not.toBeNull();
    // The 16:9 box plus two bars (title and description).
    expect(first.querySelectorAll('[data-skeleton-bar]')).toHaveLength(2);
    const grid = cards[0]?.parentElement as HTMLElement;
    expect(grid.className).toContain('md:grid-cols-2');
    expect(grid.className).toContain('xl:grid-cols-3');
    expect(grid.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('/videos error boundary', () => {
  it('draws the header, the card sentence and a retry wired to the boundary; logs only the digest', () => {
    const retry = vi.fn();
    render(
      <ListError error={Object.assign(new Error('secreto'), { digest: 'dg1' })} retry={retry} />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Vídeos' })).toBeTruthy();
    expect(screen.getByText('Não foi possível carregar os vídeos. Tente novamente.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledWith('videos.list_segment_error', { digest: 'dg1' });
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('secreto');
  });
});

describe('/videos/{id} loading', () => {
  it('draws the back-only header, the 16:9 box, a title bar and two text bars', async () => {
    const { container } = render(await OneLoading());
    expect(container.querySelector('h1')).toBeNull();
    expect(container.querySelector('a[href="/videos"]')).not.toBeNull();
    const body = container.querySelector('[data-video-page-skeleton]') as HTMLElement;
    expect(body.querySelector('.aspect-video')).not.toBeNull();
    expect(body.querySelectorAll('[data-skeleton-bar]')).toHaveLength(3);
    expect(body.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('Carregando o vídeo').className).toContain('sr-only');
  });
});

describe('/videos/{id} error boundary', () => {
  it('draws the back link to /videos, the card sentence and a retry; logs only the digest', () => {
    const retry = vi.fn();
    const { container } = render(
      <OneError error={Object.assign(new Error('secreto'), { digest: 'dg2' })} retry={retry} />,
    );
    expect(container.querySelector('a[href="/videos"]')).not.toBeNull();
    expect(screen.getByText('Não foi possível carregar o vídeo. Tente novamente.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledWith('videos.page_segment_error', { digest: 'dg2' });
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain('secreto');
  });
});
