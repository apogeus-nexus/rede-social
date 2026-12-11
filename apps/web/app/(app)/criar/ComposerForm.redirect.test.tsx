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
  remove: string;
  removed: string;
  errors: {
    linkRequired: string;
    labelRequired: string;
    labelTooLong: string;
    pageRequired: string;
    pageUnavailable: string;
    linkInvalid: string;
    refused: string;
    forbidden: string;
  };
};
const PUBLISH_ERROR = (composer.errors as { publish: string }).publish;
const PUBLISH = composer.publish as string;
const CLOSE = composer.close as string;
const DISCARD_TITLE = (composer.discard as { title: string }).title;
const CAPTION_LABEL = composer.captionLabel as string;

/** An explicit, generous wait for the state after a submit: the default 1000 ms is flaky under machine load. */
const SETTLE = { timeout: 5000 };

const LABEL = 'Saiba mais';
const LINK = 'https://exemplo.com/oferta';

const form = () => document.querySelector('form[data-composer]') as HTMLFormElement;
const publishButton = () => screen.getByRole('button', { name: PUBLISH }) as HTMLButtonElement;
// After a refused submit the error line renders BEFORE the submit transition clears, so "Publicar" is still
// "Publicando…" for a moment (seen under load in the phase gates): wait for the label to come back, never read it
// synchronously.
const settledPublishButton = async () =>
  (await screen.findByRole('button', { name: PUBLISH }, { timeout: 5000 })) as HTMLButtonElement;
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

/** Task 3: removal, discard, order and focus, the counter and the errors, and the catalog proof. */
const removeButton = () => screen.getByRole('button', { name: redirect.remove });
const polite = () => document.querySelector('[data-composer-redirect] [aria-live="polite"]');

describe('ComposerForm - removal (UI-D-969, A-UI-12)', () => {
  it('X1: "Remover botão" clears the fields, collapses to the add row, announces and returns focus, with no dialog', async () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    typeCaption('Olá, comunidade');
    fireEvent.click(addRow());
    type(labelField(), LABEL);
    type(linkField(), LINK);

    fireEvent.click(removeButton());

    expect(screen.queryByLabelText(redirect.label)).toBeNull();
    expect(screen.queryByLabelText(redirect.destination.linkLabel)).toBeNull();
    expect(document.activeElement).toBe(addRow());
    expect(polite()?.textContent).toBe(redirect.removed);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();

    // the fields are really cleared: reopening shows them empty, and the next submit carries no button
    fireEvent.click(addRow());
    expect(labelField().value).toBe('');
    expect(linkField().value).toBe('');
    expect(polite()?.textContent).toBe('');
    fireEvent.click(removeButton());

    fireEvent.click(publishButton());
    await waitFor(() => expect(createPost).toHaveBeenCalledTimes(1));
    expect(createPost.mock.calls[0]?.[0]).not.toHaveProperty('redirect');
  });
});

describe('ComposerForm - dirty and discard (D-969)', () => {
  it('D1: a typed button and nothing else asks the discard question on close', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    fireEvent.click(addRow());
    type(labelField(), LABEL);
    type(linkField(), LINK);

    fireEvent.click(screen.getByRole('button', { name: CLOSE }));
    expect(screen.getByText(DISCARD_TITLE)).toBeTruthy();
  });

  it('D2: a half-filled button is an edit too', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    fireEvent.click(addRow());
    type(labelField(), LABEL);

    fireEvent.click(screen.getByRole('button', { name: CLOSE }));
    expect(screen.getByText(DISCARD_TITLE)).toBeTruthy();
  });

  it('D3: the block open and empty does not ask', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    fireEvent.click(addRow());

    fireEvent.click(screen.getByRole('button', { name: CLOSE }));
    expect(screen.queryByText(DISCARD_TITLE)).toBeNull();
  });
});

