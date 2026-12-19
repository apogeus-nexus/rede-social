// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

MotionGlobalConfig.skipAnimations = true;

/**
 * 12.12-11 Task 3 (VID-33, VID-34; D-992, D-994, A-UI-9, UI-D-1043, UI-D-1044; EDGE-VID-34): the shared destinations
 * group over the REAL `admin.videosForm.json`. The Section is on by default; each kind reveals its list, its add
 * button and its picker; a lesson that already holds a hosted video asks before it is added; one gated notice per
 * kind sits directly under that kind's list, never blocks and leaves with the last gated target.
 */

const { catalogs } = await vi.hoisted(async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const read = (name: string) =>
    JSON.parse(readFileSync(join(process.cwd(), 'messages', 'pt-BR', `${name}.json`), 'utf8'));
  return { catalogs: { admin: read('admin.videosForm').admin } as Record<string, unknown> };
});

const lookup = (ns: string, key: string, values: Record<string, unknown> = {}) => {
  const path = [...ns.split('.'), ...key.split('.')];
  const raw = path.reduce<unknown>(
    (node, part) => (node as Record<string, unknown>)?.[part],
    catalogs,
  );
  return String(raw ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''));
};
vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, values?: Record<string, unknown>) =>
    lookup(ns, key, values),
}));

const { DestinationsEditor } = await import('./DestinationsEditor');
const { emptyDestinations, toDestinationsBody } = await import('./destinations-state');
type State = ReturnType<typeof emptyDestinations>;

const GATED_SENTENCE =
  'Este conteúdo é restrito, mas o vídeo do YouTube é tão público quanto estiver no YouTube: quem souber o endereço assiste fora do app. Para conteúdo pago, use um vídeo “não listado”.';

const LESSONS = [
  { id: 'l1', title: 'Aula 1', context: 'Curso A', gated: false },
  { id: 'l2', title: 'Aula 2', context: 'Curso A', gated: true },
  { id: 'l3', title: 'Aula 3', context: 'Curso B', gated: true },
  { id: 'l4', title: 'Aula 4', context: 'Curso B', gated: false, hasVideo: true as const },
];
const LIVES = [
  {
    id: 'v1',
    title: 'Live de abertura',
    startsAt: '2026-12-20T15:00:00.000Z',
    gated: false,
    hasVideo: true as const,
  },
];
const EVENTS = [{ id: 'e1', title: 'Encontro', startsAt: '2026-12-21T15:00:00.000Z', gated: true }];

const loadTargets = vi.fn(async ({ kind }: { kind: 'lesson' | 'live' | 'event'; q?: string }) => ({
  ok: true as const,
  items: kind === 'lesson' ? LESSONS : kind === 'live' ? LIVES : EVENTS,
}));

let latest: State = emptyDestinations(true);
const validity: boolean[] = [];

function Harness({ initial = emptyDestinations(true) }: { initial?: State }) {
  const [state, setState] = useState(initial);
  latest = state;
  return (
    <DestinationsEditor
      state={state}
      onChange={setState}
      loadTargets={loadTargets}
      onValidityChange={(valid) => validity.push(valid)}
    />
  );
}

const pick = async (add: string, rowText: string) => {
  fireEvent.click(screen.getByRole('button', { name: add }));
  fireEvent.click(await screen.findByRole('radio', { name: new RegExp(rowText) }));
};
const toggle = (label: string) => fireEvent.click(screen.getByRole('switch', { name: label }));

afterEach(() => {
  cleanup();
  loadTargets.mockClear();
  validity.length = 0;
  latest = emptyDestinations(true);
});

