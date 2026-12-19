'use client';

import type { DestinationKind, DestinationsState, DestinationTarget } from './destinations-state';

/**
 * RED-PHASE STUB (12.12-11 task 3): inert on purpose, replaced in full by the GREEN commit.
 */
export type TargetItem = {
  id: string;
  title: string;
  context?: string;
  startsAt?: string;
  gated: boolean;
  hasVideo?: true;
};
export type EditorLoadResult = { ok: true; items: TargetItem[] } | { ok: false };

export interface DestinationsEditorProps {
  state: DestinationsState;
  onChange: (next: DestinationsState) => void;
  loadTargets: (input: { kind: DestinationKind; q?: string }) => Promise<EditorLoadResult>;
  onValidityChange?: (valid: boolean) => void;
  disabled?: boolean;
}

export function DestinationsEditor(_props: DestinationsEditorProps) {
  return null;
}

export type { DestinationTarget };
