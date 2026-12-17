// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.11-01 Task 2 (AJU-07, UI-D-986): the staff side of `/suporte` draws NO visible title, neither the
 * phone's header nor the desktop pane's sticky one. It keeps exactly ONE screen-reader-only h1
 * "Mensagens" at the top of the list pane, and the list takes the freed height 8px under the top bar.
 */

const { messages } = await vi.hoisted(async () => {
  const { loadMessages } = await import('@/i18n/messages');
  const { join } = await import('node:path');
  return { messages: loadMessages(join(process.cwd(), 'messages', 'pt-BR')) };
});
const route = vi.hoisted(() => ({ segment: null as string | null }));

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: (namespace: string) =>
      actual.createTranslator({ locale: 'pt-BR', messages, namespace }),
  };
});
vi.mock('next/navigation', () => ({
  useSelectedLayoutSegment: () => route.segment,
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

const { SupportSplit } = await import('./SupportSplit');

const split = () =>
  render(
    <SupportSplit list={<p data-list>lista</p>}>
      <p data-thread>conversa</p>
    </SupportSplit>,
  );
const listPane = (container: HTMLElement) =>
  container.querySelector('[data-support-list]') as HTMLElement;

beforeEach(() => {
  route.segment = null;
});

afterEach(cleanup);

describe('SupportSplit without a visible title (UI-D-986)', () => {
  it.each([
    ['the list (/suporte)', null],
    ['an open conversation (/suporte/{id})', '0c000000-0000-4000-8000-0000000000c1'],
  ])('%s: one h1, screen-reader only, "Mensagens", first in the list pane', (_where, segment) => {
    route.segment = segment;
    const { container } = split();
    const headings = container.querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    expect(headings[0]?.textContent).toBe('Mensagens');
    expect(headings[0]?.getAttribute('class')).toBe('sr-only');
    expect(listPane(container).firstElementChild).toBe(headings[0]);
  });

  it('draws no header and no back control: the list is all the pane holds under the heading', () => {
    const { container } = split();
    expect(container.querySelector('header')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(listPane(container).children).toHaveLength(2);
    expect(listPane(container).querySelector('[data-list]')).not.toBeNull();
    // The tabs sit 8px under the top bar.
    expect(listPane(container).classList.contains('pt-2')).toBe(true);
  });
});
