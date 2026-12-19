// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react';
import { createElement, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  claimActivePlayer,
  releaseActivePlayer,
  resetActivePlayer,
  useIsActivePlayer,
} from './active-player';

/**
 * 12.12-09 task 2 (VID-28; EDGE-VID-28 concurrency): the registry that keeps one mounted iframe per document.
 */
beforeEach(resetActivePlayer);
afterEach(cleanup);

function Probe({ owner, label }: { owner: symbol; label: string }) {
  return createElement('span', { 'data-testid': label }, String(useIsActivePlayer(owner)));
}

/** `.ts` file, no JSX: the probes are made with `createElement`. */
const probe = (owner: symbol, label: string): ReactElement =>
  createElement(Probe, { owner, label });
const both = (a: symbol, b: symbol): ReactElement =>
  createElement('div', null, probe(a, 'a'), probe(b, 'b'));

describe('the active player registry', () => {
  it('a claim by b makes a inactive and b active', () => {
    const a = Symbol('a');
    const b = Symbol('b');
    const view = render(both(a, b));
    expect(view.getByTestId('a').textContent).toBe('false');
    act(() => claimActivePlayer(a));
    expect(view.getByTestId('a').textContent).toBe('true');
    act(() => claimActivePlayer(b));
    expect(view.getByTestId('a').textContent).toBe('false');
    expect(view.getByTestId('b').textContent).toBe('true');
  });

  it('two claims in one tick leave exactly the last claimant', () => {
    const a = Symbol('a');
    const b = Symbol('b');
    const view = render(both(a, b));
    act(() => {
      claimActivePlayer(a);
      claimActivePlayer(b);
    });
    expect(view.getByTestId('a').textContent).toBe('false');
    expect(view.getByTestId('b').textContent).toBe('true');
  });

  it('a stale release never clears a newer owner; releasing the current owner clears it', () => {
    const a = Symbol('a');
    const b = Symbol('b');
    const view = render(probe(b, 'b'));
    act(() => {
      claimActivePlayer(a);
      claimActivePlayer(b);
    });
    act(() => releaseActivePlayer(a));
    expect(view.getByTestId('b').textContent).toBe('true');
    act(() => releaseActivePlayer(b));
    expect(view.getByTestId('b').textContent).toBe('false');
  });

  it('is false on the server snapshot', async () => {
    const { renderToString } = await import('react-dom/server');
    const owner = Symbol('s');
    claimActivePlayer(owner);
    expect(renderToString(probe(owner, 's'))).toContain('false');
  });
});
