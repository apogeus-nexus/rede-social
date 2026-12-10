import { isCheckoutLink } from '@rede-social/contracts/payments';
import { describe, expect, it } from 'vitest';
import {
  EXPLORAR_BANNER_LABEL_MAX,
  EXPLORAR_BANNER_PAGE_KEYS,
  EXPLORAR_BANNER_PAGES,
  EXPLORAR_BANNER_TEXT_MAX,
  explorarBannerAdminAnswerSchema,
  explorarBannerMemberAnswerSchema,
  explorarBannerSaveBodySchema,
  explorarBannerSwitchBodySchema,
  normalizeBannerText,
  SOCIAL_BANNER_ISSUE_SET,
  SOCIAL_BANNER_ISSUES,
} from '../contracts/index';

/**
 * 12.9-02 (BANNER-20, BANNER-21; D-946, D-951, D-953, D-960 to D-962): the Explorar banner's shared vocabulary, as
 * data. The API, the admin form and the member card import these names and repeat no literal, so the limits, the
 * refusal words and the exact key set of every answer are pinned here. A count, a schedule, a dismiss state, an
 * editor identity, a timestamp or a status word added to a shape later is a red test in this file.
 */

const UUID = '3f2b8c1e-5d4a-4b6f-9a7e-1c2d3e4f5a6b';
const keysOf = (schema: { shape: Record<string, unknown> }) => Object.keys(schema.shape).sort();
const issuesOf = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues.map((issue) => issue.message) ?? [];

/** The save body with every part valid; each test overrides what it probes. */
const full = {
  imageAssetId: UUID,
  text: 'Conheça a nova coleção',
  label: 'Ver agora',
  destinationKind: 'link',
  pageKey: null,
  linkUrl: 'https://example.com/colecao',
};

describe('the caps (D-951)', () => {
  it('are 140 for the text and 24 for the label', () => {
    expect(EXPLORAR_BANNER_TEXT_MAX).toBe(140);
    expect(EXPLORAR_BANNER_LABEL_MAX).toBe(24);
  });

  it('count code points: 140 accented letters (more than 140 bytes) pass, 141 fail with text_too_long', () => {
    const ok = explorarBannerSaveBodySchema.safeParse({ ...full, text: 'é'.repeat(140) });
    expect(ok.success).toBe(true);
    const over = explorarBannerSaveBodySchema.safeParse({ ...full, text: 'é'.repeat(141) });
    expect(over.success).toBe(false);
    expect(issuesOf(over)).toEqual(['text_too_long']);
  });

  it('count a label of 24 as passing and 25 as label_too_long', () => {
    expect(explorarBannerSaveBodySchema.safeParse({ ...full, label: 'a'.repeat(24) }).success).toBe(
      true,
    );
    const over = explorarBannerSaveBodySchema.safeParse({ ...full, label: 'a'.repeat(25) });
    expect(issuesOf(over)).toEqual(['label_too_long']);
  });

  it('count a decomposed (NFD) accent once, after normalisation', () => {
    const decomposed = 'é'.repeat(140);
    expect(decomposed.length).toBe(280);
    const parsed = explorarBannerSaveBodySchema.safeParse({ ...full, text: decomposed });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.text).toBe('é'.repeat(140));
  });
});

describe('normalizeBannerText', () => {
  it('turns CR, LF, tabs and runs of spaces into single spaces, trims and composes to NFC', () => {
    expect(normalizeBannerText('  uma\r\nlinha\t\tsó   \n\n com   quebras  ')).toBe(
      'uma linha só com quebras',
    );
    expect(normalizeBannerText('café')).toBe('café');
  });

  it('turns an empty, whitespace-only or newline-only value into the empty string', () => {
    for (const blank of ['', '   ', '\n', '\r\n\t \n']) {
      expect(normalizeBannerText(blank), JSON.stringify(blank)).toBe('');
    }
  });

  it('folds a control character and an unpaired surrogate into a space, so a stored value is always safe text', () => {
    expect(normalizeBannerText('a\u0000b')).toBe('a b');
    expect(normalizeBannerText('a\uD800b')).toBe('a b');
    expect(normalizeBannerText('\u0000')).toBe('');
  });

  it('stores null for a text or label that normalises to the empty string', () => {
    const parsed = explorarBannerSaveBodySchema.safeParse({
      ...full,
      text: ' \n\t ',
      label: '\r\n',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.text).toBeNull();
      expect(parsed.data.label).toBeNull();
    }
  });
});

