'use server';

import {
  type DestinationsView,
  destinationsBodySchema,
  patchVideoBodySchema,
  type RecheckResult,
  setDestinationsBodySchema,
} from '@rede-social/module-videos/contracts';
import { z } from 'zod';
import {
  callStaff,
  deleteVideoRequest,
  patchVideoRequest,
  putDestinationsRequest,
  recheckVideoRequest,
  type VideoRefusal,
} from '@/lib/videos-manage';

/**
 * The edit screen's server actions on the TENANT LANE (Phase 12.12 plan 12, VID-33; D-990, D-992, D-1000, T-12.12-69,
 * T-12.12-70, T-12.12-71, T-12.12-72, T-12.12-73).
 *
 * The id is a uuid and BOTH bodies pass the contract's strict schemas BEFORE any request, so an extra key (a `kind`),
 * a title over the cap or a video with no place never leaves the server tier. The save writes the more refusable
 * thing first: the destinations and the featured flag (`unknown_target`, `no_destination`) go through
 * `PUT .../destinations`, and ONLY after that succeeded the title and description go through `PATCH`, whose body names
 * those two keys and nothing else (the server re-checks availability there, D-1000). The same call twice sends the
 * same requests, so saving is idempotent. Results are closed unions (`ok` with data, or `ok: false` with a code of the
 * `details.videos` vocabulary), never a message; a refusal the shell turns into a navigation (401, a blocked
 * membership) is performed OUTSIDE the try block by `callStaff`. Nothing a title or a description says reaches a log.
 *
 * **This module must not re-export anything** (Turbopack drops re-exports from `'use server'`).
 */

export type SaveVideoResult =
  | { ok: true; destinations: DestinationsView }
  | { ok: false; code: VideoRefusal };
export type RecheckVideoActionResult =
  | { ok: true; status: RecheckResult['status'] }
  | { ok: false; code: VideoRefusal };

const idSchema = z.uuid();

/** What the form sends: the four things the screen can change and nothing else. */
const saveInputSchema = z.strictObject({
  title: z.string(),
  description: z.string(),
  destinations: destinationsBodySchema,
  featured: z.boolean(),
});

const generic = { ok: false, code: 'generic' } as const;

export async function saveVideoAction(id: string, input: unknown): Promise<SaveVideoResult> {
  if (!idSchema.safeParse(id).success) return generic;
  const parsed = saveInputSchema.safeParse(input);
  if (!parsed.success) return generic;
  const put = setDestinationsBodySchema.safeParse({
    ...parsed.data.destinations,
    featured: parsed.data.featured,
  });
  const patch = patchVideoBodySchema.safeParse({
    title: parsed.data.title,
    description: parsed.data.description,
  });
  if (!put.success || !patch.success) return generic;
  return callStaff<SaveVideoResult>(
    'videos.edit.save_failed',
    async () => {
      const saved = await putDestinationsRequest(id, put.data);
      if (!saved.ok) return { ok: false, code: saved.code };
      const patched = await patchVideoRequest(id, patch.data);
      if (!patched.ok) return { ok: false, code: patched.code };
      return { ok: true, destinations: saved.view };
    },
    generic,
  );
}

/** `POST /v1/videos/manage/{id}/recheck`: one ask, no body, no verdict from the client. */
export async function recheckVideoAction(id: string): Promise<RecheckVideoActionResult> {
  if (!idSchema.safeParse(id).success) return generic;
  return callStaff<RecheckVideoActionResult>(
    'videos.edit.recheck_failed',
    () => recheckVideoRequest(id),
    generic,
  );
}

export type DeleteVideoActionResult = { ok: true } | { ok: false; code: VideoRefusal };

/**
 * `DELETE /v1/videos/manage/{id}` (UI-D-1049, T-12.12-74): the id is a uuid before any request. A 404 means the video
 * is already gone, which is exactly what the admin asked for, so a second removal answers `ok` instead of a failure.
 */
export async function deleteVideoAction(id: string): Promise<DeleteVideoActionResult> {
  if (!idSchema.safeParse(id).success) return generic;
  return callStaff<DeleteVideoActionResult>(
    'videos.edit.delete_failed',
    async () => {
      const res = await deleteVideoRequest(id);
      if (res.ok || res.code === 'not_found') return { ok: true };
      return { ok: false, code: res.code };
    },
    generic,
  );
}
