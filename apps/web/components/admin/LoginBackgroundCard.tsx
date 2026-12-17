'use client';

import type { LoginBackground } from '@rede-social/contracts/branding';
import {
  Button,
  Card,
  ConfirmDialog,
  Input,
  SectionTitle,
  SegmentedControl,
  useToast,
} from '@rede-social/ui';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import type {
  removeLoginBackgroundAction,
  saveLoginYoutubeAction,
} from '@/app/(app)/configuracoes/marca/actions';
import { youtubeBackgroundSrc } from '@/lib/login-background';

export interface LoginBackgroundCardProps {
  /** The tenant's saved background (the brand read), `null` when there is none. */
  initial: LoginBackground | null;
  actions: {
    saveYoutube: typeof saveLoginYoutubeAction;
    remove: typeof removeLoginBackgroundAction;
  };
}

type Mode = 'none' | 'youtube';

function modeOf(background: LoginBackground | null): Mode {
  return background?.type === 'youtube' ? 'youtube' : 'none';
}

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
 * only "Salvar link" and the confirmed "Remover fundo" do. The server actions arrive as props (the
 * `DisplayNameCard` pattern) and take no tenant id.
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

  const applied = (background: LoginBackground | null) => {
    setSaved(background);
    setMode(modeOf(background));
    router.refresh();
  };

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
          { value: 'youtube', label: t('options.youtube') },
        ]}
        value={mode}
        onChange={(value) => setMode(value as Mode)}
        disabled={pending}
        wrap
      />

      {mode === 'none' && saved ? <p className="text-sm text-text-secondary">{t('keep')}</p> : null}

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
        <Button variant="secondary" disabled={pending} onClick={() => setConfirming(true)}>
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
