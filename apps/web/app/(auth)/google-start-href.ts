import type { GoogleOrigem } from '@rede-social/contracts/google';

/**
 * The address that starts the Google sign-in; the page of origin is its only parameter (D-1054).
 *
 * A plain module on purpose, with no client directive: the sign-in and sign-up pages are server
 * components and call it while rendering. A function exported from the button's own file (a client
 * module) cannot be called from the server, which the browser run of plan 14-08 caught with a 500 on
 * `/entrar` that no unit test could see.
 */
export function googleStartHref(origem: GoogleOrigem): string {
  return `/auth/google?origem=${origem}`;
}