describe('the link rule is isCheckoutLink and nothing else (D-946)', () => {
  const link = (linkUrl: string) =>
    explorarBannerSaveBodySchema.safeParse({ ...full, linkUrl, pageKey: null });

  it('refuses http, userinfo, a space, a control character and 2049 characters as link_invalid', () => {
    const tooLong = `https://example.com/${'a'.repeat(2049 - 'https://example.com/'.length)}`;
    expect(tooLong.length).toBe(2049);
    for (const bad of [
      'http://example.com/x',
      'https://user:pass@example.com/x',
      'https://@example.com/x',
      'https://example.com/a b',
      'https://example.com/a\u0001b',
      tooLong,
    ]) {
      expect(isCheckoutLink(bad), bad).toBe(false);
      expect(issuesOf(link(bad)), bad).toEqual(['link_invalid']);
    }
  });

  it('accepts exactly 2048 characters and the plain https link', () => {
    const edge = `https://example.com/${'a'.repeat(2048 - 'https://example.com/'.length)}`;
    expect(edge.length).toBe(2048);
    expect(isCheckoutLink(edge)).toBe(true);
    expect(link(edge).success).toBe(true);
    expect(link('https://example.com/colecao').success).toBe(true);
  });

  it('stores a blank link as null', () => {
    const parsed = link('   ');
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.linkUrl).toBeNull();
  });

  it('refuses a page key outside the closed list as page_invalid', () => {
    const page = (pageKey: string) =>
      explorarBannerSaveBodySchema.safeParse({
        ...full,
        destinationKind: 'page',
        pageKey,
        linkUrl: null,
      });
    for (const bad of ['/loja', 'LOJA', 'admin', 'loja ', '']) {
      expect(issuesOf(page(bad)), JSON.stringify(bad)).toEqual(['page_invalid']);
    }
    for (const good of EXPLORAR_BANNER_PAGE_KEYS) expect(page(good).success, good).toBe(true);
  });

  it('refuses a malformed image id as image_invalid', () => {
    const parsed = explorarBannerSaveBodySchema.safeParse({ ...full, imageAssetId: 'not-a-uuid' });
    expect(issuesOf(parsed)).toEqual(['image_invalid']);
  });
});

