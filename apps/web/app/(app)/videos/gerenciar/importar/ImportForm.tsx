'use client';

import { parseYouTubeVideoId } from '@rede-social/contracts/youtube';
import { Button, Card, cn, Input, SectionTitle, Skeleton, useToast } from '@rede-social/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useOffline } from 'next/offline';
import { useTranslations } from 'next-intl';
import { useRef, useState, useTransition } from 'react';
import { YouTubeCover } from '@/components/videos/YouTubeCover';
import type { VideoRefusal } from '@/lib/videos-manage';
import type { importLongVideoAction, readYouTubeLinkAction } from './actions';

export interface ImportFormProps {
  readAction: typeof readYouTubeLinkAction;
  importAction: typeof importLongVideoAction;
}

/** What one read of a link left on the screen. */
type Preview = {
  videoId: string;
  title: string | null;
  channelName: string | null;
  couldNotRead: boolean;
  duplicate: { id: string; kind: 'long' | 'short'; postId?: string } | null;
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
const TITLE_ID = 'video-import-title';

/** Characters of a string the way the API counts them: Unicode code points. */
const codePoints = (value: string): number => [...value].length;
const TITLE_MAX = 100;

const DESTINATIONS_SECTION_ONLY = { section: true, lessons: [], lives: [], events: [] };

/**
 * The import screen (Phase 12.12 plan 11, VID-33; D-988, D-989, UI-D-1039, UI-D-1040): ONE progressive screen whose
 * cards appear only when the card above is complete. NOTHING is written until "Importar vídeo".
 *
 * Step 1 reads the link: it is checked with the shared `parseYouTubeVideoId` BEFORE any request, and the server action
 * checks it again. The preview is built only from the id the read answers (never from the typed text). A read that
 * failed for a reason that is not the video does not block: the cover from the id, the notice and an empty required
 * title. A failed write keeps every typed value.
 */
export function ImportForm({ readAction, importAction }: ImportFormProps) {
  const t = useTranslations('admin.videosImport');
  const tf = useTranslations('admin.videosForm');
  const ta = useTranslations('admin.errors');
  const toast = useToast();
  const router = useRouter();
  const offline = useOffline();

  const [link, setLink] = useState('');
  const [line, setLine] = useState<LinkLine | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [title, setTitle] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [reading, startReading] = useTransition();
  const [submitting, startSubmit] = useTransition();
  // A new lookup, or a typed change of the link, makes every older answer stale.
  const sequence = useRef(0);

  const titleCount = codePoints(title.trim());
  const titleRequired = titleCount === 0;
  const titleTooLong = titleCount > TITLE_MAX;
  const titleValid = !titleRequired && !titleTooLong;
  const canSubmit = preview !== null && preview.duplicate === null && titleValid && !offline;

  const changeLink = (value: string) => {
    sequence.current += 1;
    setLink(value);
    setLine(null);
    setPreview(null);
    setTitle('');
    setTitleTouched(false);
  };

  const search = () => {
    if (reading || offline) return;
    const videoId = parseYouTubeVideoId(link);
    sequence.current += 1;
    const mine = sequence.current;
    setPreview(null);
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
          duplicate: read.duplicate ?? null,
        });
        setTitle(readTitle ?? '');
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
          duplicate: null,
        });
        setTitle('');
      }
    });
  };

  const submit = () => {
    if (!canSubmit || submitting || preview === null) return;
    startSubmit(async () => {
      const res = await importAction({
        videoId: preview.videoId,
        title: title.trim(),
        destinations: DESTINATIONS_SECTION_ONLY,
      });
      if (res.ok) {
        toast.show({ tone: 'success', message: t('toast.imported') });
        router.push(`/videos/gerenciar/${res.id}`);
        return;
      }
      if (res.code === 'forbidden') {
        toast.show({ tone: 'error', message: ta('forbidden') });
      } else {
        toast.show({ tone: 'error', message: t('errors.import') });
      }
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
          <SectionTitle as="h2" variant="group">
            {t('cards.details')}
          </SectionTitle>
          <div className="flex flex-col gap-2">
            <Input
              id={TITLE_ID}
              label={tf('title.label')}
              value={title}
              maxLength={TITLE_MAX}
              error={
                titleTooLong
                  ? tf('title.tooLong')
                  : titleTouched && titleRequired
                    ? tf('title.required')
                    : undefined
              }
              onBlur={() => setTitleTouched(true)}
              onChange={(event) => setTitle(event.target.value)}
            />
            <p
              aria-live="off"
              className={cn(
                'text-right text-xs font-normal tabular-nums text-text-tertiary',
                titleCount >= TITLE_MAX && 'text-danger',
              )}
            >
              {tf('title.counter', { n: titleCount, max: TITLE_MAX })}
            </p>
          </div>
        </Card>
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
