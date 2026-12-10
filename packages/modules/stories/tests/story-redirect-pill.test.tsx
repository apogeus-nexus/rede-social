// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoryRedirectPill } from '../ui/StoryRedirectPill';
import {
  type StoryMediaControls,
  StoryViewer,
  type StoryViewerGroup,
  type StoryViewerItem,
  type StoryViewerLabels,
} from '../ui/StoryViewer';

/**
 * 12.10-10 (REDIR-26, REDIR-36, D-975, D-976, D-982): the story's redirect pill and the viewer's one more
 * pause source. The pill is a SIBLING of the gesture stage, so a touch on it is never a tap zone or a hold; a tap
 * on it pauses the story and the browser opens the new tab; the pause is released when the document is visible
 * again, when the window regains focus, on any skip and when the viewer unmounts.
 *
 * Every string is sentinel ASCII: the module ships no words (PWA-03).
 */

const LABELS: StoryViewerLabels = {
  dialog: 'dialog-label',
  close: 'close-label',
  mute: 'mute-label',
  unmute: 'unmute-label',
  previous: 'previous-label',
  next: 'next-label',
  play: 'play-label',
  mediaError: 'media-error-label',
  retry: 'retry-label',
  loadingGroup: 'loading-group-label',
  groupError: 'group-error-label',
  position: (group, current, total) => `position-${group}-${current}-of-${total}`,
  redirectNewTab: ' (new-tab-sentinel)',
};

const REDIRECT = { label: 'go-label', href: 'https://example.com/offer' };

const controls = new Map<string, StoryMediaControls>();

/** A clock that never moves, so no story ever auto-advances under a case. */
const frozenClock = {
  now: () => 0,
  requestFrame: () => 1,
  cancelFrame: () => {},
};

function item(n: number, overrides: Partial<StoryViewerItem> = {}): StoryViewerItem {
  const id = `story-${n}`;
  return {
    id,
    mediaKind: 'image',
    caption: `caption-${n}`,
    authorName: 'author-name',
    timeLabel: `time-${n}`,
    avatar: null,
    media: (c) => {
      controls.set(id, c);
      return <div data-testid={`media-${n}`} />;
    },
    actions: (
      <button type="button" data-testid={`actions-${n}`}>
        {`like-${n}`}
      </button>
    ),
    ...overrides,
  };
}

function group(
  items: readonly StoryViewerItem[] | null,
  extra: Partial<StoryViewerGroup> = {},
): StoryViewerGroup {
  return { key: 'A', items, header: { name: 'group-A', avatar: null }, ...extra };
}

function viewer(items: readonly StoryViewerItem[] | null, extra: Partial<StoryViewerGroup> = {}) {
  return render(
    <StoryViewer
      groups={[group(items, extra)]}
      labels={LABELS}
      onClose={vi.fn()}
      {...frozenClock}
    />,
  );
}

/** Two stories, the first with a button: the usual subject. */
const withButton = (overrides: Partial<StoryViewerItem> = {}) => [
  item(0, { redirect: REDIRECT, ...overrides }),
  item(1),
];

const dialog = () => screen.getByRole('dialog');
const stage = () => screen.getByTestId('story-stage');
const pill = () => screen.getByTestId('story-redirect-pill');
const paused = () => dialog().getAttribute('data-paused') === 'true';
const index = () => Number(dialog().getAttribute('data-story-index'));

/** The full browser sequence on a control: press, release, click. Returns whether the click went unprevented. */
function tapOn(node: HTMLElement): boolean {
  fireEvent.pointerDown(node, { clientX: 100, clientY: 300, pointerId: 1 });
  fireEvent.pointerUp(node, { clientX: 100, clientY: 300, pointerId: 1 });
  return fireEvent.click(node, { clientX: 100, clientY: 300 });
}

/**
 * The anchor's own default would be a navigation to a real address, which a unit test must never start. A
 * document-level listener runs AFTER the viewer's handlers (React listens on the root below it), so it sees
 * whether they prevented the default, and then cancels the navigation itself.
 */
