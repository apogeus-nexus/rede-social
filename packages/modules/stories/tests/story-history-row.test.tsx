// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoryHistoryRow, type StoryHistoryRowProps } from '../ui/StoryHistoryRow';

/**
 * UI-D-40 — the "Seus stories" row, asserted as observable contract rather than as pixels.
 *
 * The four claims worth a test are the four a later edit could quietly break:
 *
 *  1. **The row exists FOR the counts and the highlighted state** (that is why D-84 rejected a
 *     grid), so the meta line and the highlight indicator are the two things that must always be
 *     reachable.
 *  2. **UI-D-77 / UI E12 zero-one-many: a story in NO highlight renders NO indicator at all** — not
 *     a zero ("Em 0 destaques"), not a hollow glyph. The count is the presence test.
 *  3. **UI partial/E08: a row may carry a pill, an indicator, BOTH or NEITHER, and the caption may
 *     be the absent-caption fallback** — and none of the four combinations may change the row's
 *     height, because the geometry is fixed by the thumbnail.
 *  4. **It ships NO words** (PWA-03): every visible string is a prop, sentinel ASCII here so a
 *     copy change cannot turn this file red.
 */

afterEach(cleanup);

const LADDER = [640, 1080] as const;

function props(overrides: Partial<StoryHistoryRowProps> = {}): StoryHistoryRowProps {
  return {
    thumbnailAssetId: '00000001-1111-4111-8111-111111111111',
    thumbnailVariantWidths: LADDER,
    thumbnailAlt: 'thumb-alt',
    caption: 'caption-text',
    meta: 'meta-line',
    actionLabel: 'open-row',
    onOpen: () => {},
    ...overrides,
  };
}

