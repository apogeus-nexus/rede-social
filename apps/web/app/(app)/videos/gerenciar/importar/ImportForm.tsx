'use client';

import { parseYouTubeVideoId } from '@rede-social/contracts/youtube';
import { type CommunityPickerRow, CommunityPickerSheet } from '@rede-social/module-communities/ui';
import { FEED_MAX_CAPTION } from '@rede-social/module-feed/contracts';
import {
  Button,
  Card,
  Input,
  SectionTitle,
  SegmentedControl,
  Skeleton,
  StatusPill,
  useToast,
} from '@rede-social/ui';
import { Check, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useOffline } from 'next/offline';
import { useTranslations } from 'next-intl';
import { useRef, useState, useTransition } from 'react';
import { PickerDefaultRow } from '@/components/communities/PickerDefaultRow';
import { DestinationsEditor } from '@/components/videos/manage/DestinationsEditor';
import {
  emptyDestinations,
  hasAnyDestination,
  toDestinationsBody,
} from '@/components/videos/manage/destinations-state';
import {
  descriptionState,
  titleState,
  VideoDetailsFields,
} from '@/components/videos/manage/VideoDetailsFields';
import { YouTubeCover } from '@/components/videos/YouTubeCover';
import type { VideoRefusal } from '@/lib/videos-manage';
import type { loadTargetsAction } from '../targets-action';
import type { importLongVideoAction, publishShortAction, readYouTubeLinkAction } from './actions';

/** One community the admin may publish a Short in (the page filters by `viewer.actions.post`). */
export type ImportCommunity = {
  id: string;
  name: string;
  coverAssetId: string | null;
  coverVariantWidths: readonly number[];
};

export interface ImportFormProps {
  readAction: typeof readYouTubeLinkAction;
  importAction: typeof importLongVideoAction;
  publishAction: typeof publishShortAction;
  /** The destinations picker's loader: the lessons, lives or events a long video may be attached to. */
  loadTargets: typeof loadTargetsAction;
  /** The viewer holds `feed.post.create`: without it the Short option is not drawn at all. */
  canShort: boolean;
  /** The tenant's communities for a Short, or `null` when the `communities` module is off (no row at all). */
  communities: readonly ImportCommunity[] | null;
}

type Kind = 'long' | 'short';

/** What one read of a link left on the screen. */
type Preview = {
  videoId: string;
  title: string | null;
  channelName: string | null;
  couldNotRead: boolean;
  suggestedKind: Kind;
  certainty: 'url' | 'probe' | 'none';
  duplicate: { id: string; kind: Kind; postId?: string } | null;
};

/** The refusals that stop at the link card and show their own line (UI-D-1040). */
type LinkLine = 'invalid_link' | 'not_found' | 'embedding_off';
const LINK_LINES: ReadonlySet<VideoRefusal> = new Set<VideoRefusal>([
  'invalid_link',
  'not_found',
  'embedding_off',
]);

const LINK_ID = 'video-import-link';
const LINK_HELPER_ID = 'video-import-link-helper';
const LINK_LINE_ID = 'video-import-link-line';
const KIND_HEADING_ID = 'video-import-kind-heading';

/**
 * The import screen (Phase 12.12 plan 11, VID-33; D-988, D-989, D-990, UI-D-1039 to UI-D-1042, UI-D-1045, UI-D-1038):
 * ONE progressive screen whose cards appear only when the card above is complete. NOTHING is written until
 * "Importar vídeo".
 *
 * Step 1 reads the link: it is checked with the shared `parseYouTubeVideoId` BEFORE any request, and the server action
 * checks it again. The preview is built only from the id the read answers (or, when the read failed for a reason that
 * is not the video, the id the SAME parser took from the link just typed); a new lookup or any edit of the link drops
 * the previous read, so a stale id is never kept. Step 2 is the kind (the server's suggestion preselected; the Short
 * option exists only for a viewer who may publish posts). Step 3 is the shared details fields. A failed write keeps
 * every typed value and toasts; a duplicate raced in between is re-read to learn where "Abrir" goes.
 */
