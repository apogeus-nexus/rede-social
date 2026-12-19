'use client';

import type { DestinationsView, ManageVideoDetail } from '@rede-social/module-videos/contracts';
import { Button, Card, ConfirmDialog, cn, SectionTitle, Switch, useToast } from '@rede-social/ui';
import { ExternalLink, Trash2, TriangleAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef, useState, useTransition } from 'react';
import { DestinationsEditor } from '@/components/videos/manage/DestinationsEditor';
import {
  type DestinationsState,
  destinationsStateFromView,
  hasAnyDestination,
  toDestinationsBody,
} from '@/components/videos/manage/destinations-state';
import {
  descriptionState,
  titleState,
  VideoDetailsFields,
} from '@/components/videos/manage/VideoDetailsFields';
import { YouTubeCover } from '@/components/videos/YouTubeCover';
import { youtubeWatchUrl } from '@/lib/videos-manage-view';
import type { loadTargetsAction } from '../targets-action';
import type { deleteVideoAction, recheckVideoAction, saveVideoAction } from './actions';

export interface EditFormProps {
  /** The library video as the API answered it (a long video: a Short is edited as its post). */
  item: ManageVideoDetail;
  /** Where the video appears today, with the labels the editor draws. */
  destinations: DestinationsView;
  saveAction: typeof saveVideoAction;
  recheckAction: typeof recheckVideoAction;
  deleteAction: typeof deleteVideoAction;
  loadTargets: typeof loadTargetsAction;
}

const ALERT_ID = 'video-edit-unavailable';

/**
 * The edit screen of a library video (Phase 12.12 plan 12, VID-33; D-990, D-992, D-994, D-1000, UI-D-1046,
 * UI-D-1047, UI-D-1048; E13): the cover with the saved title and the "Abrir no YouTube" link, the unavailable alert
 * with its "Verificar de novo", then the cards "Detalhes", "Onde aparece" and "Destaque" and the one save button.
 *
 * The kind is fixed once saved (D-990), so there is no kind control and the save sends exactly four things: the title,
 * the description, the destinations and the featured flag. The server re-checks availability on its own; the recheck
 * button only ASKS and the answer decides what the screen says, never a client guess. A failed save keeps every typed
 * value; a successful one re-seeds the destinations and the featured flag from what the server answered. The watch
 * address is built only by `youtubeWatchUrl` from the stored id.
 */
