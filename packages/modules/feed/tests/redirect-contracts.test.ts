import { describe, expect, it } from 'vitest';
import {
  createPostSchema,
  FEED_MEMBER_ISSUES,
  feedPostRedirectDraftSchema,
  feedPostRedirectSchema,
  feedPostSchema,
  feedRedirectPagesAnswerSchema,
  updatePostSchema,
} from '../contracts/index';

/**
 * 12.10-03 (REDIR-04, REDIR-05, REDIR-16, REDIR-31, REDIR-32; D-968, D-982) as the feed module's PUBLISHED CONTRACT,
 * asserted without a database: the nested optional `redirect` on the two write bodies and the optional `redirect` key
 * of the read answer.
 *
 * Two rules live here:
 *  1. The write bodies carry ONE nested key `redirect` (the kernel's whole-or-absent input or null), so "all or none"
 *     is a type fact and both bodies stay `.strict()`.
 *  2. The read answer's `redirect` is OPTIONAL and its key set is a LITERAL array (`external`, `href`, `label`), so a key
 *     added later (a page key, a kind, an editor, a counter) is a red test, and a button-less post keeps today's keys.
 */

const UUID = '11111111-1111-4111-8111-111111111111';
const OTHER_UUID = '22222222-2222-4222-8222-222222222222';

const POST = {
  id: UUID,
  createdAt: '2026-12-10T12:00:00.000000Z',
  editedAt: null,
  caption: 'olá',
  author: { membershipId: OTHER_UUID, displayName: 'Helena', avatarAssetId: null },
  likeCount: 0,
  commentCount: 0,
  viewerLiked: false,
  communityId: null,
  community: null,
  canManage: true,
  mediaKind: 'none' as const,
  media: [],
  linkPreview: null,
};

const PAGE_BUTTON = { label: 'Ver eventos', destinationKind: 'page', pageKey: 'eventos' };

describe('createPostSchema.redirect (REDIR-04, REDIR-05)', () => {
  it('1. a complete page button parses into the kernel output shape', () => {
    const parsed = createPostSchema.safeParse({ caption: 'aviso', redirect: PAGE_BUTTON });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.redirect).toEqual({
      label: 'Ver eventos',
      kind: 'page',
      pageKey: 'eventos',
      linkUrl: null,
    });
  });

  it('2. a complete link button parses and keeps only the link', () => {
    const parsed = createPostSchema.safeParse({
      caption: 'aviso',
      redirect: {
        label: 'Saiba mais',
        destinationKind: 'link',
        linkUrl: 'https://exemplo.com.br/a',
        pageKey: 'loja',
      },
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.redirect).toEqual({
      label: 'Saiba mais',
      kind: 'link',
      pageKey: null,
      linkUrl: 'https://exemplo.com.br/a',
    });
  });

  it('3. redirect: null parses (the body names the key and means "no button")', () => {
    const parsed = createPostSchema.safeParse({ caption: 'aviso', redirect: null });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.redirect).toBeNull();
  });

  it('4. a body with no redirect key parses and leaves it undefined', () => {
    const parsed = createPostSchema.safeParse({ caption: 'aviso' });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.redirect).toBeUndefined();
  });

  it('5. a half-filled button fails with the kernel word as the issue message', () => {
    const noLabel = createPostSchema.safeParse({
      caption: 'aviso',
      redirect: { destinationKind: 'page', pageKey: 'eventos' },
    });
    expect(noLabel.success).toBe(false);
    expect(!noLabel.success && noLabel.error.issues.map((issue) => issue.message)).toContain(
      'incomplete',
    );
    const noPage = createPostSchema.safeParse({
      caption: 'aviso',
      redirect: { label: 'Ver', destinationKind: 'page' },
    });
    expect(!noPage.success && noPage.error.issues.map((issue) => issue.message)).toContain(
      'page_required',
    );
    const tooLong = createPostSchema.safeParse({
      caption: 'aviso',
      redirect: { ...PAGE_BUTTON, label: 'x'.repeat(25) },
    });
    expect(!tooLong.success && tooLong.error.issues.map((issue) => issue.message)).toContain(
      'label_too_long',
    );
  });

  it('6. a surprise key under redirect, or beside it, fails the strict parse', () => {
    expect(
      createPostSchema.safeParse({ caption: 'aviso', redirect: { ...PAGE_BUTTON, href: '/x' } })
        .success,
    ).toBe(false);
    expect(
      createPostSchema.safeParse({ caption: 'aviso', redirect: PAGE_BUTTON, audience: 'followers' })
        .success,
    ).toBe(false);
    expect(createPostSchema.safeParse({ caption: 'aviso', href: '/eventos' }).success).toBe(false);
  });

  it('7. the publishable rule is untouched: a complete button never rescues an empty post', () => {
    const parsed = createPostSchema.safeParse({ caption: '', redirect: PAGE_BUTTON });
    expect(parsed.success).toBe(false);
    expect(!parsed.success && parsed.error.issues.map((issue) => issue.message)).toContain(
      'empty_post',
    );
  });
});

