// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DestinationTarget } from './destinations-state';
import { type PickerLoadResult, VideoTargetPickerSheet } from './VideoTargetPickerSheet';

MotionGlobalConfig.skipAnimations = true;

/**
 * 12.12-11 Task 3 (VID-33; D-992, UI-D-1043; T-12.12-67, T-12.12-68): the generic target picker. It fetches nothing by
 * itself (the host passes the loader) and ships no words (the host passes the labels). Four row skeletons while
 * loading, the rows with their flag, the chosen row tinted with a `Check`, an empty state, an error state with a
 * retry, a debounced search and a request counter that ignores a stale answer.
 */

const LABELS = {
  search: 'Buscar pelo nome',
  clear: 'Limpar a busca',
  loading: 'Carregando a lista',
  emptyTitle: 'Nada por aqui',
  emptyBody: 'Não encontramos nada com esse nome.',
  error: 'Não foi possível carregar a lista.',
  retry: 'Tentar novamente',
  hasVideo: 'tem vídeo',
  selected: 'Selecionado',
};

const item = (
  id: string,
  label: string,
  extra: Partial<DestinationTarget> = {},
): DestinationTarget => ({
  id,
  title: label,
  gated: false,
  label,
  ...extra,
});
const A = item('a', 'Curso A › Aula 1');
const B = item('b', 'Curso A › Aula 2', { hasVideo: true });

function renderSheet(
  loadTargets: (query: string) => Promise<PickerLoadResult>,
  extra: { selectedIds?: string[]; onSelect?: (target: DestinationTarget) => void } = {},
) {
  return render(
    <VideoTargetPickerSheet
      open
      onClose={() => undefined}
      title="Escolher aula"
      selectedIds={extra.selectedIds ?? []}
      loadTargets={loadTargets}
      onSelect={extra.onSelect ?? (() => undefined)}
      labels={LABELS}
    />,
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('VideoTargetPickerSheet: states', () => {
  it('draws four wordless row skeletons while loading, then the rows', async () => {
    let resolve: (value: PickerLoadResult) => void = () => undefined;
    const load = vi.fn(() => new Promise<PickerLoadResult>((r) => (resolve = r)));
    renderSheet(load);
    expect(screen.getAllByTestId('target-picker-skeleton')).toHaveLength(4);
    await act(async () => resolve({ ok: true, items: [A, B] }));
    expect(screen.queryAllByTestId('target-picker-skeleton')).toHaveLength(0);
    expect(screen.getAllByRole('radio')).toHaveLength(2);
  });

  it('shows the host label of each row and the "tem vídeo" flag only on a row that holds a video', async () => {
    renderSheet(async () => ({ ok: true, items: [A, B] }));
    const rows = await screen.findAllByRole('radio');
    expect(rows[0]?.textContent).toContain('Curso A › Aula 1');
    expect(rows[0]?.textContent).not.toContain('tem vídeo');
    expect(rows[1]?.textContent).toContain('Curso A › Aula 2');
    expect(rows[1]?.textContent).toContain('tem vídeo');
  });

  it('marks the chosen row with the brand tint and a Check, and hands the target on a click', async () => {
    const onSelect = vi.fn();
    renderSheet(async () => ({ ok: true, items: [A, B] }), { selectedIds: ['b'], onSelect });
    const rows = await screen.findAllByRole('radio');
    expect(rows[1]?.getAttribute('aria-checked')).toBe('true');
    expect(rows[1]?.className).toContain('bg-brand/10');
    expect(rows[1]?.querySelector('[data-testid="target-picker-check"]')).not.toBeNull();
    expect(rows[0]?.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(rows[0] as HTMLElement);
    expect(onSelect).toHaveBeenCalledWith(A);
  });

  it('shows the empty state for no rows', async () => {
    renderSheet(async () => ({ ok: true, items: [] }));
    expect(await screen.findByText('Nada por aqui')).toBeTruthy();
    expect(screen.getByText('Não encontramos nada com esse nome.')).toBeTruthy();
  });

  it('shows the error state with a retry that reads again', async () => {
    const load = vi
      .fn<(query: string) => Promise<PickerLoadResult>>()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, items: [A] });
    renderSheet(load);
    expect(await screen.findByText('Não foi possível carregar a lista.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByRole('radio')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('treats a rejected loader as the error state', async () => {
    renderSheet(async () => {
      throw new Error('boom');
    });
    expect(await screen.findByText('Não foi possível carregar a lista.')).toBeTruthy();
  });
});

describe('VideoTargetPickerSheet: search', () => {
  it('debounces typing: one request after the pause, never one per keystroke', async () => {
    vi.useFakeTimers();
    const load = vi.fn(
      async (_query: string): Promise<PickerLoadResult> => ({ ok: true, items: [A] }),
    );
    renderSheet(load);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenLastCalledWith('');
    const field = screen.getByLabelText('Buscar pelo nome');
    for (const value of ['a', 'au', 'aul']) fireEvent.change(field, { target: { value } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2);
    });
    expect(load).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenLastCalledWith('aul');
  });

  it('caps the search field at 80 characters', async () => {
    renderSheet(async () => ({ ok: true, items: [] }));
    expect((screen.getByLabelText('Buscar pelo nome') as HTMLInputElement).maxLength).toBe(80);
  });

  it('ignores a stale answer: a slow older search never overwrites a newer one', async () => {
    vi.useFakeTimers();
    const resolvers: Array<(value: PickerLoadResult) => void> = [];
    const load = vi.fn(() => new Promise<PickerLoadResult>((r) => resolvers.push(r)));
    renderSheet(load);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    fireEvent.change(screen.getByLabelText('Buscar pelo nome'), { target: { value: 'novo' } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(301);
    });
    expect(resolvers).toHaveLength(2);
    await act(async () => resolvers[1]?.({ ok: true, items: [B] }));
    await act(async () => resolvers[0]?.({ ok: true, items: [A] }));
    const rows = screen.getAllByRole('radio');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toContain('Aula 2');
  });

  it('draws nothing and reads nothing while closed', async () => {
    const load = vi.fn(async (): Promise<PickerLoadResult> => ({ ok: true, items: [A] }));
    render(
      <VideoTargetPickerSheet
        open={false}
        onClose={() => undefined}
        title="Escolher aula"
        selectedIds={[]}
        loadTargets={load}
        onSelect={() => undefined}
        labels={LABELS}
      />,
    );
    await waitFor(() => expect(screen.queryByRole('radio')).toBeNull());
    expect(load).not.toHaveBeenCalled();
  });
});
