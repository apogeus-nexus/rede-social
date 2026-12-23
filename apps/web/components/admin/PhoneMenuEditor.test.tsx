// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PHONE_TOP_MAX, validatePhoneMenu } from '@rede-social/contracts/branding';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.3-16 (D-697, D-698, UI-D-686, UI-D-694) — Configurações › Menu do app saves through the API.
 * The catalog is the REAL `admin.json`; the router, the toast and the two server actions are stubbed.
 *
 * Claims: a changed draft calls the save action with the three lists (the hidden one holding only the
 * items the shell knows) while the pending label shows and the button stays; success toasts "Menu
 * salvo." and refreshes; a draft equal to the shell's own menu calls the clear action instead and
 * "Restaurar o padrão" only fills the draft; a rule refusal and a generic failure show their sentence in
 * the footer row and keep the draft; a draft that breaks a rule is stopped by the contract's own
 * check, without a call; the scope line names who sees the menu and no switch per role or language is
 * offered.
 */

const { admin, toast, router } = await vi.hoisted(async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const catalog = JSON.parse(
    readFileSync(join(process.cwd(), 'messages', 'pt-BR', 'admin.json'), 'utf8'),
  );
  return {
    admin: catalog.admin as Record<string, unknown>,
    toast: { show: vi.fn(), dismiss: vi.fn() },
    router: { push: vi.fn(), refresh: vi.fn() },
  };
});

const lookup = (ns: string, key: string, values?: Record<string, unknown>) => {
  const path = [...ns.split('.').slice(1), ...key.split('.')];
  const raw = path.reduce<unknown>(
    (node, part) => (node as Record<string, unknown>)?.[part],
    admin,
  );
  return String(raw ?? key).replace(/\{(\w+)\}/g, (_, name) => String(values?.[name] ?? ''));
};

// The real formatter, so a plural sentence (`barOver`) reads as the administrator sees it.
vi.mock('next-intl', async () => {
  const { createTranslator } = await vi.importActual<typeof import('next-intl')>('next-intl');
  return {
    useTranslations: (namespace: string) =>
      createTranslator({
        locale: 'pt-BR',
        messages: { admin } as never,
        namespace: namespace as never,
      }),
  };
});
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@rede-social/ui', async (orig) => ({
  ...(await orig<typeof import('@rede-social/ui')>()),
  useToast: () => toast,
}));

const { PhoneMenuEditor } = await import('./PhoneMenuEditor');

/** An item as the page hands it over: `search` is set only on the lupa (Phase 15, D-1087). */
type Item = { key: string; label: string; icon: string; search?: boolean };
const ITEMS: Item[] = [
  { key: 'home', label: 'Início', icon: 'home' },
  { key: 'communities', label: 'Comunidades', icon: 'users' },
  { key: 'events', label: 'Eventos', icon: 'calendar' },
  { key: 'profile', label: 'Perfil', icon: 'user' },
  { key: 'store', label: 'Loja', icon: 'shopping-bag' },
];
/** 12.8-12: the lupa is an ordinary item of the editor (key `feed`, label 'Buscar', glyph `search`). */
const LUPA: Item = { key: 'feed', label: 'Buscar', icon: 'search' };
const ITEMS_LUPA = [...ITEMS, LUPA];
const FIXED = [{ key: 'notifications', label: 'Notificações', icon: 'bell' }];
/** The two counters of a real shell (Notificações and Mensagens). */
const FIXED2 = [...FIXED, { key: 'chat', label: 'Mensagens', icon: 'send' }];
const BRAND = { displayName: 'Rede Demo', logoUrl: null };
const DEFAULTS = { bar: ['home', 'communities', 'events', 'profile'], top: [] as string[] };
/** The shell's own menu with the lupa: no saved menu puts it at the top (UI-D-936 rule 2). */
const DEFAULTS_LUPA = { bar: ['home', 'communities', 'events', 'profile'], top: ['feed'] };
/** A menu saved before the lupa existed: two top items, `feed` not named (UI-D-936 rule 4). */
const LEGACY = { bar: ['home', 'profile', 'store'], top: ['communities', 'events'] };

const SAVE = 'Salvar';
const RULES = 'O menu não segue as regras. Atualize a página e tente de novo.';
const GENERIC = 'Não foi possível salvar o menu. Tente de novo.';

type Result = { ok: true } | { ok: false; code: 'rules' | 'generic' };

function setup(
  options: {
    initial?: { bar: string[]; top: string[] };
    onSave?: (menu: unknown) => Promise<Result>;
    onClear?: () => Promise<Result>;
    items?: Item[];
    fixed?: typeof FIXED;
    defaults?: { bar: string[]; top: string[] };
    unnamed?: string[];
  } = {},
) {
  const onSave = vi.fn(options.onSave ?? (async () => ({ ok: true }) as Result));
  const onClear = vi.fn(options.onClear ?? (async () => ({ ok: true }) as Result));
  render(
    <PhoneMenuEditor
      items={options.items ?? ITEMS}
      fixed={options.fixed ?? FIXED}
      initial={options.initial ?? DEFAULTS}
      defaults={options.defaults ?? DEFAULTS}
      unnamed={options.unnamed}
      brand={BRAND}
      onSave={onSave}
      onClear={onClear}
    />,
  );
  return { onSave, onClear };
}