describe('DestinationsEditor: the four rows', () => {
  it('draws the Section switch on by default with its helper, and the other kinds off', () => {
    render(<Harness />);
    expect(screen.getByRole('switch', { name: 'Seção Vídeos' }).getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(screen.getByText('Aparece na lista de Vídeos para todos os membros.')).toBeTruthy();
    for (const label of ['Aula de um curso', 'Gravação de uma live', 'Vídeo de um evento']) {
      expect(screen.getByRole('switch', { name: label }).getAttribute('aria-checked')).toBe(
        'false',
      );
    }
    expect(screen.queryByRole('button', { name: 'Adicionar aula' })).toBeNull();
  });

  it('reveals the add button of a kind when its switch is turned on', () => {
    render(<Harness />);
    toggle('Aula de um curso');
    expect(screen.getByRole('button', { name: 'Adicionar aula' })).toBeTruthy();
    toggle('Gravação de uma live');
    expect(screen.getByRole('button', { name: 'Adicionar live' })).toBeTruthy();
    toggle('Vídeo de um evento');
    expect(screen.getByRole('button', { name: 'Adicionar evento' })).toBeTruthy();
  });

  it('lists a chosen target as "Curso › Aula" with a 44px remove button named "Tirar de {nome}"', async () => {
    render(<Harness />);
    toggle('Aula de um curso');
    await pick('Adicionar aula', 'Aula 1');
    expect(await screen.findByText('Curso A › Aula 1')).toBeTruthy();
    const remove = screen.getByRole('button', { name: 'Tirar de Curso A › Aula 1' });
    expect(remove.className).toMatch(/h-11|min-h-11/);
    fireEvent.click(remove);
    expect(screen.queryByText('Curso A › Aula 1')).toBeNull();
    expect(latest.targets.lesson).toHaveLength(0);
  });

  it('labels a live and an event "Título · data"', async () => {
    render(<Harness />);
    toggle('Gravação de uma live');
    await pick('Adicionar live', 'Live de abertura');
    expect(await screen.findByText(/^Live de abertura · \d{2}\/12\/2026$/)).toBeTruthy();
    toggle('Vídeo de um evento');
    await pick('Adicionar evento', 'Encontro');
    expect(await screen.findByText(/^Encontro · \d{2}\/12\/2026$/)).toBeTruthy();
  });

  it('keeps one row when the same target is picked twice', async () => {
    render(<Harness />);
    toggle('Aula de um curso');
    await pick('Adicionar aula', 'Aula 1');
    await pick('Adicionar aula', 'Aula 1');
    expect(latest.targets.lesson).toHaveLength(1);
  });

  it('drops a switched-off kind from the body but keeps the rows for when it is turned on again', async () => {
    render(<Harness />);
    toggle('Aula de um curso');
    await pick('Adicionar aula', 'Aula 1');
    expect(toDestinationsBody(latest).lessons).toEqual(['l1']);
    toggle('Aula de um curso');
    expect(screen.queryByText('Curso A › Aula 1')).toBeNull();
    expect(toDestinationsBody(latest).lessons).toEqual([]);
    toggle('Aula de um curso');
    expect(await screen.findByText('Curso A › Aula 1')).toBeTruthy();
    expect(toDestinationsBody(latest).lessons).toEqual(['l1']);
  });
});

describe('DestinationsEditor: at least one place', () => {
  it('shows the helper line and reports invalid with nothing on, valid again with the Section', () => {
    render(<Harness />);
    expect(screen.queryByText('Escolha pelo menos um lugar para o vídeo aparecer.')).toBeNull();
    expect(validity.at(-1)).toBe(true);
    toggle('Seção Vídeos');
    expect(screen.getByText('Escolha pelo menos um lugar para o vídeo aparecer.')).toBeTruthy();
    expect(validity.at(-1)).toBe(false);
    toggle('Seção Vídeos');
    expect(validity.at(-1)).toBe(true);
  });

  it('a kind switched on with no target is not a place', () => {
    render(<Harness initial={emptyDestinations(false)} />);
    toggle('Aula de um curso');
    expect(screen.getByText('Escolha pelo menos um lugar para o vídeo aparecer.')).toBeTruthy();
    expect(validity.at(-1)).toBe(false);
  });
});

describe('DestinationsEditor: the replace confirmation (A-UI-9)', () => {
  it('asks before adding a lesson that holds a hosted video, and adds nothing on cancel', async () => {
    render(<Harness />);
    toggle('Aula de um curso');
    await pick('Adicionar aula', 'Aula 4');
    const dialog = await screen.findByRole('dialog', { name: 'Esta aula já tem um vídeo enviado' });
    expect(
      within(dialog).getByText(
        'O vídeo do YouTube passa a ser o da aula. O arquivo enviado fica guardado, mas sem uso.',
      ),
    ).toBeTruthy();
    expect(latest.targets.lesson).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(latest.targets.lesson).toHaveLength(0);
    expect(screen.queryByText('Curso B › Aula 4')).toBeNull();
  });

  it('adds the lesson after "Usar o vídeo do YouTube"', async () => {
    render(<Harness />);
    toggle('Aula de um curso');
    await pick('Adicionar aula', 'Aula 4');
    const dialog = await screen.findByRole('dialog', { name: 'Esta aula já tem um vídeo enviado' });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Usar o vídeo do YouTube' }));
    });
    await waitFor(() => expect(latest.targets.lesson.map((item) => item.id)).toEqual(['l4']));
  });

  it('adds a live or an event that holds a video with no dialog (only the picker flag)', async () => {
    render(<Harness />);
    toggle('Gravação de uma live');
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar live' }));
    const row = await screen.findByRole('radio', { name: /Live de abertura/ });
    expect(row.textContent).toContain('tem vídeo');
    fireEvent.click(row);
    expect(screen.queryByRole('dialog', { name: 'Esta aula já tem um vídeo enviado' })).toBeNull();
    await waitFor(() => expect(latest.targets.live.map((item) => item.id)).toEqual(['v1']));
  });
});

describe('DestinationsEditor: the gated notice (D-994)', () => {
  it('draws ONE notice per kind with a gated target, directly under that kind, role=status', async () => {
    render(<Harness />);
    toggle('Aula de um curso');
    await pick('Adicionar aula', 'Aula 2');
    await pick('Adicionar aula', 'Aula 3');
    const notices = screen.getAllByText(GATED_SENTENCE);
    expect(notices).toHaveLength(1);
    const status = screen.getByRole('status');
    expect(status.textContent).toContain(GATED_SENTENCE);
    const list = screen.getByText('Curso A › Aula 2').closest('ul') as HTMLElement;
    expect(list.nextElementSibling).toBe(status);
  });

  it('draws one more notice for a second kind, and none for a kind with no gated target', async () => {
    render(<Harness />);
    toggle('Aula de um curso');
    await pick('Adicionar aula', 'Aula 1');
    expect(screen.queryAllByRole('status')).toHaveLength(0);
    toggle('Vídeo de um evento');
    await pick('Adicionar evento', 'Encontro');
    expect(screen.getAllByRole('status')).toHaveLength(1);
    await pick('Adicionar aula', 'Aula 2');
    expect(screen.getAllByRole('status')).toHaveLength(2);
  });

  it('leaves with the last gated target of its kind and never blocks saving', async () => {
    render(<Harness initial={emptyDestinations(false)} />);
    toggle('Aula de um curso');
    await pick('Adicionar aula', 'Aula 2');
    expect(screen.getByRole('status')).toBeTruthy();
    expect(validity.at(-1)).toBe(true);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /fechar|dispensar/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tirar de Curso A › Aula 2' }));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
