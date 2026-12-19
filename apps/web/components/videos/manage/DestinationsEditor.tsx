'use client';

import { Button, ConfirmDialog, cn, Switch } from '@rede-social/ui';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import {
  addTarget,
  DESTINATION_KINDS,
  type DestinationKind,
  type DestinationsState,
  type DestinationTarget,
  gatedKinds,
  hasAnyDestination,
  removeTarget,
  setKindEnabled,
  setSection,
} from './destinations-state';
import { GatedNotice } from './GatedNotice';
import { type PickerLoadResult, VideoTargetPickerSheet } from './VideoTargetPickerSheet';

/**
 * The destinations group "Onde aparece" of a library video (Phase 12.12 plan 11, VID-33, VID-34; D-992, D-994, A-UI-9,
 * UI-D-1043, UI-D-1044): the Section (on by default), then a lesson, a live and an event, each a switch row that on
 * reveals its chosen list, one 44px remove button per row and an add button that opens the generic target picker. It
 * is controlled over the pure `destinations-state` and holds only what is on screen (the open sheet, the lesson
 * waiting for its replace confirmation), so the import screen and plan 12's edit screen drive the SAME component.
 *
 * Rules the user sees: a lesson that already holds a hosted video asks first ("Esta aula já tem um vídeo enviado");
 * a live or an event that holds one is only flagged in the picker; ONE gated notice per kind sits directly under that
 * kind's list while a gated target of it is chosen and never blocks; with no place at all the group's helper line
 * says so and `onValidityChange(false)` lets the host keep its submit disabled. A switched-off kind hides its rows but
 * keeps them for when it is switched on again.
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
  /** Reads the picker's rows of one kind for a search text (the host wires its server action). */
  loadTargets: (input: { kind: DestinationKind; q?: string }) => Promise<EditorLoadResult>;
  /** Called with whether the video has somewhere to appear, on mount and on every change. */
  onValidityChange?: (valid: boolean) => void;
  disabled?: boolean;
}

const ROW_CLASS =
  'flex min-h-14 flex-col gap-2 rounded-xl border border-border bg-card px-3.5 py-3';

const KIND_KEYS = {
  lesson: {
    label: 'destinations.lesson.label',
    add: 'destinations.lesson.add',
    sheet: 'picker.titleLesson',
  },
  live: {
    label: 'destinations.live.label',
    add: 'destinations.live.add',
    sheet: 'picker.titleLive',
  },
  event: {
    label: 'destinations.event.label',
    add: 'destinations.event.add',
    sheet: 'picker.titleEvent',
  },
} as const;

