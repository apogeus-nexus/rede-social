import { describe, expect, it } from 'vitest';
import {
  EMPTY_REDIRECT_FORM,
  evaluateRedirect,
  type RedirectFormState,
  redirectLabelCount,
  redirectOutcomesEqual,
} from './redirect-form';

/**
 * Phase 12.10 plan 07, Task 2 (REDIR-05, REDIR-06, REDIR-28): the pure client rules of the post button. Every case is
 * titled with the id it proves. EDGE-REDIR-28 is adjacency (24 and 25), empty and half-filled.
 */

const link = (over: Partial<RedirectFormState> = {}): RedirectFormState => ({
  ...EMPTY_REDIRECT_FORM,
  kind: 'link',
  ...over,
});
const page = (over: Partial<RedirectFormState> = {}): RedirectFormState => ({
  ...EMPTY_REDIRECT_FORM,
  kind: 'page',
  ...over,
});

const URL_OK = 'https://exemplo.com/oferta';

describe('EDGE-REDIR-28 adjacency: the 24 and 25 code point boundary', () => {
  it('a label of exactly 24 code points is complete', () => {
    expect(evaluateRedirect(link({ label: 'a'.repeat(24), linkUrl: URL_OK })).status).toBe(
      'complete',
    );
  });

  it('a label of 25 code points is labelTooLong', () => {
    expect(evaluateRedirect(link({ label: 'a'.repeat(25), linkUrl: URL_OK }))).toEqual({
      status: 'invalid',
      labelIssue: 'labelTooLong',
      destinationIssue: null,
    });
  });

  it('24 emoji count as 24, not 48 UTF-16 units', () => {
    const emoji = '😀'.repeat(24);
    expect(redirectLabelCount(emoji)).toBe(24);
    expect(evaluateRedirect(link({ label: emoji, linkUrl: URL_OK })).status).toBe('complete');
    expect(evaluateRedirect(link({ label: `${emoji}😀`, linkUrl: URL_OK })).status).toBe('invalid');
  });

  it('a decomposed accent counts once, after normalisation', () => {
    expect(redirectLabelCount('Café')).toBe(4);
    expect(redirectLabelCount('é'.repeat(24))).toBe(24);
    expect(evaluateRedirect(link({ label: 'é'.repeat(24), linkUrl: URL_OK })).status).toBe(
      'complete',
    );
  });

  it('a newline folds into one space before the count', () => {
    expect(redirectLabelCount('a\n\n b')).toBe(3);
  });
});

describe('EDGE-REDIR-28 empty and half-filled', () => {
  it('an empty or whitespace-only label with an empty value is none', () => {
    expect(evaluateRedirect(link())).toEqual({ status: 'none' });
    expect(evaluateRedirect(link({ label: '   \n ', linkUrl: '  ' }))).toEqual({ status: 'none' });
    expect(evaluateRedirect(page({ label: ' ' }))).toEqual({ status: 'none' });
  });

  it('only the CHOSEN kind decides none: the other segment memory is ignored', () => {
    expect(evaluateRedirect(link({ pageKey: 'loja' }))).toEqual({ status: 'none' });
    expect(evaluateRedirect(page({ linkUrl: URL_OK }))).toEqual({ status: 'none' });
  });

  it('a label with no value is invalid with the destination word of the kind', () => {
    expect(evaluateRedirect(link({ label: 'Saiba mais' }))).toEqual({
      status: 'invalid',
      labelIssue: null,
      destinationIssue: 'linkRequired',
    });
    expect(evaluateRedirect(page({ label: 'Saiba mais' }))).toEqual({
      status: 'invalid',
      labelIssue: null,
      destinationIssue: 'pageRequired',
    });
  });

  it('a value with no label is invalid with labelRequired', () => {
    expect(evaluateRedirect(link({ linkUrl: URL_OK }))).toEqual({
      status: 'invalid',
      labelIssue: 'labelRequired',
      destinationIssue: null,
    });
    expect(evaluateRedirect(page({ pageKey: 'loja' }))).toEqual({
      status: 'invalid',
      labelIssue: 'labelRequired',
      destinationIssue: null,
    });
  });

  it('a page kind with a label and no key is pageRequired', () => {
    const outcome = evaluateRedirect(page({ label: 'Ver loja' }));
    expect(outcome).toMatchObject({ status: 'invalid', destinationIssue: 'pageRequired' });
  });
});

describe('the address rule (T-12.10-28)', () => {
  const issueOf = (linkUrl: string) => {
    const outcome = evaluateRedirect(link({ label: 'Ver', linkUrl }));
    return outcome.status === 'invalid' ? outcome.destinationIssue : outcome.status;
  };

  it('the bare scheme is linkInvalid', () => {
    expect(issueOf('https://')).toBe('linkInvalid');
  });

  it('an http address is linkNotHttps', () => {
    expect(issueOf('http://exemplo.com')).toBe('linkNotHttps');
  });

  it('a script-scheme address and a bare host are refused as not https', () => {
    expect(issueOf('javascript:alert(1)')).toBe('linkNotHttps');
    expect(issueOf('exemplo.com')).toBe('linkNotHttps');
  });

  it('userinfo and inner whitespace are linkInvalid', () => {
    expect(issueOf('https://user:pass@exemplo.com')).toBe('linkInvalid');
    expect(issueOf('https://exemplo .com')).toBe('linkInvalid');
  });
});

describe('the complete outcome', () => {
  it('keeps only the chosen kind value: a link carries no page key', () => {
    const outcome = evaluateRedirect(
      link({ label: '  Saiba   mais ', linkUrl: ` ${URL_OK} `, pageKey: 'loja' }),
    );
    expect(outcome).toEqual({
      status: 'complete',
      value: { label: 'Saiba mais', destinationKind: 'link', linkUrl: URL_OK },
    });
  });

  it('keeps only the chosen kind value: a page carries no address', () => {
    const outcome = evaluateRedirect(page({ label: 'Ver loja', pageKey: 'loja', linkUrl: URL_OK }));
    expect(outcome).toEqual({
      status: 'complete',
      value: { label: 'Ver loja', destinationKind: 'page', pageKey: 'loja' },
    });
  });
});

describe('redirectOutcomesEqual (the edit screen reuses it)', () => {
  const a = evaluateRedirect(link({ label: 'Saiba mais', linkUrl: URL_OK }));

  it('two none outcomes and two identical complete outcomes are equal', () => {
    expect(redirectOutcomesEqual({ status: 'none' }, { status: 'none' })).toBe(true);
    expect(
      redirectOutcomesEqual(a, evaluateRedirect(link({ label: ' Saiba  mais', linkUrl: URL_OK }))),
    ).toBe(true);
  });

  it('a different label, kind or value is not equal', () => {
    expect(
      redirectOutcomesEqual(a, evaluateRedirect(link({ label: 'Outro', linkUrl: URL_OK }))),
    ).toBe(false);
    expect(
      redirectOutcomesEqual(a, evaluateRedirect(page({ label: 'Saiba mais', pageKey: 'loja' }))),
    ).toBe(false);
    expect(redirectOutcomesEqual(a, { status: 'none' })).toBe(false);
  });

  it('an invalid outcome is never equal, not even to another invalid one', () => {
    const invalid = evaluateRedirect(link({ label: 'x' }));
    expect(redirectOutcomesEqual(invalid, invalid)).toBe(false);
    expect(redirectOutcomesEqual(invalid, { status: 'none' })).toBe(false);
  });
});
