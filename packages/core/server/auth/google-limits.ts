import { type AttemptLimiter, createAttemptLimiter } from '../accounts/rate-limit';

/**
 * Phase 14 review WR-02 (T-14-12): the abuse ceilings of `POST /callback`, the one public Google route that makes
 * an OUTBOUND call (it posts the platform's client secret and the code to Google's token endpoint). With the
 * repository's in-process attempt limiter (13-13), so per process on purpose: the effective ceiling is the number
 * here times the instance count, still a hard stop on a flood. No shared state, no migration.
 *
 *   - per STATE: a sealed state is good for 10 minutes and a real sign-in uses it once (a Google code is single
 *     use), so 10 exchanges per state leaves room for a person retrying and for the suite's replays;
 *   - per PROCESS: a caller can mint a fresh state for free at `/start`, so the per-state ceiling alone bounds
 *     nothing. The process-wide ceiling is what bounds the calls to Google: 300 exchanges a minute per instance is
 *     far above any honest sign-in rate, and a refused call is the ordinary one-line failure (GOOG-09), never a
 *     429, so the web contract does not change. The honest cost: a flood against one instance can make its
 *     Google sign-ins answer the failure line until the window slides (the flood would otherwise have made
 *     Google throttle the client for EVERY tenant).
 *
 * Every attempt counts, a refused one included; the key is the sealed state's nonce, never anything printed.
 */
export const CALLBACK_PER_STATE = 10;
export const CALLBACK_PER_STATE_WINDOW_MS = 10 * 60_000;
export const CALLBACK_PER_PROCESS = 300;
export const CALLBACK_PER_PROCESS_WINDOW_MS = 60_000;

export type GoogleCallbackGuard = {
  /** True when this exchange may go to Google; false when it is over a ceiling (nothing is then recorded). */
  allow(stateNonce: string): boolean;
  reset(): void;
};

export function createGoogleCallbackGuard(
  options: {
    perState?: number;
    perStateWindowMs?: number;
    perProcess?: number;
    perProcessWindowMs?: number;
    now?: () => number;
  } = {},
): GoogleCallbackGuard {
  const byState: AttemptLimiter = createAttemptLimiter({
    max: options.perState ?? CALLBACK_PER_STATE,
    windowMs: options.perStateWindowMs ?? CALLBACK_PER_STATE_WINDOW_MS,
    ...(options.now ? { now: options.now } : {}),
  });
  const byProcess: AttemptLimiter = createAttemptLimiter({
    max: options.perProcess ?? CALLBACK_PER_PROCESS,
    windowMs: options.perProcessWindowMs ?? CALLBACK_PER_PROCESS_WINDOW_MS,
    ...(options.now ? { now: options.now } : {}),
  });
  return {
    allow(stateNonce) {
      // The cheaper, narrower key first; the process-wide one only counts what the state key let through.
      return byState.consume([`state:${stateNonce}`]) && byProcess.consume(['process']);
    },
    reset() {
      byState.reset();
      byProcess.reset();
    },
  };
}

export const googleCallbackGuard: GoogleCallbackGuard = createGoogleCallbackGuard();
