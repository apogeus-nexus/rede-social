'use client';

import { Button, EmptyState, PageHeader } from '@rede-social/ui';
import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

/**
 * `/videos` segment error boundary (Phase 12.12 plan 10, VID-32; UI-D-1017, E3): an UNEXPECTED failure of the
 * route's render (a missing module answers `notFound()` and a refusal redirects, neither reaches here) draws the
 * header and the shipped card "Não foi possível carregar os vídeos. Tente novamente." with a retry. Only the digest
 * is logged, never a title. Next 16.3's `retry` re-fetches and re-renders the segment's children.
 */
export default function VideosError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations('videos.member');

  useEffect(() => {
    console.error('videos.list_segment_error', { digest: error.digest });
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4">
      <PageHeader
        title={t('title')}
        backHref="/inicio"
        backLabel={t('back')}
        className="md:static md:px-0"
      />
      <div className="px-4">
        <EmptyState
          variant="card"
          icon={CircleAlert}
          data-videos-error
          title={t('errors.list')}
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
