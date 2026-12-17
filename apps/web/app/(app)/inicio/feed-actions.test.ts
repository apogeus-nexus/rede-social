import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '@/lib/bootstrap';
import {
  createComment,
  getComments,
  getReplies,
  likeComment,
  likePost,
  unlikeComment,
  unlikePost,
  updatePost,
} from '@/lib/feed';
import {
  createCommentAction,
  deletePostAction,
  likeCommentAction,
  likePostAction,
  loadCommentsAction,
  loadRepliesAction,
  unlikeCommentAction,
  unlikePostAction,
  updatePostAction,
} from './feed-actions';

/**
 * 09-11 (UI-D-500, D-469, R-P6): the like and comment actions name the API's two closed refusals.
 * A 403 whose `details.access` is `community_locked` answers `{ ok: false, code: 'community_locked' }`
 * (08.2, unchanged); one whose access is `follow_required` answers `code: 'follow_required'`; every
 * other failure stays `generic`. The actions return a CODE, never copy, and the access value is read
 * from the error's own `details`, so a 500 or a 403 with another word can never read as either.
 *
 * Stubbed: the `@/lib/feed` clients (they throw the `ApiClientError` the API's envelope becomes) and
 * `redirect`. Real: `ApiClientError`, the refusal map and the id schemas.
 */

vi.mock('@/lib/api', () => ({ apiFetch: vi.fn() }));

vi.mock('@/lib/bootstrap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/bootstrap')>()),
  getBootstrap: vi.fn(async () => ({ tenant: { timezone: 'America/Sao_Paulo' } })),
}));