describe('ComposerForm - order and focus (EDGE-REDIR-28 ordering)', () => {
  it('O1: the block follows the Attachments block in document order', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    const attachments = screen.getByTestId('composer-add-file');
    const block = screen.getByTestId('composer-add-redirect');

    expect(
      attachments.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('O2: the label error is listed before the destination error', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    fireEvent.click(addRow());
    type(labelField(), 'a'.repeat(25));

    const alerts = screen.getAllByRole('alert').map((node) => node.textContent);
    expect(alerts).toEqual([redirect.errors.labelTooLong, redirect.errors.linkRequired]);
  });
});

describe('ComposerForm - the counter and the error wiring (UIC-E3 long-text)', () => {
  const counter = () => document.getElementById('composer-redirect-label-counter') as HTMLElement;

  it('C1: the counter reads the code point count and the danger ink starts at 24', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    fireEvent.click(addRow());

    type(labelField(), LABEL);
    expect(counter().textContent).toBe('10/24');
    expect(counter().className).not.toContain('text-danger');

    type(labelField(), '😀'.repeat(24));
    expect(counter().textContent).toBe('24/24');
    expect(counter().className).toContain('text-danger');
    // 24 emoji are 24, so no over-the-cap line shows (the over-the-cap case below is the 25th)
    expect(screen.queryByText(redirect.errors.labelTooLong)).toBeNull();
  });

  it('C2: the label field has no native length attribute', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    fireEvent.click(addRow());

    expect(labelField().hasAttribute('maxlength')).toBe(false);
  });

  it('C3: a 25th code point shows the over-the-cap line, wired by aria-describedby', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    fireEvent.click(addRow());
    type(labelField(), '😀'.repeat(25));

    expect(counter().textContent).toBe('25/24');
    const line = screen.getByText(redirect.errors.labelTooLong);
    expect(line.getAttribute('role')).toBe('alert');
    expect(labelField().getAttribute('aria-describedby')).toContain(line.id);
    expect(labelField().getAttribute('aria-invalid')).toBe('true');
  });

  it('C4: the address line is an alert wired to its field', () => {
    render(<ComposerForm mode="create" tenantName="Rede Demo" />);
    fireEvent.click(addRow());
    type(labelField(), LABEL);

    const line = screen.getByText(redirect.errors.linkRequired);
    expect(line.getAttribute('role')).toBe('alert');
    expect(linkField().getAttribute('aria-describedby')).toContain(line.id);
  });
});

/**
 * UI-D-959's forbidden words, read from the UI-SPEC into a local constant: an ad, promotion, sponsorship or campaign
 * word, the call-to-action acronym, a tap or view count, and a dismiss word for the button. Compared whole-word,
 * case- and accent-insensitively, so a later catalog edit that adds one trips this test.
 */
const FORBIDDEN = [
  /\banunci\w*/,
  /\bpropaganda\b/,
  /\bpublicidade\b/,
  /\bpatrocin\w*/,
  /\bpromo\w*/,
  /\bcampanha\w*/,
  /\bcta\b/,
  /\btoques?\b/,
  /\bcliques?\b/,
  /\bvisualiza\w*/,
  /\bfech\w*/,
  /\bdispens\w*/,
];

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function leaves(node: unknown, path: string): [string, unknown][] {
  if (node !== null && typeof node === 'object') {
    return Object.entries(node).flatMap(([key, value]) => leaves(value, `${path}.${key}`));
  }
  return [[path, node]];
}

