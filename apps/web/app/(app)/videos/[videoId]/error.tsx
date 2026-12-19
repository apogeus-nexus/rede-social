'use client';

import { Button, EmptyState, PageHeader } from '@rede-social/ui';
import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

/**
 * `/videos/{id}` segment error boundary (Phase 12.12 plan 10, VID-32; UI-D-1020, E4): a failed read of the record (the
 * API's 404 is `notFound()`, a refusal redirects) draws the back-only header and the shipped card "Não foi possível
 * carregar o vídeo. Tente novamente." with the boundary's `retry`. Only the digest is logged, never a title or an id.
 */
export default function VideoError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations('videos.member');

  useEffect(() => {
    console.error('videos.page_segment_error', { digest: error.digest });
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <PageHeader backHref="/videos" backLabel={t('back')} className="md:static md:px-0" />
      <div className="px-4">
        <EmptyState
          variant="card"
          icon={CircleAlert}
          data-videos-page-error
          title={t('page.error')}
          action={
            <Button variant="outline" onClick={retry}>
              {t('errors.retry')}
            </Button>
          }
        />
      </div>
    </div>
  );
}
