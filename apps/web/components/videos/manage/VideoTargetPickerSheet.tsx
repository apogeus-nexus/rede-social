'use client';

import type { DestinationTarget } from './destinations-state';

/**
 * RED-PHASE STUB (12.12-11 task 3): inert on purpose, replaced in full by the GREEN commit.
 */
export type PickerLoadResult = { ok: true; items: DestinationTarget[] } | { ok: false };

export interface VideoTargetPickerLabels {
  search: string;
  clear: string;
  loading: string;
  emptyTitle: string;
  emptyBody: string;
  error: string;
  retry: string;
  hasVideo: string;
  selected: string;
}

export interface VideoTargetPickerSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  selectedIds: readonly string[];
  loadTargets: (query: string) => Promise<PickerLoadResult>;
  onSelect: (target: DestinationTarget) => void;
  labels: VideoTargetPickerLabels;
}

export function VideoTargetPickerSheet(_props: VideoTargetPickerSheetProps) {
  return null;
}
