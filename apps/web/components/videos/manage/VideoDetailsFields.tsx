'use client';

import type { ReactNode } from 'react';

/**
 * RED-PHASE STUB (12.12-11 task 2): inert on purpose, replaced in full by the GREEN commit. It draws nothing so the
 * failing tests of `VideoDetailsFields.test.tsx` fail on their assertions, not on a missing module.
 */
export const DETAILS_TITLE_MAX = 100;
export const DETAILS_DESCRIPTION_MAX = 1000;

export function titleState(_value: string): {
  count: number;
  required: boolean;
  tooLong: boolean;
  valid: boolean;
} {
  return { count: 0, required: false, tooLong: false, valid: true };
}

export function descriptionState(_value: string): { count: number; tooLong: boolean } {
  return { count: 0, tooLong: false };
}

export interface VideoDetailsFieldsProps {
  kind: 'long' | 'short';
  idPrefix: string;
  title: string;
  onTitleChange: (value: string) => void;
  onTitleBlur?: () => void;
  titleTouched?: boolean;
  description: string;
  onDescriptionChange: (value: string) => void;
  caption: string;
  onCaptionChange: (value: string) => void;
  disabled?: boolean;
  children?: ReactNode;
}

export function VideoDetailsFields(_props: VideoDetailsFieldsProps) {
  return null;
}
