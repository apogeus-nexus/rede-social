'use client';

import { isCheckoutLink } from '@rede-social/contracts/payments';
import {
  type ExplorarBannerAdminAnswer,
  normalizeBannerText,
  type SocialBannerIssue,
} from '@rede-social/module-social/contracts';
import {
  Button,
  Card,
  cn,
  Input,
  SectionTitle,
  SegmentedControl,
  Textarea,
  useToast,
} from '@rede-social/ui';
import { ChevronDown } from 'lucide-react';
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
const PAGE_FIELD_ID = 'explorar-banner-page';
const LINK_FIELD_ID = 'explorar-banner-link';

type Content = ExplorarBannerAdminAnswer['content'];
type Segment = 'page' | 'link';

/** The words a refusal of the text and the label can carry. */
const TEXT_WORDS: ReadonlySet<SocialBannerIssue> = new Set(['text_required', 'text_too_long']);
const LABEL_WORDS: ReadonlySet<SocialBannerIssue> = new Set(['label_required', 'label_too_long']);
/** The words a refusal of the destination can carry (the page picker or the link field). */
const DESTINATION_WORDS: ReadonlySet<SocialBannerIssue> = new Set([
  'page_required',
  'page_invalid',
  'page_unavailable',
  'link_required',
  'link_invalid',
]);

/** The error line a destination can show, as a key of `destination.errors`. */
type DestinationIssue =
  | 'pageRequired'
  | 'pageUnavailable'
  | 'linkRequired'
  | 'linkNotHttps'
  | 'linkInvalid';

/** A refusal word of the API as the destination line it lands on. */
const REFUSAL_LINE: Partial<Record<SocialBannerIssue, DestinationIssue>> = {
  page_required: 'pageRequired',
  page_invalid: 'pageRequired',
  page_unavailable: 'pageUnavailable',
  link_required: 'linkRequired',
  link_invalid: 'linkInvalid',
};

const PAGE_ISSUES: ReadonlySet<DestinationIssue> = new Set(['pageRequired', 'pageUnavailable']);

/**
 * The "Imagem e texto" card (the text) and the "Botão" card (the label and the destination), then the save row
 * (UI-D-945, UI-D-948, UI-D-949, UI-D-951). The form holds the SAVED view and a draft of the content; "Salvar banner"
 * sends the WHOLE content (the stored image id rides along unchanged until the plan that edits it) through the server
 * action. Success toasts and the saved baseline becomes the draft; a failure toasts and KEEPS every typed value; a
 * refusal word of the API shows in the field that caused it; a lost permission (403) toasts and refreshes into the
 * page's `notFound()`.
 *
 * **The destination** is stored as ONE kind with ONE value. The two segments each keep their own value in memory (a
 * mis-tap loses nothing), but only the CHOSEN kind is sent, and when the chosen segment has no value the body carries
 * `destinationKind` null with `pageKey` and `linkUrl` both null: the stored shape of plan 12.9-03, never a kind with
 * no value. The admin never types a path: the picker lists only the pages the API's view marks available (plus the
 * saved one, marked "(desligada)", while it is the draft's choice), and the link uses the shared https rule.
 */
