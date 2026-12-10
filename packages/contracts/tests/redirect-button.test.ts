import { describe, expect, it } from 'vitest';
// The banner's aliases (REDIR-29) are read through the real social contract file, the way the app tier does.
import {
  EXPLORAR_BANNER_PAGE_KEYS,
  EXPLORAR_BANNER_PAGES,
  normalizeBannerText,
} from '../../modules/social/contracts';
import type { ModuleKey } from '../src/modules';
import {
  normalizeRedirectText,
  REDIRECT_ISSUE_SET,
  REDIRECT_ISSUES,
  REDIRECT_LABEL_MAX,
  REDIRECT_PAGE_KEY_SET,
  REDIRECT_PAGE_KEYS,
  REDIRECT_PAGES,
  redirectDraftOf,
  redirectPageList,
  redirectPostInputSchema,
  redirectStoryInputSchema,
  reducePostRedirect,
  reduceStoryRedirect,
  resolveRedirectHref,
} from '../src/redirect-button';

const issueOf = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

const enabledOf = (...keys: ModuleKey[]): ReadonlySet<ModuleKey> => new Set<ModuleKey>(keys);

const pageBody = (over: Record<string, unknown> = {}) => ({
  label: 'Ver eventos',
  destinationKind: 'page',
  pageKey: 'eventos',
  linkUrl: null,
  ...over,
});
const linkBody = (over: Record<string, unknown> = {}) => ({
  label: 'Saiba mais',
  destinationKind: 'link',
  pageKey: null,
  linkUrl: 'https://example.com/oferta',
  ...over,
});

describe('the closed vocabulary (REDIR-01, REDIR-30; D-968)', () => {
  it('keeps the five keys in this exact order and the cursos path at /area-membros (EDGE-REDIR-02)', () => {
    expect([...REDIRECT_PAGE_KEYS]).toEqual(['loja', 'eventos', 'cursos', 'comunidades', 'reels']);
    expect(REDIRECT_PAGES.map((p) => [p.key, p.module, p.href])).toEqual([
      ['loja', 'store', '/loja'],
      ['eventos', 'events', '/eventos'],
      ['cursos', 'courses', '/area-membros'],
      ['comunidades', 'communities', '/comunidades'],
      ['reels', 'reels', '/reels'],
    ]);
    expect(REDIRECT_PAGE_KEY_SET.has('eventos')).toBe(true);
    expect(REDIRECT_PAGE_KEY_SET.has('/eventos')).toBe(false);
    expect(REDIRECT_LABEL_MAX).toBe(24);
  });

  it('is a literal refusal tuple in this order (REDIR-30)', () => {
    expect([...REDIRECT_ISSUES]).toEqual([
      'label_required',
      'label_too_long',
      'link_required',
      'link_invalid',
      'page_required',
      'page_invalid',
      'page_unavailable',
      'incomplete',
    ]);
    expect(REDIRECT_ISSUE_SET.has('page_invalid')).toBe(true);
    expect(REDIRECT_ISSUE_SET.has('text_required')).toBe(false);
  });
});

describe('the label (REDIR-01, REDIR-22; EDGE-REDIR-01)', () => {
  it('accepts exactly 24 code points and refuses 25', () => {
    expect(redirectPostInputSchema.safeParse(pageBody({ label: 'a'.repeat(24) })).success).toBe(
      true,
    );
    expect(issueOf(redirectPostInputSchema.safeParse(pageBody({ label: 'a'.repeat(25) })))).toBe(
      'label_too_long',
    );
  });

  it('folds a trailing newline before counting', () => {
    const parsed = redirectPostInputSchema.safeParse(pageBody({ label: `${'a'.repeat(24)}\n` }));
    expect(parsed.success).toBe(true);
    expect(parsed.data?.label).toBe('a'.repeat(24));
  });

  it('counts 24 decomposed accented letters as 24 and an emoji as one code point', () => {
    const decomposed = 'é'.repeat(24);
    const ok = redirectPostInputSchema.safeParse(pageBody({ label: decomposed }));
    expect(ok.success).toBe(true);
    expect([...(ok.data?.label ?? '')].length).toBe(24);
    expect(
      redirectPostInputSchema.safeParse(pageBody({ label: '\u{1F600}'.repeat(24) })).success,
    ).toBe(true);
    expect(
      issueOf(redirectPostInputSchema.safeParse(pageBody({ label: '\u{1F600}'.repeat(25) }))),
    ).toBe('label_too_long');
  });

  it('refuses empty, whitespace-only and control-only labels as label_required', () => {
    for (const label of ['', '   ', '\n\t ', '\u0000\u0007\u001f']) {
      expect(issueOf(redirectPostInputSchema.safeParse(pageBody({ label })))).toBe(
        'label_required',
      );
      expect(
        issueOf(redirectStoryInputSchema.safeParse({ label, url: 'https://example.com' })),
      ).toBe('label_required');
    }
  });

  it('reports the label word first when label AND destination are bad (ordering)', () => {
    const result = redirectPostInputSchema.safeParse(
      pageBody({ label: '', destinationKind: 'page', pageKey: 'nope' }),
    );
    expect(result.success).toBe(false);
    expect(issueOf(result)).toBe('label_required');
  });
});

