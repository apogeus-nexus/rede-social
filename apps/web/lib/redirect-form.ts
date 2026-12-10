import { isCheckoutLink } from '@rede-social/contracts/payments';
import { normalizeRedirectText, REDIRECT_LABEL_MAX } from '@rede-social/contracts/redirect-button';

/**
 * Phase 12.10 (D-968, REDIR-05, REDIR-06, REDIR-28): the pure CLIENT rules of the post button. One module so
 * the screen, the submit's disabled state and the body the form sends read the same facts. It holds no React and
 * no word the admin reads: an issue is a catalog key (`labelRequired`, ...) and the host turns it into a
 * sentence. The kernel (`@rede-social/contracts/redirect-button`) is the one definition of the label's
 * normaliser and cap; the API and the table CHECK repeat the rule, so this is a convenience, not the control.
 *
 * The Explorar banner keeps its own copy of these checks (it has a native length attribute and its own
 * all-or-none timing), so this module is NOT shared with it.
 */

export type RedirectFormKind = 'page' | 'link';

/** What the block holds on screen: each segment keeps its own value, only the chosen kind is read. */
export interface RedirectFormState {
  label: string;
  kind: RedirectFormKind;
  pageKey: string;
  linkUrl: string;
}

export const EMPTY_REDIRECT_FORM: RedirectFormState = {
  label: '',
  kind: 'link',
  pageKey: '',
  linkUrl: '',
};

export type RedirectLabelIssue = 'labelRequired' | 'labelTooLong';
export type RedirectDestinationIssue =
  | 'pageRequired'
  | 'linkRequired'
  | 'linkNotHttps'
  | 'linkInvalid';

/** The body the API's rule accepts: the chosen kind's value only, the other omitted. */
export type RedirectBody =
  | { label: string; destinationKind: 'page'; pageKey: string }
  | { label: string; destinationKind: 'link'; linkUrl: string };

export type RedirectOutcome =
  | { status: 'none' }
  | {
      status: 'invalid';
      labelIssue: RedirectLabelIssue | null;
      destinationIssue: RedirectDestinationIssue | null;
    }
  | { status: 'complete'; value: RedirectBody };

/**
 * The label's length in Unicode code points AFTER the kernel's one-paragraph normaliser, so the form and the
 * API count alike (24 emoji read 24, a decomposed accent reads once, a newline folds into a space first).
 */
export function redirectLabelCount(label: string): number {
  return [...normalizeRedirectText(label)].length;
}

function destinationIssueOf(state: RedirectFormState): RedirectDestinationIssue | null {
  if (state.kind === 'page') return state.pageKey === '' ? 'pageRequired' : null;
  const url = state.linkUrl.trim();
  if (url === '') return 'linkRequired';
  if (isCheckoutLink(url)) return null;
  // A bare `https://` or a malformed https address is "not valid"; anything that does not even start with the
  // scheme (an `http` address, a script scheme, a bare host) is the https line.
  return url.startsWith('https://') ? 'linkInvalid' : 'linkNotHttps';
}

/**
 * The block's outcome. `none`: the label and the CHOSEN value are both empty (nothing is sent, no error).
 * `complete`: the exact object the API's rule accepts. `invalid`: the first label issue and the first destination
 * issue, so a half-filled block names the missing part at once. Never throws, never logs.
 */
export function evaluateRedirect(state: RedirectFormState): RedirectOutcome {
  const label = normalizeRedirectText(state.label);
  const chosenValue = state.kind === 'page' ? state.pageKey : state.linkUrl.trim();
  if (label === '' && chosenValue === '') return { status: 'none' };

  const labelIssue: RedirectLabelIssue | null =
    label === '' ? 'labelRequired' : [...label].length > REDIRECT_LABEL_MAX ? 'labelTooLong' : null;
  const destinationIssue = destinationIssueOf(state);
  if (labelIssue !== null || destinationIssue !== null) {
    return { status: 'invalid', labelIssue, destinationIssue };
  }
  return {
    status: 'complete',
    value:
      state.kind === 'page'
        ? { label, destinationKind: 'page', pageKey: state.pageKey }
        : { label, destinationKind: 'link', linkUrl: state.linkUrl.trim() },
  };
}

/**
 * Two evaluated outcomes are the same button: both none, or both complete with the same normalised label, kind
 * and chosen value. An invalid outcome is never equal to anything (a half-filled block is a change in progress).
 */
export function redirectOutcomesEqual(a: RedirectOutcome, b: RedirectOutcome): boolean {
  if (a.status === 'none' && b.status === 'none') return true;
  if (a.status !== 'complete' || b.status !== 'complete') return false;
  if (a.value.label !== b.value.label) return false;
  if (a.value.destinationKind === 'page' && b.value.destinationKind === 'page') {
    return a.value.pageKey === b.value.pageKey;
  }
  if (a.value.destinationKind === 'link' && b.value.destinationKind === 'link') {
    return a.value.linkUrl === b.value.linkUrl;
  }
  return false;
}
