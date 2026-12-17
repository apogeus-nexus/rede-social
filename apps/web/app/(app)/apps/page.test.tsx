// @vitest-environment node

import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMessages } from '@/i18n/messages';

/**
 * `/apps`, the coming-soon page of the phone's apps square: the cards and their order follow the
 * modules the bootstrap enables with a nav entry, nothing is a link, and the platform host has no
 * such page.
 */

const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));

const mocks = vi.hoisted(() => ({
  mode: 'tenant' as 'tenant' | 'platform',
  modules: [] as { key: string; nav?: unknown }[],
}));

class NotFound extends Error {}
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new NotFound('notFound');
  },
}));
vi.mock('@/lib/tenant-host', () => ({
  getHostTenant: async () => ({ mode: mocks.mode, host: 'comunidade.exemplo.com.br' }),
}));
vi.mock('@/lib/bootstrap', () => ({
  requireBootstrap: async () => ({ permissions: [], modules: mocks.modules }),
}));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return {
    getTranslations: async (namespace?: string) =>
      createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

const { default: AppsPage } = await import('./page');

const withNav = (key: string) => ({ key, nav: { href: `/${key}` } });
const html = async () => renderToStaticMarkup(await AppsPage());
const cardKeys = (markup: string) =>
  [...markup.matchAll(/data-soon-card="([^"]+)"/g)].map((match) => match[1]);

beforeEach(() => {
  mocks.mode = 'tenant';
  mocks.modules = [withNav('courses'), withNav('store'), withNav('events')];
});

describe('/apps', () => {
  it('with every module on lists the five cards in the set order', async () => {
    expect(cardKeys(await html())).toEqual([
      'events',
      'store',
      'discover',
      'courses',
      'challenges',
    ]);
  });

  it.each([
    ['no module at all', []],
    ['modules without a nav entry', [{ key: 'events' }, { key: 'store' }, { key: 'courses' }]],
  ])('with %s keeps Descobrir and Desafios alone', async (_what, modules) => {
    mocks.modules = modules;

    expect(cardKeys(await html())).toEqual(['discover', 'challenges']);
  });

  it('says "Em breve" and links nowhere', async () => {
    const markup = await html();

    expect(markup).toContain('Em breve');
    expect(markup).toContain('O que você já usa continua no menu, como sempre.');
    expect(markup).not.toMatch(/<a[ >]|href=/);
  });

  it('answers notFound() on the platform host', async () => {
    mocks.mode = 'platform';

    await expect(AppsPage()).rejects.toBeInstanceOf(NotFound);
  });
});
