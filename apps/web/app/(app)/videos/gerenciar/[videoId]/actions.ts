'use server';

/**
 * RED-PHASE STUB (plan 12 Task 2): inert; the GREEN commit replaces this file in full.
 * **This module must not re-export anything** (Turbopack drops re-exports from `'use server'`).
 */

export type SaveVideoResult = { ok: true; destinations: unknown } | { ok: false; code: string };
export type RecheckVideoActionResult =
  | { ok: true; status: 'ok' | 'still_unavailable' | 'could_not_read' | 'unchanged' }
  | { ok: false; code: string };

export async function saveVideoAction(_id: string, _input: unknown): Promise<SaveVideoResult> {
  return { ok: false, code: 'generic' };
}

export async function recheckVideoAction(_id: string): Promise<RecheckVideoActionResult> {
  return { ok: false, code: 'generic' };
}
