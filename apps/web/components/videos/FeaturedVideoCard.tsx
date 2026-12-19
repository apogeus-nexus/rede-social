import type { FeaturedCardView } from '@/lib/videos-home-view';

export interface FeaturedVideoCardProps {
  view: FeaturedCardView;
  region: string;
  eyebrow: string;
}

/**
 * RED-PHASE stub (12.12-14 task 2): deliberately inert (draws nothing) so the failing tests fail on their
 * assertions and not on an import. The GREEN commit replaces it in full.
 */
export function FeaturedVideoCard(_props: FeaturedVideoCardProps) {
  return null;
}
