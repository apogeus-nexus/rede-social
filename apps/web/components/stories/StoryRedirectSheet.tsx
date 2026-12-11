'use client';

import { REDIRECT_LABEL_MAX } from '@rede-social/contracts/redirect-button';
import { BottomSheet, Button } from '@rede-social/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { RedirectLabelField, RedirectLinkField } from '@/components/redirect-button/RedirectFields';
import {
  evaluateStoryRedirect,
  redirectLabelLength,
  type StoryRedirectBody,
} from '@/lib/redirect-form';

/**
 * Phase 12.10 plan 11 (UI-D-971, D-974, D-977, D-978): the story composer's "Botão do story" sheet.
 *
 * The shared `BottomSheet` (`scroll="sheet"`, `initialFocus="first"`), mounted by the composer OUTSIDE its `<form>`
 * (as `HighlightSheet` is) so nothing here can submit a publish. Exactly two fields, built from the shared
 * presentational fields of the post block: the label (an external `{n}/24` counter, NO native length attribute, counted
 * in code points) and the https address. There is no page picker on a story: the destination is always an external
 * link.
 *
 * **Apply and discard.** "Concluir" hands the evaluated button (or `null` when both fields are empty, which is the
 * same as "Remover botão") to the composer's state and the composer closes the sheet; nothing is sent. Backdrop, drag
 * and Escape call `onClose`, which discards that opening's edits. The draft lives in a body that exists only while the
 * sheet is open (and is keyed per opening), so every opening starts from the applied value.
 *
 * Every word is the catalog's (`stories.publish.redirect.sheet.*`); the typed label and address are React text and
 * field values only, never an announcement, toast or log line.
 */
export interface StoryRedirectSheetProps {
  open: boolean;
  /** The button applied to the composer's state, or null for "Nenhum". */
  applied: StoryRedirectBody | null;
  /** Bumped by the composer on every opening, so a reopening during the exit animation still starts fresh. */
  session: number;
  /** "Concluir" / "Remover botão": the value to keep in the composer's state (null removes it). */
  onApply: (value: StoryRedirectBody | null) => void;
  /** Backdrop, drag and Escape: close and discard this opening's edits. */
  onClose: () => void;
}

function StoryRedirectSheetBody({
  applied,
  onApply,
}: Pick<StoryRedirectSheetProps, 'applied' | 'onApply'>) {
  const t = useTranslations('stories');
  const [label, setLabel] = useState(applied?.label ?? '');
  const [url, setUrl] = useState(applied?.url ?? '');

  const outcome = evaluateStoryRedirect({ label, url });
  const labelError =
    outcome.status === 'invalid' && outcome.labelIssue
      ? t(`publish.redirect.sheet.errors.${outcome.labelIssue}`, { max: REDIRECT_LABEL_MAX })
      : undefined;
  const urlError =
    outcome.status === 'invalid' && outcome.urlIssue
      ? t(`publish.redirect.sheet.errors.${outcome.urlIssue}`)
      : undefined;
  const count = redirectLabelLength(label);

  const apply = () => {
    if (outcome.status === 'invalid') return;
    onApply(outcome.status === 'complete' ? outcome.value : null);
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs font-normal text-text-secondary">
        {t('publish.redirect.sheet.helper')}
      </p>
      <RedirectLabelField
        id="story-redirect-label"
        label={t('publish.redirect.sheet.label')}
        placeholder={t('publish.redirect.sheet.placeholder')}
        value={label}
        onChange={setLabel}
        counterText={t('publish.redirect.sheet.counter', { count, max: REDIRECT_LABEL_MAX })}
        atCap={count >= REDIRECT_LABEL_MAX}
        error={labelError}
      />
      <RedirectLinkField
        id="story-redirect-link"
        label={t('publish.redirect.sheet.linkLabel')}
        placeholder={t('publish.redirect.sheet.linkPlaceholder')}
        helper={t('publish.redirect.sheet.linkHelper')}
        value={url}
        onChange={setUrl}
        error={urlError}
      />
      <p className="text-xs font-normal text-text-tertiary">
        {t('publish.redirect.sheet.fixedNote')}
      </p>
      <Button
        type="button"
        variant="brand"
        size="md"
        fullWidth
        disabled={outcome.status === 'invalid'}
        onClick={apply}
      >
        {t('publish.redirect.sheet.done')}
      </Button>
      {applied ? (
        <Button type="button" variant="ghost" size="md" onClick={() => onApply(null)}>
          {t('publish.redirect.sheet.remove')}
        </Button>
      ) : null}
    </div>
  );
}

export function StoryRedirectSheet({
  open,
  applied,
  session,
  onApply,
  onClose,
}: StoryRedirectSheetProps) {
  const t = useTranslations('stories');
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('publish.redirect.sheet.title')}
      scroll="sheet"
      initialFocus="first"
    >
      <StoryRedirectSheetBody key={session} applied={applied} onApply={onApply} />
    </BottomSheet>
  );
}
