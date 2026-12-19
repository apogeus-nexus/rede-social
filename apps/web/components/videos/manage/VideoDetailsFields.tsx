'use client';

import { YOUTUBE_DESCRIPTION_MAX, YOUTUBE_TITLE_MAX } from '@rede-social/contracts/youtube';
import { FEED_MAX_CAPTION } from '@rede-social/module-feed/contracts';
import { cn, Input, Textarea } from '@rede-social/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

/**
 * The details of a library video as ONE shared set of fields (Phase 12.12 plan 11, VID-33; D-989, D-990, D-998,
 * UI-D-1042): the import screen draws it now and plan 12's edit screen drives the SAME component, so the two screens
 * cannot drift on a cap, a counter or a refusal line.
 *
 * It is controlled and holds NO state of its own: the host passes the values and the change handlers. For a LONG
 * video it draws "Título" (required, 100 characters, counter `{n}/100`) and "Descrição" (optional, 1000 characters,
 * counter, newlines kept); for a SHORT only "Legenda" (the feed's own caption limit) and whatever the host passes as
 * `children` after it (the community row). A Short has no title and no description.
 *
 * Counting is in Unicode CODE POINTS like the API and the database (the contract's helper rule: an emoji is one), so
 * the contract is never looser than the field. The cap is also the native `maxLength`; the counters turn to the danger
 * tone at the cap and the over-the-cap line is the real feedback for a value the browser could not stop (a title of
 * 100 emoji is 200 UTF-16 units and still valid for the contract, but native `maxLength` counts units, so the field is
 * stricter there - never looser). Every message is tied to its field with `aria-describedby`.
 */

export const DETAILS_TITLE_MAX = YOUTUBE_TITLE_MAX;
export const DETAILS_DESCRIPTION_MAX = YOUTUBE_DESCRIPTION_MAX;

/** Unicode code points of a string, the way the API counts. */
const codePoints = (value: string): number => [...value].length;

/** The state of a title: trimmed like the contract, counted in code points. */
export function titleState(value: string): {
  count: number;
  required: boolean;
  tooLong: boolean;
  valid: boolean;
} {
  const count = codePoints(value.trim());
  const required = count === 0;
  const tooLong = count > DETAILS_TITLE_MAX;
  return { count, required, tooLong, valid: !required && !tooLong };
}

/** The state of a description (it may be empty): trimmed, counted in code points. */
export function descriptionState(value: string): { count: number; tooLong: boolean } {
  const count = codePoints(value.trim());
  return { count, tooLong: count > DETAILS_DESCRIPTION_MAX };
}

export interface VideoDetailsFieldsProps {
  kind: 'long' | 'short';
  /** Prefix of the field ids, so two instances (or two screens) never collide. */
  idPrefix: string;
  title: string;
  onTitleChange: (value: string) => void;
  onTitleBlur?: () => void;
  /** The title was visited: only then does an empty title show its "required" line. */
  titleTouched?: boolean;
  description: string;
  onDescriptionChange: (value: string) => void;
  caption: string;
  onCaptionChange: (value: string) => void;
  disabled?: boolean;
  /** A Short only: drawn after the caption (the community row). */
  children?: ReactNode;
}

export function VideoDetailsFields({
  kind,
  idPrefix,
  title,
  onTitleChange,
  onTitleBlur,
  titleTouched = false,
  description,
  onDescriptionChange,
  caption,
  onCaptionChange,
  disabled = false,
  children,
}: VideoDetailsFieldsProps) {
  const t = useTranslations('admin.videosForm');

  if (kind === 'short') {
    return (
      <div className="flex flex-col gap-3">
        <Textarea
          id={`${idPrefix}-caption`}
          label={t('caption.label')}
          rows={3}
          maxLength={FEED_MAX_CAPTION}
          value={caption}
          disabled={disabled}
          counter={{ value: caption.length, max: FEED_MAX_CAPTION }}
          onChange={(event) => onCaptionChange(event.target.value)}
        />
        {children}
      </div>
    );
  }

  const titleInfo = titleState(title);
  const descriptionInfo = descriptionState(description);
  const titleId = `${idPrefix}-title`;
  const counterId = `${titleId}-counter`;
  const titleError = titleInfo.tooLong
    ? t('title.tooLong')
    : titleTouched && titleInfo.required
      ? t('title.required')
      : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Input
          id={titleId}
          label={t('title.label')}
          value={title}
          maxLength={DETAILS_TITLE_MAX}
          disabled={disabled}
          error={titleError}
          aria-describedby={[counterId, titleError ? `${titleId}-error` : null]
            .filter(Boolean)
            .join(' ')}
          onBlur={onTitleBlur}
          onChange={(event) => onTitleChange(event.target.value)}
        />
        <p
          id={counterId}
          aria-live="off"
          className={cn(
            'text-right text-xs tabular-nums',
            titleInfo.count >= DETAILS_TITLE_MAX ? 'text-danger' : 'text-text-tertiary',
          )}
        >
          {t('title.counter', { n: titleInfo.count, max: DETAILS_TITLE_MAX })}
        </p>
      </div>
      <Textarea
        id={`${idPrefix}-description`}
        label={t('description.label')}
        rows={5}
        maxLength={DETAILS_DESCRIPTION_MAX}
        value={description}
        disabled={disabled}
        error={descriptionInfo.tooLong ? t('description.tooLong') : undefined}
        counter={{ value: descriptionInfo.count, max: DETAILS_DESCRIPTION_MAX }}
        onChange={(event) => onDescriptionChange(event.target.value)}
      />
    </div>
  );
}