describe('the composer.redirect catalog (REDIR-36, UI-D-959)', () => {
  const entries = leaves(composer.redirect, 'composer.redirect');

  it('K1: every leaf is a non-empty string', () => {
    expect(entries.length).toBeGreaterThanOrEqual(30);
    for (const [path, value] of entries) {
      expect([path, typeof value]).toEqual([path, 'string']);
      expect([path, String(value).trim() === '']).toEqual([path, false]);
    }
  });

  it('K2: the ten anchor sentences are the UI-SPEC ones, verbatim', () => {
    const r = composer.redirect as Record<string, unknown> & {
      destination: Record<string, string>;
      preview: Record<string, string>;
      errors: Record<string, string>;
    };
    expect({
      add: r.add,
      remove: r.remove,
      removed: r.removed,
      label: r.label,
      group: r.destination.group,
      page: r.destination.page,
      link: r.destination.link,
      previewGroup: r.preview.group,
      labelRequired: r.errors.labelRequired,
      linkNotHttps: r.errors.linkNotHttps,
    }).toEqual({
      add: 'Adicionar botão',
      remove: 'Remover botão',
      removed: 'Botão removido.',
      label: 'Texto do botão',
      group: 'Para onde o botão leva',
      page: 'Página do app',
      link: 'Link externo',
      previewGroup: 'Prévia do botão',
      labelRequired: 'Escreva o texto do botão.',
      linkNotHttps: 'O endereço precisa começar com https://.',
    });
  });

  it('K3: none of the forbidden words appears in any sentence of the subtree', () => {
    for (const [path, value] of entries) {
      const text = fold(String(value));
      for (const word of FORBIDDEN) {
        expect([path, word.test(text)]).toEqual([path, false]);
      }
    }
  });
});

/**
 * 12.10-08 (REDIR-28, REDIR-36; D-967, D-968, UI-D-969): a refusal of the button reaches the screen as a closed
 * word. A word that names a field lands in THAT field's own line (an alert wired to the field) and nowhere else;
 * `incomplete` and the role refusal land in the composer's alert card; in every case the typed values stay, the
 * generic publish sentence is NOT also shown, and the submit is enabled again. Editing the field clears its line.
 */
