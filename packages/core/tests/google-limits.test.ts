import { describe, expect, it } from 'vitest';
import {
  CALLBACK_PER_PROCESS,
  CALLBACK_PER_STATE,
  createGoogleCallbackGuard,
} from '../server/auth/google-limits';

/** Review WR-02: the in-process ceilings of the Google callback exchange. The clock is injected, never faked. */

describe('google callback guard (WR-02)', () => {
  it('lets one state exchange up to its ceiling, refuses the next one, and leaves other states alone', () => {
    const guard = createGoogleCallbackGuard({ now: () => 0 });
    for (let i = 0; i < CALLBACK_PER_STATE; i += 1) {
      expect(guard.allow('state-a'), `attempt ${i + 1}`).toBe(true);
    }
    expect(guard.allow('state-a')).toBe(false);
    expect(guard.allow('state-a')).toBe(false);
    expect(guard.allow('state-b')).toBe(true);
  });

  it('frees the state as its window slides', () => {
    let now = 0;
    const guard = createGoogleCallbackGuard({
      perState: 2,
      perStateWindowMs: 1_000,
      now: () => now,
    });
    expect(guard.allow('s')).toBe(true);
    expect(guard.allow('s')).toBe(true);
    expect(guard.allow('s')).toBe(false);
    now = 1_000;
    expect(guard.allow('s')).toBe(true);
  });

  it('bounds the whole process even when every call carries a fresh state (the free /start amplifier)', () => {
    const guard = createGoogleCallbackGuard({ now: () => 0 });
    for (let i = 0; i < CALLBACK_PER_PROCESS; i += 1) {
      expect(guard.allow(`fresh-${i}`), `call ${i + 1}`).toBe(true);
    }
    expect(guard.allow('one-more')).toBe(false);
    expect(guard.allow('and-another')).toBe(false);
  });

  it('a refused call is not recorded against the process, and the process window slides', () => {
    let now = 0;
    const guard = createGoogleCallbackGuard({
      perState: 1,
      perProcess: 2,
      perProcessWindowMs: 1_000,
      now: () => now,
    });
    expect(guard.allow('a')).toBe(true);
    // Refused by its own state ceiling: it must not eat the process budget.
    expect(guard.allow('a')).toBe(false);
    expect(guard.allow('b')).toBe(true);
    expect(guard.allow('c')).toBe(false);
    now = 1_000;
    expect(guard.allow('d')).toBe(true);
  });

  it('reset forgets everything', () => {
    const guard = createGoogleCallbackGuard({ perState: 1, now: () => 0 });
    expect(guard.allow('s')).toBe(true);
    expect(guard.allow('s')).toBe(false);
    guard.reset();
    expect(guard.allow('s')).toBe(true);
  });
});
