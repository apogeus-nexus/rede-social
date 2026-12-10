import {
  normalizeRedirectText,
  REDIRECT_LABEL_MAX,
  REDIRECT_PAGE_KEYS,
  REDIRECT_PAGES,
} from '@rede-social/contracts/redirect-button';
import { describe, expect, it } from 'vitest';
import {
  EXPLORAR_BANNER_LABEL_MAX,
  EXPLORAR_BANNER_PAGE_KEYS,
  EXPLORAR_BANNER_PAGES,
  normalizeBannerText,
} from '../contracts';

/**
 * 12.10-01 (REDIR-29, REDIR-30; D-968): the banner's page list, label cap and normaliser are ALIASES of the kernel's,
 * not copies. The kernel package cannot import this module (MOD-02), so the identity is proved here, from the module
 * side, where the kernel subpath is a legal import.
 */
describe('the banner reads the lifted rule (REDIR-29, REDIR-30; EDGE-REDIR-29)', () => {
  it('normalizeBannerText IS normalizeRedirectText and agrees on the edge table', () => {
    expect(normalizeBannerText).toBe(normalizeRedirectText);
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
  });

  it('shares the same page array, key list and label cap with the kernel', () => {
    expect(EXPLORAR_BANNER_PAGES).toBe(REDIRECT_PAGES);
    expect(EXPLORAR_BANNER_PAGE_KEYS).toBe(REDIRECT_PAGE_KEYS);
    expect(EXPLORAR_BANNER_LABEL_MAX).toBe(REDIRECT_LABEL_MAX);
  });
});
