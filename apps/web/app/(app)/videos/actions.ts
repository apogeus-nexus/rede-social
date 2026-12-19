'use server';

/**
 * RED-PHASE STUB (12.12-10 Task 2): deliberately inert, replaced in full by the GREEN commit. Both actions answer
 * the failure word so the failing tests below fail on their ASSERTIONS, not on a missing import.
 */

export type VideosPageResult = { ok: false; code: 'generic' };

export async function loadMoreVideosAction(_cursor: string): Promise<VideosPageResult> {
  return { ok: false, code: 'generic' };
}

export async function refreshVideosAction(): Promise<VideosPageResult> {
  return { ok: false, code: 'generic' };
}