describe('ComposerForm - a refusal of the button (12.10-08, UI-D-969)', () => {
  const refuse = (word: string) =>
    createPost.mockResolvedValueOnce({ ok: false, code: 'redirect', redirect: word });

  async function submitLink() {
    render(<ComposerForm mode="create" tenantName="Rede Demo" redirectPages={PAGES} />);
    typeCaption('Olá, comunidade');
    fireEvent.click(addRow());
    fireEvent.click(segment(redirect.destination.link));
    type(labelField(), LABEL);
    type(linkField(), LINK);
    fireEvent.click(publishButton());
    await waitFor(() => expect(createPost).toHaveBeenCalledTimes(1), SETTLE);
  }

  async function submitPage() {
    render(<ComposerForm mode="create" tenantName="Rede Demo" redirectPages={PAGES} />);
    typeCaption('Olá, comunidade');
    fireEvent.click(addRow());
    type(labelField(), LABEL);
    fireEvent.change(pageSelect(), { target: { value: 'loja' } });
    fireEvent.click(publishButton());
    await waitFor(() => expect(createPost).toHaveBeenCalledTimes(1), SETTLE);
  }

  const caption = () => screen.getByLabelText(CAPTION_LABEL) as HTMLTextAreaElement;

  it.each([
    ['label_required', 'label', () => redirect.errors.labelRequired],
    ['label_too_long', 'label', () => redirect.errors.labelTooLong],
    ['link_required', 'link', () => redirect.errors.linkRequired],
    ['link_invalid', 'link', () => redirect.errors.linkInvalid],
  ] as const)(
    'E1. %s lands in the %s field line, with every typed value kept',
    async (word, field, sentence) => {
      refuse(word);
      await submitLink();

      const line = await screen.findByText(sentence(), {}, SETTLE);
      expect(line.getAttribute('role')).toBe('alert');
      const input = field === 'label' ? labelField() : linkField();
      expect(input.getAttribute('aria-describedby')).toContain(line.id);
      // the line is the ONLY alert: no card, and the generic publish sentence is not shown
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(screen.queryByText(PUBLISH_ERROR)).toBeNull();
      // everything typed is still there and the submit is enabled again
      expect(labelField().value).toBe(LABEL);
      expect(linkField().value).toBe(LINK);
      expect(caption().value).toBe('Olá, comunidade');
      expect((await settledPublishButton()).disabled).toBe(false);
    },
  );

  it.each([
    ['page_required', () => redirect.errors.pageRequired],
    ['page_invalid', () => redirect.errors.pageRequired],
    ['page_unavailable', () => redirect.errors.pageUnavailable],
  ] as const)(
    'E1. %s lands in the page line, with the typed label, page and caption kept',
    async (word, sentence) => {
      refuse(word);
      await submitPage();

      const line = await screen.findByText(sentence(), {}, SETTLE);
      expect(line.getAttribute('role')).toBe('alert');
      expect(pageSelect().getAttribute('aria-describedby')).toContain(line.id);
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      expect(screen.queryByText(PUBLISH_ERROR)).toBeNull();
      expect(labelField().value).toBe(LABEL);
      expect(pageSelect().value).toBe('loja');
      expect(caption().value).toBe('Olá, comunidade');
      expect((await settledPublishButton()).disabled).toBe(false);
    },
  );

  it('E2. `incomplete` lands in the composer alert card with the catalog sentence, values kept', async () => {
    refuse('incomplete');
    await submitLink();

    const card = await screen.findByText(redirect.errors.refused, {}, SETTLE);
    expect(card.closest('[role="alert"]')).not.toBeNull();
    expect(screen.queryByText(PUBLISH_ERROR)).toBeNull();
    expect(labelField().value).toBe(LABEL);
    expect(linkField().value).toBe(LINK);
    expect(caption().value).toBe('Olá, comunidade');
    expect((await settledPublishButton()).disabled).toBe(false);
  });

  it('E2. `member_no_redirect` lands in the alert card with the role sentence, values kept', async () => {
    createPost.mockResolvedValueOnce({ ok: false, code: 'member_no_redirect' });
    await submitLink();

    const card = await screen.findByText(redirect.errors.forbidden, {}, SETTLE);
    expect(card.closest('[role="alert"]')).not.toBeNull();
    expect(screen.queryByText(PUBLISH_ERROR)).toBeNull();
    expect(labelField().value).toBe(LABEL);
    expect(linkField().value).toBe(LINK);
    expect((await settledPublishButton()).disabled).toBe(false);
  });

  it('E3. editing the field a line names clears that line, and the next submit sends the edited value', async () => {
    refuse('link_invalid');
    await submitLink();
    await screen.findByText(redirect.errors.linkInvalid, {}, SETTLE);

    type(linkField(), 'https://exemplo.com.br/outra');
    expect(screen.queryByText(redirect.errors.linkInvalid)).toBeNull();

    await screen.findByRole('button', { name: PUBLISH }, SETTLE);
    fireEvent.click(publishButton());
    await waitFor(() => expect(createPost).toHaveBeenCalledTimes(2), SETTLE);
    const second = (createPost.mock.calls[1]?.[0] ?? {}) as { redirect?: Record<string, unknown> };
    expect(second.redirect).toEqual({
      label: LABEL,
      destinationKind: 'link',
      linkUrl: 'https://exemplo.com.br/outra',
    });
  });

  it('E3. editing a different field leaves the line standing; editing the label clears a label line', async () => {
    refuse('label_required');
    await submitLink();
    await screen.findByText(redirect.errors.labelRequired, {}, SETTLE);

    type(linkField(), 'https://exemplo.com.br/outra');
    expect(screen.getByText(redirect.errors.labelRequired)).toBeTruthy();

    type(labelField(), 'Ver a oferta');
    expect(screen.queryByText(redirect.errors.labelRequired)).toBeNull();
  });

  it('E3. a new submit starts clean: a second refusal replaces the first line', async () => {
    refuse('link_invalid');
    await submitLink();
    await screen.findByText(redirect.errors.linkInvalid, {}, SETTLE);

    refuse('label_too_long');
    // the first submit's transition must have settled: the button reads "Publicar" again
    await screen.findByRole('button', { name: PUBLISH }, SETTLE);
    fireEvent.click(publishButton());
    await screen.findByText(redirect.errors.labelTooLong, {}, SETTLE);
    expect(screen.queryByText(redirect.errors.linkInvalid)).toBeNull();
  });
});

