import { explorarBannerMemberAnswerSchema } from '@rede-social/module-social/contracts';
import { cache } from 'react';
import { apiFetch } from '@/lib/api';

/**
 * What the member's card draws (12.9-05, D-948): exactly the five things the API's member answer
 * carries. The destination is already reduced to `{ href, external }` by the server, so the web never
 * sees a page key, a stored kind or a flag, and never decides whether the banner may show.
 */
export interface ExplorarBannerMember {
  imageAssetId: string;
  text: string;
  label: string;
  href: string;
  external: boolean;
}

/** The log line of a failed read: the SHAPE of the failure, never the text, the label or a link. */
function failureShape(
  error: unknown,
  status: number | null,
): { status: number | null; code: string } {
  return { status, code: error instanceof Error ? error.name : 'unknown' };
}

/**
 * `GET /v1/social/explorar-banner`, parsed with the strict member answer schema: the banner, or `null`
 * when there is nothing to show (the API answers `{ banner: null }`) **or** when the API could not
 * answer.
 *
 * **It NEVER redirects and never rethrows** (the `loadStoryAuthors` rule, UI-D-941): a rejected request,
 * a 404, any non-2xx, an unparsable body and a body that fails the strict schema all yield `null` and
 * one server-side `console.error('explorar_banner_failed', shape)`, so a failed banner read is never
 * the reason Explorar errors and the chip row, the stories row and the feed render as they do today.
 *
 * Wrapped in React `cache`, so a render pass that asks twice reads once. The app holds no data cache
 * (`apiFetch` is `no-store`) and the API answers `Cache-Control: no-store`, so an admin's save is the
 * next thing a member reads.
 */
export const loadExplorarBanner = cache(async (): Promise<ExplorarBannerMember | null> => {
  let status: number | null = null;
  try {
    const res = await apiFetch('/v1/social/explorar-banner');
    status = res.status;
    if (!res.ok) {
      console.error('explorar_banner_failed', { status, code: 'http' });
      return null;
    }
    return explorarBannerMemberAnswerSchema.parse(await res.json()).banner;
  } catch (error) {
    console.error('explorar_banner_failed', failureShape(error, status));
    return null;
  }
});
