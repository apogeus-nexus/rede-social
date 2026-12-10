'use client';

import { Button, EmptyState, PageHeader } from '@rede-social/ui';
import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

/**
 * `/configuracoes/banner-do-explorar` segment error boundary (UI-D-952, UIC-E3 error): an UNEXPECTED failure of the
 * route's read (a refusal redirects or answers `notFound()`, never reaches here) draws the header and the shipped
 * card with "Não foi possível carregar o banner. Tente novamente." and a retry. The member side has no error state
 * (UI-D-941). Only the digest is logged, never a banner text. Next 16.3's `retry` re-fetches and re-renders the
 * segment's children.
 */
export default function ExplorarBannerAdminError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations('admin.explorarBanner');
  const ta = useTranslations('admin');

  useEffect(() => {
    console.error('explorar_banner.admin_segment_error', { digest: error.digest });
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
        data-explorarbanner-error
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
