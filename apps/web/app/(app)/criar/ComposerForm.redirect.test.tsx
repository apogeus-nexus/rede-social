// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Phase 12.10 plan 07 (REDIR-05, REDIR-06, REDIR-28, REDIR-36; D-965, D-967, D-968, D-969): the
 * administrator-only "Botão" block of the post composer. The harness is `ComposerForm.test.tsx`'s:
 * the REAL pt-BR catalogs (so every sentence is asserted as the admin reads it), the upload hook, the
 * readiness poll and the two server actions stubbed at their seams. The create action is mocked and its
 * argument inspected: it is exactly what the form hands the server.
 */

const { catalogs, toast, createPost, updatePost } = await vi.hoisted(async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const read = (name: string) =>
    JSON.parse(readFileSync(join(process.cwd(), 'messages', 'pt-BR', `${name}.json`), 'utf8'));
  return {
    catalogs: {
      feed: read('feed').feed as Record<string, unknown>,
      media: read('media').media as Record<string, unknown>,
      communities: read('communities').communities as Record<string, unknown>,
    },
    toast: { show: vi.fn(), dismiss: vi.fn() },
    createPost: vi.fn(),
    updatePost: vi.fn(),
  };
});

MotionGlobalConfig.skipAnimations = true;

const lookup = (tree: Record<string, unknown>, key: string, values?: Record<string, unknown>) => {
  const raw = key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], tree);
  return String(raw ?? key).replace(/\{(\w+)\}/g, (_, name: string) =>
    String(values?.[name] ?? ''),
  );
};

