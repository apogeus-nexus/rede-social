// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GoogleButton } from './GoogleButton';
import { googleStartHref } from './google-start-href';

/**
 * Phase 14 plan 05 (UI-D-1053 to UI-D-1058, D-1053, D-1054): the one Google button. A plain link that starts
 * the sign-in (an `a`, not a `button`, not `next/link`), drawn with Google's fixed tokens and never the
 * tenant's, with a starting state that cannot start the round trip twice and that is cleared when the
 * browser restores the page from its back-forward cache.
 */

const HREF = '/auth/google?origem=entrar';

function setup() {
  render(<GoogleButton label="Entrar com Google" pendingLabel="Abrindo o Google…" href={HREF} />);
  return screen.getByRole('link', { name: 'Entrar com Google' }) as HTMLAnchorElement;
}

/** `pageshow` with a `persisted` flag, the way a browser restoring from its back-forward cache fires it. */
function pageshow(persisted: boolean) {
  const event = new Event('pageshow');
  Object.defineProperty(event, 'persisted', { value: persisted });
  act(() => {
    window.dispatchEvent(event);
  });
}

afterEach(() => {
  cleanup();
});

describe('googleStartHref', () => {
  it('is the start route with the page of origin as its only parameter', () => {
    expect(googleStartHref('entrar')).toBe('/auth/google?origem=entrar');
    expect(googleStartHref('cadastro')).toBe('/auth/google?origem=cadastro');
  });
});

describe('GoogleButton: what it is', () => {
  it('is an anchor named by its label, with the href it was given and a nofollow rel, in the same tab', () => {
    const a = setup();
    expect(a.tagName).toBe('A');
    expect(a.getAttribute('href')).toBe(HREF);
    expect(a.getAttribute('rel')).toContain('nofollow');
    expect(a.getAttribute('target')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('wears the Google tokens and none of the outline variant colours', () => {
    const a = setup();
    const tokens = a.className.split(/\s+/);
    for (const want of [
      'bg-google-button',
      'border-google-button-stroke',
      'text-google-button-ink',
      'hover:bg-google-button-hover',
      'active:bg-google-button-pressed',
      'w-full',
      'h-13',
    ]) {
      expect(tokens, want).toContain(want);
    }
    for (const gone of [
      'border-border-secondary',
      'text-text',
      'hover:bg-bg-hover',
      'active:bg-bg-tertiary',
      'bg-button',
      'text-brand',
    ]) {
      expect(tokens, gone).not.toContain(gone);
    }
  });

  it('hides the mark from assistive technology and never wraps the label', () => {
    const a = setup();
    const svg = a.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    const label = screen.getByText('Entrar com Google');
    expect(label.className).toContain('truncate');
    expect(label.className).toContain('whitespace-nowrap');
  });

  it('is idle: not busy and not disabled', () => {
    const a = setup();
    expect(a.getAttribute('aria-busy')).toBeNull();
    expect(a.getAttribute('aria-disabled')).toBeNull();
  });
});

describe('GoogleButton: the starting state (UI-D-1058)', () => {
  it('the first click lets the navigation go and shows the starting state', () => {
    const a = setup();
    const notPrevented = fireEvent.click(a);
    expect(notPrevented).toBe(true);
    const busy = screen.getByRole('link', { name: 'Abrindo o Google…' });
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(busy.getAttribute('aria-disabled')).toBe('true');
    expect(busy.querySelector('svg')?.getAttribute('class')).toContain('animate-spin');
    expect(screen.queryByText('Entrar com Google')).toBeNull();
  });

  it('a second click is default-prevented, so the round trip starts once', () => {
    const a = setup();
    fireEvent.click(a);
    const busy = screen.getByRole('link', { name: 'Abrindo o Google…' });
    expect(fireEvent.click(busy)).toBe(false);
  });

  it('pageshow with persisted true restores the idle button, persisted false does not', () => {
    const a = setup();
    fireEvent.click(a);
    pageshow(false);
    expect(screen.getByRole('link', { name: 'Abrindo o Google…' })).toBeTruthy();
    pageshow(true);
    const idle = screen.getByRole('link', { name: 'Entrar com Google' });
    expect(idle.getAttribute('aria-busy')).toBeNull();
    expect(idle.getAttribute('aria-disabled')).toBeNull();
    expect(idle.querySelector('.animate-spin')).toBeNull();
  });
});

describe('the two component files', () => {
  const read = (name: string) => readFileSync(join(process.cwd(), 'app', '(auth)', name), 'utf8');
  it.each(['GoogleButton.tsx', 'GoogleMark.tsx'])('%s holds no hex literal', (name) => {
    expect(read(name)).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
  it.each(['GoogleButton.tsx', 'GoogleMark.tsx'])('%s does not import next/link', (name) => {
    expect(read(name)).not.toMatch(/next\/link/);
  });
  it('the mark is filled through the four token utilities', () => {
    const src = read('GoogleMark.tsx');
    for (const u of [
      'fill-google-red',
      'fill-google-blue',
      'fill-google-yellow',
      'fill-google-green',
    ]) {
      expect(src, u).toContain(u);
    }
  });
});
