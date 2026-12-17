'use client';

import {
  LOGIN_BACKGROUND_MAX_BYTES,
  LOGIN_BACKGROUND_VIDEO_MIMES,
  type LoginBackground,
  type LoginBackgroundUploadKind,
} from '@rede-social/contracts/branding';
import {
  Button,
  Card,
  ConfirmDialog,
  FileDropZone,
  type FileDropZoneState,
  Input,
  SectionTitle,
  SegmentedControl,
  useToast,
} from '@rede-social/ui';
import { Film, ImageIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef, useState, useTransition } from 'react';
import type {
  completeLoginBackgroundUploadAction,
  removeLoginBackgroundAction,
  saveLoginYoutubeAction,
  startLoginBackgroundUploadAction,
} from '@/app/(app)/configuracoes/marca/actions';
import {
  loginBackgroundUploadErrorKey,
  runLoginBackgroundUpload,
  youtubeBackgroundSrc,
} from '@/lib/login-background';

export interface LoginBackgroundCardProps {
  /** The tenant's saved background (the brand read), `null` when there is none. */
  initial: LoginBackground | null;
  actions: {
    saveYoutube: typeof saveLoginYoutubeAction;
    remove: typeof removeLoginBackgroundAction;
    startUpload: typeof startLoginBackgroundUploadAction;
    completeUpload: typeof completeLoginBackgroundUploadAction;
  };
}

type Mode = 'none' | LoginBackground['type'];

function modeOf(background: LoginBackground | null): Mode {
  return background?.type ?? 'none';
}

const IDLE: { state: FileDropZoneState; progress: number } = { state: 'idle', progress: 0 };

/** What is saved, as the login screen plays it: muted, looping, without controls. */
function Preview({ background }: { background: LoginBackground }) {
  const t = useTranslations('admin.loginBackground.preview');
  const src = background.type === 'youtube' ? youtubeBackgroundSrc(background.videoId) : null;

  return (
    <div className="aspect-video w-full overflow-hidden rounded-xl border border-border bg-bg-secondary">
      {background.type === 'photo' ? (
        // biome-ignore lint/performance/noImgElement: the tenant's own file, shown as uploaded from its project's Storage.
        <img src={background.url} alt={t('photoAlt')} className="h-full w-full object-cover" />
      ) : null}
      {background.type === 'video' ? (
        <video
          src={background.url}
          aria-label={t('videoLabel')}
          muted
          autoPlay
          loop
          playsInline
          className="h-full w-full object-cover"
        />
      ) : null}
      {src ? (
        <iframe
          src={src}
          title={t('youtubeTitle')}
          allow="autoplay; encrypted-media"
          referrerPolicy="strict-origin-when-cross-origin"
          className="h-full w-full border-0"
        />
      ) : null}
    </div>
  );
}

/**
 * The Marca screen's login background section (quick 261217-ody): a title, a short helper, the saved
 * value's preview, the type picker and the control of the picked type. Picking a type writes nothing;
 * only a picked file, "Salvar link" and the confirmed "Remover fundo" do. One upload at a time. The
 * server actions arrive as props (the `DisplayNameCard` pattern) and take no tenant id.
 */
