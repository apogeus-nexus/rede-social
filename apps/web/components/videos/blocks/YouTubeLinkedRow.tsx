/**
 * RED-PHASE STUB (12.12-13 task 3): deliberately inert. It exists only so the failing tests of
 * `YouTubeLinkedRow.test.tsx` and the three forms can import a module; the GREEN commit replaces this whole file.
 */
export interface YouTubeLinkedRowProps {
  card: { id: string; videoId: string; title?: string; unavailable?: true };
  variant: 'thumb' | 'line';
  fallbackTitle?: string;
}

export function YouTubeLinkedRow(_props: YouTubeLinkedRowProps) {
  return null;
}