describe('updatePostSchema.redirect (REDIR-11, REDIR-12)', () => {
  it('8. a patch naming only a button, or only null, is not an empty update', () => {
    expect(updatePostSchema.safeParse({ redirect: PAGE_BUTTON }).success).toBe(true);
    expect(updatePostSchema.safeParse({ redirect: null }).success).toBe(true);
    expect(updatePostSchema.safeParse({}).success).toBe(false);
  });

  it('9. the absent key stays undefined and null stays null, so the service can tell the three states apart', () => {
    const absent = updatePostSchema.safeParse({ caption: 'novo' });
    expect(absent.success && 'redirect' in absent.data).toBe(false);
    const cleared = updatePostSchema.safeParse({ redirect: null });
    expect(cleared.success && cleared.data.redirect).toBeNull();
  });

  it('10. a half-filled button and a surprise key are refused', () => {
    expect(updatePostSchema.safeParse({ redirect: { label: 'Ver' } }).success).toBe(false);
    expect(updatePostSchema.safeParse({ redirect: { ...PAGE_BUTTON, extra: 1 } }).success).toBe(
      false,
    );
  });
});

describe('FEED_MEMBER_ISSUES carries the role refusal (REDIR-07, REDIR-08)', () => {
  it('11. member_no_redirect is a word of the member vocabulary', () => {
    expect(FEED_MEMBER_ISSUES).toContain('member_no_redirect');
  });
});

describe('feedPostSchema.redirect (REDIR-16, REDIR-31, REDIR-32; D-982)', () => {
  it('12. the member answer object has exactly the keys external, href and label, as a literal list', () => {
    expect(Object.keys(feedPostRedirectSchema.shape).sort()).toEqual(['external', 'href', 'label']);
  });

  it('13. a post parses with the optional redirect and without it', () => {
    const withButton = feedPostSchema.safeParse({
      ...POST,
      redirect: { label: 'Ver eventos', href: '/eventos', external: false },
    });
    expect(withButton.success).toBe(true);
    expect(withButton.success && withButton.data.redirect).toEqual({
      label: 'Ver eventos',
      href: '/eventos',
      external: false,
    });
    const without = feedPostSchema.safeParse(POST);
    expect(without.success).toBe(true);
    expect(without.success && 'redirect' in without.data).toBe(false);
  });

  it('14. an extra key under redirect fails the strict parse (no page key, no kind, no editor, no counter)', () => {
    for (const extra of ['pageKey', 'kind', 'destinationKind', 'updatedBy', 'clicks']) {
      const parsed = feedPostSchema.safeParse({
        ...POST,
        redirect: { label: 'Ver', href: '/eventos', external: false, [extra]: 'x' },
      });
      expect(parsed.success, extra).toBe(false);
    }
  });

  it('15. redirect is never null on the wire: the key is omitted, never null', () => {
    expect(feedPostSchema.safeParse({ ...POST, redirect: null }).success).toBe(false);
  });

  it("16. a button-less post keeps the old keys: the shape holds the old keys plus the optional redirect and the admin author's redirectDraft", () => {
    expect(Object.keys(feedPostSchema.shape).sort()).toEqual(
      [
        'access',
        'audience',
        'author',
        'canBlock',
        'canManage',
        'canPin',
        'canReport',
        'caption',
        'commentCount',
        'community',
        'communityId',
        'createdAt',
        'editedAt',
        'id',
        'likeCount',
        'linkPreview',
        'media',
        'mediaKind',
        'pinned',
        'redirect',
        'redirectDraft',
        'removal',
        'viewerLiked',
        // 12.12-01 (D-999): the optional YouTube object of a `youtube` post.
        'youtube',
      ].sort(),
    );
  });

  it('17. the older strict schema (no redirect key) parses a button-less payload: a newer API against an older web keeps working', () => {
    const olderWeb = feedPostSchema.omit({ redirect: true });
    expect(olderWeb.safeParse(POST).success).toBe(true);
    // The strict old shape is exactly why the key is omitted rather than null (and why web ships before the API).
    expect(olderWeb.safeParse({ ...POST, redirect: null }).success).toBe(false);
    // The newer web reads a missing key as no button.
    const newer = feedPostSchema.safeParse(POST);
    expect(newer.success && newer.data.redirect).toBeUndefined();
  });
});

describe('feedPostRedirectDraftSchema and the redirect-pages answer (REDIR-16, REDIR-34, REDIR-35; D-980, D-982)', () => {
  it('17. the admin draft has exactly the keys destinationKind, label, linkUrl, pageAvailable and pageKey, as a literal list', () => {
    expect(Object.keys(feedPostRedirectDraftSchema.shape).sort()).toEqual([
      'destinationKind',
      'label',
      'linkUrl',
      'pageAvailable',
      'pageKey',
    ]);
  });

  it('18. the redirect-pages answer is { pages } and each entry is { available, key }, as literal lists', () => {
    expect(Object.keys(feedRedirectPagesAnswerSchema.shape)).toEqual(['pages']);
    const entry = feedRedirectPagesAnswerSchema.shape.pages.element;
    expect(Object.keys(entry.shape).sort()).toEqual(['available', 'key']);
  });

  it('19. a post parses with the optional redirectDraft and without it, and a surprise draft key is refused', () => {
    const draft = {
      label: 'Ver eventos',
      destinationKind: 'page',
      pageKey: 'eventos',
      linkUrl: null,
      pageAvailable: true,
    };
    const withDraft = feedPostSchema.safeParse({ ...POST, redirectDraft: draft });
    expect(withDraft.success).toBe(true);
    expect(feedPostSchema.safeParse(POST).success).toBe(true);
    expect(
      feedPostSchema.safeParse({ ...POST, redirectDraft: { ...draft, editedBy: 'x' } }).success,
    ).toBe(false);
    expect(
      feedPostSchema.safeParse({ ...POST, redirectDraft: { ...draft, destinationKind: 'other' } })
        .success,
    ).toBe(false);
  });
});
