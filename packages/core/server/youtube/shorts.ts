/**
 * RED STUB (12.12-03 task 2): deliberately inert, replaced in full by the GREEN commit. It exists only so the failing
 * tests can import the module and fail on their assertions instead of on a missing file.
 */
export type ShortProbe = { kind: 'short' | 'long' | 'unknown' };

export async function probeShort(
  _videoId: string,
  _fetchImpl: typeof fetch = fetch,
): Promise<ShortProbe> {
  return { kind: 'unknown' };
}

export function suggestKind(_input: { pathIsShorts: boolean; probe: ShortProbe }): {
  kind: 'short' | 'long';
  certainty: 'url' | 'probe' | 'none';
} {
  return { kind: 'long', certainty: 'none' };
}
