import { REDIRECT_PAGES } from '@rede-social/contracts/redirect-button';
import { feedRedirectPagesAnswerSchema } from '@rede-social/module-feed/contracts';
import { getTranslations } from 'next-intl/server';
import { cache } from 'react';
import { apiFetch } from '@/lib/api';

/**
 * One app page the post button may point at, as the composer's picker takes it (12.10-08, D-973): the API's own
 * key and availability flag, and the label the shell's nav already shows for that page.
 */
export interface RedirectPageOption {
  key: string;
  label: string;
  available: boolean;
}

/** The log line of a failed read: the SHAPE of the failure, never a body, a label or an address (T-12.10-40). */
function failureShape(
  error: unknown,
  status: number | null,
): { status: number | null; code: string } {
  return { status, code: error instanceof Error ? error.name : 'unknown' };
}

/**
 * `GET /v1/feed/redirect-pages` (administrator only, plan 05), parsed with the strict answer schema of the feed
 * contracts and turned into the picker's options: the API's order, each page's label read from the nav catalog the
 * way the Explorar banner's page does (`<module>.nav` through the root translator, the kernel's closed list giving
 * each key's module), falling back to the key when the catalog has no entry.
 *
 * **It NEVER redirects and never rethrows** (the `loadExplorarBanner` rule): a rejected request, any non-2xx (a 403
 * for a non-administrator included), an unparsable body and a body that fails the strict schema all yield an empty
 * array and one server-side `console.error('redirect_pages_failed', shape)`, so a failed read never blocks the
 * composer and the picker degrades to its placeholder with the link kind still available (REDIR-32).
 *
 * Wrapped in React `cache`, so a render pass that asks twice reads once; nothing is cached across requests (the
 * app holds no data cache and `apiFetch` is `no-store`).
 */
export const loadRedirectPageOptions = cache(async (): Promise<RedirectPageOption[]> => {
  let status: number | null = null;
  try {
    const res = await apiFetch('/v1/feed/redirect-pages');
    status = res.status;
    if (!res.ok) {
      console.error('redirect_pages_failed', { status, code: 'http' });
      return [];
    }
    const { pages } = feedRedirectPagesAnswerSchema.parse(await res.json());
    const root = await getTranslations();
    const moduleOf = new Map<string, string>(REDIRECT_PAGES.map((page) => [page.key, page.module]));
    return pages.map((page) => {
      const navKey = `${moduleOf.get(page.key) ?? page.key}.nav`;
      return {
        key: page.key,
        label: root.has(navKey) ? root(navKey) : page.key,
        available: page.available,
      };
    });
  } catch (error) {
    console.error('redirect_pages_failed', failureShape(error, status));
    return [];
  }
});
