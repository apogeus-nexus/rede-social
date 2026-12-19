/**
 * RED STUB (12.12-03 task 3): deliberately inert, replaced in full by the GREEN commit. It exists only so the failing
 * tests can import the module and fail on their assertions instead of on a missing file.
 */
import type { Tx } from '../../db/tenant-tx';
import type { OembedOutcome } from './oembed';

export type RecheckStatus = 'ok' | 'still_unavailable' | 'could_not_read' | 'unchanged';

export async function applyAvailabilityInTx(
  _tx: Tx,
  _videoId: string,
  _outcome: OembedOutcome,
): Promise<boolean> {
  return false;
}

export async function recheckAsAdmin(
  _ctx: unknown,
  _videoId: string,
  _deps?: unknown,
): Promise<RecheckStatus> {
  return 'unchanged';
}

export async function recheckAsMember(
  _ctx: unknown,
  _videoId: string,
  _deps?: unknown,
): Promise<RecheckStatus> {
  return 'unchanged';
}
