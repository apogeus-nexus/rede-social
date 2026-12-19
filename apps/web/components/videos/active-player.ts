import { useSyncExternalStore } from 'react';

/**
 * The one-iframe-per-document registry (Phase 12.12 plan 09, VID-28; EDGE-VID-28 concurrency).
 *
 * A module singleton: the owner of the slot is the player that claimed it last. Claiming makes the previous
 * owner re-render back to its facade (every player reads `useIsActivePlayer`). A release clears the slot only
 * when the releasing player is still the owner, so a stale release (an unmount that arrives after another
 * player took over) never clears a newer owner.
 */
let current: symbol | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Makes `owner` the one mounted player; the last claimant in a tick wins. */
export function claimActivePlayer(owner: symbol): void {
  if (current === owner) return;
  current = owner;
  emit();
}

/** Frees the slot, but only when `owner` still holds it. */
export function releaseActivePlayer(owner: symbol): void {
  if (current !== owner) return;
  current = null;
  emit();
}

/** True while `owner` holds the slot (false on the server). */
export function useIsActivePlayer(owner: symbol): boolean {
  return useSyncExternalStore(
    subscribe,
    () => current === owner,
    () => false,
  );
}

/** Test hook. */
export function resetActivePlayer(): void {
  current = null;
  emit();
}
