// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.9-06 Task 1 (D-946, D-951, D-958, BANNER-31; T-12.9-29, T-12.9-30, T-12.9-31): the save action at the transport.
 * An invalid body never reaches the API (the shared schema runs first), the request is the WHOLE content and nothing
 * else (no tenant id), the API's refusal word comes back as `invalid`, a 403 is never turned into a success, a
 * membership refusal redirects outside the try block, and no typed value reaches a log line.
 */

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), revalidatePath: vi.fn() }));

class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(`API ${status} ${code}`);
  }
}
vi.mock('next/cache', () => ({ revalidatePath: (...a: unknown[]) => mocks.revalidatePath(...a) }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => mocks.apiFetch(...args) }));
vi.mock('@/lib/bootstrap', () => ({
  ApiClientError,
  bootstrapRedirectPath: (error: ApiClientError) =>
    error.code === 'MEMBERSHIP_BLOCKED' ? '/auth/blocked' : null,
}));

const { saveExplorarBannerAction } = await import('./actions');

const IMAGE = '0b000000-0000-4000-8000-000000000001';
const BODY = {
  imageAssetId: IMAGE,
  text: 'Novidade na loja',
  label: 'Saiba mais',
  destinationKind: 'page' as const,
  pageKey: 'loja',
  linkUrl: null,
};
const VIEW = {
  enabled: false,
  showing: false,
  reason: null,
  pages: [{ key: 'loja', available: true }],
  content: BODY,
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  mocks.apiFetch.mockReset();
  mocks.revalidatePath.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('saveExplorarBannerAction: validation before any request', () => {
  it.each([
    ['a text over 140 code points', { ...BODY, text: 'a'.repeat(141) }, 'text_too_long'],
    ['a label over 24 code points', { ...BODY, label: 'a'.repeat(25) }, 'label_too_long'],
    [
      'an http link',
      { ...BODY, destinationKind: 'link' as const, pageKey: null, linkUrl: 'http://example.org' },
      'link_invalid',
    ],
    ['a link with userinfo', { ...BODY, linkUrl: 'https://user:pw@example.org' }, 'link_invalid'],
    ['a page key outside the closed list', { ...BODY, pageKey: '/admin' }, 'page_invalid'],
    ['an image id that is not a uuid', { ...BODY, imageAssetId: 'not-a-uuid' }, 'image_invalid'],
  ])('%s is refused with its word and never reaches the API', async (_what, body, word) => {
    const result = await saveExplorarBannerAction(body);
    expect(result).toEqual({ ok: false, code: 'invalid', word });
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it('a body with an unknown key is a failure, not a request', async () => {
    const result = await saveExplorarBannerAction({ ...BODY, tenantId: 'x' } as never);
    expect(result).toEqual({ ok: false, code: 'failed' });
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });
});

describe('saveExplorarBannerAction: the request and its outcomes', () => {
  it('PUTs the whole content, exactly the six keys, and revalidates the screen and Explorar', async () => {
    mocks.apiFetch.mockResolvedValue(reply(200, VIEW));
    const result = await saveExplorarBannerAction(BODY);
    expect(result).toEqual({ ok: true, view: VIEW });
    const [path, init] = mocks.apiFetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe('/v1/social/admin/explorar-banner');
    expect(init.method).toBe('PUT');
    expect(Object.keys(JSON.parse(init.body as string)).sort()).toEqual([
      'destinationKind',
      'imageAssetId',
      'label',
      'linkUrl',
      'pageKey',
      'text',
    ]);
    expect(JSON.parse(init.body as string)).toEqual(BODY);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/configuracoes/banner-do-explorar');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/inicio');
  });

  it('sends the text and label normalised (the same fold the API applies)', async () => {
    mocks.apiFetch.mockResolvedValue(reply(200, VIEW));
    await saveExplorarBannerAction({ ...BODY, text: '  Novidade \n  na   loja  ' });
    const [, init] = mocks.apiFetch.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string).text).toBe('Novidade na loja');
  });

  it('lifts the API refusal word (details.banner) as `invalid`', async () => {
    mocks.apiFetch.mockResolvedValue(
      reply(400, { error: { code: 'VALIDATION_FAILED', details: { banner: 'page_unavailable' } } }),
    );
    expect(await saveExplorarBannerAction(BODY)).toEqual({
      ok: false,
      code: 'invalid',
      word: 'page_unavailable',
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each(['page_unavailable', 'page_invalid', 'page_required', 'link_invalid', 'link_required'])(
    'lifts the destination word %s (never the raw page key or a path)',
    async (word) => {
      mocks.apiFetch.mockImplementation(async () =>
        reply(400, { error: { code: 'VALIDATION_FAILED', details: { banner: word } } }),
      );
      expect(await saveExplorarBannerAction(BODY)).toEqual({ ok: false, code: 'invalid', word });
    },
  );

  it('a 400 without a banner word, or with a word outside the vocabulary, is `failed`', async () => {
    mocks.apiFetch.mockImplementation(async () =>
      reply(400, { error: { code: 'VALIDATION_FAILED', details: { banner: 'made_up' } } }),
    );
    expect(await saveExplorarBannerAction(BODY)).toEqual({ ok: false, code: 'failed' });
    mocks.apiFetch.mockImplementation(async () =>
      reply(400, { error: { code: 'VALIDATION_FAILED', details: { issues: [] } } }),
    );
    expect(await saveExplorarBannerAction(BODY)).toEqual({ ok: false, code: 'failed' });
  });

  it('403 FORBIDDEN is `forbidden`, never a success', async () => {
    mocks.apiFetch.mockResolvedValue(reply(403, { error: { code: 'FORBIDDEN' } }));
    const result = await saveExplorarBannerAction(BODY);
    expect(result).toEqual({ ok: false, code: 'forbidden' });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('a membership refusal follows the shipped navigation, outside the try block', async () => {
    mocks.apiFetch.mockResolvedValue(reply(403, { error: { code: 'MEMBERSHIP_BLOCKED' } }));
    await expect(saveExplorarBannerAction(BODY)).rejects.toThrow('REDIRECT:/auth/blocked');
  });

  it('a 404, a 500 and a thrown request are `failed`, and no typed value reaches a log line', async () => {
    mocks.apiFetch.mockImplementationOnce(async () => reply(404, { error: { code: 'NOT_FOUND' } }));
    expect(await saveExplorarBannerAction(BODY)).toEqual({ ok: false, code: 'failed' });
    mocks.apiFetch.mockImplementationOnce(async () => reply(500, { error: { code: 'INTERNAL' } }));
    expect(await saveExplorarBannerAction(BODY)).toEqual({ ok: false, code: 'failed' });
    mocks.apiFetch.mockRejectedValueOnce(new Error('boom Novidade na loja'));
    expect(await saveExplorarBannerAction(BODY)).toEqual({ ok: false, code: 'failed' });
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).not.toContain('Novidade');
    expect(logged).not.toContain('Saiba mais');
  });

  it('a 200 whose body is not the admin view is `failed`', async () => {
    mocks.apiFetch.mockResolvedValue(reply(200, { nope: true }));
    expect(await saveExplorarBannerAction(BODY)).toEqual({ ok: false, code: 'failed' });
  });
});
