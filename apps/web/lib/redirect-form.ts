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
export function redirectLabelLength(label: string): number {
  return [...normalizeRedirectText(label)].length;
}

/**
 * The address rule, ONE definition for the post's link kind and the story's address: an empty value is required, a
 * value the checkout rule accepts is fine, a bare `https://` or a malformed https address is "not valid", and
 * anything that does not even start with the scheme (an `http` address, a script scheme, a bare host) is the https line.
 */
function linkIssueOf(
  rawUrl: string,
): Extract<RedirectDestinationIssue, 'linkRequired' | 'linkNotHttps' | 'linkInvalid'> | null {
  const url = rawUrl.trim();
  if (url === '') return 'linkRequired';
  if (isCheckoutLink(url)) return null;
  return url.startsWith('https://') ? 'linkInvalid' : 'linkNotHttps';
}

/** The label rule, ONE definition for both screens: empty after the kernel's normaliser, or over the cap in code points. */
function labelIssueOf(normalisedLabel: string): RedirectLabelIssue | null {
  if (normalisedLabel === '') return 'labelRequired';
  return [...normalisedLabel].length > REDIRECT_LABEL_MAX ? 'labelTooLong' : null;
}

function destinationIssueOf(state: RedirectFormState): RedirectDestinationIssue | null {
  if (state.kind === 'page') return state.pageKey === '' ? 'pageRequired' : null;
  return linkIssueOf(state.linkUrl);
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

  const labelIssue = labelIssueOf(label);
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

/**
 * 12.10-09 (D-980, REDIR-11): the edit screen's change check, on the block's STATE. Two states are the same button
 * when their evaluated outcomes are equal, so the unchosen kind's remembered value, a trailing space and a decomposed
 * accent that normalises to the same text are not changes, and an invalid half-filled state equals nothing.
 */
export function redirectStatesEqual(a: RedirectFormState, b: RedirectFormState): boolean {
  return redirectOutcomesEqual(evaluateRedirect(a), evaluateRedirect(b));
}

/** What the story sheet holds on screen: the label and the address, no kind (a story has no app-page picker, D-974). */
export interface StoryRedirectFormState {
  label: string;
  url: string;
}

export const EMPTY_STORY_REDIRECT_FORM: StoryRedirectFormState = { label: '', url: '' };

/** The body the API's story rule accepts: exactly `{ label, url }`, the label normalised and the address trimmed. */
export type StoryRedirectBody = { label: string; url: string };

export type StoryRedirectUrlIssue = 'linkRequired' | 'linkNotHttps' | 'linkInvalid';

export type StoryRedirectOutcome =
  | { status: 'none' }
  | {
      status: 'invalid';
      labelIssue: RedirectLabelIssue | null;
      urlIssue: StoryRedirectUrlIssue | null;
    }
  | { status: 'complete'; value: StoryRedirectBody };

/**
 * The story button's outcome (D-974, REDIR-22), from the SAME label and address helpers the post block uses so the two
 * screens cannot drift. `none`: both parts are empty (nothing is sent, no error). `complete`: the exact object the
 * kernel's `redirectStoryInputSchema` accepts, which is also its own output (so a second parse in the server action
 * changes nothing). `invalid`: the first label issue and the first address issue, so a half-filled sheet names the
 * missing part at once. Pure: no React, no pt-BR word, never throws, never logs.
 */
export function evaluateStoryRedirect(state: StoryRedirectFormState): StoryRedirectOutcome {
  const label = normalizeRedirectText(state.label);
  const url = state.url.trim();
  if (label === '' && url === '') return { status: 'none' };

  const labelIssue = labelIssueOf(label);
  const urlIssue = linkIssueOf(url);
  if (labelIssue !== null || urlIssue !== null) return { status: 'invalid', labelIssue, urlIssue };
  return { status: 'complete', value: { label, url } };
}
