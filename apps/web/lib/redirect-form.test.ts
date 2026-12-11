import { redirectStoryInputSchema } from '@rede-social/contracts/redirect-button';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_REDIRECT_FORM,
  evaluateRedirect,
  evaluateStoryRedirect,
  type RedirectFormState,
  redirectLabelLength,
  redirectOutcomesEqual,
  redirectStatesEqual,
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
    expect(redirectLabelLength(emoji)).toBe(24);
    expect(evaluateRedirect(link({ label: emoji, linkUrl: URL_OK })).status).toBe('complete');
    expect(evaluateRedirect(link({ label: `${emoji}😀`, linkUrl: URL_OK })).status).toBe('invalid');
  });

  it('a decomposed accent counts once, after normalisation', () => {
    expect(redirectLabelLength('Café')).toBe(4);
    expect(redirectLabelLength('é'.repeat(24))).toBe(24);
    expect(evaluateRedirect(link({ label: 'é'.repeat(24), linkUrl: URL_OK })).status).toBe(
      'complete',
    );
  });

  it('a newline folds into one space before the count', () => {
    expect(redirectLabelLength('a\n\n b')).toBe(3);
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

/**
 * Phase 12.10 plan 11 (REDIR-22, D-974): the story button's two-part evaluator. One rule, one definition: it is built
 * from the same label and address helpers as the post's, and every case below is run through the kernel's
 * `redirectStoryInputSchema` as well, so the client rule and the API's rule count alike.
 */
describe('evaluateStoryRedirect - none, complete, invalid (12.10-11)', () => {
  it('S1. both empty (or only blanks) is none', () => {
    expect(evaluateStoryRedirect({ label: '', url: '' })).toEqual({ status: 'none' });
    expect(evaluateStoryRedirect({ label: ' \n ', url: '   ' })).toEqual({ status: 'none' });
  });

  it('S2. a label with no address names the address, an address with no label names the label, at once', () => {
    expect(evaluateStoryRedirect({ label: 'Saiba mais', url: '' })).toEqual({
      status: 'invalid',
      labelIssue: null,
      urlIssue: 'linkRequired',
    });
    expect(evaluateStoryRedirect({ label: '', url: URL_OK })).toEqual({
      status: 'invalid',
      labelIssue: 'labelRequired',
      urlIssue: null,
    });
  });

  it('S3. complete is exactly { label, url }: the label normalised, the address trimmed, no other key', () => {
    const outcome = evaluateStoryRedirect({ label: '  Saiba\n mais ', url: `  ${URL_OK} ` });
    expect(outcome).toEqual({ status: 'complete', value: { label: 'Saiba mais', url: URL_OK } });
    if (outcome.status === 'complete') {
      expect(Object.keys(outcome.value).sort()).toEqual(['label', 'url']);
    }
  });

  it('S4. the address issues tell a non-https prefix from a malformed https address', () => {
    const issue = (url: string) => {
      const outcome = evaluateStoryRedirect({ label: 'Oi', url });
      return outcome.status === 'invalid' ? outcome.urlIssue : outcome.status;
    };
    expect(issue('http://exemplo.com')).toBe('linkNotHttps');
    expect(issue('javascript:alert(1)')).toBe('linkNotHttps');
    expect(issue('exemplo.com')).toBe('linkNotHttps');
    expect(issue('https://')).toBe('linkInvalid');
    expect(issue('https://a b.com')).toBe('linkInvalid');
    expect(issue('https://user:pw@exemplo.com')).toBe('linkInvalid');
  });
});

describe('evaluateStoryRedirect agrees with the kernel redirectStoryInputSchema (12.10-11, REDIR-22 parity)', () => {
  const cases: { name: string; label: string; url: string }[] = [
    { name: 'a valid pair', label: 'Saiba mais', url: URL_OK },
    { name: 'a label of exactly 24 code points', label: 'a'.repeat(24), url: URL_OK },
    { name: 'a label of 25 code points', label: 'a'.repeat(25), url: URL_OK },
    { name: '24 emoji', label: '😀'.repeat(24), url: URL_OK },
    { name: '25 emoji', label: '😀'.repeat(25), url: URL_OK },
    { name: 'a decomposed accent label of 24', label: 'e\u0301'.repeat(24), url: URL_OK },
    { name: 'a label folded from a newline', label: 'a\n\n  b', url: URL_OK },
    { name: 'a whitespace-only label', label: ' \t\n ', url: URL_OK },
    { name: 'an empty label', label: '', url: URL_OK },
    { name: 'an empty address', label: 'Oi', url: '' },
    { name: 'a whitespace-only address', label: 'Oi', url: '   ' },
    { name: 'an address with padding', label: 'Oi', url: `  ${URL_OK}  ` },
    { name: 'http', label: 'Oi', url: 'http://exemplo.com' },
    { name: 'a script scheme', label: 'Oi', url: 'javascript:alert(1)' },
    { name: 'a bare scheme', label: 'Oi', url: 'https://' },
    { name: 'a bare host', label: 'Oi', url: 'exemplo.com' },
    { name: 'a space inside', label: 'Oi', url: 'https://exemplo.com/a b' },
    { name: 'userinfo', label: 'Oi', url: 'https://user:senha@exemplo.com' },
    {
      name: 'an address over 2048 units',
      label: 'Oi',
      url: `https://exemplo.com/${'a'.repeat(2100)}`,
    },
    { name: 'an upper-case scheme', label: 'Oi', url: 'HTTPS://exemplo.com' },
    { name: 'a protocol-relative address', label: 'Oi', url: '//exemplo.com' },
  ];

  const WORDS: Record<string, string[]> = {
    label_required: ['labelRequired'],
    label_too_long: ['labelTooLong'],
    link_required: ['linkRequired'],
    link_invalid: ['linkNotHttps', 'linkInvalid'],
  };

  for (const { name, label, url } of cases) {
    it(`P. ${name}: accepted by one exactly when accepted by the other`, () => {
      const outcome = evaluateStoryRedirect({ label, url });
      const parsed = redirectStoryInputSchema.safeParse({ label, url });
      // A pair with BOTH parts empty is "no button" to the client, and a refusal to the kernel's whole-or-absent rule.
      expect(outcome.status === 'complete').toBe(parsed.success);
      if (parsed.success && outcome.status === 'complete') {
        // The client's value is the kernel's output (and so also valid input to a second parse).
        expect(outcome.value).toEqual(parsed.data);
      }
      if (!parsed.success && outcome.status === 'invalid') {
        const word = parsed.error.issues[0]?.message ?? '';
        const mine = outcome.labelIssue ?? outcome.urlIssue ?? '';
        expect(WORDS[word]).toContain(mine);
      }
    });
  }
});

describe('redirectStatesEqual - the edit screen change check (12.10-09, D-980, REDIR-11)', () => {
  const saved = link({ label: 'Saiba mais', linkUrl: URL_OK });

  it('Q1: an unchanged pre-filled state equals its baseline, and both empty are equal', () => {
    expect(redirectStatesEqual(saved, { ...saved })).toBe(true);
    expect(redirectStatesEqual(EMPTY_REDIRECT_FORM, EMPTY_REDIRECT_FORM)).toBe(true);
    // the default segment of an empty block is not a change
    expect(redirectStatesEqual(page(), link())).toBe(true);
  });

  it('Q2: a changed label, kind, page or address is different', () => {
    expect(redirectStatesEqual(saved, link({ label: 'Outro', linkUrl: URL_OK }))).toBe(false);
    expect(
      redirectStatesEqual(saved, link({ label: 'Saiba mais', linkUrl: 'https://exemplo.com/b' })),
    ).toBe(false);
    expect(redirectStatesEqual(saved, page({ label: 'Saiba mais', pageKey: 'loja' }))).toBe(false);
    const pageSaved = page({ label: 'Ver a loja', pageKey: 'loja' });
    expect(redirectStatesEqual(pageSaved, page({ label: 'Ver a loja', pageKey: 'cursos' }))).toBe(
      false,
    );
  });

  it('Q3: removing the button (empty) or adding one to none is different from the baseline', () => {
    expect(redirectStatesEqual(saved, EMPTY_REDIRECT_FORM)).toBe(false);
    expect(redirectStatesEqual(EMPTY_REDIRECT_FORM, saved)).toBe(false);
  });

  it('Q4: an invalid half-filled state is different from every complete or empty baseline', () => {
    const half = link({ label: 'Saiba mais' });
    expect(redirectStatesEqual(half, saved)).toBe(false);
    expect(redirectStatesEqual(half, EMPTY_REDIRECT_FORM)).toBe(false);
    expect(redirectStatesEqual(half, half)).toBe(false);
  });

  it('Q5: the unchosen kind remembered value, a trailing space and a decomposed accent are not changes', () => {
    expect(redirectStatesEqual(saved, { ...saved, pageKey: 'loja' })).toBe(true);
    expect(
      redirectStatesEqual(saved, { ...saved, label: 'Saiba mais ', linkUrl: `${URL_OK} ` }),
    ).toBe(true);
    const composed = link({ label: 'Opção', linkUrl: URL_OK });
    const decomposed = link({ label: 'Opc\u0327a\u0303o', linkUrl: URL_OK });
    expect(redirectStatesEqual(composed, decomposed)).toBe(true);
  });
});