let defaultsSeen: boolean[] = [];
function guardNavigation() {
  defaultsSeen = [];
  const listener = (event: Event) => {
    defaultsSeen.push(event.defaultPrevented);
    event.preventDefault();
  };
  document.addEventListener('click', listener);
  return () => document.removeEventListener('click', listener);
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

let release: () => void = () => {};
afterEach(() => {
  cleanup();
  release();
  release = () => {};
  controls.clear();
  vi.restoreAllMocks();
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
});

describe('the story pill: a tap pauses and opens, it never moves the story (REDIR-26, D-976)', () => {
  it('1. a tap leaves the index and the position label alone, pauses, and does not prevent the anchor', () => {
    release = guardNavigation();
    viewer(withButton());
    const positionBefore = screen.getByTestId('story-position').textContent;
    expect(paused()).toBe(false);

    tapOn(pill());

    expect(index()).toBe(0);
    expect(screen.getByTestId('story-position').textContent).toBe(positionBefore);
    expect(paused()).toBe(true);
    // The viewer's handlers left the click alone: the browser still opens the new tab.
    expect(defaultsSeen).toEqual([false]);
    // The pill stays rendered and tappable: a second tap pauses (again) and opens a second tab.
    tapOn(pill());
    expect(paused()).toBe(true);
    expect(defaultsSeen).toEqual([false, false]);
  });
});

describe('the story pill: the pause is released on return (A-UI-7, T-12.10-33)', () => {
  it('2a. the document becoming visible again after a tab switch releases it', () => {
    release = guardNavigation();
    viewer(withButton());
    tapOn(pill());
    expect(paused()).toBe(true);
    setVisibility('hidden');
    expect(paused()).toBe(true);

    setVisibility('visible');

    expect(paused()).toBe(false);
    expect(index()).toBe(0);
  });

  it('2b. the window regaining focus releases it (the popup-blocked and native-shell cases)', () => {
    release = guardNavigation();
    viewer(withButton());
    tapOn(pill());
    expect(paused()).toBe(true);

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    expect(paused()).toBe(false);
    // A second tap pauses again after the release.
    tapOn(pill());
    expect(paused()).toBe(true);
  });

  it('2c. a skip by arrow key and a skip by tapping the stage each end it', () => {
    release = guardNavigation();
    viewer([...withButton(), item(2)]);
    tapOn(pill());
    expect(paused()).toBe(true);

    fireEvent.keyDown(dialog(), { key: 'ArrowRight' });
    expect(index()).toBe(1);
    expect(paused()).toBe(false);

    // The story the member lands on has no button; go back to the first and pause again, then tap the stage.
    fireEvent.keyDown(dialog(), { key: 'ArrowLeft' });
    expect(index()).toBe(0);
    tapOn(pill());
    expect(paused()).toBe(true);
    // Right of the left third, wherever the viewport puts it: the stage's tap means "next".
    const rightZone = Math.round(window.innerWidth * 0.8);
    fireEvent.pointerDown(stage(), { clientX: rightZone, clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(stage(), { clientX: rightZone, clientY: 300, pointerId: 1 });
    expect(index()).toBe(1);
    expect(paused()).toBe(false);
  });

  it('2d. the combined pause is the OR of its sources and clears only when all are false', () => {
    release = guardNavigation();
    viewer(withButton());
    tapOn(pill());
    expect(paused()).toBe(true);
    // The caption toggle is another source: it expands the caption, which pauses.
    fireEvent.click(screen.getByTestId('story-caption'));
    expect(paused()).toBe(true);

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    // The link source is released, the caption still holds the pause.
    expect(paused()).toBe(true);

    fireEvent.click(screen.getByTestId('story-caption'));
    expect(paused()).toBe(false);
  });

  it('2e. closing the viewer leaves no listener behind', () => {
    release = guardNavigation();
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = viewer(withButton());
    const focusAdds = add.mock.calls.filter(([type]) => type === 'focus').length;
    expect(focusAdds).toBeGreaterThan(0);

    unmount();

    const focusRemoves = remove.mock.calls.filter(([type]) => type === 'focus').length;
    expect(focusRemoves).toBe(focusAdds);
  });
});

describe('the story pill and the stage (UI-D-964, T-12.10-32)', () => {
  it('3. the pill is not inside the stage, and a press on it is never a hold or a tap zone', () => {
    viewer(withButton());
    expect(stage().contains(pill())).toBe(false);

    fireEvent.pointerDown(pill(), { clientX: 300, clientY: 300, pointerId: 1 });
    // A press that reached the stage would be a hold: the viewer would be paused while it lasts.
    expect(paused()).toBe(false);
    fireEvent.pointerUp(pill(), { clientX: 300, clientY: 300, pointerId: 1 });
    expect(index()).toBe(0);
    expect(paused()).toBe(false);
  });
});

describe('the story pill: keyboard and screen reader (UI-D-973)', () => {
  it('4. Space and Enter belong to the focused pill, the arrows still move the story, the focus order holds', () => {
    viewer(withButton());
    const link = pill();
    link.focus();
    expect(document.activeElement).toBe(link);

    // Space is the pill's own while it has focus: the keyboard pause does not toggle, and it is not cancelled.
    expect(fireEvent.keyDown(link, { key: ' ' })).toBe(true);
    expect(paused()).toBe(false);
    // Enter is the browser's activation key and is left alone as well.
    expect(fireEvent.keyDown(link, { key: 'Enter' })).toBe(true);
    expect(paused()).toBe(false);
    // The arrows keep moving the story, as on every control of the viewer.
    fireEvent.keyDown(link, { key: 'ArrowRight' });
    expect(index()).toBe(1);

    // The accessible name starts with what the member sees, then the sr-only suffix.
    expect(link.textContent).toBe('go-label (new-tab-sentinel)');
    expect(link.querySelector('.sr-only')?.textContent).toBe(' (new-tab-sentinel)');
  });

  it('4b. focus order: the header controls, then the pill, then the caption toggle, then the action row', () => {
    viewer(withButton());
    const names = Array.from(dialog().querySelectorAll<HTMLElement>('button, a[href]'))
      .filter((node) => !node.closest('.pointer-events-none'))
      .map((node) => {
        if (node.hasAttribute('data-video-sound')) return 'sound';
        if (node.hasAttribute('data-story-close')) return 'close';
        if (node.getAttribute('data-testid') === 'story-redirect-pill') return 'pill';
        if (node.getAttribute('data-testid') === 'story-caption') return 'caption';
        return node.getAttribute('data-testid') ?? 'other';
      });
    expect(names).toEqual(['sound', 'close', 'pill', 'caption', 'actions-0']);
  });
});

describe('the story pill: which frames draw it (UIC-E2 loading, error)', () => {
  it('5a. the loading frame and the group error frame draw none', () => {
    const { unmount } = viewer(null);
    expect(screen.queryByTestId('story-redirect-pill')).toBeNull();
    unmount();
    viewer(null, { failed: true });
    expect(screen.queryByTestId('story-redirect-pill')).toBeNull();
  });

  it('5b. a story whose media failed still draws it beside the retry', () => {
    viewer(withButton());
    act(() => {
      controls.get('story-0')?.onError();
    });
    expect(screen.getByTestId('story-media-error')).toBeTruthy();
    expect(pill().getAttribute('href')).toBe(REDIRECT.href);
    expect(screen.getByRole('button', { name: 'retry-label' })).toBeTruthy();
  });

  it('5c. a neighbour slot’s button draws nothing: only the current story follows its own', () => {
    // The first story has no button, the second (mounted as the neighbour) has one.
    viewer([item(0), item(1, { redirect: REDIRECT })]);
    expect(screen.queryByTestId('story-redirect-pill')).toBeNull();
    expect(screen.getByTestId('media-1')).toBeTruthy();
  });

  it('5d. a story with no caption draws the pill directly above the action row', () => {
    viewer([item(0, { caption: '', redirect: REDIRECT })]);
    expect(screen.queryByTestId('story-caption')).toBeNull();
    const wrapper = pill().parentElement as HTMLElement;
    expect(wrapper.nextElementSibling?.contains(screen.getByTestId('actions-0'))).toBe(true);
    // It is the first child of the bottom block, in flow (no positioning classes).
    expect(wrapper.parentElement?.firstElementChild).toBe(wrapper);
    expect(pill().className).not.toMatch(/\b(absolute|fixed|sticky|relative)\b/);
    expect(wrapper.className).not.toMatch(/\b(absolute|fixed|sticky)\b/);
  });

  it('5e. with the caption expanded the pill is still rendered (A-UI-8)', () => {
    viewer(withButton());
    fireEvent.click(screen.getByTestId('story-caption'));
    expect(paused()).toBe(true);
    expect(screen.getByTestId('story-redirect-pill')).toBeTruthy();
  });
});

describe('the story pill: the guard and the text (T-12.10-30, T-12.10-31)', () => {
  it.each([
    ['http', 'http://example.com/offer'],
    ['a script scheme', 'javascript:alert(1)'],
    ['an empty address', ''],
    ['a bare scheme', 'https://'],
    ['a protocol-relative address', '//example.com/offer'],
  ])('6a. %s renders nothing', (_name, href) => {
    viewer([item(0, { redirect: { label: 'go-label', href } })]);
    expect(screen.queryByTestId('story-redirect-pill')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('6b. a label that looks like markup renders as text, and the anchor is always safe', () => {
    viewer([
      item(0, { redirect: { label: '<b>bold</b> https://x.example', href: REDIRECT.href } }),
    ]);
    const link = pill();
    expect(link.querySelector('b')).toBeNull();
    expect(link.textContent).toContain('<b>bold</b> https://x.example');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('6c. a 24-emoji label is intact and the class contract wraps it: height override, max-w-full, no clamp', () => {
    const label = '😀'.repeat(24);
    viewer([item(0, { redirect: { label, href: REDIRECT.href } })]);
    const link = pill();
    expect(link.textContent).toContain(label);
    const classes = link.className.split(/\s+/);
    expect(classes).toContain('h-auto');
    expect(classes).toContain('min-h-11');
    expect(classes).toContain('max-w-full');
    expect(classes).toContain('rounded-full');
    expect(classes).not.toContain('h-11');
    expect(link.className).not.toMatch(
      /truncate|line-clamp|text-ellipsis|overflow-hidden|whitespace-nowrap/,
    );
    expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('the story pill: the inert preview (A-UI-10)', () => {
  it('7. it renders a non-interactive aria-hidden copy with the same look, even with an empty address', () => {
    const { container } = render(
      <StoryRedirectPill label="preview-label" href="" newTabLabel=" (suffix)" mode="preview" />,
    );
    const node = screen.getByTestId('story-redirect-pill');
    expect(container.querySelector('a')).toBeNull();
    expect(node.getAttribute('aria-hidden')).toBe('true');
    expect(node.hasAttribute('tabindex')).toBe(false);
    expect(node.textContent).toBe('preview-label');
    expect(node.querySelector('.sr-only')).toBeNull();
    const classes = node.className.split(/\s+/);
    expect(classes).toContain('rounded-full');
    expect(classes).toContain('min-h-11');
    expect(classes).toContain('max-w-full');
    expect(classes).toContain('h-auto');
  });
});