vi.mock('next-intl', () => ({
  useTranslations: (namespace?: string) => (key: string, values?: Record<string, unknown>) =>
    lookup(
      namespace === 'media'
        ? catalogs.media
        : namespace === 'communities'
          ? catalogs.communities
          : catalogs.feed,
      key,
      values,
    ),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock('@rede-social/ui', async (orig) => ({
  ...(await orig<typeof import('@rede-social/ui')>()),
  useToast: () => toast,
}));

vi.mock('@/app/(app)/criar/actions', () => ({ createPostAction: createPost }));
vi.mock('@/app/(app)/inicio/feed-actions', () => ({ updatePostAction: updatePost }));

vi.mock('@/components/media/useSignedUpload', () => ({
  formatMediaLimit: (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`,
  useSignedUpload: () => ({
    state: 'idle',
    progress: 0,
    error: null,
    pick: vi.fn(),
    reject: vi.fn(),
    cancel: vi.fn(),
    reset: vi.fn(),
  }),
}));

vi.mock('@/components/media/VideoPlayer', () => ({
  VideoPlayer: () => <div data-testid="video-player-stub" />,
}));

vi.mock('@/components/media/useAssetReadiness', () => ({
  useAssetReadiness: () => ({ phase: 'idle' }),
}));

const { ComposerForm } = await import('./ComposerForm');

const composer = catalogs.feed.composer as Record<string, unknown>;
const redirect = composer.redirect as {
  add: string;
  label: string;
  destination: {
    group: string;
    page: string;
    link: string;
    pageLabel: string;
    pagePlaceholder: string;
    linkLabel: string;
  };
  preview: { group: string; caption: string };
  errors: { linkRequired: string; labelRequired: string; pageRequired: string };
};
const PUBLISH = composer.publish as string;
const CAPTION_LABEL = composer.captionLabel as string;

const LABEL = 'Saiba mais';
const LINK = 'https://exemplo.com/oferta';

const form = () => document.querySelector('form[data-composer]') as HTMLFormElement;
const publishButton = () => screen.getByRole('button', { name: PUBLISH }) as HTMLButtonElement;
const addRow = () => screen.getByRole('button', { name: redirect.add });
const labelField = () => screen.getByLabelText(redirect.label) as HTMLInputElement;
const linkField = () => screen.getByLabelText(redirect.destination.linkLabel) as HTMLInputElement;

/** What the form handed the create action on its first call. */
const sentBody = () =>
  (createPost.mock.calls[0]?.[0] ?? {}) as { redirect?: Record<string, unknown> };

function type(field: HTMLElement, value: string) {
  fireEvent.change(field, { target: { value } });
}

function typeCaption(value: string) {
  type(screen.getByLabelText(CAPTION_LABEL), value);
}

const MEMBER_LIMITS = {
  photoMaxBytes: 1024 * 1024,
  photosPerPost: 4,
  video: { enabled: false, maxDurationSeconds: 60, maxBytes: 100 * 1024 * 1024 },
};

beforeEach(() => {
  vi.clearAllMocks();
  createPost.mockResolvedValue({ ok: true, postId: 'POST_NEW' });
  updatePost.mockResolvedValue({ ok: true, postId: 'OLD_POST' });
});
afterEach(cleanup);

describe('ComposerForm - the administrator "Botão" block, link kind (REDIR-05, D-965, D-967)', () => {
  it('R1: the collapsed "Adicionar botão" row opens the block and focuses the label field', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);

    expect(screen.queryByLabelText(redirect.label)).toBeNull();
    fireEvent.click(addRow());

    expect(document.activeElement).toBe(labelField());
    expect(screen.queryByRole('button', { name: redirect.add })).toBeNull();
  });

  it('R2: a complete link button reaches the create action as the single nested `redirect`', async () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    typeCaption('Olá, comunidade');
    fireEvent.click(addRow());
    type(labelField(), LABEL);
    type(linkField(), LINK);

    expect(publishButton().disabled).toBe(false);
    fireEvent.click(publishButton());
    await waitFor(() => expect(createPost).toHaveBeenCalledTimes(1));

    const body = createPost.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(body.redirect).toEqual({ label: LABEL, destinationKind: 'link', linkUrl: LINK });
    expect(body.redirect).not.toHaveProperty('pageKey');
  });

  it('R3: a caption and nothing typed in the block sends no `redirect` key', async () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    typeCaption('Olá, comunidade');
    fireEvent.click(addRow());

    // both parts empty with the block open is the same as no button: no error, nothing sent
    expect(screen.queryByRole('alert')).toBeNull();
    expect(publishButton().disabled).toBe(false);

    fireEvent.click(publishButton());
    await waitFor(() => expect(createPost).toHaveBeenCalledTimes(1));
    expect(createPost.mock.calls[0]?.[0]).not.toHaveProperty('redirect');
  });

  it('R4: a label only shows the address-required line at once and disables the submit', async () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    typeCaption('Olá, comunidade');
    fireEvent.click(addRow());
    type(labelField(), LABEL);

    expect(screen.getByText(redirect.errors.linkRequired).getAttribute('role')).toBe('alert');
    expect(publishButton().disabled).toBe(true);

    fireEvent.submit(form());
    await act(async () => {});
    expect(createPost).not.toHaveBeenCalled();
  });

  it('R5: an address only shows the label-required line and disables the submit', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    typeCaption('Olá, comunidade');
    fireEvent.click(addRow());
    type(linkField(), LINK);

    expect(screen.getByText(redirect.errors.labelRequired).getAttribute('role')).toBe('alert');
    expect(publishButton().disabled).toBe(true);
  });

  it('R6: a complete button never makes an empty post publishable', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    fireEvent.click(addRow());
    type(labelField(), LABEL);
    type(linkField(), LINK);

    expect(publishButton().disabled).toBe(true);
  });

  it('R7: the member variant has neither the row nor any field in the DOM', () => {
    render(<ComposerForm mode="create" tenantName="Rede Lab" memberLimits={MEMBER_LIMITS} />);

    expect(screen.queryByRole('button', { name: redirect.add })).toBeNull();
    expect(screen.queryByLabelText(redirect.label)).toBeNull();
    expect(screen.queryByLabelText(redirect.destination.linkLabel)).toBeNull();
  });
});

/** Task 2: the page kind, the segment memory, the picker's list and the inert preview. */
const PAGES = [
  { key: 'loja', label: 'Loja', available: true },
  { key: 'eventos', label: 'Eventos', available: false },
  { key: 'cursos', label: 'Cursos', available: true },
];

const segment = (name: string) => screen.getByRole('button', { name });
const pageSelect = () => screen.getByLabelText(redirect.destination.pageLabel) as HTMLSelectElement;
const optionTexts = () => Array.from(pageSelect().options).map((option) => option.textContent);

describe('ComposerForm - the page kind and the picker (D-973, A-UI-14)', () => {
  it('S1: switching the segment keeps the other segment value, and only the chosen kind is sent', async () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" redirectPages={PAGES} />);
    typeCaption('Olá, comunidade');
    fireEvent.click(addRow());
    type(labelField(), LABEL);

    // the first segment is the page kind when the tenant has a page on
    fireEvent.change(pageSelect(), { target: { value: 'loja' } });
    fireEvent.click(segment(redirect.destination.link));
    type(linkField(), LINK);
    fireEvent.click(segment(redirect.destination.page));
    expect(pageSelect().value).toBe('loja');
    fireEvent.click(segment(redirect.destination.link));
    expect(linkField().value).toBe(LINK);

    fireEvent.click(publishButton());
    await waitFor(() => expect(createPost).toHaveBeenCalledTimes(1));
    expect(sentBody().redirect).toEqual({ label: LABEL, destinationKind: 'link', linkUrl: LINK });
  });

  it('S2: the options are exactly the available pages, in the supplied order, after the placeholder', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" redirectPages={PAGES} />);
    fireEvent.click(addRow());

    expect(optionTexts()).toEqual([redirect.destination.pagePlaceholder, 'Loja', 'Cursos']);
  });

  it.each([
    ['an empty list', []],
    ['no list at all', undefined],
  ])(
    'S3: with %s the select shows its placeholder only and the link kind still works',
    async (_name, pages) => {
      render(
        <ComposerForm
          mode="create"
          tenantName="Rede Demo"
          {...(pages ? { redirectPages: pages } : {})}
        />,
      );
      typeCaption('Olá, comunidade');
      fireEvent.click(addRow());
      fireEvent.click(segment(redirect.destination.page));
      expect(optionTexts()).toEqual([redirect.destination.pagePlaceholder]);

      fireEvent.click(segment(redirect.destination.link));
      type(labelField(), LABEL);
      type(linkField(), LINK);
      fireEvent.click(publishButton());
      await waitFor(() => expect(createPost).toHaveBeenCalledTimes(1));
      expect(sentBody().redirect).toEqual({
        label: LABEL,
        destinationKind: 'link',
        linkUrl: LINK,
      });
    },
  );

  it('S4: a chosen page sends the key and no address', async () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" redirectPages={PAGES} />);
    typeCaption('Olá, comunidade');
    fireEvent.click(addRow());
    type(labelField(), 'Ver a loja');
    fireEvent.change(pageSelect(), { target: { value: 'cursos' } });

    fireEvent.click(publishButton());
    await waitFor(() => expect(createPost).toHaveBeenCalledTimes(1));
    const redirectBody = sentBody().redirect;
    expect(redirectBody).toEqual({
      label: 'Ver a loja',
      destinationKind: 'page',
      pageKey: 'cursos',
    });
    expect(redirectBody).not.toHaveProperty('linkUrl');
  });

  it('S5: a label and no page shows the page line at once and disables the submit', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" redirectPages={PAGES} />);
    typeCaption('Olá, comunidade');
    fireEvent.click(addRow());
    type(labelField(), 'Ver a loja');

    expect(screen.getByText(redirect.errors.pageRequired).getAttribute('role')).toBe('alert');
    expect(publishButton().disabled).toBe(true);
  });
});

describe('ComposerForm - the inert preview (UI-D-968)', () => {
  const previewGroup = () => screen.queryByRole('group', { name: redirect.preview.group });

  it('P1: drawn only when the label and a valid destination are both there', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    fireEvent.click(addRow());
    expect(previewGroup()).toBeNull();

    type(labelField(), LABEL);
    expect(previewGroup()).toBeNull();

    type(linkField(), 'http://exemplo.com');
    expect(previewGroup()).toBeNull();

    type(linkField(), LINK);
    const group = previewGroup();
    expect(group).not.toBeNull();
    expect(group?.textContent).toContain(LABEL);
    expect(group?.textContent).toContain(redirect.preview.caption);
  });

  it('P2: the preview is the module row in inert mode: no anchor, no tab stop, hidden from the reader', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    fireEvent.click(addRow());
    type(labelField(), LABEL);
    type(linkField(), LINK);

    const row = screen.getByTestId('post-redirect-row');
    expect(row.getAttribute('data-mode')).toBe('preview');
    expect(row.getAttribute('aria-hidden')).toBe('true');
    expect(row.tagName).toBe('DIV');
    expect(previewGroup()?.querySelector('a')).toBeNull();
    expect(previewGroup()?.querySelector('[tabindex]')).toBeNull();
  });

  it('P3: typing announces nothing (the polite region stays empty)', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    fireEvent.click(addRow());
    type(labelField(), LABEL);
    type(linkField(), LINK);

    const polite = document.querySelector('[data-composer-redirect] [aria-live="polite"]');
    expect(polite?.textContent).toBe('');
  });

  it('P4: a page button previews with the typed label too', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" redirectPages={PAGES} />);
    fireEvent.click(addRow());
    type(labelField(), 'Ver a loja');
    fireEvent.change(pageSelect(), { target: { value: 'loja' } });

    expect(previewGroup()?.textContent).toContain('Ver a loja');
  });
});
