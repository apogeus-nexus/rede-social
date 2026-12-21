import type { Logger } from '../logging';

/**
 * RED stub of plan 14-04 (Task 1), replaced in full by the GREEN commit that follows it.
 *
 * It is deliberately inert: it decides nothing, reads nothing and writes nothing, so the integration cases of
 * `apps/api/tests/integration/google-identity.test.ts` fail on their ASSERTIONS (a new person must end with an
 * account and a token) and not on a missing module. The shapes below are the real contract of the module.
 */

export type GoogleIdentityInput = {
  tenantId: string;
  email: string;
  name: string;
  sub: string;
  logger?: Logger;
};

export type GoogleIdentityOutcome =
  | { outcome: 'ok'; tokenHash: string; userId: string; created: boolean }
  | { outcome: 'not_allowed' }
  | { outcome: 'refused' };

export async function redeemGoogleIdentity(
  _input: GoogleIdentityInput,
): Promise<GoogleIdentityOutcome> {
  return { outcome: 'refused' };
}