describe('StoryHistoryRow — UI-D-40/UI-D-77, the row that exists for its counts and its highlights', () => {
  it('1. the whole row is ONE control carrying the accessible name the host passed', async () => {
    const onOpen = vi.fn();
    render(<StoryHistoryRow {...props({ onOpen })} />);

    const row = screen.getByRole('button', { name: 'open-row' });
    row.click();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('2. the caption, the meta line and the thumbnail slot all render from props', () => {
    const { container } = render(<StoryHistoryRow {...props()} />);

    expect(screen.getByText('caption-text')).toBeInTheDocument();
    expect(screen.getByText('meta-line')).toBeInTheDocument();
    // The SLOT, not the `alt`: happy-dom reports every `<img>` as `complete` with a zero
    // `naturalWidth`, so `MediaImage` takes its degraded branch here and renders the neutral box
    // instead of an image. That branch IS the UI partial/E08 case — a cover that fails degrades
    // while the row stays fully operable — so asserting the slot's fixed geometry is the claim
    // that survives both outcomes. The real `srcSet` is exercised in the browser, in `e2e`.
    const thumb = container.querySelector('[data-story-history-thumb]');
    expect(thumb).not.toBeNull();
    expect(thumb?.className).toContain('h-16');
    expect(thumb?.className).toContain('w-12');
  });

  it('3. the meta line carries tabular numerals, so a column of dates and counts does not jitter', () => {
    render(<StoryHistoryRow {...props()} />);

    expect(screen.getByText('meta-line').className).toContain('tabular-nums');
  });

  it('4. with NO pill and NO highlight count, neither element exists at all (zero-one-many E08)', () => {
    render(<StoryHistoryRow {...props()} />);

    expect(screen.queryByTestId('story-history-highlighted')).not.toBeInTheDocument();
    expect(screen.queryByTestId('story-history-status')).not.toBeInTheDocument();
  });

  it('5. R1: a highlighted story renders the Bookmark glyph and the PLURAL-AWARE label the host composed', () => {
    render(<StoryHistoryRow {...props({ highlighted: { count: 1, label: 'in-1-highlight' } })} />);

    const indicator = screen.getByTestId('story-history-highlighted');
    expect(indicator).toHaveTextContent('in-1-highlight');
    // UI-D-77: `Bookmark` 16 in `text-text-secondary` — the pin glyph is retired with the pin model.
    const glyph = indicator.querySelector('svg');
    expect(glyph?.getAttribute('class') ?? '').toContain('lucide-bookmark');
    expect(glyph?.getAttribute('width')).toBe('16');
    expect(indicator.className).toContain('text-text-secondary');
  });

  it('6. R1: a count of ZERO renders no indicator — the count is the presence test, never a null check', () => {
    render(<StoryHistoryRow {...props({ highlighted: { count: 0, label: 'in-0-highlights' } })} />);

    expect(screen.queryByTestId('story-history-highlighted')).not.toBeInTheDocument();
  });

  it('6b. R1 / UI E12 overflow: the indicator sits in the shrink-0 trailing slot, beside the truncating body', () => {
    render(<StoryHistoryRow {...props({ highlighted: { count: 2, label: 'in-2-highlights' } })} />);

    const slot = screen.getByTestId('story-history-highlighted').parentElement;
    expect(slot?.className).toContain('shrink-0');
  });

  it('7. a pill and an indicator can BOTH render, and the row keeps its minimum height (partial E08)', () => {
    render(
      <StoryHistoryRow
        {...props({
          status: { tone: 'warning', label: 'status-label' },
          highlighted: { count: 1, label: 'in-1-highlight' },
        })}
      />,
    );

    expect(screen.getByTestId('story-history-status')).toHaveTextContent('status-label');
    expect(screen.getByTestId('story-history-highlighted')).toHaveTextContent('in-1-highlight');
    expect(screen.getByRole('button', { name: 'open-row' }).className).toContain('min-h-14');
  });

  it('8. the absent-caption fallback is rendered MUTED, so it never reads as a real caption', () => {
    render(<StoryHistoryRow {...props({ caption: 'fallback', captionMuted: true })} />);

    const caption = screen.getByText('fallback');
    expect(caption.className).toContain('text-text-tertiary');
    // …and the same node truncates: a 90-character caption may not wrap the row to a second line.
    expect(caption.className).toContain('truncate');
  });

  it('9. an optional note renders as its own line (the processing note, Pitfall 5)', () => {
    render(<StoryHistoryRow {...props({ note: 'note-line' })} />);

    expect(screen.getByText('note-line')).toBeInTheDocument();
  });

  it('10. a thumbnail-less row still renders the row, the caption and the meta (media E08)', () => {
    render(<StoryHistoryRow {...props({ thumbnailAssetId: null })} />);

    expect(screen.getByRole('button', { name: 'open-row' })).toBeInTheDocument();
    expect(screen.getByText('caption-text')).toBeInTheDocument();
    expect(screen.getByText('meta-line')).toBeInTheDocument();
  });

  it('11. it ships NO words of its own: every visible string came in as a prop (PWA-03)', () => {
    const { container } = render(
      <StoryHistoryRow
        {...props({
          status: { tone: 'danger', label: 'status-label' },
          highlighted: { count: 3, label: 'in-3-highlights' },
          note: 'note-line',
        })}
      />,
    );

    const text = container.textContent ?? '';
    for (const passed of [
      'caption-text',
      'meta-line',
      'status-label',
      'in-3-highlights',
      'note-line',
    ]) {
      expect(text).toContain(passed);
    }
    // Nothing else: the concatenation of the props IS the row's whole text.
    const remainder = ['caption-text', 'meta-line', 'note-line', 'status-label', 'in-3-highlights']
      .reduce((acc, passed) => acc.replace(passed, ''), text)
      .trim();
    expect(remainder).toBe('');
  });
});

/**
 * Phase 12.10 plan 12 (REDIR-25, REDIR-31, D-978, UI-D-972): the fourth thing a row may carry is a marker that the story
 * has a button. It is a word the HOST gives (the row still ships none), it lives in the meta line AFTER the truncating
 * meta text so a long meta never hides it, and a row without it is exactly the row it was.
 */
describe('StoryHistoryRow - the "has a button" marker (12.10-12, UI-D-972)', () => {
  it('M1. given the marker word, the meta line shows it after the meta text with a separator and the Link glyph', () => {
    render(<StoryHistoryRow {...props({ redirectMarker: 'marker-word' })} />);

    const marker = screen.getByTestId('story-history-redirect');
    expect(marker).toHaveTextContent('marker-word');
    expect(marker.className).toContain('text-text-tertiary');
    expect(marker.className).toContain('text-xs');
    expect(marker.className).toContain('shrink-0');
    expect(marker.className).toContain('whitespace-nowrap');

    const glyph = marker.querySelector('svg');
    expect(glyph?.getAttribute('class') ?? '').toContain('lucide-link');
    expect(glyph?.getAttribute('width')).toBe('14');
    expect(glyph?.getAttribute('aria-hidden')).toBe('true');

    // The word is NOT inside the truncating meta text, so cutting the meta never cuts the marker.
    const meta = screen.getByText('meta-line');
    expect(meta.className).toContain('truncate');
    expect(meta.contains(marker)).toBe(false);
    // Same line, in order: meta text, separator, marker.
    const line = meta.parentElement as HTMLElement;
    expect(line.contains(marker)).toBe(true);
    const parts = Array.from(line.children);
    expect(parts.indexOf(meta)).toBeLessThan(parts.indexOf(marker));
    const separator = parts[parts.indexOf(meta) + 1] as HTMLElement;
    expect(separator).not.toBe(marker);
    expect(separator.getAttribute('aria-hidden')).toBe('true');
  });

  it('M2. without the prop (or with it undefined) the markup is identical and has no marker node', () => {
    const plain = render(<StoryHistoryRow {...props()} />);
    const plainHtml = plain.container.innerHTML;
    cleanup();
    const explicit = render(<StoryHistoryRow {...props({ redirectMarker: undefined })} />);

    expect(explicit.container.innerHTML).toBe(plainHtml);
    expect(screen.queryByTestId('story-history-redirect')).not.toBeInTheDocument();
    // The meta line is the single truncating span, a direct child of the body, as before.
    const meta = screen.getByText('meta-line');
    expect(meta.parentElement?.className).toContain('flex-col');
    expect(meta.className).toContain('truncate');
  });

  it('M3. an empty marker word draws nothing (the word is the presence test)', () => {
    render(<StoryHistoryRow {...props({ redirectMarker: '' })} />);

    expect(screen.queryByTestId('story-history-redirect')).not.toBeInTheDocument();
  });

  it('M4. the marker sits with a highlight indicator and a pill without changing the row height floor', () => {
    render(
      <StoryHistoryRow
        {...props({
          redirectMarker: 'marker-word',
          status: { tone: 'warning', label: 'status-label' },
          highlighted: { count: 1, label: 'in-1-highlight' },
        })}
      />,
    );

    expect(screen.getByTestId('story-history-redirect')).toHaveTextContent('marker-word');
    expect(screen.getByTestId('story-history-highlighted')).toHaveTextContent('in-1-highlight');
    expect(screen.getByRole('button', { name: 'open-row' }).className).toContain('min-h-14');
  });
});
