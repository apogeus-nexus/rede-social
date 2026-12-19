import { describe, expect, it } from 'vitest';
import {
  addTarget,
  type DestinationTarget,
  destinationsStateFromView,
  emptyDestinations,
  gatedKinds,
  hasAnyDestination,
  removeTarget,
  setKindEnabled,
  setSection,
  toDestinationsBody,
} from './destinations-state';

/**
 * 12.12-11 Task 3 (VID-33, VID-34; D-992, D-994; EDGE-VID-34): the destination state is PURE. The Section flag, the
 * three kinds' switches and the chosen targets, with one row per `(kind, id)`, the order the admin added, a body that
 * drops a switched-off kind, and the kinds that carry a gated target.
 */

const target = (id: string, extra: Partial<DestinationTarget> = {}): DestinationTarget => ({
  id,
  title: `Alvo ${id}`,
  gated: false,
  label: `Alvo ${id}`,
  ...extra,
});

describe('emptyDestinations', () => {
  it('starts with the chosen Section flag, every kind off and no target', () => {
    const state = emptyDestinations(true);
    expect(state.section).toBe(true);
    expect(state.enabled).toEqual({ lesson: false, live: false, event: false });
    expect(state.targets).toEqual({ lesson: [], live: [], event: [] });
    expect(emptyDestinations(false).section).toBe(false);
  });
});

describe('addTarget and removeTarget', () => {
  it('keeps one row per (kind, id) and the order the admin added', () => {
    let state = emptyDestinations(false);
    state = addTarget(state, 'lesson', target('b'));
    state = addTarget(state, 'lesson', target('a'));
    state = addTarget(state, 'lesson', target('b', { title: 'de novo' }));
    expect(state.targets.lesson.map((item) => item.id)).toEqual(['b', 'a']);
    expect(state.targets.lesson[0]?.title).toBe('Alvo b');
  });

  it('allows the same id under two kinds (they are different rows)', () => {
    let state = emptyDestinations(false);
    state = addTarget(state, 'live', target('x'));
    state = addTarget(state, 'event', target('x'));
    expect(state.targets.live).toHaveLength(1);
    expect(state.targets.event).toHaveLength(1);
  });

  it('removes only the named row and never mutates the previous state', () => {
    const before = addTarget(
      addTarget(emptyDestinations(false), 'lesson', target('a')),
      'lesson',
      target('b'),
    );
    const after = removeTarget(before, 'lesson', 'a');
    expect(after.targets.lesson.map((item) => item.id)).toEqual(['b']);
    expect(before.targets.lesson.map((item) => item.id)).toEqual(['a', 'b']);
    expect(removeTarget(after, 'lesson', 'zzz')).toEqual(after);
  });
});

describe('hasAnyDestination', () => {
  it('is true for the Section alone and false for nothing', () => {
    expect(hasAnyDestination(emptyDestinations(true))).toBe(true);
    expect(hasAnyDestination(emptyDestinations(false))).toBe(false);
  });

  it('counts a target only while its kind is switched on', () => {
    let state = addTarget(emptyDestinations(false), 'lesson', target('a'));
    expect(hasAnyDestination(state)).toBe(false);
    state = setKindEnabled(state, 'lesson', true);
    expect(hasAnyDestination(state)).toBe(true);
    expect(hasAnyDestination(setKindEnabled(state, 'lesson', false))).toBe(false);
    expect(hasAnyDestination(setKindEnabled(emptyDestinations(false), 'live', true))).toBe(false);
  });

  it('follows the Section switch', () => {
    expect(hasAnyDestination(setSection(emptyDestinations(true), false))).toBe(false);
  });
});