export function LoginBackgroundCard({ initial, actions }: LoginBackgroundCardProps) {
  const t = useTranslations('admin.loginBackground');
  const toast = useToast();
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [mode, setMode] = useState<Mode>(modeOf(initial));
  const [link, setLink] = useState('');
  const [invalidLink, setInvalidLink] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const [zone, setZone] = useState(IDLE);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const uploading = useRef(false);
  const busy = pending || zone.state !== 'idle';

  const applied = (background: LoginBackground | null) => {
    setSaved(background);
    setMode(modeOf(background));
    router.refresh();
  };

  const upload = async (kind: LoginBackgroundUploadKind, file: File) => {
    if (uploading.current) return;
    uploading.current = true;
    setUploadError(null);
    setZone({ state: 'progress', progress: 0 });
    try {
      const outcome = await runLoginBackgroundUpload({
        kind,
        file,
        actions: { start: actions.startUpload, complete: actions.completeUpload },
        onProgress: (progress) => setZone({ state: 'progress', progress }),
        onProcessing: () => setZone({ state: 'processing', progress: 100 }),
      });
      if (outcome.ok) {
        applied(outcome.background);
        toast.show({ tone: 'success', message: t('toast.saved') });
      } else {
        setUploadError(t(loginBackgroundUploadErrorKey(outcome.code, kind)));
      }
    } catch {
      setUploadError(t('errors.generic'));
    } finally {
      uploading.current = false;
      setZone(IDLE);
    }
  };

  const zoneProps = (kind: LoginBackgroundUploadKind) => ({
    state: zone.state,
    progress: zone.progress,
    error: uploadError ?? undefined,
    disabled: pending,
    onFile: (file: File) => void upload(kind, file),
    labels: {
      caption: t(`${kind}.caption`),
      progress: (percent: number) => t('upload.progress', { percent }),
      processing: t('upload.processing'),
    },
  });

  const saveLink = () => {
    const url = link.trim();
    if (!url || pending) return;
    startTransition(async () => {
      try {
        const result = await actions.saveYoutube(url);
        if (result.ok) {
          setLink('');
          applied(result.background);
          toast.show({ tone: 'success', message: t('toast.saved') });
        } else if (result.code === 'invalidYoutubeUrl') {
          setInvalidLink(true);
        } else {
          toast.show({ tone: 'error', message: t('errors.generic') });
        }
      } catch {
        toast.show({ tone: 'error', message: t('errors.generic') });
      }
    });
  };

  const remove = async () => {
    try {
      const result = await actions.remove();
      if (result.ok) {
        applied(result.background);
        toast.show({ tone: 'success', message: t('toast.removed') });
      } else {
        toast.show({ tone: 'error', message: t('errors.remove') });
      }
    } catch {
      toast.show({ tone: 'error', message: t('errors.remove') });
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-4 md:p-6">
      <SectionTitle variant="micro">{t('title')}</SectionTitle>
      <p className="text-xs text-text-tertiary">{t('helper')}</p>

      <div className="flex flex-col gap-2">
        <p className="text-sm text-text-secondary">{t('preview.title')}</p>
        {saved ? (
          <Preview background={saved} />
        ) : (
          <p className="text-sm text-text">{t('preview.none')}</p>
        )}
      </div>

      <SegmentedControl
        label={t('options.label')}
        options={[
          { value: 'none', label: t('options.none') },
          { value: 'photo', label: t('options.photo') },
          { value: 'video', label: t('options.video') },
          { value: 'youtube', label: t('options.youtube') },
        ]}
        value={mode}
        onChange={(value) => {
          setMode(value as Mode);
          setUploadError(null);
        }}
        disabled={busy}
        wrap
      />

      {mode === 'none' && saved ? <p className="text-sm text-text-secondary">{t('keep')}</p> : null}

      {mode === 'photo' ? (
        <div className="flex flex-col gap-2">
          {/* The card owns the verdict: another format or an over-cap photo is re-encoded, not refused. */}
          <FileDropZone
            id="login-background-photo"
            {...zoneProps('photo')}
            accept="image/*"
            screen={false}
            icon={ImageIcon}
          />
          <p className="text-xs text-text-tertiary">{t('photo.hint')}</p>
        </div>
      ) : null}

      {mode === 'video' ? (
        <div className="flex flex-col gap-2">
          <FileDropZone
            id="login-background-video"
            {...zoneProps('video')}
            accept={LOGIN_BACKGROUND_VIDEO_MIMES.join(',')}
            maxBytes={LOGIN_BACKGROUND_MAX_BYTES.video}
            onReject={(reason) => setUploadError(t(loginBackgroundUploadErrorKey(reason, 'video')))}
            icon={Film}
          />
          <p className="text-xs text-text-tertiary">{t('video.hint')}</p>
        </div>
      ) : null}

      {mode === 'youtube' ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            saveLink();
          }}
        >
          <Input
            id="login-background-youtube"
            type="url"
            inputMode="url"
            label={t('youtube.label')}
            placeholder={t('youtube.placeholder')}
            value={link}
            maxLength={500}
            error={invalidLink ? t('errors.invalidYoutubeUrl') : undefined}
            onChange={(event) => {
              setLink(event.target.value);
              setInvalidLink(false);
            }}
          />
          <p className="text-xs text-text-tertiary">{t('youtube.hint')}</p>
          <Button type="submit" variant="secondary" disabled={!link.trim()} loading={pending}>
            {pending ? t('youtube.saving') : t('youtube.save')}
          </Button>
        </form>
      ) : null}

      {saved ? (
        <Button variant="secondary" disabled={busy} onClick={() => setConfirming(true)}>
          {t('remove.action')}
        </Button>
      ) : null}

      <ConfirmDialog
        open={confirming}
        title={t('remove.title')}
        body={t('remove.body')}
        confirmLabel={t('remove.confirm')}
        cancelLabel={t('remove.cancel')}
        tone="danger"
        onConfirm={async () => {
          await remove();
          setConfirming(false);
        }}
        onClose={() => setConfirming(false)}
      />
    </Card>
  );
}
