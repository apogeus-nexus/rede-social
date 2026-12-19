'use client';

import { Button, EmptyState, PageHeader } from '@rede-social/ui';
import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

/**
 * `/videos/gerenciar/{id}` segment error boundary (Phase 12.12 plan 12, VID-33; UI-D-1048, E13): an UNEXPECTED failure
 * of the route's render (a refusal redirects, a missing video answers `notFound()`, neither reaches here) draws the
 * header and the shipped card with a retry. Only the digest is logged, never a title or an id. Next 16.3's `retry`
 * re-fetches and re-renders the segment's children.
 */
export default function EditVideoError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations('admin.videosManage');
  const ta = useTranslations('admin');

  useEffect(() => {
    console.error('videos.manage.edit_segment_error', { digest: error.digest });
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
        data-videos-manage-edit-error
        title={t('errors.edit')}
        action={
          <Button variant="outline" onClick={retry}>
            {ta('errors.retry')}
          </Button>
        }
      />
    </div>
  );
}
