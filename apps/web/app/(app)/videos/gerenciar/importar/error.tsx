'use client';

import { Button, EmptyState, PageHeader } from '@rede-social/ui';
import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

/**
 * `/videos/gerenciar/importar` segment error boundary (UI-D-1039, UIC-E12 error): an UNEXPECTED failure of the
 * route's render (a refusal redirects or answers `notFound()`, never reaches here) draws the header and the shipped
 * card with a retry. Only the digest is logged, never a link or a title. Next 16.3's `retry` re-fetches and
 * re-renders the segment's children.
 */
export default function ImportVideoError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations('admin.videosImport');
  const ta = useTranslations('admin');

  useEffect(() => {
    console.error('videos.import_segment_error', { digest: error.digest });
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <PageHeader
        title={t('title')}
        backHref="/videos/gerenciar"
        backLabel={ta('back')}
        className="md:static md:px-0"
      />
      <EmptyState
        variant="card"
        icon={CircleAlert}
        data-videos-import-error
        title={t('errors.load')}
        action={
          <Button variant="outline" onClick={retry}>
            {ta('errors.retry')}
          </Button>
        }
      />
    </div>
  );
}