describe('the strict shapes: exact key sets (D-960, D-961, D-962)', () => {
  it('the save body is the WHOLE content: six keys, all nullable, a partial draft passes', () => {
    expect(keysOf(explorarBannerSaveBodySchema)).toEqual(
      ['destinationKind', 'imageAssetId', 'label', 'linkUrl', 'pageKey', 'text'].sort(),
    );
    const empty = {
      imageAssetId: null,
      text: null,
      label: null,
      destinationKind: null,
      pageKey: null,
      linkUrl: null,
    };
    expect(explorarBannerSaveBodySchema.safeParse(empty).success).toBe(true);
    expect(explorarBannerSaveBodySchema.safeParse(full).success).toBe(true);
  });

  it('the switch body is exactly { enabled }', () => {
    expect(keysOf(explorarBannerSwitchBodySchema)).toEqual(['enabled']);
    expect(explorarBannerSwitchBodySchema.safeParse({ enabled: true }).success).toBe(true);
    expect(explorarBannerSwitchBodySchema.safeParse({ enabled: 'yes' }).success).toBe(false);
  });

  it('the admin answer is exactly enabled, showing, reason, pages and content', () => {
    expect(keysOf(explorarBannerAdminAnswerSchema)).toEqual(
      ['content', 'enabled', 'pages', 'reason', 'showing'].sort(),
    );
    const content = explorarBannerAdminAnswerSchema.shape.content;
    expect(keysOf(content)).toEqual(
      ['destinationKind', 'imageAssetId', 'label', 'linkUrl', 'pageKey', 'text'].sort(),
    );
    const answer = {
      enabled: true,
      showing: false,
      reason: 'page_off',
      pages: EXPLORAR_BANNER_PAGES.map((page) => ({ key: page.key, available: true })),
      content: {
        imageAssetId: UUID,
        text: 'Texto',
        label: 'Ver',
        destinationKind: 'page',
        pageKey: 'loja',
        linkUrl: null,
      },
    };
    expect(explorarBannerAdminAnswerSchema.safeParse(answer).success).toBe(true);
    expect(explorarBannerAdminAnswerSchema.safeParse({ ...answer, reason: null }).success).toBe(
      true,
    );
    expect(explorarBannerAdminAnswerSchema.safeParse({ ...answer, reason: 'other' }).success).toBe(
      false,
    );
  });

  it('the member answer is { banner: null } or exactly { imageAssetId, text, label, href, external }', () => {
    expect(keysOf(explorarBannerMemberAnswerSchema)).toEqual(['banner']);
    expect(explorarBannerMemberAnswerSchema.safeParse({ banner: null }).success).toBe(true);
    const banner = {
      imageAssetId: UUID,
      text: 'Texto',
      label: 'Ver',
      href: '/loja',
      external: false,
    };
    expect(explorarBannerMemberAnswerSchema.safeParse({ banner }).success).toBe(true);
    // A partial banner is refused, so the card never renders half of one.
    for (const key of Object.keys(banner)) {
      const { [key as keyof typeof banner]: _dropped, ...partial } = banner;
      expect(explorarBannerMemberAnswerSchema.safeParse({ banner: partial }).success, key).toBe(
        false,
      );
    }
    // The page key, the stored kind and `enabled` never ride on the member answer.
    for (const extra of ['pageKey', 'destinationKind', 'enabled', 'linkUrl']) {
      expect(
        explorarBannerMemberAnswerSchema.safeParse({ banner: { ...banner, [extra]: 'x' } }).success,
        extra,
      ).toBe(false);
    }
  });

  it('every strict schema refuses a count, a schedule, a dismiss flag, an editor or a timestamp', () => {
    const unknownKeys = [
      'views',
      'clicks',
      'taps',
      'startsAt',
      'endsAt',
      'dismissible',
      'editor',
      'updatedBy',
      'updatedAt',
      'status',
    ];
    const adminAnswer = {
      enabled: false,
      showing: false,
      reason: null,
      pages: [],
      content: {
        imageAssetId: null,
        text: null,
        label: null,
        destinationKind: null,
        pageKey: null,
        linkUrl: null,
      },
    };
    for (const key of unknownKeys) {
      expect(
        explorarBannerSaveBodySchema.safeParse({ ...full, [key]: 1 }).success,
        `save ${key}`,
      ).toBe(false);
      expect(
        explorarBannerSwitchBodySchema.safeParse({ enabled: true, [key]: 1 }).success,
        `switch ${key}`,
      ).toBe(false);
      expect(
        explorarBannerAdminAnswerSchema.safeParse({ ...adminAnswer, [key]: 1 }).success,
        `admin ${key}`,
      ).toBe(false);
      expect(
        explorarBannerAdminAnswerSchema.safeParse({
          ...adminAnswer,
          content: { ...adminAnswer.content, [key]: 1 },
        }).success,
        `admin content ${key}`,
      ).toBe(false);
      expect(
        explorarBannerMemberAnswerSchema.safeParse({ banner: null, [key]: 1 }).success,
        `member ${key}`,
      ).toBe(false);
    }
    expect(explorarBannerAdminAnswerSchema.safeParse(adminAnswer).success).toBe(true);
  });
});

describe('the closed vocabulary and the page list (D-953)', () => {
  it('holds the twelve refusal words, in order, and the Set matches', () => {
    expect([...SOCIAL_BANNER_ISSUES]).toEqual([
      'text_required',
      'text_too_long',
      'label_required',
      'label_too_long',
      'link_required',
      'link_invalid',
      'page_required',
      'page_invalid',
      'page_unavailable',
      'image_required',
      'image_invalid',
      'incomplete',
    ]);
    expect(SOCIAL_BANNER_ISSUE_SET.size).toBe(12);
    for (const word of SOCIAL_BANNER_ISSUES)
      expect(SOCIAL_BANNER_ISSUE_SET.has(word), word).toBe(true);
    expect(SOCIAL_BANNER_ISSUE_SET.has('nothing')).toBe(false);
  });

  it('lists five pages in order, with unique keys of the shape ^[a-z]{1,24}$ and a matching key tuple', () => {
    expect(EXPLORAR_BANNER_PAGES.map((page) => page.key)).toEqual([
      'loja',
      'eventos',
      'cursos',
      'comunidades',
      'reels',
    ]);
    expect([...EXPLORAR_BANNER_PAGE_KEYS]).toEqual(EXPLORAR_BANNER_PAGES.map((page) => page.key));
    expect(EXPLORAR_BANNER_PAGES.map((page) => page.module)).toEqual([
      'store',
      'events',
      'courses',
      'communities',
      'reels',
    ]);
    expect(EXPLORAR_BANNER_PAGES.map((page) => page.href)).toEqual([
      '/loja',
      '/eventos',
      '/area-membros',
      '/comunidades',
      '/reels',
    ]);
    const keys = EXPLORAR_BANNER_PAGES.map((page) => page.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) expect(key).toMatch(/^[a-z]{1,24}$/);
  });
});
