// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RedirectRow } from '../ui';

/**
 * 12.10-06 Task 2: the post's redirect row on its own (REDIR-19, REDIR-31; UI-D-961, UI-D-968, T-12.10-23,
 * T-12.10-24). Sentinel ASCII strings throughout, so a copy change cannot turn this file red.
 */

afterEach(cleanup);

const NEW_TAB = ' new-tab-sentinel';
const TRUNCATION = /(^|\s)(truncate|line-clamp-\d|text-ellipsis|overflow-hidden)(\s|$)/;

function live(over: Partial<Parameters<typeof RedirectRow>[0]> = {}) {
  return render(
    <RedirectRow
      label="Saiba mais"
      href="/loja"
      external={false}
      newTabLabel={NEW_TAB}
      {...over}
    />,
  );
}

describe('RedirectRow class contract (UIC-E1 overflow and long-text backstop)', () => {
  it('1. carries the row look, the inset focus ring and the reduced-motion switch; label wraps, never clamps', () => {
    live({ label: 'x'.repeat(24) });
    const row = screen.getByTestId('post-redirect-row');
    for (const cls of [
      'min-h-11',
      'py-2',
      'border-y',
      'px-4',
      'gap-3',
      'w-full',
      'focus-visible:ring-2',
      'focus-visible:ring-inset',
      'focus-visible:ring-brand',
      'motion-reduce:transition-none',
      'hover:bg-card-hover',
      'active:opacity-90',
    ]) {
      expect(row.classList.contains(cls), cls).toBe(true);
    }
    expect(row.className).not.toMatch(TRUNCATION);
    const label = row.querySelector('span') as HTMLElement;
    expect(label.classList.contains('min-w-0')).toBe(true);
    expect(label.classList.contains('break-words')).toBe(true);
    expect(label.className).not.toMatch(TRUNCATION);
    const chevron = row.querySelector('svg') as SVGElement;
    expect(chevron.getAttribute('aria-hidden')).toBe('true');
    expect(chevron.getAttribute('class')).toContain('shrink-0');
  });
});

describe('RedirectRow anchor kinds (REDIR-19, T-12.10-24)', () => {
  it('2. a page row is a same-tab anchor with no target and no rel; an external row opens a new tab safely', () => {
    const { unmount } = live();
    const page = screen.getByRole('link', { name: 'Saiba mais' });
    expect(page.hasAttribute('target')).toBe(false);
    expect(page.hasAttribute('rel')).toBe(false);
    const pageGlyph = page.querySelector('svg')?.outerHTML;
    unmount();

    live({ href: 'https://example.com/a', external: true });
    const ext = screen.getByRole('link', { name: /^Saiba mais/ });
    expect(ext.getAttribute('target')).toBe('_blank');
    const rel = ext.getAttribute('rel') ?? '';
    expect(rel).toContain('noopener');
    expect(rel).toContain('noreferrer');
    const suffix = ext.querySelector('.sr-only');
    expect(suffix?.textContent).toBe(NEW_TAB);
    expect(ext.textContent?.startsWith('Saiba mais')).toBe(true);
    expect(ext.querySelector('svg')?.outerHTML).toBe(pageGlyph);
  });
});

describe('RedirectRow href guard (T-12.10-23)', () => {
  it.each([
    ['http address', 'http://x.test', true],
    ['script scheme', 'javascript:alert(1)', true],
    ['empty external', '', true],
    ['bare https://', 'https://', true],
    ['empty page', '', false],
    ['protocol-relative page', '//other.example', false],
    ['backslash page', '/\\other.example', false],
    ['relative page', 'loja', false],
  ])('3. renders nothing for %s', (_name, href, external) => {
    const { container } = live({ href, external });
    expect(container.innerHTML).toBe('');
  });

  it('3. a valid path and a valid https address render', () => {
    const { unmount } = live({ href: '/loja', external: false });
    expect(screen.getByRole('link').getAttribute('href')).toBe('/loja');
    unmount();
    live({ href: 'https://example.com', external: true });
    expect(screen.getByRole('link').getAttribute('href')).toBe('https://example.com');
  });
});

describe('RedirectRow label as text (D-969)', () => {
  it('4. markup and addresses in the label stay text; an emoji label is intact and unclamped', () => {
    const { unmount } = live({ label: '<b>x</b> https://a.test' });
    const a = screen.getByRole('link');
    expect(a.textContent).toContain('<b>x</b> https://a.test');
    expect(a.querySelector('b')).toBeNull();
    expect(a.querySelectorAll('a')).toHaveLength(0);
    unmount();

    const emoji = '😀'.repeat(24);
    live({ label: emoji });
    const link = screen.getByRole('link');
    expect(link.textContent).toBe(emoji);
    expect(link.textContent).not.toContain('…');
  });
});

describe('RedirectRow preview mode (UI-D-968)', () => {
  it('5. is an inert, aria-hidden div with the same look, no anchor, no suffix, no guard', () => {
    const { unmount } = live({ href: '', external: true, mode: 'preview' });
    const preview = screen.getByTestId('post-redirect-row');
    expect(preview.tagName).toBe('DIV');
    expect(preview.getAttribute('aria-hidden')).toBe('true');
    expect(preview.querySelector('a')).toBeNull();
    expect(preview.hasAttribute('tabindex')).toBe(false);
    expect(preview.querySelector('.sr-only')).toBeNull();
    for (const cls of ['min-h-11', 'py-2', 'border-y', 'px-4', 'gap-3', 'w-full']) {
      expect(preview.classList.contains(cls), cls).toBe(true);
    }
    const previewLook = preview.className;
    unmount();

    live();
    const liveRow = screen.getByTestId('post-redirect-row');
    for (const cls of previewLook.split(' ')) {
      expect(liveRow.classList.contains(cls), cls).toBe(true);
    }
  });
});
