'use client';

import {
  type ExplorarBannerAdminAnswer,
  normalizeBannerText,
  type SocialBannerIssue,
} from '@rede-social/module-social/contracts';
import { Button, Card, Input, SectionTitle, Textarea, useToast } from '@rede-social/ui';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import type { SaveExplorarBannerResult, saveExplorarBannerAction } from './actions';

export interface BannerFormProps {
  /** The admin view the API answered (`GET /v1/social/admin/explorar-banner`): the saved content and the flags. */
  view: ExplorarBannerAdminAnswer;
  /** The nav catalog's own word for each page key (`<module>.nav`), resolved on the server. */
  pageLabels: Record<string, string>;
  action: typeof saveExplorarBannerAction;
}

const TEXT_FIELD_ID = 'explorar-banner-text';
const LABEL_FIELD_ID = 'explorar-banner-label';

type Content = ExplorarBannerAdminAnswer['content'];

/** The words a refusal of the text and the label can carry; everything else is not a field of this task. */
const TEXT_WORDS: ReadonlySet<SocialBannerIssue> = new Set(['text_required', 'text_too_long']);
const LABEL_WORDS: ReadonlySet<SocialBannerIssue> = new Set(['label_required', 'label_too_long']);

/**
 * The "Imagem e texto" card (the text) and the "Botão" card (the label), then the save row (UI-D-945, UI-D-948,
 * UI-D-951). The form holds the SAVED view and a draft of the content; "Salvar banner" sends the WHOLE content (the
 * stored image id and destination ride along unchanged until the plans that edit them) through the server action.
 * Success toasts and the saved baseline becomes the draft; a failure toasts and KEEPS every typed value; a refusal
 * word of the API shows in the field that caused it; a lost permission (403) toasts and refreshes into the page's
 * `notFound()`.
 */
export function BannerForm({ view, action }: BannerFormProps) {
  const t = useTranslations('admin.explorarBanner');
  const ta = useTranslations('admin.errors');
  const toast = useToast();
  const router = useRouter();
  const [saved, setSaved] = useState<Content>(view.content);
  const [text, setText] = useState(view.content.text ?? '');
  const [label, setLabel] = useState(view.content.label ?? '');
  const [refusal, setRefusal] = useState<SocialBannerIssue | null>(null);
  const [pending, startTransition] = useTransition();

  const body: Content = {
    ...saved,
    text: normalizeBannerText(text) || null,
    label: normalizeBannerText(label) || null,
  };
  const dirty = body.text !== saved.text || body.label !== saved.label;
  const canSave = !pending && dirty;

  const save = () => {
    if (!canSave) return;
    startTransition(async () => {
      let result: SaveExplorarBannerResult;
      try {
        result = await action(body);
      } catch {
        result = { ok: false, code: 'failed' };
      }
      if (result.ok) {
        setSaved(result.view.content);
        setText(result.view.content.text ?? '');
        setLabel(result.view.content.label ?? '');
        setRefusal(null);
        toast.show({ tone: 'success', message: t('toast.saved') });
      } else if (
        result.code === 'invalid' &&
        (TEXT_WORDS.has(result.word) || LABEL_WORDS.has(result.word))
      ) {
        setRefusal(result.word);
      } else if (result.code === 'forbidden') {
        toast.show({ tone: 'error', message: ta('forbidden') });
        router.refresh();
      } else {
        toast.show({ tone: 'error', message: t('errors.save') });
      }
    });
  };

  const textError =
    refusal === 'text_required'
      ? t('text.errors.required')
      : refusal === 'text_too_long'
        ? t('text.errors.tooLong')
        : undefined;
  const labelError =
    refusal === 'label_required'
      ? t('label.errors.required')
      : refusal === 'label_too_long'
        ? t('label.errors.tooLong')
        : undefined;

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <Card className="flex flex-col gap-4 p-4 md:p-6">
        <SectionTitle variant="group">{t('content.title')}</SectionTitle>
        <Textarea
          id={TEXT_FIELD_ID}
          name="text"
          label={t('text.label')}
          rows={3}
          maxLength={140}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setRefusal(null);
          }}
          error={textError}
        />
        <p className="text-xs text-text-tertiary">{t('text.helper')}</p>
      </Card>
      <Card className="flex flex-col gap-4 p-4 md:p-6">
        <SectionTitle variant="group">{t('button.title')}</SectionTitle>
        <Input
          id={LABEL_FIELD_ID}
          name="label"
          label={t('label.label')}
          placeholder={t('label.placeholder')}
          maxLength={24}
          value={label}
          onChange={(event) => {
            setLabel(event.target.value);
            setRefusal(null);
          }}
          error={labelError}
        />
      </Card>
      <div className="flex md:justify-end">
        <Button
          type="submit"
          variant="brand"
          size="md"
          loading={pending}
          disabled={!canSave}
          className="w-full md:w-auto"
        >
          {pending ? t('saving') : t('save')}
        </Button>
      </div>
    </form>
  );
}