vi.mock('@/lib/feed', () => ({
  createComment: vi.fn(),
  deleteComment: vi.fn(),
  getComments: vi.fn(),
  getFeed: vi.fn(),
  getReplies: vi.fn(),
  likeComment: vi.fn(),
  likePost: vi.fn(),
  softDeletePost: vi.fn(),
  unlikeComment: vi.fn(),
  unlikePost: vi.fn(),
  updatePost: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));
vi.mock('@/lib/tenant-host', () => ({ primaryHostOrigin: vi.fn(async () => 'https://x.example') }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next-intl/server', () => ({ getTranslations: vi.fn(async () => (key: string) => key) }));

const ID = '11111111-1111-4111-8111-111111111111';
const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

function refusal(status: number, details?: Record<string, unknown>) {
  return new ApiClientError(status, 'FORBIDDEN', details);
}
const FOLLOW = refusal(403, { access: 'follow_required' });
const COMMUNITY = refusal(403, { access: 'community_locked', communityId: ID });

beforeEach(() => {
  vi.clearAllMocks();
  logged.mockClear();
});

type Case = [name: string, mock: () => ReturnType<typeof vi.fn>, call: () => Promise<unknown>];

const CASES: Case[] = [
  ['likePostAction', () => vi.mocked(likePost), () => likePostAction(ID)],
  ['unlikePostAction', () => vi.mocked(unlikePost), () => unlikePostAction(ID)],
  ['likeCommentAction', () => vi.mocked(likeComment), () => likeCommentAction(ID)],
  ['unlikeCommentAction', () => vi.mocked(unlikeComment), () => unlikeCommentAction(ID)],
  ['createCommentAction', () => vi.mocked(createComment), () => createCommentAction(ID, 'oi')],
  ['loadCommentsAction', () => vi.mocked(getComments), () => loadCommentsAction(ID)],
  ['loadRepliesAction', () => vi.mocked(getReplies), () => loadRepliesAction(ID)],
];

describe.each(CASES)('%s', (_name, mock, call) => {
  it('answers code follow_required to a 403 whose access is follow_required', async () => {
    mock().mockRejectedValue(FOLLOW);
    await expect(call()).resolves.toEqual({ ok: false, code: 'follow_required' });
    expect(redirect).not.toHaveBeenCalled();
  });

  it('keeps answering code community_locked to the 08.2 refusal', async () => {
    mock().mockRejectedValue(COMMUNITY);
    await expect(call()).resolves.toEqual({ ok: false, code: 'community_locked' });
  });

  it('answers generic to a 500 even when its details name follow_required', async () => {
    mock().mockRejectedValueOnce(refusal(500, { access: 'follow_required' }));
    await expect(call()).resolves.toMatchObject({ ok: false, code: 'generic' });
  });

  // 11.1-15 (UI-D-893, D-888): a WRITE the API refuses with any other 403 is "refused", whatever the
  // body says (a reason is never read); a READ keeps answering generic. Every write sits beside the
  // same case for its read twin so the one term that differs is the action.
  const IS_WRITE = [
    'likePostAction',
    'unlikePostAction',
    'likeCommentAction',
    'unlikeCommentAction',
    'createCommentAction',
  ].includes(_name);

  it(
    IS_WRITE
      ? 'answers refused to a 403 with any other word and to a 403 without details'
      : 'answers generic to a 403 with any other word and to a 403 without details',
    async () => {
      for (const error of [refusal(403, { access: 'something_else' }), refusal(403)]) {
        mock().mockRejectedValueOnce(error);
        await expect(call()).resolves.toEqual({
          ok: false,
          code: IS_WRITE ? 'refused' : 'generic',
        });
      }
    },
  );

  it('a refused write raises no log line and no redirect', async () => {
    mock().mockRejectedValueOnce(refusal(403));
    await call();
    if (IS_WRITE) expect(logged).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it('answers generic to a 404 and to a 400 (not a refusal)', async () => {
    for (const status of [404, 400]) {
      mock().mockRejectedValueOnce(refusal(status));
      await expect(call()).resolves.toMatchObject({ ok: false, code: 'generic' });
    }
  });
});

/**
 * 12.10-09 (REDIR-11, REDIR-12, REDIR-28, D-967, D-968, D-980): the update action and the button.
 *
 *  - a refusal of the button by the shared update schema is named by the kernel's closed word, after the media words
 *    and before `empty_post`, and never reaches the API;
 *  - the body that reaches `updatePost` keeps the PATCH semantics: `redirect` ABSENT leaves the stored button alone,
 *    `null` removes it, an object replaces it, and the object travels in INPUT form (`destinationKind`, only the
 *    chosen kind's value), because the API validates the input shape, not the parse output (the latent bug of plan 07,
 *    fixed for create in plan 08);
 *  - the API's own refusals (`details.redirect`, `details.member`) reach the screen as closed codes.
 */
describe('updatePostAction - the button (12.10-09)', () => {
  const POST = '22222222-2222-4222-8222-222222222222';
  const sent = () => (vi.mocked(updatePost).mock.calls[0]?.[1] ?? {}) as Record<string, unknown>;
  const LINK_BUTTON = {
    label: 'Saiba mais',
    destinationKind: 'link',
    linkUrl: 'https://exemplo.com/a',
  };

  beforeEach(() => {
    vi.mocked(updatePost).mockResolvedValue({ id: POST } as never);
  });

  it('P1: a label of 25 characters, an empty label and a page kind with no page are named and never reach the API', async () => {
    const cases = [
      [{ ...LINK_BUTTON, label: 'a'.repeat(25) }, 'label_too_long'],
      [{ ...LINK_BUTTON, label: '  ' }, 'label_required'],
      [{ label: 'Loja', destinationKind: 'page' }, 'page_required'],
      [{ label: 'Loja', destinationKind: 'page', pageKey: 'nao-existe' }, 'page_invalid'],
      [{ label: 'Loja', destinationKind: 'link', linkUrl: 'http://exemplo.com' }, 'link_invalid'],
    ] as const;
    for (const [button, word] of cases) {
      const result = await updatePostAction(POST, { caption: 'Texto', redirect: button });
      expect(result).toEqual({ ok: false, code: 'redirect', redirect: word });
    }
    expect(updatePost).not.toHaveBeenCalled();
  });

  it('P2: a media issue still wins over a button issue', async () => {
    const result = await updatePostAction(POST, {
      caption: 'Texto',
      imageAssetIds: [ID],
      videoAssetId: ID,
      redirect: { ...LINK_BUTTON, label: '' },
    });
    expect(result).toEqual({ ok: false, code: 'gallery_and_video' });
    expect(updatePost).not.toHaveBeenCalled();
  });

  it('P3: a typed invalid button on an otherwise empty-looking update is named, not `empty_post`', async () => {
    const result = await updatePostAction(POST, {
      caption: '',
      imageAssetIds: [],
      videoAssetId: null,
      attachmentAssetIds: [],
      redirect: { ...LINK_BUTTON, label: '' },
    });
    expect(result).toEqual({ ok: false, code: 'redirect', redirect: 'label_required' });
    expect(updatePost).not.toHaveBeenCalled();
  });

  it('P4: `redirect: null` and a body with no `redirect` key both pass the parse', async () => {
    expect(await updatePostAction(POST, { caption: 'Texto', redirect: null })).toEqual({
      ok: true,
      postId: POST,
    });
    expect(await updatePostAction(POST, { caption: 'Texto' })).toEqual({ ok: true, postId: POST });
    expect(updatePost).toHaveBeenCalledTimes(2);
  });

  it('B1: the key ABSENT reaches the API absent (the stored button is left alone)', async () => {
    await updatePostAction(POST, { caption: 'Texto' });
    expect(sent()).toEqual({ caption: 'Texto' });
    expect(sent()).not.toHaveProperty('redirect');
  });

  it('B2: `null` reaches the API as null (remove the button)', async () => {
    await updatePostAction(POST, { caption: 'Texto', redirect: null });
    expect(sent()).toEqual({ caption: 'Texto', redirect: null });
  });

  it('B3: a link button reaches the API in INPUT form: destinationKind and the address, no kind, no nulls', async () => {
    await updatePostAction(POST, { caption: 'Texto', redirect: LINK_BUTTON });
    expect(sent()).toEqual({ caption: 'Texto', redirect: LINK_BUTTON });
    expect(sent().redirect).not.toHaveProperty('kind');
    expect(sent().redirect).not.toHaveProperty('pageKey');
  });

  it('B4: a page button reaches the API in input form with the page key and no address; the label is normalised', async () => {
    await updatePostAction(POST, {
      caption: 'Texto',
      redirect: {
        label: '  Ver   a loja ',
        destinationKind: 'page',
        pageKey: 'loja',
        linkUrl: 'https://x.com',
      },
    });
    expect(sent().redirect).toEqual({
      label: 'Ver a loja',
      destinationKind: 'page',
      pageKey: 'loja',
    });
  });

  it('B5: a body naming ONLY the button is not an empty update, and a surprise key never reaches the API', async () => {
    expect(await updatePostAction(POST, { redirect: null })).toEqual({ ok: true, postId: POST });
    expect(sent()).toEqual({ redirect: null });

    vi.mocked(updatePost).mockClear();
    const forged = await updatePostAction(POST, {
      caption: 'Texto',
      redirect: { ...LINK_BUTTON, href: '/x' },
    });
    expect(forged.ok).toBe(false);
    expect(updatePost).not.toHaveBeenCalled();
  });

  it('A1: an API 400 whose details.redirect is page_unavailable is the redirect failure', async () => {
    vi.mocked(updatePost).mockRejectedValue(refusal(400, { redirect: 'page_unavailable' }));
    expect(await updatePostAction(POST, { caption: 'Texto', redirect: LINK_BUTTON })).toEqual({
      ok: false,
      code: 'redirect',
      redirect: 'page_unavailable',
    });
    expect(logged).not.toHaveBeenCalled();
  });

  it('A2: details.member member_no_redirect is the member code', async () => {
    vi.mocked(updatePost).mockRejectedValue(refusal(403, { member: 'member_no_redirect' }));
    expect(await updatePostAction(POST, { caption: 'Texto', redirect: LINK_BUTTON })).toEqual({
      ok: false,
      code: 'member_no_redirect',
    });
  });

  it('A3: a complete update with the button reaches the API and revalidates the post paths as before', async () => {
    expect(await updatePostAction(POST, { caption: 'Texto', redirect: LINK_BUTTON })).toEqual({
      ok: true,
      postId: POST,
    });
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith('/inicio');
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith('/explorar');
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith(`/post/${POST}`);
  });

  it('A4: a removed post revalidates Início, Explorar and its own page (12.11-03)', async () => {
    await expect(deletePostAction(POST)).resolves.toEqual({ ok: true });
    expect(vi.mocked(revalidatePath).mock.calls.map(([target]) => target)).toEqual([
      '/inicio',
      '/explorar',
      `/post/${POST}`,
    ]);
  });
});
