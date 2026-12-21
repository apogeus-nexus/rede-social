import type { GoogleOrigem } from '@rede-social/contracts/google';

/**
 * INERT PLACEHOLDER (plan 14-03, TDD RED commit). Every export exists so the tests can load the module and
 * fail on their ASSERTIONS; none of it does real work. The next commit replaces this whole file with the
 * real sealed state and ticket. Nothing imports this module yet.
 */

export const GOOGLE_STATE_AAD = '';
export const GOOGLE_TICKET_AAD = '';

export type GoogleTicketReason = 'unreadable' | 'expired' | 'shape';

export class GoogleTicketError extends Error {
  readonly reason: GoogleTicketReason;
  constructor(reason: GoogleTicketReason) {
    super('inert');
    this.reason = reason;
  }
}

export type GoogleStatePayload = {
  host: string;
  origem: GoogleOrigem;
  verifier: string;
  nonce: string;
  bindHash: string;
};

export type GoogleTicketPayload = {
  tenantId: string;
  host: string;
  origem: GoogleOrigem;
  sub: string;
  email: string;
  name: string;
  bindHash: string;
};

export const bindHashOf = (_bind: string): string => '';
export const bindMatches = (_bind: unknown, _bindHash: unknown): boolean => true;
export const sealGoogleState = (_p: GoogleStatePayload, _now?: number): string => '';
export const openGoogleState = (_sealed: unknown, _now?: number): GoogleStatePayload => ({
  host: '',
  origem: 'entrar',
  verifier: '',
  nonce: '',
  bindHash: '',
});
export const sealGoogleTicket = (_p: GoogleTicketPayload, _now?: number): string => '';
export const openGoogleTicket = (_sealed: unknown, _now?: number): GoogleTicketPayload => ({
  tenantId: '',
  host: '',
  origem: 'entrar',
  sub: '',
  email: '',
  name: '',
  bindHash: '',
});