/** Plan 09 Task 1: the edit screen opens the block pre-filled from the admin's own read (REDIR-34, REDIR-32). */
const EDIT_BASE = {
  caption: 'Legenda salva',
  images: [],
  video: null,
  attachments: [],
  hasLinkPreview: false,
  community: null,
};
const LINK_DRAFT = {
  label: LABEL,
  kind: 'link' as const,
  pageKey: null,
  linkUrl: LINK,
  pageAvailable: true,
};
const PAGE_DRAFT = {
  label: 'Ver a loja',
  kind: 'page' as const,
  pageKey: 'loja',
  linkUrl: null,
  pageAvailable: true,
};

describe('ComposerForm - the edit screen pre-fills the button (REDIR-34, REDIR-32, D-967, D-980)', () => {
  it('T1: a post with a link button opens the block already open, label and address filled, no add row', () => {
    render(
      <ComposerForm
        mode="edit"
        postId="OLD_POST"
        tenantName="Rede Demo"
        initial={{ ...EDIT_BASE, redirect: LINK_DRAFT }}
        redirectPages={PAGES}
      />,
    );

    expect(screen.queryByRole('button', { name: redirect.add })).toBeNull();
    expect(labelField().value).toBe(LABEL);
    expect(linkField().value).toBe(LINK);
  });

  it('T1: a post with a page button opens on the page kind with the saved page selected', () => {
    render(
      <ComposerForm
        mode="edit"
        postId="OLD_POST"
        tenantName="Rede Demo"
        initial={{ ...EDIT_BASE, redirect: PAGE_DRAFT }}
        redirectPages={PAGES}
      />,
    );

    expect(labelField().value).toBe('Ver a loja');
    expect(pageSelect().value).toBe('loja');
  });

  it('T1: a post with no button shows the collapsed row and no field', () => {
    render(
      <ComposerForm
        mode="edit"
        postId="OLD_POST"
        tenantName="Rede Demo"
        initial={{ ...EDIT_BASE, redirect: null }}
        redirectPages={PAGES}
      />,
    );

    expect(addRow()).toBeTruthy();
    expect(screen.queryByLabelText(redirect.label)).toBeNull();
  });

  it('T1: the member variant of the edit screen has neither the row nor any field', () => {
    render(
      <ComposerForm
        mode="edit"
        postId="OLD_POST"
        tenantName="Rede Lab"
        memberLimits={MEMBER_LIMITS}
        initial={{ ...EDIT_BASE, redirect: null }}
      />,
    );

    expect(screen.queryByRole('button', { name: redirect.add })).toBeNull();
    expect(screen.queryByLabelText(redirect.label)).toBeNull();
  });
});

/** Plan 09 Task 2: the update semantics (omit, object, null), the change check and the page-off note. */
const SAVE = composer.save as string;
const saveButton = () => screen.getByRole('button', { name: SAVE }) as HTMLButtonElement;
const PAGE_OFF_SUFFIX = (page: string) =>
  (redirect.destination as unknown as { pageOff: string }).pageOff.replace('{page}', page);
const PAGE_OFF_NOTE = (page: string) =>
  (redirect as unknown as { pageOffNote: string }).pageOffNote.replace('{page}', page);

/** What the form handed the update action on its first call: [postId, body]. */
const sentUpdate = () => (updatePost.mock.calls[0]?.[1] ?? {}) as Record<string, unknown>;

function renderEdit(saved: typeof LINK_DRAFT | typeof PAGE_DRAFT | null, pages = PAGES) {
  return render(
    <ComposerForm
      mode="edit"
      postId="OLD_POST"
      tenantName="Rede Demo"
      initial={{ ...EDIT_BASE, redirect: saved }}
      redirectPages={pages}
    />,
  );
}

async function save() {
  fireEvent.click(saveButton());
  await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(1), SETTLE);
}

