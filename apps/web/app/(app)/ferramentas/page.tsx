import { MessageCircle, Tag, Wrench } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { SoonBoard } from '@/components/soon/SoonBoard';
import { requireBootstrap } from '@/lib/bootstrap';
import { getHostTenant } from '@/lib/tenant-host';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('tools');
  return { title: t('title') };
}

/**
 * `/ferramentas`: announced, not built yet. It will be the showcase of the tenant's tools, each with
 * price and contact; for now every signed-in user of a tenant sees the "Em breve" preview, with no
 * product, price or link. The platform host has no such page.
 */
export default async function ToolsPage() {
  const hostTenant = await getHostTenant();
  if (hostTenant.mode === 'platform') notFound();

  // Keeps the route per request and authenticated (`check:static-routes`).
  await requireBootstrap();
  const t = await getTranslations('tools');

  return (
    <SoonBoard
      badge={t('soon')}
      title={t('title')}
      body={t('body')}
      heading={t('heading')}
      cards={[
        {
          key: 'showcase',
          icon: Wrench,
          title: t('cards.showcase.title'),
          description: t('cards.showcase.description'),
        },
        {
          key: 'price',
          icon: Tag,
          title: t('cards.price.title'),
          description: t('cards.price.description'),
        },
        {
          key: 'contact',
          icon: MessageCircle,
          title: t('cards.contact.title'),
          description: t('cards.contact.description'),
        },
      ]}
    />
  );
}