export function ImportForm({
  readAction,
  importAction,
  publishAction,
  loadTargets,
  canShort,
  communities,
}: ImportFormProps) {
  const t = useTranslations('admin.videosImport');
  const tf = useTranslations('admin.videosForm');
  const tc = useTranslations('communities');
  const ta = useTranslations('admin.errors');
  const toast = useToast();
  const router = useRouter();
  const offline = useOffline();

  const [link, setLink] = useState('');
  const [line, setLine] = useState<LinkLine | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [kind, setKind] = useState<Kind>('long');
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [caption, setCaption] = useState('');
  const [communityId, setCommunityId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [destinations, setDestinations] = useState(() => emptyDestinations(true));
  const [reading, startReading] = useTransition();
  const [submitting, startSubmit] = useTransition();
  // A new lookup, or a typed change of the link, makes every older answer stale.
  const sequence = useRef(0);

  const titleInfo = titleState(title);
  const descriptionInfo = descriptionState(description);
  const detailsValid =
    kind === 'long'
      ? titleInfo.valid && !descriptionInfo.tooLong && hasAnyDestination(destinations)
      : caption.trim().length <= FEED_MAX_CAPTION;
  const canSubmit = preview !== null && preview.duplicate === null && detailsValid && !offline;

  const reset = () => {
    setPreview(null);
    setTitle('');
    setTitleTouched(false);
    setDescription('');
    setCaption('');
    setCommunityId(null);
    setKind('long');
    setDestinations(emptyDestinations(true));
  };

  const changeLink = (value: string) => {
    sequence.current += 1;
    setLink(value);
    setLine(null);
    reset();
  };

  const search = () => {
    if (reading || offline) return;
    const videoId = parseYouTubeVideoId(link);
    sequence.current += 1;
    const mine = sequence.current;
    reset();
    if (videoId === null) {
      setLine('invalid_link');
      return;
    }
    setLine(null);
    startReading(async () => {
      const res = await readAction(link);
      if (mine !== sequence.current) return;
      if (res.ok) {
        const read = res.read;
        const readTitle = read.titleUnavailable ? null : (read.title ?? null);
        setPreview({
          videoId: read.videoId,
          title: readTitle,
          channelName: read.channelName ?? null,
          couldNotRead: readTitle === null,
          suggestedKind: read.suggestedKind,
          certainty: read.certainty,
          duplicate: read.duplicate ?? null,
        });
        setTitle(readTitle ?? '');
        setKind(canShort && read.suggestedKind === 'short' ? 'short' : 'long');
        return;
      }
      if (LINK_LINES.has(res.code)) {
        setLine(res.code as LinkLine);
      } else if (res.code === 'forbidden') {
        toast.show({ tone: 'error', message: ta('forbidden') });
      } else {
        // A failure that is not the video (network, the service, the limiter) never blocks: the id parsed above
        // draws the cover and the admin types the title.
        setPreview({
          videoId,
          title: null,
          channelName: null,
          couldNotRead: true,
          suggestedKind: 'long',
          certainty: 'none',
          duplicate: null,
        });
      }
    });
  };

  /** A write that answered a refusal: every typed value stays; a duplicate is re-read to learn where it lives. */
  const refused = async (code: VideoRefusal, current: Preview) => {
    if (code === 'forbidden') {
      toast.show({ tone: 'error', message: ta('forbidden') });
      return;
    }
    if (code === 'already_imported') {
      const again = await readAction(link);
      if (again.ok && again.read.duplicate) {
        setPreview({ ...current, duplicate: again.read.duplicate });
        return;
      }
    }
    toast.show({ tone: 'error', message: t('errors.import') });
  };

  const submit = () => {
    if (!canSubmit || submitting || preview === null) return;
    const current = preview;
    startSubmit(async () => {
      const res =
        kind === 'long'
          ? await importAction({
              videoId: current.videoId,
              title: title.trim(),
              ...(description.trim() ? { description: description.trim() } : {}),
              destinations: toDestinationsBody(destinations),
            })
          : await publishAction({
              videoId: current.videoId,
              ...(caption.trim() ? { caption: caption.trim() } : {}),
              ...(communityId ? { communityId } : {}),
            });
      if (!res.ok) {
        await refused(res.code, current);
        return;
      }
      toast.show({ tone: 'success', message: t('toast.imported') });
      router.push(kind === 'long' ? `/videos/gerenciar/${res.id}` : `/post/${res.id}`);
    });
  };

  const lineMessage = line
    ? t(
        line === 'invalid_link'
          ? 'refusal.invalid'
          : line === 'not_found'
            ? 'refusal.notFound'
            : 'refusal.embeddingOff',
      )
    : null;

  const pickerRows: CommunityPickerRow[] = (communities ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    coverAssetId: item.coverAssetId,
    coverVariantWidths: item.coverVariantWidths,
    coverAlt: tc('picker.cover', { community: item.name }),
  }));
  const chosenCommunity = pickerRows.find((row) => row.id === communityId);
  const showSuggested = canShort && preview !== null && preview.certainty !== 'none';

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Card className="flex flex-col gap-3 p-4 md:p-6">
        <SectionTitle as="h2" variant="group">
          {t('cards.link')}
        </SectionTitle>
        <div className="flex flex-col gap-2 min-[360px]:flex-row min-[360px]:items-end">
          <Input
            id={LINK_ID}
            type="url"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            label={t('link.label')}
            placeholder={t('link.placeholder')}
            value={link}
            aria-describedby={[LINK_HELPER_ID, lineMessage ? LINK_LINE_ID : null]
              .filter(Boolean)
              .join(' ')}
            containerClassName="min-w-0 flex-1"
            onChange={(event) => changeLink(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                search();
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            loading={reading}
            disabled={offline || link.trim() === ''}
            onClick={search}
          >
            {reading ? t('link.searching') : t('link.search')}
          </Button>
        </div>
        <p id={LINK_HELPER_ID} className="text-xs font-normal text-text-tertiary">
          {t('link.helper')}
        </p>
        {offline ? (
          <p role="status" className="text-xs font-normal text-text-secondary">
            {t('offline')}
          </p>
        ) : null}
        {lineMessage ? (
          <p id={LINK_LINE_ID} role="alert" className="text-sm text-danger">
            {lineMessage}
          </p>
        ) : null}
        {reading ? (
          <div aria-hidden>
            <Skeleton variant="rect" className="aspect-video h-auto" />
          </div>
        ) : null}
        {preview && !reading ? (
          <div className="flex flex-col gap-2">
            <div className="aspect-video overflow-hidden rounded-xl">
              <YouTubeCover videoId={preview.videoId} size="maxresdefault" />
            </div>
            {preview.title ? (
              <p className="break-words text-base font-bold text-text">{preview.title}</p>
            ) : null}
            {preview.channelName ? (
              <p className="break-words text-xs font-normal text-text-secondary">
                {t('preview.channel', { name: preview.channelName })}
              </p>
            ) : null}
            {preview.couldNotRead ? (
              <p role="status" className="text-sm font-normal text-text-secondary">
                {t('preview.couldNotRead')}
              </p>
            ) : null}
            {preview.duplicate ? (
              <p role="status" className="flex flex-wrap items-center gap-2 text-sm text-text">
                <span>{t('preview.duplicate')}</span>
                <Link
                  href={
                    preview.duplicate.kind === 'short' && preview.duplicate.postId
                      ? `/post/${preview.duplicate.postId}`
                      : `/videos/gerenciar/${preview.duplicate.id}`
                  }
                  className="font-bold text-brand underline"
                >
                  {t('preview.open')}
                </Link>
              </p>
            ) : null}
          </div>
        ) : null}
      </Card>

      {preview && !preview.duplicate ? (
        <Card className="flex flex-col gap-3 p-4 md:p-6">
          <SectionTitle as="h2" variant="group" id={KIND_HEADING_ID}>
            {t('cards.kind')}
          </SectionTitle>
          {canShort ? (
            <>
              <SegmentedControl
                labelId={KIND_HEADING_ID}
                options={[
                  { value: 'long', label: t('kind.long') },
                  { value: 'short', label: t('kind.short') },
                ]}
                value={kind}
                onChange={(value) => setKind(value === 'short' ? 'short' : 'long')}
              />
              {showSuggested ? (
                <div aria-hidden className="grid grid-cols-2 gap-1 px-1">
                  <div className="flex justify-center">
                    {preview.suggestedKind === 'long' ? (
                      <StatusPill tone="brand">{t('kind.suggested')}</StatusPill>
                    ) : null}
                  </div>
                  <div className="flex justify-center">
                    {preview.suggestedKind === 'short' ? (
                      <StatusPill tone="brand">{t('kind.suggested')}</StatusPill>
                    ) : null}
                  </div>
                </div>
              ) : null}
              <p className="text-xs font-normal text-text-secondary">
                {t(kind === 'long' ? 'kind.helperLong' : 'kind.helperShort')}
              </p>
            </>
          ) : (
            <p className="text-sm font-normal text-text-secondary">{t('kind.longOnly')}</p>
          )}
        </Card>
      ) : null}

      {preview && !preview.duplicate ? (
        <Card className="flex flex-col gap-3 p-4 md:p-6">
          <SectionTitle as="h2" variant="group">
            {t('cards.details')}
          </SectionTitle>
          <VideoDetailsFields
            kind={kind}
            idPrefix="video-import"
            title={title}
            onTitleChange={setTitle}
            onTitleBlur={() => setTitleTouched(true)}
            titleTouched={titleTouched}
            description={description}
            onDescriptionChange={setDescription}
            caption={caption}
            onCaptionChange={setCaption}
            disabled={submitting}
          >
            {communities !== null ? (
              <div className="flex flex-col gap-2">
                <span className="text-sm font-normal text-text-secondary">
                  {tf('community.label')}
                </span>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-label={tf('community.open')}
                  disabled={submitting}
                  onClick={() => setPickerOpen(true)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-border bg-bg-input px-4 py-2 text-left text-base text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <span className="min-w-0 truncate">
                    {chosenCommunity?.name ?? tf('community.none')}
                  </span>
                  <ChevronDown aria-hidden size={18} className="shrink-0 text-text-tertiary" />
                </button>
              </div>
            ) : null}
          </VideoDetailsFields>
        </Card>
      ) : null}

      {preview && !preview.duplicate && kind === 'long' ? (
        <Card className="flex flex-col gap-3 p-4 md:p-6">
          <SectionTitle as="h2" variant="group">
            {tf('destinations.title')}
          </SectionTitle>
          <DestinationsEditor
            state={destinations}
            onChange={setDestinations}
            loadTargets={loadTargets}
            disabled={submitting}
          />
        </Card>
      ) : null}

      {kind === 'short' && communities !== null ? (
        <CommunityPickerSheet
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          title={tf('community.sheetTitle')}
          rows={pickerRows}
          rowLabel={(row) => tf('community.row', { name: row.name })}
          trailing={(row) =>
            row.id === communityId ? (
              <Check aria-label={tc('picker.selected')} size={20} className="text-brand" />
            ) : null
          }
          onSelect={(row) => {
            setCommunityId(row.id);
            setPickerOpen(false);
          }}
          leadingRow={
            <PickerDefaultRow
              label={tf('community.none')}
              selected={communityId === null}
              selectedLabel={tc('picker.selected')}
              onSelect={() => {
                setCommunityId(null);
                setPickerOpen(false);
              }}
            />
          }
        />
      ) : null}

      {preview && !preview.duplicate ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-col-reverse gap-3 min-[360px]:flex-row">
            <Button
              type="button"
              variant="outline"
              fullWidth
              onClick={() => router.push('/videos/gerenciar')}
            >
              {t('actions.cancel')}
            </Button>
            <Button type="submit" fullWidth loading={submitting} disabled={!canSubmit}>
              {submitting ? t('actions.submitting') : t('actions.submit')}
            </Button>
          </div>
          {offline ? (
            <p role="status" className="text-xs font-normal text-text-secondary">
              {t('offline')}
            </p>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