const place = (key: string, where: 'bar' | 'top' | 'hidden') => {
  const row = document.querySelector(`[data-menu-row="${key}"]`) as HTMLElement;
  fireEvent.click(row.querySelector(`[data-menu-place="${where}"]`) as HTMLButtonElement);
};
const saveButton = () => screen.getByTestId('menu-save') as HTMLButtonElement;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('PhoneMenuEditor saving through the API (UI-D-694)', () => {
  it('a changed draft calls the save action with the three lists; the clear action is not called', async () => {
    const { onSave, onClear } = setup();
    expect(saveButton().disabled).toBe(true);
    place('events', 'top');
    place('store', 'hidden');
    expect(saveButton().disabled).toBe(false);
    await act(async () => fireEvent.click(saveButton()));
    // The hidden list holds the known items the draft leaves out of both bars: Loja only.
    expect(onSave).toHaveBeenCalledWith({
      bar: ['home', 'communities', 'profile'],
      top: ['events'],
      hidden: ['store'],
    });
    expect(onClear).not.toHaveBeenCalled();
  });

  it('pending reads "Salvando…" in the same button, which stays; success toasts "Menu salvo." and refreshes', async () => {
    let resolve: (value: Result) => void = () => {};
    const { onSave } = setup({ onSave: () => new Promise<Result>((r) => (resolve = r)) });
    place('events', 'top');
    fireEvent.click(saveButton());
    expect(onSave).toHaveBeenCalledTimes(1);
    const pending = await screen.findByTestId('menu-save');
    expect(pending).toBe(saveButton());
    expect(pending.textContent).toContain('Salvando…');
    expect((pending as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('menu-restore') as HTMLButtonElement).disabled).toBe(true);

    await act(async () => resolve({ ok: true }));
    expect(toast.show).toHaveBeenCalledWith({ tone: 'success', message: 'Menu salvo.' });
    expect(router.refresh).toHaveBeenCalled();
    expect(saveButton().textContent).toContain(SAVE);
    // What was saved is now the baseline: nothing left to save.
    expect(saveButton().disabled).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('"Restaurar o padrão" only fills the draft; saving the shell\'s own menu clears the saved layout', async () => {
    const { onSave, onClear } = setup({
      initial: { bar: ['communities', 'home', 'events', 'profile'], top: ['store'] },
    });
    expect((screen.getByTestId('menu-restore') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId('menu-restore'));
    expect(onClear).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
    expect(saveButton().disabled).toBe(false);
    expect((screen.getByTestId('menu-restore') as HTMLButtonElement).disabled).toBe(true);

    await act(async () => fireEvent.click(saveButton()));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    expect(toast.show).toHaveBeenCalledWith({ tone: 'success', message: 'Menu salvo.' });
    expect(router.refresh).toHaveBeenCalled();
  });

  it('a rule refusal shows its sentence in the footer row and keeps the draft', async () => {
    setup({ onSave: async () => ({ ok: false, code: 'rules' }) });
    place('events', 'top');
    await act(async () => fireEvent.click(saveButton()));
    expect(screen.getByRole('alert').textContent).toBe(RULES);
    expect(toast.show).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
    const row = document.querySelector('[data-menu-row="events"]') as HTMLElement;
    expect(within(row).getByRole('button', { name: 'Topo' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(saveButton().disabled).toBe(false);
  });

  it('a generic failure, a thrown call included, shows the generic sentence and keeps the draft', async () => {
    setup({
      onSave: async () => {
        throw new Error('network');
      },
    });
    place('events', 'top');
    await act(async () => fireEvent.click(saveButton()));
    expect(screen.getByRole('alert').textContent).toBe(GENERIC);
    const row = document.querySelector('[data-menu-row="events"]') as HTMLElement;
    expect(within(row).getByRole('button', { name: 'Topo' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it("a draft that breaks a rule is stopped by the contract's check, without a call", async () => {
    // A layout without Início in the bar (stale data): the editor's own buttons never allow it, the
    // shared pre-check still refuses it.
    const { onSave, onClear } = setup({
      initial: { bar: ['communities', 'events', 'profile'], top: [] },
    });
    place('events', 'top');
    await act(async () => fireEvent.click(saveButton()));
    expect(onSave).not.toHaveBeenCalled();
    expect(onClear).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe(RULES);
  });

  it('keeps the shipped hints: Início cannot leave the bar, Perfil cannot go to the top', () => {
    setup();
    const homeRow = document.querySelector('[data-menu-row="home"]') as HTMLElement;
    const homeTop = homeRow.querySelector('[data-menu-place="top"]') as HTMLButtonElement;
    expect(homeTop.disabled).toBe(true);
    expect(homeTop.title).toBe('Início fica sempre na barra.');
    const profileRow = document.querySelector('[data-menu-row="profile"]') as HTMLElement;
    const profileTop = profileRow.querySelector('[data-menu-place="top"]') as HTMLButtonElement;
    expect(profileTop.disabled).toBe(true);
    expect(profileTop.title).toBe('O Perfil também abre pela foto no topo.');
  });

  it('says who sees the menu, above the footer row, and offers no per-role or per-language switch (D-698)', () => {
    setup();
    const scope = screen.getByText('Vale só no celular. Todos os membros veem este menu.');
    expect(scope.className).toContain('text-xs');
    expect(scope.className).toContain('text-text-tertiary');
    expect(document.body.textContent).not.toContain('neste aparelho');
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    // The scope line comes before the buttons of the footer row.
    const restore = screen.getByTestId('menu-restore');
    expect(scope.compareDocumentPosition(restore) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

/**
 * 12.8-12 (D-945, UI-D-936 rule 4) — a menu saved before the lupa names two top items and not `feed`:
 * the editor opens at "2 de 3" (Phase 15, D-1083) with the lupa unnamed and saves without `top_too_large`.
 */
const legacy = (extra: Parameters<typeof setup>[0] = {}) =>
  setup({
    items: ITEMS_LUPA,
    defaults: DEFAULTS_LUPA,
    initial: LEGACY,
    unnamed: ['feed'],
    ...extra,
  });
const rowOf = (key: string) => document.querySelector(`[data-menu-row="${key}"]`) as HTMLElement;
const placeButton = (key: string, where: 'bar' | 'top' | 'hidden') =>
  rowOf(key).querySelector(`[data-menu-place="${where}"]`) as HTMLButtonElement;
const topCounter = () =>
  screen.getByText((text) => text.startsWith('Topo do app')).textContent as string;

describe('PhoneMenuEditor with a menu saved before the lupa (UIC-39, UIC-45)', () => {
  it('opens at 2 de 3 with the lupa unnamed and Topo enabled, and a changed draft saves two top keys and no feed', async () => {
    const { onSave } = legacy();
    expect(topCounter()).toBe('Topo do app · 2 de 3 itens extras');
    for (const where of ['bar', 'top', 'hidden'] as const) {
      expect(placeButton('feed', where).getAttribute('aria-pressed')).toBe('false');
    }
    expect(placeButton('feed', 'top').disabled).toBe(false);
    expect(placeButton('feed', 'top').title).toBe('');
    expect(saveButton().disabled).toBe(true);

    place('store', 'hidden');
    expect(saveButton().disabled).toBe(false);
    await act(async () => fireEvent.click(saveButton()));
    expect(onSave).toHaveBeenCalledWith({
      bar: ['home', 'profile'],
      top: ['communities', 'events'],
      hidden: ['store'],
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(toast.show).toHaveBeenCalledWith({ tone: 'success', message: 'Menu salvo.' });
  });

  it('pressing Topo on the unnamed lupa names it: 3 de 3, the note and chip go, and Save sends three top keys in order', async () => {
    const { onSave } = legacy();
    place('feed', 'top');
    expect(topCounter()).toBe('Topo do app · 3 de 3 itens extras');
    expect(within(rowOf('feed')).queryByText(NOTE)).toBeNull();
    expect(document.querySelector('[data-menu-unnamed]')).toBeNull();
    expect(saveButton().disabled).toBe(false);
    await act(async () => fireEvent.click(saveButton()));
    expect(onSave).toHaveBeenCalledWith({
      bar: ['home', 'profile', 'store'],
      top: ['communities', 'events', 'feed'],
      hidden: [],
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a reorder of the two named top items enables Save and the saved top has no feed', async () => {
    const { onSave } = legacy();
    const first = document.querySelector('[data-menu-item="communities"] button') as HTMLElement;
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(saveButton().disabled).toBe(false);
    await act(async () => fireEvent.click(saveButton()));
    expect(onSave).toHaveBeenCalledWith({
      bar: ['home', 'profile', 'store'],
      top: ['events', 'communities'],
      hidden: [],
    });
  });

  it('rendered with no unnamed prop it is the editor as shipped', () => {
    setup({ items: ITEMS_LUPA, defaults: DEFAULTS_LUPA, initial: LEGACY });
    expect(document.querySelector('[data-menu-unnamed]')).toBeNull();
    expect(placeButton('feed', 'hidden').getAttribute('aria-pressed')).toBe('true');
  });
});

const NOTE = 'Fica no topo ou no menu do Perfil até você escolher um lugar.';
const topList = () => screen.getByTestId('menu-top');

describe('PhoneMenuEditor, the lupa row and its preview chip (UIC-38 to UIC-46)', () => {
  it('the unnamed row shows the note, no place pressed, and the preview draws a non-draggable chip after the named ones and before the counters', () => {
    legacy();
    expect(within(rowOf('feed')).getByText(NOTE).className).toContain('text-[11px]');
    expect(within(rowOf('feed')).queryAllByRole('button', { pressed: true })).toHaveLength(0);
    const chip = document.querySelector('[data-menu-unnamed="feed"]') as HTMLElement;
    expect(chip.tagName).toBe('SPAN');
    expect(chip.hasAttribute('data-menu-item')).toBe(false);
    expect(topList().contains(chip)).toBe(false);
    expect(chip.title).toBe(`Buscar, ${NOTE}`);
    expect(within(chip).getByText(`Buscar, ${NOTE}`).className).toContain('sr-only');
    const named = topList().querySelectorAll('[data-menu-item]');
    expect(named).toHaveLength(2);
    const last = named[named.length - 1] as HTMLElement;
    expect(last.compareDocumentPosition(chip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const counter = screen.getByText(`Notificações, ${lookup('admin.menu', 'fixed')}`);
    expect(chip.compareDocumentPosition(counter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('pressing Barra names the unnamed lupa: it joins the bar and the top counter does not move', async () => {
    const { onSave } = legacy();
    place('feed', 'bar');
    expect(placeButton('feed', 'bar').getAttribute('aria-pressed')).toBe('true');
    expect(within(rowOf('feed')).queryByText(NOTE)).toBeNull();
    expect(document.querySelector('[data-menu-unnamed]')).toBeNull();
    expect(topCounter()).toBe('Topo do app · 2 de 3 itens extras');
    expect(saveButton().disabled).toBe(false);
    await act(async () => fireEvent.click(saveButton()));
    expect(onSave).toHaveBeenCalledWith({
      bar: ['home', 'profile', 'store', 'feed'],
      top: ['communities', 'events'],
      hidden: [],
    });
  });

  it('pressing Oculto on the lupa alone enables Save and saves it in hidden, nothing else changed', async () => {
    const { onSave } = legacy();
    expect(saveButton().disabled).toBe(true);
    place('feed', 'hidden');
    expect(saveButton().disabled).toBe(false);
    await act(async () => fireEvent.click(saveButton()));
    expect(onSave).toHaveBeenCalledWith({ ...LEGACY, hidden: ['feed'] });
    expect(screen.queryByRole('alert')).toBeNull();
    // What was saved is the baseline: nothing left to save.
    expect(saveButton().disabled).toBe(true);
  });

  it('Topo is refused for the lupa while three named items sit at the top, and taken once one leaves', () => {
    legacy({ initial: { bar: ['home', 'profile'], top: ['communities', 'events', 'store'] } });
    expect(placeButton('feed', 'top').disabled).toBe(true);
    place('events', 'hidden');
    expect(placeButton('feed', 'top').disabled).toBe(false);
    place('feed', 'top');
    expect(topCounter()).toBe('Topo do app · 3 de 3 itens extras');
    expect(within(rowOf('feed')).queryByText(NOTE)).toBeNull();
    expect(document.querySelector('[data-menu-unnamed]')).toBeNull();
    expect(topList().querySelector('[data-menu-item="feed"]')).not.toBeNull();
  });

  it('"Restaurar o padrão" fills the draft with the defaults, empties the unnamed set and then clears the saved menu', async () => {
    const { onSave, onClear } = legacy();
    fireEvent.click(screen.getByTestId('menu-restore'));
    expect(topCounter()).toBe('Topo do app · 1 de 3 itens extras');
    expect(placeButton('feed', 'top').getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('[data-menu-unnamed]')).toBeNull();
    await act(async () => fireEvent.click(saveButton()));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("a legacy draft equal in effect to the shell's menu has nothing to restore and nothing to save", () => {
    legacy({ initial: { bar: DEFAULTS_LUPA.bar, top: [] } });
    expect((screen.getByTestId('menu-restore') as HTMLButtonElement).disabled).toBe(true);
    expect(saveButton().disabled).toBe(true);
  });

  it('with no saved menu the lupa opens at Topo, first in the draggable top list, and can be hidden', async () => {
    const { onSave } = setup({
      items: ITEMS_LUPA,
      defaults: DEFAULTS_LUPA,
      initial: DEFAULTS_LUPA,
    });
    expect(placeButton('feed', 'top').getAttribute('aria-pressed')).toBe('true');
    expect(topCounter()).toBe('Topo do app · 1 de 3 itens extras');
    const first = topList().querySelector('[data-menu-item]') as HTMLElement;
    expect(first.getAttribute('data-menu-item')).toBe('feed');
    expect(document.body.textContent).not.toContain(NOTE);
    expect(saveButton().disabled).toBe(true);
    place('feed', 'hidden');
    await act(async () => fireEvent.click(saveButton()));
    expect(onSave).toHaveBeenCalledWith({
      bar: DEFAULTS_LUPA.bar,
      top: [],
      hidden: ['store', 'feed'],
    });
  });

  it('a saved menu that names the lupa in hidden opens at Oculto with no note', () => {
    setup({
      items: ITEMS_LUPA,
      defaults: DEFAULTS_LUPA,
      initial: { bar: ['home', 'profile', 'store'], top: ['communities'] },
      unnamed: [],
    });
    expect(placeButton('feed', 'hidden').getAttribute('aria-pressed')).toBe('true');
    expect(document.body.textContent).not.toContain(NOTE);
  });

  it('no sequence of presses from the legacy state shows more than PHONE_TOP_MAX named top items or lets an enabled Save fail the contract', async () => {
    const { onSave } = legacy();
    const keys = ITEMS_LUPA.map((item) => item.key);
    let saves = 0;
    for (let round = 0; round < 2; round += 1) {
      for (const key of keys) {
        for (const where of ['top', 'bar', 'hidden', 'top'] as const) {
          const button = placeButton(key, where);
          if (button.disabled) continue;
          fireEvent.click(button);
          expect(topList().querySelectorAll('[data-menu-item]').length).toBeLessThanOrEqual(
            PHONE_TOP_MAX,
          );
          if (!saveButton().disabled) {
            await act(async () => fireEvent.click(saveButton()));
            expect(screen.queryByRole('alert')).toBeNull();
            if (onSave.mock.calls.length > saves) {
              saves = onSave.mock.calls.length;
              expect(validatePhoneMenu(onSave.mock.calls[saves - 1]?.[0] as never)).toBeNull();
            }
          }
        }
      }
    }
    expect(saves).toBeGreaterThan(0);
  });

  it('the catalog sentence is exact', () => {
    expect(lookup('admin.menu', 'unnamedNote')).toBe(
      'Fica no topo ou no menu do Perfil até você escolher um lugar.',
    );
    expect(lookup('admin.menu', 'unnamedNote')).toBe(NOTE);
  });
});

/**
 * Phase 15 (D-1082, D-1083, UI-D-1090; MENU-03) — the editor counts to three: the count line, the
 * boundary, the unnamed key beside a full top, the order, idempotency and the double press.
 */
const KEYS3 = ['communities', 'events', 'store'];
const FULL = { bar: ['home', 'profile'], top: KEYS3 };
const topHandles = () => Array.from(topList().querySelectorAll('[data-menu-item]'));
const counter = () => screen.getByText((text) => text.startsWith('Topo do app')).textContent;

describe('PhoneMenuEditor counts to three (Phase 15, MENU-03)', () => {
  it('with three named extras every other Topo is disabled with the reason, and the three stay pressed', () => {
    setup({ items: ITEMS_LUPA, defaults: DEFAULTS_LUPA, initial: FULL, unnamed: [] });
    const reason = lookup('admin.menu', 'topFull', { max: PHONE_TOP_MAX });
    expect(reason).toBe('O topo já tem 3 itens extras.');
    for (const key of ['home', 'profile', 'feed']) {
      const button = placeButton(key, 'top');
      expect(button.disabled).toBe(true);
      if (key !== 'home' && key !== 'profile') expect(button.title).toBe(reason);
    }
    for (const key of KEYS3) {
      expect(placeButton(key, 'top').getAttribute('aria-pressed')).toBe('true');
      expect(placeButton(key, 'top').disabled).toBe(false);
    }
  });

  it.each([
    [[], 'Topo do app · 0 de 3 itens extras'],
    [['events'], 'Topo do app · 1 de 3 itens extras'],
    [['events', 'store'], 'Topo do app · 2 de 3 itens extras'],
    [KEYS3, 'Topo do app · 3 de 3 itens extras'],
  ])('the boundary: %j reads %s and Topo is enabled for the others until three', (top, line) => {
    setup({ initial: { bar: ['home', 'profile'], top } });
    expect(counter()).toBe(line);
    const open = top.length < PHONE_TOP_MAX;
    expect(placeButton('communities', 'top').disabled).toBe(
      top.includes('communities') ? false : !open,
    );
    if (top.length === 0) expect(screen.getByText('Nenhum item extra no topo.')).toBeTruthy();
    else expect(screen.queryByText('Nenhum item extra no topo.')).toBeNull();
  });

  it('a stored top of four opens "4 de 3", allows no fifth and its first Save is stopped by the rules', async () => {
    const { onSave, onClear } = setup({
      items: ITEMS_LUPA,
      defaults: DEFAULTS,
      initial: { bar: ['home', 'profile'], top: ['communities', 'events', 'store', 'feed'] },
      unnamed: [],
    });
    expect(counter()).toBe('Topo do app · 4 de 3 itens extras');
    for (const key of ['home', 'profile']) expect(placeButton(key, 'top').disabled).toBe(true);
    const first = document.querySelector('[data-menu-item="communities"] button') as HTMLElement;
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(saveButton().disabled).toBe(false);
    await act(async () => fireEvent.click(saveButton()));
    expect(screen.getByRole('alert').textContent).toBe(RULES);
    expect(onSave).not.toHaveBeenCalled();
    expect(onClear).not.toHaveBeenCalled();
  });

  it('an unnamed key beside three named extras counts in no list, is refused, and is allowed once one leaves', () => {
    legacy({ initial: { bar: ['home', 'profile'], top: KEYS3 } });
    expect(counter()).toBe('Topo do app · 3 de 3 itens extras');
    expect(placeButton('feed', 'top').disabled).toBe(true);
    place('events', 'hidden');
    expect(placeButton('feed', 'top').disabled).toBe(false);
    place('feed', 'top');
    expect(counter()).toBe('Topo do app · 3 de 3 itens extras');
    expect(placeButton('feed', 'top').getAttribute('aria-pressed')).toBe('true');
  });

  it('three extras reordered with the arrow keys are saved in the draft order, hidden in the items own order', async () => {
    const { onSave } = setup({ items: ITEMS_LUPA, initial: FULL, defaults: DEFAULTS, unnamed: [] });
    const last = document.querySelector('[data-menu-item="store"] button') as HTMLElement;
    last.focus();
    fireEvent.keyDown(last, { key: 'ArrowLeft' });
    fireEvent.keyDown(last, { key: 'ArrowLeft' });
    expect(topHandles().map((node) => node.getAttribute('data-menu-item'))).toEqual([
      'store',
      'communities',
      'events',
    ]);
    await act(async () => fireEvent.click(saveButton()));
    expect(onSave).toHaveBeenCalledWith({
      bar: ['home', 'profile'],
      top: ['store', 'communities', 'events'],
      hidden: ['feed'],
    });
  });

  it('pressing the place an item already holds changes nothing; Topo twice leaves it once', async () => {
    const { onSave } = setup({ initial: { bar: ['home', 'communities', 'profile'], top: [] } });
    place('communities', 'bar');
    expect(saveButton().disabled).toBe(true);
    place('events', 'top');
    place('events', 'top');
    expect(
      topHandles().filter((node) => node.getAttribute('data-menu-item') === 'events'),
    ).toHaveLength(1);
    await act(async () => fireEvent.click(saveButton()));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveButton().disabled).toBe(true);
    place('events', 'top');
    expect(saveButton().disabled).toBe(true);
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('Save pressed twice before the answer calls onSave once; a rejection keeps the draft and says so', async () => {
    let resolve: (value: Result) => void = () => {};
    const { onSave } = setup({ onSave: () => new Promise<Result>((r) => (resolve = r)) });
    place('events', 'top');
    fireEvent.click(saveButton());
    fireEvent.click(saveButton());
    expect(onSave).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ ok: true }));
    cleanup();

    setup({
      onSave: async () => {
        throw new Error('network');
      },
    });
    place('events', 'top');
    await act(async () => fireEvent.click(saveButton()));
    expect(screen.getByRole('alert').textContent).toBe(GENERIC);
    expect(topHandles().map((node) => node.getAttribute('data-menu-item'))).toEqual(['events']);
  });

  it('the component holds no numeric literal for the limit and reads PHONE_TOP_MAX', () => {
    const source = readFileSync(
      join(process.cwd(), 'components', 'admin', 'PhoneMenuEditor.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/length *(>=|>|<=|<|===) *[1-9]/);
    expect(source.match(/PHONE_TOP_MAX/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });
});

/**
 * Phase 15 (MENU-06; D-1086, D-1087, UI-D-1091, UI-D-1093) — the preview goes compact at three extras
 * (32 px items, `gap-1`), is today's markup at two or fewer, and draws what the shared `phoneTopRow`
 * helper keeps in the bar (no chip for the sixth icon, which the bar does not draw either).
 */
const LUPA_SEARCH: Item = { ...LUPA, search: true };
const PLAIN_ROW = 'flex shrink-0 items-center gap-1.5';
const PLAIN_LIST = 'flex items-center gap-1.5';
const COMPACT_ROW = 'flex shrink-0 items-center gap-1';
const COMPACT_LIST = 'flex items-center gap-1';
const topRow = () => topList().parentElement as HTMLElement;
const tokens = (node: Element) => (node.getAttribute('class') ?? '').split(/\s+/);
const handleButtons = () => Array.from(topList().querySelectorAll('[data-menu-item] button'));
const chip = (key: string) => document.querySelector(`[data-menu-unnamed="${key}"]`);
const counterSpan = (label: string) =>
  screen.getByText(`${label}, ${lookup('admin.menu', 'fixed')}`).parentElement as HTMLElement;
const three = (extra: Parameters<typeof setup>[0] = {}) =>
  setup({
    items: ITEMS_LUPA,
    defaults: DEFAULTS_LUPA,
    initial: FULL,
    unnamed: [],
    fixed: FIXED2,
    ...extra,
  });

describe('PhoneMenuEditor preview: compact at three extras (Phase 15, MENU-06)', () => {
  it('three extras: 32 px items, gap-1 on the row and the list, the counters stay 36 px', () => {
    three({ unnamed: ['feed'], items: [...ITEMS, LUPA] });
    expect(topRow().getAttribute('class')).toBe(COMPACT_ROW);
    expect(topList().getAttribute('class')).toBe(COMPACT_LIST);
    expect(tokens(topList())).not.toContain('gap-1.5');
    expect(handleButtons()).toHaveLength(3);
    for (const button of handleButtons()) {
      expect(tokens(button)).toContain('size-8');
      expect(tokens(button)).not.toContain('size-9');
    }
    expect(tokens(counterSpan('Notificações'))).toContain('size-9');
    expect(tokens(counterSpan('Mensagens'))).toContain('size-9');
  });

  it('the unnamed chips follow the mode of the extras next to them', () => {
    three({ unnamed: ['feed'], items: [...ITEMS, LUPA], fixed: FIXED });
    expect(tokens(chip('feed') as Element)).toContain('size-8');
    expect(tokens(chip('feed') as Element)).not.toContain('size-9');
  });

  it.each([
    ['none', []],
    ['one', ['events']],
    ['two', ['events', 'store']],
  ])("%s extras: today's exact class strings, 36 px handles and chips", (_name, top) => {
    setup({
      items: ITEMS_LUPA,
      defaults: DEFAULTS_LUPA,
      initial: { bar: ['home', 'profile'], top },
      unnamed: ['feed'],
      fixed: FIXED2,
    });
    expect(topRow().getAttribute('class')).toBe(PLAIN_ROW);
    expect(topList().getAttribute('class')).toBe(PLAIN_LIST);
    for (const button of handleButtons()) {
      expect(tokens(button)).toContain('size-9');
      expect(tokens(button)).not.toContain('size-8');
    }
    expect(tokens(chip('feed') as Element)).toContain('size-9');
    expect(tokens(counterSpan('Notificações'))).toContain('size-9');
  });

  it('zero extras draws only the counters and the avatar placeholder, not compact', () => {
    setup({ fixed: FIXED2, initial: { bar: ['home', 'profile'], top: [] } });
    expect(topRow().getAttribute('class')).toBe(PLAIN_ROW);
    expect(handleButtons()).toHaveLength(0);
    const spans = Array.from(topRow().children);
    expect(spans.map((node) => node.tagName)).toEqual(['OL', 'SPAN', 'SPAN', 'SPAN']);
    expect(tokens(spans[3] as Element)).toEqual(['size-8', 'rounded-full', 'bg-bg-tertiary']);
  });

  it('keeps the draft order in compact mode: extras, then the chips, then the counters, then the avatar last', () => {
    three({ unnamed: ['feed'], items: [...ITEMS, LUPA], fixed: FIXED });
    const row = topRow();
    const children = Array.from(row.children);
    const list = children[0] as Element;
    expect(list).toBe(topList());
    const chipNode = chip('feed') as Element;
    expect(children.indexOf(chipNode)).toBe(1);
    expect(children.indexOf(counterSpan('Notificações'))).toBe(2);
    expect(tokens(children[children.length - 1] as Element)).toContain('bg-bg-tertiary');
    expect(topHandles().map((node) => node.getAttribute('data-menu-item'))).toEqual(KEYS3);
  });

  it('the sixth icon is not drawn: three extras, two counters and an unnamed non-search key draw no chip (A2)', () => {
    three({ unnamed: ['feed'], items: [...ITEMS, LUPA] });
    expect(chip('feed')).toBeNull();
    // Its row in Itens do menu keeps the note, which is true (the profile menu holds it), and Topo is refused.
    expect(within(rowOf('feed')).getByText(NOTE)).toBeTruthy();
    expect(placeButton('feed', 'top').disabled).toBe(true);
  });

  it('with two extras and one unnamed key the chip IS drawn', () => {
    setup({
      items: ITEMS_LUPA,
      defaults: DEFAULTS_LUPA,
      initial: LEGACY,
      unnamed: ['feed'],
      fixed: FIXED2,
    });
    expect(chip('feed')).not.toBeNull();
  });

  it('the search item is not an icon: the chip is drawn beside three extras and two counters', () => {
    three({ unnamed: ['feed'], items: [...ITEMS, LUPA_SEARCH] });
    expect(chip('feed')).not.toBeNull();
  });

  it('with one counter and three extras no chip is dropped', () => {
    three({ unnamed: ['feed'], items: [...ITEMS, LUPA], fixed: FIXED });
    expect(chip('feed')).not.toBeNull();
  });
});

/**
 * Phase 15 (MENU-13; D-1086, UI-D-1097, A1) — with three extras, two counters and no search pill the
 * cluster holds five icons and the THIRD non-counter icon leaves the top below 360 px: the editor says so
 * in three places (the note under the count, a dashed ring with its own accessible name, a row note), and
 * only for a NAMED extra. The rule is the helper's; the editor holds no copy of it.
 */
const NARROW_NAME = 'Loja, posição 3 de 3, passa para o menu do Perfil em celulares estreitos';
const NARROW_NOTE =
  'Em celulares com menos de 360 px, Loja sai do topo e passa para o menu do Perfil.';
const ROW_NOTE = 'Em celulares estreitos, passa para o menu do Perfil.';
const narrowNode = () => document.querySelector('[data-menu-narrow]');
const noNarrow = () => {
  expect(screen.queryByTestId('menu-top-narrow')).toBeNull();
  expect(narrowNode()).toBeNull();
  expect(document.body.textContent).not.toContain(ROW_NOTE);
  expect(document.querySelector('[class*="outline-dashed"]')).toBeNull();
  for (const button of handleButtons()) {
    expect(button.getAttribute('aria-label') ?? '').not.toContain('estreitos');
  }
};

describe('PhoneMenuEditor says which extra leaves a narrow phone (Phase 15, MENU-13)', () => {
  it('names the third extra in the note, the ring, the accessible name and its row', () => {
    three();
    expect(screen.getByTestId('menu-top-narrow').textContent).toBe(NARROW_NOTE);
    const node = narrowNode() as HTMLElement;
    expect(node.getAttribute('data-menu-item')).toBe('store');
    const button = node.querySelector('button') as HTMLElement;
    // `cn` (tailwind-merge) folds the bare `outline` into `outline-dashed`: the same style group.
    expect(tokens(button)).toEqual(
      expect.arrayContaining(['outline-1', 'outline-dashed', 'outline-offset-2', 'outline-brand']),
    );
    expect(button.getAttribute('aria-label')).toBe(NARROW_NAME);
    expect(within(rowOf('store')).getByText(ROW_NOTE).className).toContain('text-[11px]');
    // The other two keep the plain name and no ring.
    const first = topList().querySelector('[data-menu-item="communities"] button') as HTMLElement;
    expect(first.getAttribute('aria-label')).toBe('Comunidades, posição 1 de 3');
    expect(tokens(first)).not.toContain('outline-dashed');
    expect(within(rowOf('events')).queryByText(ROW_NOTE)).toBeNull();
  });

  it.each([
    ['no extras', []],
    ['one extra', ['events']],
    ['two extras', ['events', 'store']],
  ])('%s: none of the three appears and the names are the plain ones', (_name, top) => {
    three({ initial: { bar: ['home', 'profile'], top } });
    noNarrow();
    expect(handleButtons().map((node) => node.getAttribute('aria-label'))).toEqual(
      top.map(
        (key, index) =>
          `${ITEMS.find((item) => item.key === key)?.label}, posição ${index + 1} de ${top.length}`,
      ),
    );
  });

  it('a cluster of four (one counter) shows none of the three', () => {
    three({ fixed: FIXED });
    noNarrow();
  });

  it('the search item among three extras and two counters leaves four icons: none of the three', () => {
    three({
      items: ITEMS.map((item) => (item.key === 'store' ? { ...item, search: true } : item)),
    });
    noNarrow();
  });

  it('a legacy menu: the unnamed item is the third icon, so none of the three; its row keeps the unnamed note (A1)', () => {
    setup({
      items: ITEMS_LUPA,
      defaults: DEFAULTS_LUPA,
      initial: LEGACY,
      unnamed: ['feed'],
      fixed: FIXED2,
    });
    noNarrow();
    expect(within(rowOf('feed')).getByText(NOTE)).toBeTruthy();
  });

  it('reordering moves the ring, the note and the row note to the extra that is now third', () => {
    three();
    const last = document.querySelector('[data-menu-item="store"] button') as HTMLElement;
    last.focus();
    fireEvent.keyDown(last, { key: 'ArrowLeft' });
    fireEvent.keyDown(last, { key: 'ArrowLeft' });
    expect((narrowNode() as HTMLElement).getAttribute('data-menu-item')).toBe('events');
    expect(screen.getByTestId('menu-top-narrow').textContent).toBe(
      'Em celulares com menos de 360 px, Eventos sai do topo e passa para o menu do Perfil.',
    );
    expect(within(rowOf('events')).getByText(ROW_NOTE)).toBeTruthy();
    expect(within(rowOf('store')).queryByText(ROW_NOTE)).toBeNull();
    expect(screen.getByRole('status').textContent).toBe(
      lookup('admin.menu', 'moved', { item: 'Loja', position: 1, total: 3 }),
    );
  });

  it('writes a label with an apostrophe, an ampersand and markup characters literally', () => {
    const odd = "Dia d'água & Cia <b>";
    three({ items: ITEMS.map((item) => (item.key === 'store' ? { ...item, label: odd } : item)) });
    expect(screen.getByTestId('menu-top-narrow').textContent).toBe(
      `Em celulares com menos de 360 px, ${odd} sai do topo e passa para o menu do Perfil.`,
    );
    expect((narrowNode() as HTMLElement).querySelector('button')?.getAttribute('aria-label')).toBe(
      `${odd}, posição 3 de 3, passa para o menu do Perfil em celulares estreitos`,
    );
    expect(within(rowOf('store')).getByText(ROW_NOTE)).toBeTruthy();
    expect(document.querySelector('b')).toBeNull();
    expect(document.body.textContent).not.toContain('&amp;');
  });

  it('the note is a paragraph between the count line and the help line, wraps and never truncates', () => {
    three();
    const note = screen.getByTestId('menu-top-narrow');
    expect(note.tagName).toBe('P');
    expect(note.getAttribute('class')).toBe('text-xs font-normal text-text-tertiary');
    expect(note.getAttribute('class')).not.toContain('truncate');
    expect(note.previousElementSibling?.textContent).toBe('Topo do app · 3 de 3 itens extras');
    expect(note.nextElementSibling?.textContent).toBe(lookup('admin.menu', 'topHelp'));
  });

  it('the catalog holds the three sentences exactly', () => {
    expect(lookup('admin.menu', 'topNarrow', { item: 'Loja' })).toBe(NARROW_NOTE);
    expect(lookup('admin.menu', 'itemNarrow')).toBe(ROW_NOTE);
    expect(lookup('admin.menu', 'itemNarrowName', { item: 'Loja', position: 3, total: 3 })).toBe(
      NARROW_NAME,
    );
  });
});

/**
 * The shell's own menu may draw more items than a saved menu may hold (a school with every module and
 * Ferramentas has seven): the editor says so, and how many to take out, before and at Save.
 */
describe('PhoneMenuEditor with more bar items than the rules take', () => {
  const TOOLS = { key: 'tools', label: 'Ferramentas', icon: 'wrench' };
  const EXTRA = { key: 'reels', label: 'Reels', icon: 'film' };
  const SEVEN_ITEMS = [...ITEMS_LUPA, TOOLS];
  const SEVEN = {
    bar: ['home', 'communities', 'tools', 'events', 'feed', 'store', 'profile'],
    top: [] as string[],
  };
  const over = (count: string) =>
    `A barra passou de 6 itens. Para salvar mudanças, tire ${count} da barra.`;

  /** A change that leaves the bar as long as it was: Comunidades one place to the right. */
  const reorder = () => {
    const button = document.querySelector('[data-menu-item="communities"] button') as HTMLElement;
    fireEvent.keyDown(button, { key: 'ArrowRight' });
  };
  const seven = () => setup({ items: SEVEN_ITEMS, defaults: SEVEN, initial: SEVEN });

  it('opens saying how many to take out', () => {
    seven();
    expect(screen.getByTestId('menu-bar-over').textContent).toBe(over('1 item'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('counts in the plural with two over', () => {
    const eight = { bar: [...SEVEN.bar, 'reels'], top: [] as string[] };
    setup({ items: [...SEVEN_ITEMS, EXTRA], defaults: eight, initial: eight });
    expect(screen.getByTestId('menu-bar-over').textContent).toBe(over('2 itens'));
  });

  it('a change and Save call neither action and show that sentence, not the rules one', async () => {
    const { onSave, onClear } = seven();
    reorder();
    await act(async () => fireEvent.click(saveButton()));
    expect(onSave).not.toHaveBeenCalled();
    expect(onClear).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe(over('1 item'));
  });

  it('once one item is hidden the sentence goes and Save sends six', async () => {
    const { onSave } = seven();
    reorder();
    await act(async () => fireEvent.click(saveButton()));
    place('tools', 'hidden');
    expect(screen.queryByTestId('menu-bar-over')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => fireEvent.click(saveButton()));
    // Comunidades had swapped places with Ferramentas, which is now out of the bar.
    expect(onSave).toHaveBeenCalledWith({
      bar: ['home', 'communities', 'events', 'feed', 'store', 'profile'],
      top: [],
      hidden: ['tools'],
    });
  });

  it('"Restaurar o padrão" over a saved six clears it, though the shell\'s own menu has seven', async () => {
    const six = { bar: SEVEN.bar.filter((key) => key !== 'tools'), top: [] as string[] };
    const { onSave, onClear } = setup({ items: SEVEN_ITEMS, defaults: SEVEN, initial: six });
    expect(screen.queryByTestId('menu-bar-over')).toBeNull();
    fireEvent.click(screen.getByTestId('menu-restore'));
    expect(screen.getByTestId('menu-bar-over').textContent).toBe(over('1 item'));
    await act(async () => fireEvent.click(saveButton()));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
