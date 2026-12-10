'use client';

import { mediaAcceptFor, PURPOSE_WIDTHS } from '@rede-social/contracts/media';
import { isCheckoutLink } from '@rede-social/contracts/payments';
import {
  EXPLORAR_BANNER_LABEL_MAX,
  EXPLORAR_BANNER_TEXT_MAX,
  type ExplorarBannerAdminAnswer,
  explorarBannerSaveBodySchema,
  normalizeBannerText,
  type SocialBannerIssue,
} from '@rede-social/module-social/contracts';
import {
  Button,
  Card,
  cn,
  EmptyState,
  Input,
  SectionTitle,
  SegmentedControl,
  Switch,
  Textarea,
  useToast,
} from '@rede-social/ui';
import { ChevronDown, Megaphone, TriangleAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { CoverField } from '@/app/(app)/cursos/CoverField';
import { ExplorarBannerCard } from '@/components/explorar-banner/ExplorarBannerCard';
import { CoverSizeHint } from '@/components/media/CoverSizeHint';
import { useCoverPreview } from '@/components/media/useCoverPreview';
import { useSignedUpload } from '@/components/media/useSignedUpload';
import type {
  SaveExplorarBannerResult,
  SetExplorarBannerEnabledResult,
  saveExplorarBannerAction,
  setExplorarBannerEnabledAction,
} from './actions';

export interface BannerFormProps {
  /** The admin view the API answered (`GET /v1/social/admin/explorar-banner`): the saved content and the flags. */
  view: ExplorarBannerAdminAnswer;
  /** The nav catalog's own word for each page key (`<module>.nav`), resolved on the server. */
  pageLabels: Record<string, string>;
  action: typeof saveExplorarBannerAction;
  /** The switch's own write (`PUT /v1/social/admin/explorar-banner/enabled`), at once and on its own request. */
  setEnabledAction: typeof setExplorarBannerEnabledAction;
}

const IMAGE_ACCEPT = mediaAcceptFor('image', 'cover');
/** The upload's progress is announced at these quarters, as every cover field does. */
const QUARTILES = [25, 50, 75, 100];

const SWITCH_STATUS_ID = 'explorar-banner-switch-status';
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

/**
 * Whether the SAVED content could be turned on: the four parts all present (image, text, label and a destination that
 * has its value) and the whole content passing the shared save schema (caps, one https rule, closed page list). Only a
 * convenience for the switch's `disabled` and its reason line: the API's `incomplete` answer is the control.
 */
function isCompleteForSwitchOn(content: Content): boolean {
  if (!content.imageAssetId || !content.text || !content.label) return false;
  const value = content.destinationKind === 'page' ? content.pageKey : content.linkUrl;
  if (content.destinationKind === null || !value) return false;
  return explorarBannerSaveBodySchema.safeParse(content).success;
}

/** The one refusal word of the API that lands on the image field. */
const IMAGE_WORDS: ReadonlySet<SocialBannerIssue> = new Set(['image_invalid']);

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
export function BannerForm({ view, pageLabels, action, setEnabledAction }: BannerFormProps) {
  const t = useTranslations('admin.explorarBanner');
  const ta = useTranslations('admin.errors');
  const tm = useTranslations('media');
  const tc = useTranslations('social.explore.banner');
  const toast = useToast();
  const router = useRouter();
  const [savedView, setSavedView] = useState<ExplorarBannerAdminAnswer>(view);
  // A fresh server render (a refresh after another tab, a revalidation) brings a new view: the status, the notice and
  // the while-on rules follow it. The typed draft is never touched.
  const [seenView, setSeenView] = useState(view);
  if (view !== seenView) {
    setSeenView(view);
    setSavedView(view);
  }
  const saved = savedView.content;
  const enabled = savedView.enabled;
  // The draft's image id: only ever the saved one or one that reached `completed` (the hook calls `onCompleted` last).
  const [imageAssetId, setImageAssetId] = useState<string | null>(saved.imageAssetId);
  const [imageWidths, setImageWidths] = useState<readonly number[]>(PURPOSE_WIDTHS.cover);
  const [text, setText] = useState(saved.text ?? '');
  const [label, setLabel] = useState(saved.label ?? '');
  // A saved view without a kind opens on the first segment with an empty destination, never a stale kind.
  const [segment, setSegment] = useState<Segment>(saved.destinationKind ?? 'page');
  const [pageKey, setPageKey] = useState(saved.pageKey ?? '');
  const [linkUrl, setLinkUrl] = useState(saved.linkUrl ?? '');
  const [destinationTouched, setDestinationTouched] = useState(false);
  const [textTouched, setTextTouched] = useState(false);
  const [labelTouched, setLabelTouched] = useState(false);
  const [refusal, setRefusal] = useState<SocialBannerIssue | null>(null);
  const [pending, startTransition] = useTransition();
  const [switching, startSwitch] = useTransition();

  // The image: the Phase 3 machine (`useSignedUpload`, purpose `cover`) straight to Storage, never through the API
  // process (D-959). The picked file shows at once through the local object URL (`imagePreviewUrl`, read by the Prévia).
  const imagePreview = useCoverPreview(imageAssetId);
  const imagePreviewUrl = imagePreview.previewUrl;
  const imageUpload = useSignedUpload({
    kind: 'image',
    purpose: 'cover',
    // No toast: the picture replacing the frame IS the confirmation; nothing is saved yet.
    successKey: null,
    onPicked: imagePreview.onPicked,
    onCompleted: (asset) => {
      imagePreview.onUploaded(asset.id);
      setImageAssetId(asset.id);
      const widths = asset.variants.map((variant) => variant.width);
      setImageWidths(widths.length > 0 ? widths : PURPOSE_WIDTHS.cover);
      setRefusal(null);
    },
  });
  // The asset id is not final until `completed`: an upload in flight (or being processed) holds Save.
  const imageUploading =
    imageUpload.state === 'preparing' ||
    imageUpload.state === 'progress' ||
    imageUpload.state === 'processing';
  const imageAnnounced = QUARTILES.includes(imageUpload.progress)
    ? tm('progress', { percent: imageUpload.progress })
    : '';

  // The SAME normaliser the API applies (one paragraph, NFC), then code points: the form and the API count alike.
  const normalisedText = normalizeBannerText(text);
  const normalisedLabel = normalizeBannerText(label);
  const textLength = [...normalisedText].length;
  const labelLength = [...normalisedLabel].length;
  const chosenValue = segment === 'page' ? pageKey || null : linkUrl.trim() || null;
  const body: Content = {
    imageAssetId,
    text: normalisedText || null,
    label: normalisedLabel || null,
    destinationKind: chosenValue === null ? null : segment,
    pageKey: segment === 'page' ? chosenValue : null,
    linkUrl: segment === 'link' ? chosenValue : null,
  };
  const dirty =
    body.imageAssetId !== saved.imageAssetId ||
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
  // Text and label: over the cap is always an error; empty is an error only while the saved banner is ON (a partly
  // filled draft may be saved while it is off, A-UI-11).
  const textIssue =
    textLength > EXPLORAR_BANNER_TEXT_MAX
      ? 'tooLong'
      : textLength === 0 && enabled
        ? 'required'
        : null;
  const labelIssue =
    labelLength > EXPLORAR_BANNER_LABEL_MAX
      ? 'tooLong'
      : labelLength === 0 && enabled
        ? 'required'
        : null;
  // A body with nothing in it is never sent (a never-configured tenant, or the last thing cleared).
  const allEmpty =
    body.imageAssetId === null &&
    body.text === null &&
    body.label === null &&
    body.destinationKind === null;
  // The Prévia's empty slot: nothing filled in the draft AND nothing saved (a saved banner whose fields were all
  // cleared still draws the card, with placeholders: the preview follows the draft, never the other way round).
  const savedEmpty =
    saved.imageAssetId === null &&
    saved.text === null &&
    saved.label === null &&
    saved.destinationKind === null;
  const previewEmpty = allEmpty && savedEmpty;
  const canSave =
    !pending &&
    !switching &&
    !imageUploading &&
    dirty &&
    !allEmpty &&
    textIssue === null &&
    labelIssue === null &&
    destinationIssue === null;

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
    if (pending || switching) return;
    if (!canSave) {
      // A save attempt shows what is wrong; nothing leaves the form.
      setTextTouched(true);
      setLabelTouched(true);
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
        setImageAssetId(content.imageAssetId);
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
          DESTINATION_WORDS.has(result.word) ||
          IMAGE_WORDS.has(result.word))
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

  // The switch (D-946, D-958): one request at a time, on the SAVED content, at once. The switch is a controlled view of
  // the saved flag, so a refusal leaves it where it was; the API's answer decides, never a client guess.
  const turnOnPossible = isCompleteForSwitchOn(saved);
  const pageOff = enabled && !savedView.showing && savedView.reason === 'page_off';
  const pageOffName = saved.pageKey ? (pageLabels[saved.pageKey] ?? saved.pageKey) : '';
  const toggle = (next: boolean) => {
    if (pending || switching) return;
    startSwitch(async () => {
      let result: SetExplorarBannerEnabledResult;
      try {
        result = await setEnabledAction({ enabled: next });
      } catch {
        result = { ok: false, code: 'failed' };
      }
      if (result.ok) {
        setSavedView(result.view);
        toast.show({ tone: 'success', message: t(next ? 'toast.on' : 'toast.off') });
      } else if (result.code === 'forbidden') {
        toast.show({ tone: 'error', message: ta('forbidden') });
        router.refresh();
      } else {
        toast.show({ tone: 'error', message: t(next ? 'errors.switchOn' : 'errors.switchOff') });
      }
    });
  };

  // A refusal word of the API shows in the same line a local check would; a local error waits for the field to be
  // left (or a save attempt), never while the first characters are typed.
  const shownText =
    refusal === 'text_required'
      ? 'required'
      : refusal === 'text_too_long'
        ? 'tooLong'
        : textTouched
          ? textIssue
          : null;
  const shownLabel =
    refusal === 'label_required'
      ? 'required'
      : refusal === 'label_too_long'
        ? 'tooLong'
        : labelTouched
          ? labelIssue
          : null;
  const textError = shownText ? t(`text.errors.${shownText}`) : undefined;
  const labelError = shownLabel ? t(`label.errors.${shownLabel}`) : undefined;
  const imageError = refusal !== null && IMAGE_WORDS.has(refusal) ? t('image.invalid') : null;
  const textHelperId = `${TEXT_FIELD_ID}-helper`;
  const labelCounterId = `${LABEL_FIELD_ID}-counter`;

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
      <Card className="flex flex-col gap-3 p-4 md:p-6">
        <div className="flex items-center justify-between gap-3">
          <SectionTitle variant="group">{t('switch.label')}</SectionTitle>
          <Switch
            label={t('switch.label')}
            checked={enabled}
            busy={switching || pending}
            disabled={!enabled && !turnOnPossible}
            aria-describedby={SWITCH_STATUS_ID}
            onChange={toggle}
          />
        </div>
        <div id={SWITCH_STATUS_ID} aria-live="polite" className="flex flex-col gap-1">
          <p className="text-xs font-normal text-text-secondary">
            {enabled ? t('status.on') : turnOnPossible ? t('status.off') : t('status.incomplete')}
          </p>
          {dirty ? (
            <p className="text-xs font-normal text-text-secondary">{t('status.unsaved')}</p>
          ) : null}
        </div>
      </Card>
      {pageOff ? (
        <Card
          role="status"
          className="flex items-start gap-3 border-warning/40 bg-warning/10 p-4 md:p-6"
        >
          <TriangleAlert aria-hidden size={20} className="shrink-0 text-warning" />
          <p className="text-sm font-normal text-text">
            {t('notice.pageOff', { page: pageOffName })}
          </p>
        </Card>
      ) : null}
      {/* The Prévia (D-957, UI-D-950): the member's own card in preview mode, fed from the unsaved DRAFT. It is a
          labelled group with no live region (typing is not announced, A-UI-12) and sits outside the padded admin
          cards. The card is inert (a plain div): the destination needs no real address here. */}
      {/* biome-ignore lint/a11y/useSemanticElements: a titled group of a heading, a caption and the card, not a form control set: a fieldset would add a legend and form semantics to an inert preview */}
      <section role="group" aria-label={t('preview.group')} className="flex flex-col gap-2">
        <SectionTitle variant="group">{t('preview.title')}</SectionTitle>
        <p className="text-xs font-normal text-text-tertiary">{t('preview.caption')}</p>
        {previewEmpty ? (
          <EmptyState
            variant="card"
            icon={Megaphone}
            title={t('preview.emptyTitle')}
            body={t('preview.emptyBody')}
          />
        ) : (
          <div data-explorarbanner-preview className="w-full max-w-[360px]">
            <ExplorarBannerCard
              mode="preview"
              view={{
                imageAssetId,
                text: body.text,
                label: body.label,
                href: '',
                external: segment === 'link',
              }}
              imageSrc={imagePreviewUrl}
              newTabLabel={tc('newTab')}
              textPlaceholder={t('preview.textPlaceholder')}
              labelPlaceholder={t('preview.labelPlaceholder')}
            />
          </div>
        )}
      </section>
      <Card className="flex flex-col gap-4 p-4 md:p-6">
        <SectionTitle variant="group">{t('content.title')}</SectionTitle>
        {/* The 16:9 frame (never the 4:1 banner one). No remove control: replacing is always possible, removing is
            not offered because a banner without an image cannot be on (UI-D-947, A-UI-2). */}
        <CoverField
          hook="explorarBanner"
          ratio="video"
          accept={IMAGE_ACCEPT}
          assetId={imageAssetId}
          widths={imageWidths}
          previewUrl={imagePreviewUrl}
          sizes="360px"
          upload={imageUpload}
          error={imageError}
          announced={imageAnnounced}
          sizeHint={<CoverSizeHint kind="explorarBanner" />}
          labels={{
            field: t('image.field'),
            add: t('image.add'),
            change: t('image.change'),
            preview: t('image.preview'),
            progress: (percent) => tm('progress', { percent }),
            processing: tm('photo.preparing'),
            cancel: tm('cancel'),
          }}
          onPick={(file) => void imageUpload.pick(file)}
          onCancel={imageUpload.cancel}
        />
        <div className="flex flex-col gap-2">
          <Textarea
            id={TEXT_FIELD_ID}
            name="text"
            label={t('text.label')}
            rows={3}
            maxLength={EXPLORAR_BANNER_TEXT_MAX}
            value={text}
            counter={{ value: textLength, max: EXPLORAR_BANNER_TEXT_MAX }}
            aria-describedby={[
              `${TEXT_FIELD_ID}-counter`,
              textHelperId,
              textError ? `${TEXT_FIELD_ID}-error` : null,
            ]
              .filter(Boolean)
              .join(' ')}
            onChange={(event) => {
              setText(event.target.value);
              setRefusal(null);
            }}
            onBlur={() => setTextTouched(true)}
            error={textError}
          />
          <p id={textHelperId} className="text-xs text-text-tertiary">
            {t('text.helper')}
          </p>
        </div>
      </Card>
      <Card className="flex flex-col gap-4 p-4 md:p-6">
        <SectionTitle variant="group">{t('button.title')}</SectionTitle>
        <div className="flex flex-col gap-1">
          <Input
            id={LABEL_FIELD_ID}
            name="label"
            label={t('label.label')}
            placeholder={t('label.placeholder')}
            maxLength={EXPLORAR_BANNER_LABEL_MAX}
            value={label}
            aria-describedby={[labelCounterId, labelError ? `${LABEL_FIELD_ID}-error` : null]
              .filter(Boolean)
              .join(' ')}
            onChange={(event) => {
              setLabel(event.target.value);
              setRefusal(null);
            }}
            onBlur={() => setLabelTouched(true)}
            error={labelError}
          />
          <span
            id={labelCounterId}
            aria-live="off"
            className={cn(
              'text-right text-xs tabular-nums',
              labelLength >= EXPLORAR_BANNER_LABEL_MAX ? 'text-danger' : 'text-text-tertiary',
            )}
          >
            {t('label.counter', { count: labelLength, max: EXPLORAR_BANNER_LABEL_MAX })}
          </span>
        </div>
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
