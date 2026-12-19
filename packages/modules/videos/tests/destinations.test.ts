import { describe, expect, it } from 'vitest';
import {
  collapseIds,
  isEmptyDestinationSet,
  KIND_ORDER,
  orderDestinations,
  requestedTargets,
} from '../server/destinations';

const A = '0b6f1c64-3a1d-4f6e-9a55-2f0c8f4d7a11';
const B = '1b6f1c64-3a1d-4f6e-9a55-2f0c8f4d7a11';

describe('12.12-05 - the pure parts of the destinations engine', () => {
  it('repeated ids collapse to one, case-folded, in the order first sent', () => {
    expect(collapseIds([A, B, A, A.toUpperCase()])).toEqual([A, B]);
    expect(collapseIds([])).toEqual([]);
  });

  it('the three lists are collapsed independently; a lesson id under `lives` stays under `lives`', () => {
    expect(requestedTargets({ lessons: [A, A], lives: [A], events: [B, B] })).toEqual({
      lesson: [A],
      live: [A],
      event: [B],
    });
  });

  it('a set with no Section and no id is empty; any one place makes it non-empty', () => {
    const none = { section: false, lessons: [], lives: [], events: [] };
    expect(isEmptyDestinationSet(none)).toBe(true);
    expect(isEmptyDestinationSet({ ...none, section: true })).toBe(false);
    expect(isEmptyDestinationSet({ ...none, lessons: [A] })).toBe(false);
    expect(isEmptyDestinationSet({ ...none, lives: [A] })).toBe(false);
    expect(isEmptyDestinationSet({ ...none, events: [A] })).toBe(false);
  });

  it('an answer is ordered by kind, then title, then id, whatever order it was read in', () => {
    const items = [
      { kind: 'event' as const, title: 'A', id: A },
      { kind: 'lesson' as const, title: 'Z', id: B },
      { kind: 'lesson' as const, title: 'A', id: B },
      { kind: 'live' as const, title: 'M', id: A },
      { kind: 'lesson' as const, title: 'A', id: A },
    ];
    const ordered = orderDestinations(items);
    expect(ordered.map((i) => `${i.kind}:${i.title}:${i.id === A ? 'a' : 'b'}`)).toEqual([
      'lesson:A:a',
      'lesson:A:b',
      'lesson:Z:b',
      'live:M:a',
      'event:A:a',
    ]);
    expect(orderDestinations([...items].reverse())).toEqual(ordered);
    expect(KIND_ORDER).toEqual(['lesson', 'live', 'event']);
  });
});
