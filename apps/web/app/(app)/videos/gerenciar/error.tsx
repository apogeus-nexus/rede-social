'use client';

import { Button, EmptyState, PageHeader } from '@rede-social/ui';
import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

/**
 * `/videos/gerenciar` segment error boundary (Phase 12.12 plan 12, VID-33; UI-D-1038, E11): an UNEXPECTED failure of
 * the route's render (a refusal redirects or answers `notFound()`, never reaches here) draws the header and the shipped
 * card with a retry. Only the digest is logged, never a title. Next 16.3's `retry` re-fetches and re-renders the
 * segment's children.
 */
export default function ManageVideosError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations('admin.videosManage');
  const ta = useTranslations('admin');

  useEffect(() => {
    console.error('videos.manage.segment_error', { digest: error.digest });
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <PageHeader
        title={t('title')}
        backHref="/configuracoes"
        backLabel={ta('back')}
        className="md:static md:px-0"
      />
      <EmptyState
        variant="card"
        icon={CircleAlert}
        data-videos-manage-error
        title={t('errors.list')}
        action={
          <Button variant="outline" onClick={retry}>
            {ta('errors.retry')}
          </Button>
        }
      />
    </div>
  );
}