describe('the post input (REDIR-01, REDIR-02, REDIR-05; D-968)', () => {
  it('parses a complete page button and drops the unchosen link value', () => {
    const parsed = redirectPostInputSchema.safeParse(
      pageBody({ linkUrl: 'https://example.com/ignored' }),
    );
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({
      label: 'Ver eventos',
      kind: 'page',
      pageKey: 'eventos',
      linkUrl: null,
    });
  });

  it('parses a complete link button and drops the unchosen page key', () => {
    const parsed = redirectPostInputSchema.safeParse(linkBody({ pageKey: 'loja' }));
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual({
      label: 'Saiba mais',
      kind: 'link',
      pageKey: null,
      linkUrl: 'https://example.com/oferta',
    });
  });

  it('trims the address and normalises the label', () => {
    const parsed = redirectPostInputSchema.safeParse(
      linkBody({ label: '  Saiba \n mais ', linkUrl: '  https://example.com/x  ' }),
    );
    expect(parsed.data?.label).toBe('Saiba mais');
    expect(parsed.data?.linkUrl).toBe('https://example.com/x');
  });

  it('accepts the optional keys left out entirely', () => {
    expect(
      redirectPostInputSchema.safeParse({ label: 'Ver', destinationKind: 'page', pageKey: 'reels' })
        .success,
    ).toBe(true);
    expect(
      redirectPostInputSchema.safeParse({
        label: 'Ver',
        destinationKind: 'link',
        linkUrl: 'https://example.com',
      }).success,
    ).toBe(true);
  });

  it('refuses a label-only or a destination-only body as incomplete', () => {
    expect(issueOf(redirectPostInputSchema.safeParse({ label: 'Ver' }))).toBe('incomplete');
    expect(
      issueOf(redirectPostInputSchema.safeParse({ destinationKind: 'page', pageKey: 'loja' })),
    ).toBe('incomplete');
    expect(issueOf(redirectPostInputSchema.safeParse({}))).toBe('incomplete');
    expect(issueOf(redirectPostInputSchema.safeParse(pageBody({ destinationKind: 'sms' })))).toBe(
      'incomplete',
    );
  });

  it('names the page word when the key is missing or outside the closed list (REDIR-02)', () => {
    expect(issueOf(redirectPostInputSchema.safeParse(pageBody({ pageKey: null })))).toBe(
      'page_required',
    );
    expect(issueOf(redirectPostInputSchema.safeParse(pageBody({ pageKey: '' })))).toBe(
      'page_required',
    );
    for (const pageKey of ['admin', '/eventos', 'Eventos', 'eventos ', 'https://evil.example']) {
      expect(issueOf(redirectPostInputSchema.safeParse(pageBody({ pageKey })))).toBe(
        'page_invalid',
      );
    }
  });

  it('is strict: a surprise key (a path, an href) fails the parse and is never stored (REDIR-02)', () => {
    expect(redirectPostInputSchema.safeParse(pageBody({ href: '/admin' })).success).toBe(false);
    expect(redirectPostInputSchema.safeParse(pageBody({ path: '/admin' })).success).toBe(false);
  });
});