export function BannerForm({ view, pageLabels, action }: BannerFormProps) {
  const t = useTranslations('admin.explorarBanner');
  const ta = useTranslations('admin.errors');
  const toast = useToast();
  const router = useRouter();
  const [savedView, setSavedView] = useState<ExplorarBannerAdminAnswer>(view);
  const saved = savedView.content;
  const enabled = savedView.enabled;
  const [text, setText] = useState(saved.text ?? '');
  const [label, setLabel] = useState(saved.label ?? '');
  // A saved view without a kind opens on the first segment with an empty destination, never a stale kind.
  const [segment, setSegment] = useState<Segment>(saved.destinationKind ?? 'page');
  const [pageKey, setPageKey] = useState(saved.pageKey ?? '');
  const [linkUrl, setLinkUrl] = useState(saved.linkUrl ?? '');
  const [destinationTouched, setDestinationTouched] = useState(false);
  const [refusal, setRefusal] = useState<SocialBannerIssue | null>(null);
  const [pending, startTransition] = useTransition();

  const chosenValue = segment === 'page' ? pageKey || null : linkUrl.trim() || null;
  const body: Content = {
    ...saved,
    text: normalizeBannerText(text) || null,
    label: normalizeBannerText(label) || null,
    destinationKind: chosenValue === null ? null : segment,
    pageKey: segment === 'page' ? chosenValue : null,
    linkUrl: segment === 'link' ? chosenValue : null,
  };
  const dirty =
    body.text !== saved.text ||
    body.label !== saved.label ||
    body.destinationKind !== saved.destinationKind ||
    body.pageKey !== saved.pageKey ||
    body.linkUrl !== saved.linkUrl;

  // The destination rule: an empty destination is a valid draft while the saved banner is OFF and required while it
  // is ON; a link must pass the shared https rule (the API and the table CHECK repeat it).
  let destinationIssue: DestinationIssue | null = null;
  if (chosenValue === null) {
    if (enabled) destinationIssue = segment === 'page' ? 'pageRequired' : 'linkRequired';
  } else if (segment === 'link' && !isCheckoutLink(chosenValue)) {
    destinationIssue = chosenValue.startsWith('https://') ? 'linkInvalid' : 'linkNotHttps';
  }
  const canSave = !pending && dirty && destinationIssue === null;

  const refusedLine = refusal === null ? null : (REFUSAL_LINE[refusal] ?? null);
  const shownIssue: DestinationIssue | null =
    refusedLine ?? (destinationTouched ? destinationIssue : null);
  const pageError =
    segment === 'page' && shownIssue !== null && PAGE_ISSUES.has(shownIssue)
      ? t(`destination.errors.${shownIssue}`)
      : undefined;
  const linkError =
    segment === 'link' && shownIssue !== null && !PAGE_ISSUES.has(shownIssue)
      ? t(`destination.errors.${shownIssue}`)
      : undefined;

  const save = () => {
    if (pending) return;
    if (!canSave) {
      // A save attempt shows what is wrong; nothing leaves the form.
      setDestinationTouched(true);
      return;
    }
    startTransition(async () => {
      let result: SaveExplorarBannerResult;
      try {
        result = await action(body);
      } catch {
        result = { ok: false, code: 'failed' };
      }
      if (result.ok) {
        const content = result.view.content;
        setSavedView(result.view);
        setText(content.text ?? '');
        setLabel(content.label ?? '');
        if (content.destinationKind === 'page') {
          setSegment('page');
          setPageKey(content.pageKey ?? '');
        } else if (content.destinationKind === 'link') {
          setSegment('link');
          setLinkUrl(content.linkUrl ?? '');
        }
        setRefusal(null);
        toast.show({ tone: 'success', message: t('toast.saved') });
      } else if (
        result.code === 'invalid' &&
        (TEXT_WORDS.has(result.word) ||
          LABEL_WORDS.has(result.word) ||
          DESTINATION_WORDS.has(result.word))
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

  // The picker: the pages the API lists as available, in its order, plus the draft's own page while the API lists it
  // as off (the saved one: it is not selectable again once another page is chosen).
  const options: { key: string; text: string }[] = [];
  for (const page of savedView.pages) {
    const name = pageLabels[page.key] ?? page.key;
    if (page.available) options.push({ key: page.key, text: name });
    else if (page.key === pageKey) {
      options.push({ key: page.key, text: t('destination.pageOff', { page: name }) });
    }
  }
  if (pageKey !== '' && !options.some((option) => option.key === pageKey)) {
    options.push({
      key: pageKey,
      text: t('destination.pageOff', { page: pageLabels[pageKey] ?? pageKey }),
    });
  }

  const pageHelperId = `${PAGE_FIELD_ID}-helper`;
  const pageErrorId = `${PAGE_FIELD_ID}-error`;
  const linkHelperId = `${LINK_FIELD_ID}-helper`;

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
        <SegmentedControl
          label={t('destination.group')}
          wrap
          options={[
            { value: 'page', label: t('destination.page') },
            { value: 'link', label: t('destination.link') },
          ]}
          value={segment}
          onChange={(value) => {
            setSegment(value === 'link' ? 'link' : 'page');
            setRefusal(null);
          }}
        />
        {segment === 'page' ? (
          <div className="flex flex-col gap-2">
            <label htmlFor={PAGE_FIELD_ID} className="text-sm font-normal text-text-secondary">
              {t('destination.pageLabel')}
            </label>
            <div className="relative">
              <select
                id={PAGE_FIELD_ID}
                name="page"
                value={pageKey}
                aria-invalid={pageError ? true : undefined}
                aria-describedby={[pageHelperId, pageError ? pageErrorId : null]
                  .filter(Boolean)
                  .join(' ')}
                onChange={(event) => {
                  setPageKey(event.target.value);
                  setRefusal(null);
                }}
                onBlur={() => setDestinationTouched(true)}
                className={cn(
                  'w-full min-w-0 appearance-none rounded-xl border border-border bg-bg-input py-3 pr-10 pl-4 text-base text-text transition-colors',
                  'focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand/20',
                  pageError && 'border-danger focus:border-danger focus:ring-danger/20',
                )}
              >
                <option value="">{t('destination.pagePlaceholder')}</option>
                {options.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.text}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden
                size={18}
                className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-text-tertiary"
              />
            </div>
            <p id={pageHelperId} className="text-xs text-text-tertiary">
              {t('destination.pageHelper')}
            </p>
            {pageError ? (
              <p id={pageErrorId} role="alert" className="text-sm text-danger">
                {pageError}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Input
              id={LINK_FIELD_ID}
              name="link"
              type="url"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              label={t('destination.linkLabel')}
              placeholder={t('destination.linkPlaceholder')}
              value={linkUrl}
              aria-describedby={[linkHelperId, linkError ? `${LINK_FIELD_ID}-error` : null]
                .filter(Boolean)
                .join(' ')}
              onChange={(event) => {
                setLinkUrl(event.target.value);
                setRefusal(null);
              }}
              onBlur={() => setDestinationTouched(true)}
              error={linkError}
            />
            <p id={linkHelperId} className="text-xs text-text-tertiary">
              {t('destination.linkHelper')}
            </p>
          </div>
        )}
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