describe('toDestinationsBody', () => {
  it('gives { section, lessons, lives, events } with unique ids in the added order', () => {
    let state = setKindEnabled(
      setKindEnabled(emptyDestinations(true), 'lesson', true),
      'event',
      true,
    );
    state = addTarget(state, 'lesson', target('l2'));
    state = addTarget(state, 'lesson', target('l1'));
    state = addTarget(state, 'event', target('e1'));
    expect(toDestinationsBody(state)).toEqual({
      section: true,
      lessons: ['l2', 'l1'],
      lives: [],
      events: ['e1'],
    });
  });

  it('drops the targets of a switched-off kind and brings them back when it is switched on again', () => {
    let state = setKindEnabled(emptyDestinations(true), 'live', true);
    state = addTarget(state, 'live', target('v1'));
    const off = setKindEnabled(state, 'live', false);
    expect(toDestinationsBody(off).lives).toEqual([]);
    expect(off.targets.live).toHaveLength(1);
    expect(toDestinationsBody(setKindEnabled(off, 'live', true)).lives).toEqual(['v1']);
  });
});

describe('gatedKinds', () => {
  it('lists the kinds with at least one gated target, once each', () => {
    let state = emptyDestinations(true);
    for (const kind of ['lesson', 'live', 'event'] as const)
      state = setKindEnabled(state, kind, true);
    state = addTarget(state, 'lesson', target('a', { gated: true }));
    state = addTarget(state, 'lesson', target('b', { gated: true }));
    state = addTarget(state, 'live', target('c'));
    expect(gatedKinds(state)).toEqual(['lesson']);
    state = addTarget(state, 'event', target('d', { gated: true }));
    expect(gatedKinds(state)).toEqual(['lesson', 'event']);
  });

  it('forgets a kind once its last gated target is removed or the kind is off', () => {
    let state = setKindEnabled(emptyDestinations(true), 'lesson', true);
    state = addTarget(state, 'lesson', target('a', { gated: true }));
    expect(gatedKinds(removeTarget(state, 'lesson', 'a'))).toEqual([]);
    expect(gatedKinds(setKindEnabled(state, 'lesson', false))).toEqual([]);
  });
});

describe('destinationsStateFromView (12.12-12: the edit screen seeds the SAME state from what the server saved)', () => {
  const view = {
    section: false,
    items: [
      { kind: 'lesson' as const, id: 'l1', title: 'Aula 1', context: 'Curso A', gated: true },
      { kind: 'lesson' as const, id: 'l2', title: 'Aula 2', gated: false },
      {
        kind: 'event' as const,
        id: 'e1',
        title: 'Encontro',
        startsAt: '2026-12-21T15:00:00.000Z',
        gated: false,
        hasVideo: true as const,
      },
    ],
  };

  it('keeps the Section flag, switches on only the kinds that have rows and keeps the API order', () => {
    const state = destinationsStateFromView(view);
    expect(state.section).toBe(false);
    expect(state.enabled).toEqual({ lesson: true, live: false, event: true });
    expect(state.targets.lesson.map((item) => item.id)).toEqual(['l1', 'l2']);
    expect(state.targets.live).toEqual([]);
    expect(state.targets.event.map((item) => item.id)).toEqual(['e1']);
  });

  it('labels a lesson "Curso › Aula" and a live or an event "Título · data", carrying gated and hasVideo', () => {
    const state = destinationsStateFromView(view);
    expect(state.targets.lesson[0]).toMatchObject({ label: 'Curso A › Aula 1', gated: true });
    expect(state.targets.lesson[1]?.label).toBe('Aula 2');
    expect(state.targets.event[0]).toMatchObject({
      label: expect.stringMatching(/^Encontro · \d{2}\/\d{2}\/2026$/),
      hasVideo: true,
    });
  });

  it('round-trips through the body: what the server said is what a save would send', () => {
    expect(toDestinationsBody(destinationsStateFromView(view))).toEqual({
      section: false,
      lessons: ['l1', 'l2'],
      lives: [],
      events: ['e1'],
    });
  });

  it('feeds the gated notices from the loaded rows', () => {
    expect(gatedKinds(destinationsStateFromView(view))).toEqual(['lesson']);
  });

  it('an empty answer is a Section-only state with nothing switched on', () => {
    const state = destinationsStateFromView({ section: true, items: [] });
    expect(state).toEqual(emptyDestinations(true));
    expect(hasAnyDestination(state)).toBe(true);
  });
});
