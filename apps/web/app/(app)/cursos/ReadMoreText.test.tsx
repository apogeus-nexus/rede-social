// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ReadMoreText } from './ReadMoreText';

/**
 * 12.12-10 Task 2 (UI-D-1018): the shared long-text block gains ONE optional prop, `clampLines` (`3 | 4`, default 3).
 * Every older caller renders exactly as before: the default clamps at three lines; the video page passes four. The
 * toggle renders only when the clamp hides something (measured after mount).
 */

function measure(scrollHeight: number, clientHeight: number) {
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get: () => scrollHeight,
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => clientHeight,
  });
}

afterEach(() => {
  cleanup();
  measure(0, 0);
});

const base = { text: 'Um texto longo', moreLabel: 'Ver mais', lessLabel: 'Ver menos', id: 'desc' };

describe('ReadMoreText clamp', () => {
  it('without the prop it clamps at three lines exactly as before', () => {
    render(<ReadMoreText {...base} />);
    const paragraph = document.getElementById('desc') as HTMLElement;
    expect(paragraph.className).toContain('line-clamp-3');
    expect(paragraph.className).not.toContain('line-clamp-4');
  });

  it('clampLines={3} is the same as the default', () => {
    render(<ReadMoreText {...base} clampLines={3} />);
    expect((document.getElementById('desc') as HTMLElement).className).toContain('line-clamp-3');
  });

  it('clampLines={4} clamps at four lines and never at three', () => {
    render(<ReadMoreText {...base} clampLines={4} />);
    const paragraph = document.getElementById('desc') as HTMLElement;
    expect(paragraph.className).toContain('line-clamp-4');
    expect(paragraph.className).not.toContain('line-clamp-3');
  });
});

describe('ReadMoreText toggle', () => {
  it('renders no toggle when the clamp hides nothing', () => {
    measure(60, 60);
    render(<ReadMoreText {...base} clampLines={4} />);
    expect(screen.queryByTestId('read-more-toggle')).toBeNull();
  });

  it('renders the toggle when the text overflows; it expands and collapses with the given labels', () => {
    measure(120, 80);
    render(<ReadMoreText {...base} clampLines={4} />);
    const toggle = screen.getByTestId('read-more-toggle');
    const paragraph = document.getElementById('desc') as HTMLElement;
    expect(toggle.textContent).toBe('Ver mais');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe('desc');

    fireEvent.click(toggle);
    expect(toggle.textContent).toBe('Ver menos');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(paragraph.className).not.toContain('line-clamp-4');

    fireEvent.click(toggle);
    expect(toggle.textContent).toBe('Ver mais');
    expect(paragraph.className).toContain('line-clamp-4');
  });

  it('renders the text as plain text (T-12.12-56)', () => {
    render(<ReadMoreText {...base} text={'<b>x</b> "oi" 🎉'} />);
    expect((document.getElementById('desc') as HTMLElement).textContent).toBe('<b>x</b> "oi" 🎉');
    expect(document.querySelector('b')).toBeNull();
  });
});