describe('ComposerForm - the update body names `redirect` only when the button changed (REDIR-11, D-980)', () => {
  it('U1 (omit): a caption-only save on a post with a button sends no `redirect` key', async () => {
    renderEdit(LINK_DRAFT);
    typeCaption('Legenda nova');
    await save();

    expect(sentUpdate()).not.toHaveProperty('redirect');
    expect(sentUpdate().caption).toBe('Legenda nova');
  });

  it('U1 (omit): the same on a post whose saved page is now off sends no key and the save is not blocked', async () => {
    renderEdit({ ...PAGE_DRAFT, pageKey: 'eventos', pageAvailable: false });
    typeCaption('Legenda nova');
    expect(saveButton().disabled).toBe(false);
    await save();

    expect(sentUpdate()).not.toHaveProperty('redirect');
  });

  it('U1 (omit): a caption-only save on a post with no button sends no key either', async () => {
    renderEdit(null);
    typeCaption('Legenda nova');
    await save();

    expect(sentUpdate()).not.toHaveProperty('redirect');
  });

  it('U2 (object): editing the label sends the whole nested object in the input form', async () => {
    renderEdit(LINK_DRAFT);
    type(labelField(), 'Ver a oferta');
    await save();

    expect(sentUpdate().redirect).toEqual({
      label: 'Ver a oferta',
      destinationKind: 'link',
      linkUrl: LINK,
    });
  });

  it('U2 (object): switching a link button to a page sends the page key and no address', async () => {
    renderEdit(LINK_DRAFT);
    fireEvent.click(segment(redirect.destination.page));
    fireEvent.change(pageSelect(), { target: { value: 'loja' } });
    await save();

    expect(sentUpdate().redirect).toEqual({
      label: LABEL,
      destinationKind: 'page',
      pageKey: 'loja',
    });
  });

  it('U2 (object): adding a button to a post that had none sends the nested object', async () => {
    renderEdit(null);
    fireEvent.click(addRow());
    // the block opens on the page kind when the tenant has a page on
    fireEvent.click(segment(redirect.destination.link));
    type(labelField(), LABEL);
    type(linkField(), LINK);
    await save();

    expect(sentUpdate().redirect).toEqual({ label: LABEL, destinationKind: 'link', linkUrl: LINK });
  });

  it('U3 (null, REDIR-12): "Remover botão" then save sends `redirect: null` and no other new key', async () => {
    renderEdit(LINK_DRAFT);
    typeCaption('Legenda nova');
    fireEvent.click(screen.getByRole('button', { name: redirect.remove }));

    // local until the screen's own submit: the block collapsed, the action was not called, no dialog
    expect(updatePost).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(redirect.label)).toBeNull();
    expect(document.activeElement).toBe(addRow());
    expect(screen.getByText(redirect.removed)).toBeTruthy();

    await save();
    expect(sentUpdate().redirect).toBeNull();
    expect(Object.keys(sentUpdate()).sort()).toEqual(
      ['attachmentAssetIds', 'caption', 'imageAssetIds', 'redirect', 'videoAssetId'].sort(),
    );
  });

  it('U3 (null): removing then re-adding the identical button before saving sends no `redirect` key', async () => {
    renderEdit(LINK_DRAFT);
    typeCaption('Legenda nova');
    fireEvent.click(screen.getByRole('button', { name: redirect.remove }));
    fireEvent.click(addRow());
    // the block opens on the page kind when the tenant has a page on
    fireEvent.click(segment(redirect.destination.link));
    type(labelField(), LABEL);
    type(linkField(), LINK);
    await save();

    expect(sentUpdate()).not.toHaveProperty('redirect');
  });

  it('U3 (null): a post with no button offers no remove control', () => {
    renderEdit(null);
    expect(screen.queryByRole('button', { name: redirect.remove })).toBeNull();
    fireEvent.click(addRow());
    // the open block of a NEW button can still be taken back (the create screen's own control)
    expect(screen.getByRole('button', { name: redirect.remove })).toBeTruthy();
  });

  it('U4 (half-filled): an edit that leaves the block half filled disables the save', () => {
    renderEdit(LINK_DRAFT);
    type(linkField(), '');

    expect(screen.getByText(redirect.errors.linkRequired).getAttribute('role')).toBe('alert');
    expect(saveButton().disabled).toBe(true);
  });
});