describe('the https link rule (REDIR-03; EDGE-REDIR-03)', () => {
  const bad = [
    'http://x',
    'javascript:alert(1)',
    'https://u:p@h',
    'https://@h',
    'https://a b',
    'https://',
    `https://example.com/${'a'.repeat(2049 - 'https://example.com/'.length)}`,
    `https://example.com/${'\u{1F600}'.repeat(1025)}`,
  ];

  it('refuses every bad address as link_invalid on the post and the story', () => {
    for (const linkUrl of bad) {
      expect(issueOf(redirectPostInputSchema.safeParse(linkBody({ linkUrl })))).toBe(
        'link_invalid',
      );
      expect(issueOf(redirectStoryInputSchema.safeParse({ label: 'Ver', url: linkUrl }))).toBe(
        'link_invalid',
      );
    }
  });

  it('accepts a normal address and exactly 2048 UTF-16 units', () => {
    const edge = `https://example.com/${'a'.repeat(2048 - 'https://example.com/'.length)}`;
    expect(edge.length).toBe(2048);
    for (const linkUrl of ['https://example.com/x?y=1#z', edge]) {
      expect(redirectPostInputSchema.safeParse(linkBody({ linkUrl })).success).toBe(true);
      expect(redirectStoryInputSchema.safeParse({ label: 'Ver', url: linkUrl }).success).toBe(true);
    }
  });

  it('calls an empty or whitespace address link_required, never link_invalid', () => {
    for (const linkUrl of [null, '', '   ']) {
      expect(issueOf(redirectPostInputSchema.safeParse(linkBody({ linkUrl })))).toBe(
        'link_required',
      );
    }
    expect(issueOf(redirectStoryInputSchema.safeParse({ label: 'Ver', url: '  ' }))).toBe(
      'link_required',
    );
  });
});

describe('the story input (REDIR-22; D-974)', () => {
  it('parses a whole { label, url } and trims the address', () => {
    const parsed = redirectStoryInputSchema.safeParse({
      label: ' Saiba mais ',
      url: ' https://example.com/oferta ',
    });
    expect(parsed.data).toEqual({ label: 'Saiba mais', url: 'https://example.com/oferta' });
  });

  it('refuses a label-only or a url-only body as incomplete', () => {
    expect(issueOf(redirectStoryInputSchema.safeParse({ label: 'Ver' }))).toBe('incomplete');
    expect(issueOf(redirectStoryInputSchema.safeParse({ url: 'https://example.com' }))).toBe(
      'incomplete',
    );
  });

  it('has no kind and no page key: a story picks no app page', () => {
    expect(
      redirectStoryInputSchema.safeParse({
        label: 'Ver',
        url: 'https://example.com',
        destinationKind: 'link',
      }).success,
    ).toBe(false);
    expect(
      redirectStoryInputSchema.safeParse({
        label: 'Ver',
        url: 'https://example.com',
        pageKey: 'loja',
      }).success,
    ).toBe(false);
  });

  it('refuses 25 code points and keeps the label word first', () => {
    expect(
      issueOf(redirectStoryInputSchema.safeParse({ label: 'a'.repeat(25), url: 'http://x' })),
    ).toBe('label_too_long');
  });
});