export function EditForm({
  item,
  destinations,
  saveAction,
  recheckAction,
  deleteAction,
  loadTargets,
}: EditFormProps) {
  const t = useTranslations('admin.videosManage');
  const ta = useTranslations('admin.errors');
  const toast = useToast();
  const router = useRouter();

  const [title, setTitle] = useState(item.title);
  const [savedTitle, setSavedTitle] = useState(item.title);
  const [titleTouched, setTitleTouched] = useState(false);
  const [description, setDescription] = useState(item.description ?? '');
  const [state, setState] = useState<DestinationsState>(() =>
    destinationsStateFromView(destinations),
  );
  const [featured, setFeatured] = useState(destinations.section && destinations.featured);
  const [flagged, setFlagged] = useState(item.unavailable === true);
  const [seenItem, setSeenItem] = useState(item);
  const [saving, startSave] = useTransition();
  const [rechecking, startRecheck] = useTransition();
  const [removeOpen, setRemoveOpen] = useState(false);
  const busy = useRef(false);
  const removing = useRef(false);

  // A refresh hands over a new item: the server decides whether the video is still flagged.
  if (seenItem !== item) {
    setSeenItem(item);
    setFlagged(item.unavailable === true);
  }

  const titleInfo = titleState(title);
  const descriptionInfo = descriptionState(description);
  const canSave =
    titleInfo.valid && !descriptionInfo.tooLong && hasAnyDestination(state) && !saving;
  const watchUrl = youtubeWatchUrl(item.videoId);

  const setSectionAware = (next: DestinationsState) => {
    // Turning the Section off resets the flag; turning it back on starts it off again.
    if (!next.section) setFeatured(false);
    setState(next);
  };

  const failure = (code: string | null) => {
    toast.show({
      tone: 'error',
      message: code === 'forbidden' ? ta('forbidden') : t('toast.saveFailed'),
    });
  };

  const save = () => {
    if (!canSave || busy.current) return;
    busy.current = true;
    const body = {
      title: title.trim(),
      description: description.trim(),
      destinations: toDestinationsBody(state),
      featured: featured && state.section,
    };
    startSave(async () => {
      try {
        const res = await saveAction(item.id, body);
        if (!res.ok) {
          failure(res.code);
          return;
        }
        setSavedTitle(body.title);
        setTitle(body.title);
        setDescription(body.description);
        setState(destinationsStateFromView(res.destinations));
        setFeatured(res.destinations.section && res.destinations.featured);
        toast.show({ tone: 'success', message: t('toast.saved') });
        router.refresh();
      } catch {
        failure(null);
      } finally {
        busy.current = false;
      }
    });
  };

  const recheck = () => {
    if (rechecking) return;
    startRecheck(async () => {
      try {
        const res = await recheckAction(item.id);
        if (res.ok && res.status === 'ok') {
          setFlagged(false);
          toast.show({ tone: 'success', message: t('toast.recheckOk') });
        } else if (res.ok && res.status === 'still_unavailable') {
          toast.show({ tone: 'info', message: t('toast.recheckStill') });
        } else {
          toast.show({ tone: 'error', message: t('toast.recheckFailed') });
        }
      } catch {
        toast.show({ tone: 'error', message: t('toast.recheckFailed') });
      }
    });
  };

  /** The confirmed removal: the dialog owns the pending state, so this has none of its own. */
  const remove = async () => {
    if (removing.current) return;
    removing.current = true;
    try {
      const res = await deleteAction(item.id);
      if (!res.ok) {
        toast.show({
          tone: 'error',
          message: res.code === 'forbidden' ? ta('forbidden') : t('toast.removeFailed'),
        });
        return;
      }
      toast.show({ tone: 'success', message: t('toast.removed') });
      router.push('/videos/gerenciar');
    } finally {
      removing.current = false;
    }
  };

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
        <div className={cn('aspect-video overflow-hidden rounded-xl', flagged && 'opacity-60')}>
          <YouTubeCover videoId={item.videoId} size="maxresdefault" />
        </div>
        <p className="break-words text-base font-bold text-text">{savedTitle}</p>
        {watchUrl ? (
          <a
            href={watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-bold text-brand underline"
          >
            <ExternalLink aria-hidden size={16} />
            {t('edit.openYoutube')}
            <span className="sr-only"> {t('edit.opensNewTab')}</span>
          </a>
        ) : null}
        {flagged ? (
          <div
            id={ALERT_ID}
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3"
          >
            <p className="flex items-start gap-2 text-sm text-text">
              <TriangleAlert aria-hidden size={18} className="mt-0.5 shrink-0 text-warning" />
              <span>{t('edit.alert')}</span>
            </p>
            <Button
              type="button"
              variant="outline"
              loading={rechecking}
              aria-describedby={ALERT_ID}
              onClick={recheck}
            >
              {rechecking ? t('edit.rechecking') : t('edit.recheck')}
            </Button>
          </div>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-3 p-4 md:p-6">
        <SectionTitle as="h2" variant="group">
          {t('edit.cards.details')}
        </SectionTitle>
        <VideoDetailsFields
          kind="long"
          idPrefix="video-edit"
          title={title}
          onTitleChange={setTitle}
          onTitleBlur={() => setTitleTouched(true)}
          titleTouched={titleTouched}
          description={description}
          onDescriptionChange={setDescription}
          caption=""
          onCaptionChange={() => undefined}
          disabled={saving}
        />
      </Card>

      <Card className="flex flex-col gap-3 p-4 md:p-6">
        <SectionTitle as="h2" variant="group">
          {t('edit.cards.destinations')}
        </SectionTitle>
        <DestinationsEditor
          state={state}
          onChange={setSectionAware}
          loadTargets={loadTargets}
          disabled={saving}
        />
      </Card>

      {state.section ? (
        <Card className="flex flex-col gap-3 p-4 md:p-6">
          <SectionTitle as="h2" variant="group">
            {t('edit.cards.featured')}
          </SectionTitle>
          <div className="flex flex-row items-start gap-3">
            <p
              id="video-edit-featured-helper"
              className="min-w-0 flex-1 text-xs font-normal leading-snug text-text-tertiary"
            >
              {t('edit.featured.helper')}
            </p>
            <Switch
              checked={featured}
              onChange={setFeatured}
              label={t('edit.featured.label')}
              aria-describedby="video-edit-featured-helper"
              disabled={saving}
              className="mt-0.5"
            />
          </div>
        </Card>
      ) : null}

      <div className="flex flex-col gap-3">
        <Button type="submit" fullWidth loading={saving} disabled={!canSave}>
          {t('edit.save')}
        </Button>
        <Button
          type="button"
          variant="outline"
          fullWidth
          disabled={saving}
          className="border-danger/40 text-danger"
          onClick={() => setRemoveOpen(true)}
        >
          <Trash2 aria-hidden size={18} />
          {t('remove.button')}
        </Button>
      </div>

      <ConfirmDialog
        open={removeOpen}
        tone="danger"
        icon={Trash2}
        title={t('remove.title')}
        body={t('remove.body', { n: item.linkRows.length })}
        confirmLabel={t('remove.confirm')}
        cancelLabel={t('remove.cancel')}
        onConfirm={remove}
        onClose={() => setRemoveOpen(false)}
        onError={() => toast.show({ tone: 'error', message: t('toast.removeFailed') })}
      />
    </form>
  );
}