describe('ComposerForm - an edited button counts in dirty (D-980)', () => {
  it('Y1: an untouched pre-filled screen closes without the discard question', () => {
    renderEdit(LINK_DRAFT);
    fireEvent.click(screen.getByRole('button', { name: CLOSE }));
    expect(screen.queryByText(DISCARD_TITLE)).toBeNull();
  });

  it('Y1: an edited button asks it', () => {
    renderEdit(LINK_DRAFT);
    type(labelField(), 'Ver a oferta');
    fireEvent.click(screen.getByRole('button', { name: CLOSE }));
    expect(screen.getByText(DISCARD_TITLE)).toBeTruthy();
  });

  it('Y1: a removed button asks it', () => {
    renderEdit(LINK_DRAFT);
    fireEvent.click(screen.getByRole('button', { name: redirect.remove }));
    fireEvent.click(screen.getByRole('button', { name: CLOSE }));
    expect(screen.getByText(DISCARD_TITLE)).toBeTruthy();
  });

  it('Y1: removing then restoring the identical button is not a change', () => {
    renderEdit(LINK_DRAFT);
    fireEvent.click(screen.getByRole('button', { name: redirect.remove }));
    fireEvent.click(addRow());
    fireEvent.click(segment(redirect.destination.link));
    type(labelField(), LABEL);
    type(linkField(), LINK);
    fireEvent.click(screen.getByRole('button', { name: CLOSE }));
    expect(screen.queryByText(DISCARD_TITLE)).toBeNull();
  });
});

describe('ComposerForm - a saved page that is now off (UI-D-969, D-973, UIC-E3)', () => {
  const OFF = { ...PAGE_DRAFT, label: 'Ver eventos', pageKey: 'eventos', pageAvailable: false };

  it('G1: the saved page stays selected with the catalog suffix, and the note names it in a status line', () => {
    renderEdit(OFF);

    expect(pageSelect().value).toBe('eventos');
    expect(optionTexts()).toContain(PAGE_OFF_SUFFIX('Eventos'));
    const note = screen.getByText(PAGE_OFF_NOTE('Eventos'));
    expect(note.closest('[role="status"]')).not.toBeNull();
    // neutral ink with a warning glyph: the sentence itself is never warning- or danger-coloured
    expect(note.className).not.toMatch(/text-(warning|danger)/);
    expect(note.closest('[role="status"]')?.querySelector('svg.text-warning')).not.toBeNull();
  });

  it('G1: the unavailable page is not offered once another page is chosen, and the note goes', () => {
    renderEdit(OFF);
    fireEvent.change(pageSelect(), { target: { value: 'loja' } });

    expect(optionTexts()).not.toContain(PAGE_OFF_SUFFIX('Eventos'));
    expect(optionTexts()).not.toContain('Eventos');
    expect(screen.queryByText(PAGE_OFF_NOTE('Eventos'))).toBeNull();
  });

  it('G1: with an empty page list the page key stands in for the label, never an empty option', () => {
    renderEdit(OFF, []);

    expect(pageSelect().value).toBe('eventos');
    expect(optionTexts()).toContain(PAGE_OFF_SUFFIX('eventos'));
    expect(optionTexts().every((text) => (text ?? '').length > 0)).toBe(true);
    expect(screen.getByText(PAGE_OFF_NOTE('eventos'))).toBeTruthy();
  });

  it('G1: a saved page that is on shows no note', () => {
    renderEdit({ ...PAGE_DRAFT, pageAvailable: true });
    expect(screen.queryByText(PAGE_OFF_NOTE('Loja'))).toBeNull();
    expect(pageSelect().value).toBe('loja');
  });
});
