'use client';

/**
 * RED-phase stub (12.12-09 task 2): deliberately inert. The GREEN commit replaces this whole file.
 */
export interface VideoUnavailableProps {
  size?: 'slot' | 'pill' | 'block';
  reason?: 'unavailable' | 'offline';
  announce?: boolean;
  onRetry?: () => void;
  className?: string;
}

export function VideoUnavailable(_props: VideoUnavailableProps) {
  return null;
}
