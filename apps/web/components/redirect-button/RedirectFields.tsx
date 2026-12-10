'use client';

import { cn, Input } from '@rede-social/ui';
import type { Ref } from 'react';

/**
 * Phase 12.10 (UI-D-967, UI-D-971): the presentational fields of the redirect button, shared by the post
 * composer's block and (plan 11) the story's sheet. Every word is a PROP, so each host reads its own catalog
 * subtree and this file carries no pt-BR; it holds no state and no rule (the rules live in
 * `lib/redirect-form.ts`, the host decides what is an error).
 *
 * The label field has NO native length attribute on purpose: a native cap counts UTF-16 units, so 24 emoji stop
 * at 12 and the over-the-cap line could never show while typing. The count is the host's, in code points.
 */

export interface RedirectLabelFieldProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  /** The counter's finished text (`7/24`), already counted in code points by the host. */
  counterText: string;
  /** True from the cap on: the counter turns to the danger ink. */
  atCap: boolean;
  error?: string | undefined;
  inputRef?: Ref<HTMLInputElement>;
}

export function RedirectLabelField({
  id,
  label,
  placeholder,
  value,
  onChange,
  counterText,
  atCap,
  error,
  inputRef,
}: RedirectLabelFieldProps) {
  const counterId = `${id}-counter`;
  return (
    <div className="flex flex-col gap-1">
      <Input
        id={id}
        name="redirect-label"
        autoComplete="off"
        label={label}
        placeholder={placeholder}
        value={value}
        aria-describedby={[counterId, error ? `${id}-error` : null].filter(Boolean).join(' ')}
        onChange={(event) => onChange(event.target.value)}
        error={error}
        {...(inputRef ? { ref: inputRef } : {})}
      />
      <span
        id={counterId}
        aria-live="off"
        className={cn(
          'text-right text-xs tabular-nums',
          atCap ? 'text-danger' : 'text-text-tertiary',
        )}
      >
        {counterText}
      </span>
    </div>
  );
}

export interface RedirectLinkFieldProps {
  id: string;
  label: string;
  placeholder: string;
  helper: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
}

export function RedirectLinkField({
  id,
  label,
  placeholder,
  helper,
  value,
  onChange,
  error,
}: RedirectLinkFieldProps) {
  const helperId = `${id}-helper`;
  return (
    <div className="flex flex-col gap-2">
      <Input
        id={id}
        name="redirect-link"
        type="url"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        label={label}
        placeholder={placeholder}
        value={value}
        aria-describedby={[helperId, error ? `${id}-error` : null].filter(Boolean).join(' ')}
        onChange={(event) => onChange(event.target.value)}
        error={error}
      />
      <p id={helperId} className="text-xs text-text-tertiary">
        {helper}
      </p>
    </div>
  );
}