/** "dd/mm/aaaa" for a stamp, in the viewer's own time zone; an unreadable stamp draws nothing. */
function dayOf(stamp: string | undefined): string | null {
  if (!stamp) return null;
  const date = new Date(stamp);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

/** The one-line label of a row: "Curso › Aula" for a lesson, "Título · data" for a live or an event. */
function labelOf(kind: DestinationKind, item: TargetItem): string {
  if (kind === 'lesson') return item.context ? `${item.context} › ${item.title}` : item.title;
  const day = dayOf(item.startsAt);
  return day ? `${item.title} · ${day}` : item.title;
}

const toTarget = (kind: DestinationKind, item: TargetItem): DestinationTarget => ({
  id: item.id,
  title: item.title,
  ...(item.context !== undefined ? { context: item.context } : {}),
  ...(item.startsAt !== undefined ? { startsAt: item.startsAt } : {}),
  gated: item.gated,
  ...(item.hasVideo ? { hasVideo: true as const } : {}),
  label: labelOf(kind, item),
});

export function DestinationsEditor({
  state,
  onChange,
  loadTargets,
  onValidityChange,
  disabled = false,
}: DestinationsEditorProps) {
  const t = useTranslations('admin.videosForm');
  const [pickerKind, setPickerKind] = useState<DestinationKind | null>(null);
  const [replacing, setReplacing] = useState<DestinationTarget | null>(null);

  const valid = hasAnyDestination(state);
  useEffect(() => {
    onValidityChange?.(valid);
  }, [valid, onValidityChange]);

  const gated = gatedKinds(state);

  const load = async (kind: DestinationKind, q: string): Promise<PickerLoadResult> => {
    const res = await loadTargets({ kind, q });
    if (!res.ok) return { ok: false };
    return { ok: true, items: res.items.map((item) => toTarget(kind, item)) };
  };

  const choose = (kind: DestinationKind, target: DestinationTarget) => {
    setPickerKind(null);
    if (state.targets[kind].some((item) => item.id === target.id)) return;
    // A lesson that already holds a hosted video asks first; a live or an event is only flagged in the picker.
    if (kind === 'lesson' && target.hasVideo) {
      setReplacing(target);
      return;
    }
    onChange(addTarget(state, kind, target));
  };

  const pickerLabels = {
    search: t('picker.search'),
    clear: t('picker.clear'),
    loading: t('picker.loading'),
    emptyTitle: t('picker.emptyTitle'),
    emptyBody: t('picker.emptyBody'),
    error: t('picker.error'),
    retry: t('picker.retry'),
    hasVideo: t('destinations.hasVideo'),
    selected: t('picker.selected'),
  };

  return (
    <div className="flex flex-col gap-3">
      <div className={cn(ROW_CLASS, 'flex-row items-start gap-3')}>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-semibold text-text">{t('destinations.section.label')}</span>
          <span
            id="video-destinations-section-helper"
            className="text-xs font-normal leading-snug text-text-tertiary"
          >
            {t('destinations.section.helper')}
          </span>
        </div>
        <Switch
          checked={state.section}
          onChange={(on) => onChange(setSection(state, on))}
          label={t('destinations.section.label')}
          aria-describedby="video-destinations-section-helper"
          disabled={disabled}
          className="mt-0.5"
        />
      </div>

      {DESTINATION_KINDS.map((kind) => {
        const keys = KIND_KEYS[kind];
        const on = state.enabled[kind];
        const rows = state.targets[kind];
        return (
          <div key={kind} className={ROW_CLASS}>
            <div className="flex min-h-8 items-center gap-3">
              <span className="min-w-0 flex-1 text-sm font-semibold text-text">
                {t(keys.label)}
              </span>
              <Switch
                checked={on}
                onChange={(next) => onChange(setKindEnabled(state, kind, next))}
                label={t(keys.label)}
                disabled={disabled}
              />
            </div>
            {on ? (
              <>
                {rows.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    <ul className="flex flex-col gap-1">
                      {rows.map((item) => (
                        <li key={item.id} className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 break-words text-sm font-normal text-text">
                            {item.label}
                          </span>
                          <button
                            type="button"
                            aria-label={t('destinations.remove', { name: item.label })}
                            disabled={disabled}
                            onClick={() => onChange(removeTarget(state, kind, item.id))}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-text-secondary hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                          >
                            <Trash2 aria-hidden size={18} />
                          </button>
                        </li>
                      ))}
                    </ul>
                    {gated.includes(kind) ? <GatedNotice /> : null}
                  </div>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  disabled={disabled}
                  onClick={() => setPickerKind(kind)}
                >
                  <Plus aria-hidden size={16} />
                  {t(keys.add)}
                </Button>
              </>
            ) : null}
          </div>
        );
      })}

      {!valid ? (
        <p className="text-xs font-normal text-text-secondary">{t('destinations.none')}</p>
      ) : null}

      {DESTINATION_KINDS.map((kind) => (
        <VideoTargetPickerSheet
          key={kind}
          open={pickerKind === kind}
          onClose={() => setPickerKind(null)}
          title={t(KIND_KEYS[kind].sheet)}
          selectedIds={state.targets[kind].map((item) => item.id)}
          loadTargets={(query) => load(kind, query)}
          onSelect={(target) => choose(kind, target)}
          labels={pickerLabels}
        />
      ))}

      <ConfirmDialog
        open={replacing !== null}
        title={t('destinations.replace.title')}
        body={t('destinations.replace.body')}
        confirmLabel={t('destinations.replace.confirm')}
        cancelLabel={t('destinations.replace.cancel')}
        tone="brand"
        onConfirm={() => {
          if (replacing) onChange(addTarget(state, 'lesson', replacing));
          setReplacing(null);
        }}
        onClose={() => setReplacing(null)}
      />
    </div>
  );
}

export type { DestinationTarget };
