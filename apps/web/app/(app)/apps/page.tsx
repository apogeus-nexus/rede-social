import { CalendarDays, Compass, GraduationCap, ShoppingBag, Sparkles } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { SoonBoard, type SoonCard } from '@/components/soon/SoonBoard';
import { requireBootstrap } from '@/lib/bootstrap';
import { getHostTenant } from '@/lib/tenant-host';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('apps');
  return { title: t('title') };
}

/**
 * `/apps`: the page of the phone bar's apps square, announced and not built yet. The cards are a
 * preview of the shortcuts to come, in the product owner's order (Eventos, Loja, Descobrir, Cursos,
 * Desafios), and none is a link. Eventos, Loja and Cursos are listed only while their module has a
 * nav entry in the bootstrap (what `buildNav` reads), so a module turned off has no card; the
 * listing grants nothing. The platform host has no such page.
 */
export default async function AppsPage() {
  const hostTenant = await getHostTenant();
  if (hostTenant.mode === 'platform') notFound();

  const bootstrap = await requireBootstrap();
  const t = await getTranslations('apps');
  const enabled = new Set<string>(
    bootstrap.modules.filter((module) => module.nav !== undefined).map((module) => module.key),
  );
  const card = (
    key: 'events' | 'store' | 'discover' | 'courses' | 'challenges',
    icon: SoonCard['icon'],
  ): SoonCard => ({
    key,
    icon,
    title: t(`cards.${key}.title`),
    description: t(`cards.${key}.description`),
  });

  const cards = [
    enabled.has('events') ? card('events', CalendarDays) : null,
    enabled.has('store') ? card('store', ShoppingBag) : null,
    card('discover', Compass),
    enabled.has('courses') ? card('courses', GraduationCap) : null,
    card('challenges', Sparkles),
  ].filter((entry): entry is SoonCard => entry !== null);

  return (
    <SoonBoard
      badge={t('soon')}
      title={t('title')}
      body={t('body')}
      heading={t('heading')}
      note={t('note')}
      cards={cards}
    />
  );
}
