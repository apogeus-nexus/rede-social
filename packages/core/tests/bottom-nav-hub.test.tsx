// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BottomNav,
  buildNav,
  type NavItem,
  type NavLabels,
  type NavModule,
  withCollapsingTabs,
} from '../ui';

// The bar reads the route from Next's app router; each case may set it before rendering.
const route = vi.hoisted(() => ({ pathname: '/inicio' }));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));

/**
 * The apps square beside the BottomNav (`hub`): a link apart from the row's pill, current on its own
 * page, gone while the bar is folded and inside the `<nav>` so every rule of the bar covers it.
 * Without it the bar is the one pill it always was. happy-dom has no layout, so the scroll root's
 * position is stubbed and its scroll events fired by hand.
 */

const labels: NavLabels = { home: 'Início', profile: 'Perfil', module: () => null };
const modules: NavModule[] = [
  {
    key: 'communities',
    nav: { label: 'Comunidades', icon: 'users', href: '/comunidades', order: 20 },
  },
  {
    key: 'reels',
    nav: { label: 'Reels', icon: 'film', href: '/reels', order: 30, chrome: 'media' },
  },
];
const BACK = 'Comunidades: voltar ao topo';
const tabs = withCollapsingTabs(buildNav(modules, labels), { communities: BACK }).tabs;
const HUB: NavItem = { key: 'apps', href: '/apps', icon: 'layout-grid', label: 'Apps' };

/** The shell's scroll root (`main.app-scroll`), its position stubbed. */
function scrollRoot() {
  const root = document.createElement('main');
  root.className = 'app-scroll';
  let y = 0;
  Object.defineProperty(root, 'scrollTop', { configurable: true, get: () => y });
  root.scrollTo = vi.fn();
  document.body.append(root);
  const move = (to: number) =>
    act(() => {
      y = to;
      root.dispatchEvent(new Event('scroll'));
    });
  // The first event only registers the root; direction is judged from the next one.
  move(0);
  return { move };
}

function renderNav(hub: NavItem | undefined = HUB) {
  const view = render(<BottomNav tabs={tabs} label="Navegação principal" hub={hub} />);
  return { ...view, nav: screen.getByRole('navigation', { name: 'Navegação principal' }) };
}

const square = () => screen.queryByRole('link', { name: 'Apps' });

beforeEach(() => {
  route.pathname = '/inicio';
});

afterEach(() => {
  cleanup();
  for (const root of document.querySelectorAll('main.app-scroll')) root.remove();
});

describe('BottomNav apps square (hub)', () => {
  it('follows the row, outside its pill, and the glass moves to the row', () => {
    const { nav } = renderNav();
    const link = square() as HTMLElement;
    const row = nav.querySelector('[data-shell-row]') as HTMLElement;

    expect(link).toHaveAttribute('href', '/apps');
    expect(link).toHaveAttribute('data-shell-hub');
    expect(link).not.toHaveAttribute('aria-current');
    expect([...nav.querySelectorAll('a')].at(-1)).toBe(link);
    expect(row.contains(link)).toBe(false);
    expect(row.querySelectorAll('a')).toHaveLength(4);
    expect(row).toHaveClass('glass-bar');
    expect(nav).not.toHaveClass('glass-bar');
  });

  it.each([
    ['/apps', 'page'],
    ['/apps/loja', 'page'],
    ['/appsx', null],
    ['/inicio', null],
  ])('on %s its aria-current is %s', (pathname, current) => {
    route.pathname = pathname;
    renderNav();

    expect(square()?.getAttribute('aria-current')).toBe(current);
  });

  it('without it the bar is the one pill', () => {
    render(<BottomNav tabs={tabs} label="Navegação principal" />);
    const nav = screen.getByRole('navigation', { name: 'Navegação principal' });

    expect(nav).toHaveClass('glass-bar');
    expect(nav.querySelector('[data-shell-row]')).toBeNull();
    expect(nav.querySelector('[data-shell-hub]')).toBeNull();
  });

  it('leaves while the bar is folded, without remounting the tabs, and comes back', () => {
    route.pathname = '/comunidades';
    const { nav } = renderNav();
    const { move } = scrollRoot();
    const before = screen.getByRole('link', { name: 'Comunidades' });

    move(120);
    expect(nav).toHaveAttribute('data-collapsed');
    expect(square()).toBeNull();
    expect(screen.getByRole('button', { name: BACK })).toBeInTheDocument();
    expect(nav).toHaveClass('glass-bar');
    expect(nav.querySelector('[data-shell-row]')).not.toHaveClass('glass-bar');
    expect(nav.querySelector('a[href="/comunidades"]')).toBe(before);

    move(60);
    expect(square()).toBeInTheDocument();
    expect(nav).not.toHaveClass('glass-bar');
    expect(screen.getByRole('link', { name: 'Comunidades' })).toBe(before);
  });

  it('on the media tab is inside the dark bar', () => {
    route.pathname = '/reels';
    const { nav } = renderNav();

    expect(nav).toHaveAttribute('data-theme', 'dark');
    expect(nav.contains(square())).toBe(true);
  });
});
