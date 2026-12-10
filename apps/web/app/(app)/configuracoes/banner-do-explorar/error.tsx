'use client';

/**
 * INERT STUB (12.9-08 Task 2, RED commit only): draws nothing so the failing test of the load error screen fails on
 * its assertion, not on a missing import. Fully replaced in the GREEN commit by the route error screen.
 */
export default function ExplorarBannerAdminError(_props: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return null;
}