describe('the read-time reducers (D-973, D-982; REDIR-05)', () => {
  const pageRow = (over: Record<string, unknown> = {}) => ({
    redirect_label: 'Ver eventos',
    redirect_kind: 'page',
    redirect_page_key: 'eventos',
    redirect_url: null,
    ...over,
  });
  const linkRow = (over: Record<string, unknown> = {}) => ({
    redirect_label: 'Saiba mais',
    redirect_kind: 'link',
    redirect_page_key: null,
    redirect_url: 'https://example.com/oferta',
    ...over,
  });

  it('resolveRedirectHref answers the table href only when the module is on', () => {
    expect(resolveRedirectHref('eventos', enabledOf('events'))).toBe('/eventos');
    expect(resolveRedirectHref('cursos', enabledOf('courses'))).toBe('/area-membros');
    expect(resolveRedirectHref('eventos', enabledOf('store'))).toBeNull();
    expect(resolveRedirectHref('admin', enabledOf('events'))).toBeNull();
    expect(resolveRedirectHref(null, enabledOf('events'))).toBeNull();
  });

  it('answers a page whose module is on as { label, href, external: false }', () => {
    expect(reducePostRedirect(pageRow(), enabledOf('events'))).toEqual({
      label: 'Ver eventos',
      href: '/eventos',
      external: false,
    });
  });

  it('answers null for a page whose module is off', () => {
    expect(reducePostRedirect(pageRow(), enabledOf('store'))).toBeNull();
    expect(reducePostRedirect(pageRow(), enabledOf())).toBeNull();
  });

  it('answers a link as external and never drops it by a module flag', () => {
    expect(reducePostRedirect(linkRow(), enabledOf())).toEqual({
      label: 'Saiba mais',
      href: 'https://example.com/oferta',
      external: true,
    });
  });

  it('re-checks a stored link with the https rule at read time', () => {
    expect(
      reducePostRedirect(linkRow({ redirect_url: 'javascript:alert(1)' }), enabledOf()),
    ).toBeNull();
    expect(
      reducePostRedirect(linkRow({ redirect_url: 'http://example.com' }), enabledOf()),
    ).toBeNull();
  });

  it('answers null for a partial or unknown-kind row', () => {
    expect(reducePostRedirect(pageRow({ redirect_label: null }), enabledOf('events'))).toBeNull();
    expect(reducePostRedirect(pageRow({ redirect_label: '' }), enabledOf('events'))).toBeNull();
    expect(reducePostRedirect(pageRow({ redirect_kind: null }), enabledOf('events'))).toBeNull();
    expect(reducePostRedirect(pageRow({ redirect_kind: 'sms' }), enabledOf('events'))).toBeNull();
    expect(
      reducePostRedirect(pageRow({ redirect_page_key: null }), enabledOf('events')),
    ).toBeNull();
    expect(
      reducePostRedirect(pageRow({ redirect_page_key: 'admin' }), enabledOf('events')),
    ).toBeNull();
    expect(reducePostRedirect(linkRow({ redirect_url: null }), enabledOf())).toBeNull();
    expect(reducePostRedirect({}, enabledOf('events'))).toBeNull();
  });

  it('answers exactly the keys external, href, label (REDIR-16 at the pure level)', () => {
    const page = reducePostRedirect(pageRow(), enabledOf('events'));
    const link = reducePostRedirect(linkRow(), enabledOf());
    expect(Object.keys(page ?? {}).sort()).toEqual(['external', 'href', 'label']);
    expect(Object.keys(link ?? {}).sort()).toEqual(['external', 'href', 'label']);
  });

  it('reduceStoryRedirect answers { label, href } or null', () => {
    const answer = reduceStoryRedirect({
      redirect_label: 'Saiba mais',
      redirect_url: 'https://example.com/oferta',
    });
    expect(answer).toEqual({ label: 'Saiba mais', href: 'https://example.com/oferta' });
    expect(Object.keys(answer ?? {}).sort()).toEqual(['href', 'label']);
    expect(reduceStoryRedirect({ redirect_label: 'Saiba mais', redirect_url: null })).toBeNull();
    expect(
      reduceStoryRedirect({ redirect_label: null, redirect_url: 'https://example.com' }),
    ).toBeNull();
    expect(
      reduceStoryRedirect({ redirect_label: 'Ver', redirect_url: 'http://example.com' }),
    ).toBeNull();
    expect(reduceStoryRedirect({})).toBeNull();
  });

  it('redirectDraftOf answers the admin pre-fill, pageAvailable false only for an off page', () => {
    expect(redirectDraftOf(pageRow(), enabledOf('events'))).toEqual({
      label: 'Ver eventos',
      destinationKind: 'page',
      pageKey: 'eventos',
      linkUrl: null,
      pageAvailable: true,
    });
    expect(redirectDraftOf(pageRow(), enabledOf())).toEqual({
      label: 'Ver eventos',
      destinationKind: 'page',
      pageKey: 'eventos',
      linkUrl: null,
      pageAvailable: false,
    });
    expect(redirectDraftOf(linkRow(), enabledOf())).toEqual({
      label: 'Saiba mais',
      destinationKind: 'link',
      pageKey: null,
      linkUrl: 'https://example.com/oferta',
      pageAvailable: true,
    });
    expect(redirectDraftOf({}, enabledOf())).toBeNull();
    expect(redirectDraftOf(pageRow({ redirect_kind: 'sms' }), enabledOf('events'))).toBeNull();
  });

  it('redirectPageList answers { key, available } in list order', () => {
    expect(redirectPageList(enabledOf('events', 'reels'))).toEqual([
      { key: 'loja', available: false },
      { key: 'eventos', available: true },
      { key: 'cursos', available: false },
      { key: 'comunidades', available: false },
      { key: 'reels', available: true },
    ]);
  });
});

describe('the banner is the same rule (REDIR-29, REDIR-30; EDGE-REDIR-29)', () => {
  it('normalizeBannerText agrees with normalizeRedirectText on the edge table', () => {
    const table = [
      '',
      '   ',
      'é',
      'a\r\nb',
      'a b',
      'a\t\t\tb',
      'a\uD800b',
      'a\uDC00',
      'a'.repeat(24),
      'a'.repeat(25),
    ];
    for (const value of table) {
      expect(normalizeBannerText(value)).toBe(normalizeRedirectText(value));
    }
    expect(normalizeBannerText).toBe(normalizeRedirectText);
  });

  it('shares the same page array and key list with the kernel', () => {
    expect(EXPLORAR_BANNER_PAGES).toBe(REDIRECT_PAGES);
    expect(EXPLORAR_BANNER_PAGE_KEYS).toBe(REDIRECT_PAGE_KEYS);
  });
});
