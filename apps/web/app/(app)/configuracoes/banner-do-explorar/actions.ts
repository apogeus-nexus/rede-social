'use server';

import {
  type ExplorarBannerAdminAnswer,
  type ExplorarBannerSaveBody,
  type ExplorarBannerSwitchBody,
  explorarBannerAdminAnswerSchema,
  explorarBannerSaveBodySchema,
  explorarBannerSwitchBodySchema,
  SOCIAL_BANNER_ISSUE_SET,
  type SocialBannerIssue,
} from '@rede-social/module-social/contracts';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { ApiClientError, bootstrapRedirectPath } from '@/lib/bootstrap';

/**
 * The Banner do Explorar screen's save action on the TENANT LANE (D-946, D-951, D-958, BANNER-31).
 *
 * The SAME Zod the API runs (`explorarBannerSaveBodySchema`: one paragraph, 140 and 24 code points, the one https
 * rule, the closed page list) validates BEFORE any request, so an invalid body never leaves the server tier. The
 * request carries the WHOLE content and nothing else: no tenant id, no row id (the API derives the tenant from the
 * session). The text, the label and the link never reach a log line.
 *
 * Results are typed, never a throw for an expected refusal: `invalid` carries the API's refusal word
 * (`details.banner`) for the form to put on the field that caused it, `forbidden` (403 `FORBIDDEN`: the permission
 * was lost in another tab) is the form's toast plus a refresh into the page's `notFound()`, and anything else is
 * `failed` (the form toasts and KEEPS what was typed). A 403 is never turned into a success. Session and membership
 * refusals follow the shipped `(app)` navigation, OUTSIDE the try/catch (Next 16: `redirect()` throws).
 *
 * **This module must not re-export anything** (Turbopack drops re-exports from `'use server'`).
 */

export type SaveExplorarBannerResult =
  | { ok: true; view: ExplorarBannerAdminAnswer }
  | { ok: false; code: 'invalid'; word: SocialBannerIssue }
  | { ok: false; code: 'forbidden' }
  | { ok: false; code: 'failed' };

/**
 * The switch's results (D-946, D-958): `invalid` is only ever the API's `incomplete` (the banner cannot be turned on
 * while a saved part is missing or invalid); `forbidden` and `failed` as for the save.
 */
export type SetExplorarBannerEnabledResult =
  | { ok: true; view: ExplorarBannerAdminAnswer }
  | { ok: false; code: 'invalid'; word: 'incomplete' }
  | { ok: false; code: 'forbidden' }
  | { ok: false; code: 'failed' };

type Envelope = {
  error?: { code?: string; details?: Record<string, unknown>; requestId?: string };
};

async function readEnvelope(res: Response): Promise<Envelope['error'] | null> {
  try {
    const body = (await res.json()) as Envelope;
    return body?.error && typeof body.error.code === 'string' ? body.error : null;
  } catch {
    return null;
  }
}

/** `PUT /v1/social/admin/explorar-banner`: saves the whole content (idempotent). `enabled` is never touched. */
export async function saveExplorarBannerAction(
  input: ExplorarBannerSaveBody,
): Promise<SaveExplorarBannerResult> {
  const body = explorarBannerSaveBodySchema.safeParse(input);
  if (!body.success) {
    // The schema's issue message IS the refusal word when it has one; any other shape problem is a failure.
    const word = body.error.issues
      .map((issue) => issue.message)
      .find((m) => SOCIAL_BANNER_ISSUE_SET.has(m));
    return word
      ? { ok: false, code: 'invalid', word: word as SocialBannerIssue }
      : { ok: false, code: 'failed' };
  }

  let refusal: string | null = null;
  let result: SaveExplorarBannerResult = { ok: false, code: 'failed' };
  try {
    const res = await apiFetch('/v1/social/admin/explorar-banner', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body.data),
    });
    if (res.ok) {
      result = { ok: true, view: explorarBannerAdminAnswerSchema.parse(await res.json()) };
      // The admin screen and the members' Explorar both read the saved banner on the next request.
      revalidatePath('/configuracoes/banner-do-explorar');
      revalidatePath('/explorar');
    } else {
      const envelope = await readEnvelope(res);
      const word = envelope?.details?.banner;
      if (res.status === 400 && typeof word === 'string' && SOCIAL_BANNER_ISSUE_SET.has(word)) {
        result = { ok: false, code: 'invalid', word: word as SocialBannerIssue };
      } else if (res.status === 403 && envelope?.code === 'FORBIDDEN') {
        result = { ok: false, code: 'forbidden' };
      } else {
        const error = new ApiClientError(
          res.status,
          envelope?.code ?? 'HTTP_ERROR',
          envelope?.details,
          envelope?.requestId,
        );
        refusal = res.status === 401 || res.status === 403 ? bootstrapRedirectPath(error) : null;
        if (!refusal) {
          console.error('admin.explorar_banner.save_failed', {
            status: res.status,
            code: envelope?.code,
          });
        }
      }
    }
  } catch (error) {
    // Only the error's name: a message could echo a typed value.
    console.error('admin.explorar_banner.save_failed', {
      error: error instanceof Error ? error.name : 'unknown',
    });
  }

  if (refusal) redirect(refusal);
  return result;
}

/**
 * `PUT /v1/social/admin/explorar-banner/enabled` (D-946, D-958, BANNER-33): the switch, written at once on its own
 * request. The body is exactly `{ enabled }` (the shared strict schema runs first, so nothing else can travel) and the
 * API decides: turning ON with any saved part missing or invalid is its `incomplete` word, never a client guess
 * (T-12.9-35); turning OFF always works and keeps every saved part. Typed results as in the save; a 403 is never a
 * success; session and membership refusals redirect OUTSIDE the try/catch.
 */
export async function setExplorarBannerEnabledAction(
  input: ExplorarBannerSwitchBody,
): Promise<SetExplorarBannerEnabledResult> {
  const body = explorarBannerSwitchBodySchema.safeParse(input);
  if (!body.success) return { ok: false, code: 'failed' };

  let refusal: string | null = null;
  let result: SetExplorarBannerEnabledResult = { ok: false, code: 'failed' };
  try {
    const res = await apiFetch('/v1/social/admin/explorar-banner/enabled', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body.data),
    });
    if (res.ok) {
      result = { ok: true, view: explorarBannerAdminAnswerSchema.parse(await res.json()) };
      revalidatePath('/configuracoes/banner-do-explorar');
      revalidatePath('/explorar');
    } else {
      const envelope = await readEnvelope(res);
      if (res.status === 400 && envelope?.details?.banner === 'incomplete') {
        result = { ok: false, code: 'invalid', word: 'incomplete' };
      } else if (res.status === 403 && envelope?.code === 'FORBIDDEN') {
        result = { ok: false, code: 'forbidden' };
      } else {
        const error = new ApiClientError(
          res.status,
          envelope?.code ?? 'HTTP_ERROR',
          envelope?.details,
          envelope?.requestId,
        );
        refusal = res.status === 401 || res.status === 403 ? bootstrapRedirectPath(error) : null;
        if (!refusal) {
          console.error('admin.explorar_banner.switch_failed', {
            status: res.status,
            code: envelope?.code,
          });
        }
      }
    }
  } catch (error) {
    console.error('admin.explorar_banner.switch_failed', {
      error: error instanceof Error ? error.name : 'unknown',
    });
  }

  if (refusal) redirect(refusal);
  return result;
}
