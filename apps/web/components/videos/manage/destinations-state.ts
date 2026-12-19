/**
 * The destinations of a library video as ONE pure state (Phase 12.12 plan 11, VID-33, VID-34; D-992, D-994): the
 * Section flag, a switch per kind (lesson, live, event) and the chosen targets of each kind. The import screen and
 * plan 12's edit screen drive the SAME state, so the rules below cannot drift between them.
 *
 * Rules: one row per `(kind, id)` in the order the admin added it; a kind that is switched off keeps its rows (so
 * turning it on again brings them back) but contributes nothing to the body, to the "has a place" check or to the
 * gated notices. Every helper returns a new state and never mutates the one it got.
 */
export type DestinationKind = 'lesson' | 'live' | 'event';

/** The order the kinds are drawn and reported in. */
export const DESTINATION_KINDS: readonly DestinationKind[] = ['lesson', 'live', 'event'];

/** One chosen destination: what the API labelled it, plus the one-line label the host drew for it. */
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

/** The body the import and the destinations write take: unique ids per kind. */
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

export function setSection(state: DestinationsState, on: boolean): DestinationsState {
  return { ...state, section: on };
}

export function setKindEnabled(
  state: DestinationsState,
  kind: DestinationKind,
  on: boolean,
): DestinationsState {
  return { ...state, enabled: { ...state.enabled, [kind]: on } };
}

/** Adds a row at the end; a target already chosen under the same kind is left exactly as it is. */
export function addTarget(
  state: DestinationsState,
  kind: DestinationKind,
  target: DestinationTarget,
): DestinationsState {
  if (state.targets[kind].some((item) => item.id === target.id)) return state;
  return { ...state, targets: { ...state.targets, [kind]: [...state.targets[kind], target] } };
}

export function removeTarget(
  state: DestinationsState,
  kind: DestinationKind,
  id: string,
): DestinationsState {
  if (!state.targets[kind].some((item) => item.id === id)) return state;
  return {
    ...state,
    targets: { ...state.targets, [kind]: state.targets[kind].filter((item) => item.id !== id) },
  };
}

/** The long video has somewhere to appear: the Section, or a switched-on kind with at least one row. */
export function hasAnyDestination(state: DestinationsState): boolean {
  return (
    state.section ||
    DESTINATION_KINDS.some((kind) => state.enabled[kind] && state.targets[kind].length > 0)
  );
}

const idsOf = (state: DestinationsState, kind: DestinationKind): string[] =>
  state.enabled[kind] ? [...new Set(state.targets[kind].map((item) => item.id))] : [];

export function toDestinationsBody(state: DestinationsState): DestinationsBody {
  return {
    section: state.section,
    lessons: idsOf(state, 'lesson'),
    lives: idsOf(state, 'live'),
    events: idsOf(state, 'event'),
  };
}

/** The switched-on kinds that carry at least one gated target: each gets ONE notice under its list. */
export function gatedKinds(state: DestinationsState): DestinationKind[] {
  return DESTINATION_KINDS.filter(
    (kind) => state.enabled[kind] && state.targets[kind].some((item) => item.gated),
  );
}

/** What the API answers for a video's destinations (`GET`/`PUT /v1/videos/manage/{id}/destinations`). */
export interface DestinationsViewInput {
  section: boolean;
  items: ReadonlyArray<{
    kind: DestinationKind;
    id: string;
    title: string;
    context?: string;
    startsAt?: string;
    gated: boolean;
    hasVideo?: true;
  }>;
}

/** RED-PHASE STUB (plan 12): inert, replaced in full by the GREEN commit. */
export function destinationsStateFromView(_view: DestinationsViewInput): DestinationsState {
  return emptyDestinations(false);
}
