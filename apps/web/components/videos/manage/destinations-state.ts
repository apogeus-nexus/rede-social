/**
 * RED-PHASE STUB (12.12-11 task 3): inert on purpose, replaced in full by the GREEN commit. The helpers are the real
 * names with do-nothing bodies so the failing tests of `destinations-state.test.ts` fail on their assertions.
 */
export type DestinationKind = 'lesson' | 'live' | 'event';

export interface DestinationTarget {
  id: string;
  title: string;
  context?: string;
  startsAt?: string;
  gated: boolean;
  hasVideo?: true;
  label: string;
}

export interface DestinationsState {
  section: boolean;
  enabled: Record<DestinationKind, boolean>;
  targets: Record<DestinationKind, readonly DestinationTarget[]>;
}

export interface DestinationsBody {
  section: boolean;
  lessons: string[];
  lives: string[];
  events: string[];
}

export function emptyDestinations(section: boolean): DestinationsState {
  return {
    section,
    enabled: { lesson: false, live: false, event: false },
    targets: { lesson: [], live: [], event: [] },
  };
}

export function setSection(state: DestinationsState, _on: boolean): DestinationsState {
  return state;
}

export function setKindEnabled(
  state: DestinationsState,
  _kind: DestinationKind,
  _on: boolean,
): DestinationsState {
  return state;
}

export function addTarget(
  state: DestinationsState,
  _kind: DestinationKind,
  _target: DestinationTarget,
): DestinationsState {
  return state;
}

export function removeTarget(
  state: DestinationsState,
  _kind: DestinationKind,
  _id: string,
): DestinationsState {
  return state;
}

export function hasAnyDestination(_state: DestinationsState): boolean {
  return true;
}

export function toDestinationsBody(state: DestinationsState): DestinationsBody {
  return { section: state.section, lessons: [], lives: [], events: [] };
}

export function gatedKinds(_state: DestinationsState): DestinationKind[] {
  return [];
}
