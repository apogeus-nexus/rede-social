// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-09 task 2 (VID-29, UI-D-1022, UI-D-1023, UI-D-1020; E5): the one unavailable component in its three
 * sizes. The words come from a REAL translator over the real pt-BR catalog.
 */
vi.mock('next-intl', async (importActual) => {
  const actual = await importActual<typeof import('next-intl')>();
  const { loadMessages } = await import('@/i18n/messages');
  const t = actual.createTranslator({
    locale: 'pt-BR',
    messages: loadMessages(),
    namespace: 'videos.player',
  }) as unknown as (key: string, values?: Record<string, unknown>) => string;
  return { ...actual, useTranslations: () => t };
});

import { VideoUnavailable } from './VideoUnavailable';

afterEach(cleanup);

const SENTENCE = 'Vídeo indisponível no YouTube';
const SUBLINE = 'Ele foi removido, ficou privado ou não pode ser exibido aqui.';

describe('VideoUnavailable', () => {
  it('slot with no props: the sentence, the sub-line and a hidden glyph, no role and no button', () => {
    const { container } = render(<VideoUnavailable />);
    expect(screen.getByText(SENTENCE)).toBeTruthy();
    expect(screen.getByText(SUBLINE)).toBeTruthy();
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('[role]')).toBeNull();
    expect(container.querySelector('button')).toBeNull();
    const slot = container.firstChild as HTMLElement;
    for (const klass of ['bg-bg-tertiary', 'rounded-xl', 'aspect-video']) {
      expect(slot.className).toContain(klass);
    }
  });

  it('announce adds role=status', () => {
    const { container } = render(<VideoUnavailable announce />);
    expect(container.querySelector('[role="status"]')).not.toBeNull();
  });

  it('onRetry adds a 44px ghost "Tentar de novo" button that calls it', () => {
    const onRetry = vi.fn();
    render(<VideoUnavailable onRetry={onRetry} />);
    const button = screen.getByRole('button', { name: 'Tentar de novo' });
    expect(button.className).toContain('h-11');
    fireEvent.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('reason offline reads "Sem conexão" with its retry and never the unavailable sentence', () => {
    const onRetry = vi.fn();
    render(<VideoUnavailable reason="offline" onRetry={onRetry} />);
    expect(screen.getByText('Sem conexão')).toBeTruthy();
    expect(screen.queryByText(SENTENCE)).toBeNull();
    expect(screen.queryByText(SUBLINE)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('pill is the short label on a dark chip with a 14px glyph and no button', () => {
    const { container } = render(<VideoUnavailable size="pill" onRetry={() => {}} />);
    const pill = screen.getByText('Indisponível no YouTube');
    expect(pill.closest('span')?.className).toContain('bg-black/70');
    expect(container.querySelector('svg')?.getAttribute('width')).toBe('14');
    expect(container.querySelector('button')).toBeNull();
    expect(screen.queryByText(SENTENCE)).toBeNull();
  });

  it('block: a pass-through outer layer and a pointer-taking inner card, so a viewer can swipe past', () => {
    const { container } = render(<VideoUnavailable size="block" />);
    const outer = container.firstChild as HTMLElement;
    expect(outer.className).toContain('pointer-events-none');
    expect(outer.querySelector('.pointer-events-auto')).not.toBeNull();
    expect(screen.getByText(SENTENCE)).toBeTruthy();
    expect(outer.className).toContain('bg-black');
  });

  it('the slot has no truncating class on its text (E10, wraps at 288px)', () => {
    const { container } = render(<VideoUnavailable onRetry={() => {}} announce />);
    const html = container.innerHTML;
    for (const klass of ['truncate', 'line-clamp', 'text-ellipsis']) {
      expect(html).not.toContain(klass);
    }
    for (const node of container.querySelectorAll('p, span')) {
      expect(node.className).not.toContain('overflow-hidden');
    }
  });

  it('empty: it needs no props and takes no message from outside', () => {
    const { container } = render(<VideoUnavailable />);
    expect(container.textContent).toContain(SENTENCE);
    expect(container.textContent).toContain(SUBLINE);
  });
});
