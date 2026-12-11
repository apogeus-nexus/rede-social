// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetVideoSound } from '@/components/media/video-sound';

/**
 * Phase 12.10 plan 11 (REDIR-21, REDIR-22, REDIR-23, REDIR-28, REDIR-36, REDIR-38; D-966, D-967, D-974, D-975, D-977,
 * D-978): the story composer's "Botao" row, its sheet, the inert preview of the pill and the nested `redirect` of the
 * publish body. The harness is the one of `StoryComposer.test.tsx` (the REAL pt-BR catalogs read from disk, the
 * upload and readiness hooks stubbed at their seam, the publish action mocked), so every expected word is read from
 * the catalog and a copy edit fails here.
 */

const { catalog, mediaCatalog, communitiesCatalog, toast, push, publish, upload } =
  await vi.hoisted(async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const read = (name: string) =>
      JSON.parse(readFileSync(join(process.cwd(), 'messages', 'pt-BR', `${name}.json`), 'utf8'));
    return {
      catalog: read('stories').stories as Record<string, unknown>,
      mediaCatalog: read('media').media as Record<string, unknown>,
      communitiesCatalog: read('communities').communities as Record<string, unknown>,
      toast: { show: vi.fn(), dismiss: vi.fn() },
      push: vi.fn(),
      publish: vi.fn(),
      upload: {
        image: { pick: vi.fn(), reject: vi.fn(), cancel: vi.fn(), reset: vi.fn() },
        video: { pick: vi.fn(), reject: vi.fn(), cancel: vi.fn(), reset: vi.fn() },
        handlers: {} as Record<string, { onCompleted?: unknown; onHandedToProvider?: unknown }>,
      },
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
        ? mediaCatalog
        : namespace === 'communities'
          ? communitiesCatalog
          : catalog,
      key,
      values,
    ),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

vi.mock('@rede-social/ui', async (orig) => ({
  ...(await orig<typeof import('@rede-social/ui')>()),
  useToast: () => toast,
}));

vi.mock('@/app/(app)/stories/story-actions', () => ({ publishStoryAction: publish }));

vi.mock('@/components/media/useSignedUpload', () => ({
  formatMediaLimit: (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`,
  useSignedUpload: (options: { kind: string; [key: string]: unknown }) => {
    upload.handlers[options.kind] = options as never;
    const shell = options.kind === 'video' ? upload.video : upload.image;
    return { state: 'idle', progress: 0, error: null, ...shell };
  },
}));

vi.mock('@/components/media/useAssetReadiness', () => ({
  useAssetReadiness: (id: string | null) => (id ? { phase: 'waiting' } : { phase: 'idle' }),
}));

const { StoryComposer } = await import('./StoryComposer');

async function completeUpload(kind: 'image' | 'video', assetId: string) {
  const options = upload.handlers[kind] as { onCompleted?: (asset: { id: string }) => unknown };
  await act(async () => {
    await options.onCompleted?.({ id: assetId });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetVideoSound();
  upload.handlers = {};
  publish.mockResolvedValue({ ok: true });
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:story-preview');
  globalThis.URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

const IMAGE = 'a1111111-1111-4111-8111-111111111111';
const LABEL = 'Saiba mais';
const LINK = 'https://exemplo.com/oferta';

const redirect = (catalog.publish as { redirect: Record<string, unknown> }).redirect as {
  label: string;
  none: string;
  sheet: {
    title: string;
    label: string;
    linkLabel: string;
    done: string;
    remove: string;
  };
};
const SUBMIT = lookup(catalog, 'publish.submit');

const picked = async () => {
  const view = render(<StoryComposer historyHref="/stories/meus" />);
  await completeUpload('image', IMAGE);
  return view;
};

/** The "Botao" row, found by its marker (the sheet's own words may repeat the row's). */
const row = () => document.querySelector('[data-story-redirect]') as HTMLButtonElement | null;
const rowValue = () => document.querySelector('[data-story-redirect-value]')?.textContent ?? null;

const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const labelField = () => screen.getByLabelText(redirect.sheet.label) as HTMLInputElement;
const linkField = () => screen.getByLabelText(redirect.sheet.linkLabel) as HTMLInputElement;
const done = () => screen.getByRole('button', { name: redirect.sheet.done }) as HTMLButtonElement;

const publishTap = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: SUBMIT }));
  });
};

describe('StoryComposer - the story button, tracer (12.10-11, REDIR-21, REDIR-38)', () => {
  it('T1. a picked photo shows the Botao row reading none; the sheet takes two values; Concluir puts the label in the row; Publicar sends the nested redirect', async () => {
    await picked();
    expect(row()).not.toBeNull();
    expect(rowValue()).toBe(redirect.none);

    fireEvent.click(row() as HTMLButtonElement);
    expect(screen.getByRole('dialog', { name: redirect.sheet.title })).toBeTruthy();
    type(labelField(), LABEL);
    type(linkField(), LINK);
    fireEvent.click(done());

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(rowValue()).toBe(LABEL);

    await publishTap();
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(
      {
        mediaAssetId: IMAGE,
        mediaKind: 'image',
        caption: '',
        redirect: { label: LABEL, url: LINK },
      },
      { communityId: null },
    );
  });

  it('T2. with the sheet never opened the body has no redirect key at all (not null)', async () => {
    await picked();
    await publishTap();
    expect(publish).toHaveBeenCalledTimes(1);
    const body = publish.mock.calls[0]?.[0] as Record<string, unknown>;
    expect('redirect' in body).toBe(false);
  });
});

/* ── Task 2: the rules around it ─────────────────────────────────────────────────────────────────────────────────── */

type SheetCatalog = {
  title: string;
  helper: string;
  label: string;
  placeholder: string;
  counter: string;
  linkLabel: string;
  linkPlaceholder: string;
  linkHelper: string;
  fixedNote: string;
  done: string;
  remove: string;
  errors: Record<
    'labelRequired' | 'labelTooLong' | 'linkRequired' | 'linkNotHttps' | 'linkInvalid',
    string
  >;
};
const sheet = (redirect as unknown as { sheet: SheetCatalog }).sheet;
const ERR = {
  ...sheet.errors,
  labelTooLong: sheet.errors.labelTooLong.replace('{max}', '24'),
};

const open = () => fireEvent.click(row() as HTMLButtonElement);
const removeButton = () => screen.queryByRole('button', { name: sheet.remove });
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
const counter = () => document.getElementById('story-redirect-label-counter') as HTMLElement;

/** Applies a complete button through the sheet and waits for it to close. */
async function apply(label = LABEL, url = LINK) {
  open();
  type(labelField(), label);
  type(linkField(), url);
  fireEvent.click(done());
  await closed();
}

const sentBody = (call = 0) => (publish.mock.calls[call]?.[0] ?? {}) as Record<string, unknown>;

describe('StoryComposer - the sheet is all or none (12.10-11, REDIR-22)', () => {
  it('R1. a label only shows the address-required line at once and disables Concluir; the complete pair enables it', async () => {
    await picked();
    open();
    type(labelField(), LABEL);
    expect(screen.getByText(ERR.linkRequired)).toBeTruthy();
    expect(done().disabled).toBe(true);
    type(linkField(), LINK);
    expect(screen.queryByText(ERR.linkRequired)).toBeNull();
    expect(done().disabled).toBe(false);
  });

  it('R2. an address only shows the label-required line at once and disables Concluir', async () => {
    await picked();
    open();
    type(linkField(), LINK);
    expect(screen.getByText(ERR.labelRequired)).toBeTruthy();
    expect(done().disabled).toBe(true);
    type(labelField(), LABEL);
    expect(screen.queryByText(ERR.labelRequired)).toBeNull();
    expect(done().disabled).toBe(false);
  });

  it('R3. 25 code points show the too-long line and the counter in danger ink; 24 emoji read 24/24 with no error', async () => {
    await picked();
    open();
    type(linkField(), LINK);
    type(labelField(), 'a'.repeat(25));
    expect(screen.getByText(ERR.labelTooLong)).toBeTruthy();
    expect(counter().textContent).toBe('25/24');
    expect(counter().className).toContain('text-danger');
    expect(done().disabled).toBe(true);

    type(labelField(), '😀'.repeat(24));
    expect(screen.queryByText(ERR.labelTooLong)).toBeNull();
    expect(counter().textContent).toBe('24/24');
    expect(done().disabled).toBe(false);
  });

  it('R4. http, a script scheme, a space, userinfo and an over-long address are refused, each beside a valid control', async () => {
    await picked();
    open();
    type(labelField(), LABEL);
    const cases: [string, string][] = [
      ['http://exemplo.com', ERR.linkNotHttps],
      ['javascript:alert(1)', ERR.linkNotHttps],
      ['https://exemplo.com/a b', ERR.linkInvalid],
      ['https://user:senha@exemplo.com', ERR.linkInvalid],
      [`https://exemplo.com/${'a'.repeat(2100)}`, ERR.linkInvalid],
    ];
    for (const [bad, line] of cases) {
      type(linkField(), bad);
      expect(screen.getByText(line)).toBeTruthy();
      expect(done().disabled).toBe(true);
      type(linkField(), LINK);
      expect(done().disabled).toBe(false);
    }
  });
});

describe('StoryComposer - apply and remove (12.10-11, D-977, UI-E4 empty)', () => {
  it('A1. the sheet opens with both fields empty and no Remover botão when the story has no button', async () => {
    await picked();
    open();
    expect(labelField().value).toBe('');
    expect(linkField().value).toBe('');
    expect(removeButton()).toBeNull();
  });

  it('A2. Concluir with both fields empty after a button was applied returns the row to none and the next body has no redirect', async () => {
    await picked();
    await apply();
    expect(rowValue()).toBe(LABEL);
    open();
    type(labelField(), '');
    type(linkField(), '');
    fireEvent.click(done());
    await closed();
    expect(rowValue()).toBe(redirect.none);
    await publishTap();
    expect('redirect' in sentBody()).toBe(false);
  });

  it('A3. Remover botão exists only with an applied button and does the same', async () => {
    await picked();
    await apply();
    open();
    fireEvent.click(removeButton() as HTMLElement);
    await closed();
    expect(rowValue()).toBe(redirect.none);
    open();
    expect(removeButton()).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await closed();
    await publishTap();
    expect('redirect' in sentBody()).toBe(false);
  });

  it('A4. applying the same value again leaves the body identical, and a label is sent as normalised with the address trimmed', async () => {
    await picked();
    await apply('  Saiba\n  mais  ', `  ${LINK}  `);
    expect(rowValue()).toBe('Saiba mais');
    await apply('Saiba mais', LINK);
    await publishTap();
    expect(sentBody().redirect).toEqual({ label: 'Saiba mais', url: LINK });
    expect(Object.keys(sentBody().redirect as object).sort()).toEqual(['label', 'url']);
  });
});

describe('StoryComposer - discard and focus (12.10-11, A-UI-13)', () => {
  it('D1. Escape discards that opening: the row keeps the applied label and a reopening shows the applied values', async () => {
    await picked();
    await apply();
    open();
    type(labelField(), 'Outro');
    type(linkField(), 'https://outro.com');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await closed();
    expect(rowValue()).toBe(LABEL);
    open();
    expect(labelField().value).toBe(LABEL);
    expect(linkField().value).toBe(LINK);
  });

  it('D2. the backdrop discards that opening too', async () => {
    await picked();
    await apply();
    open();
    type(labelField(), 'Outro');
    const backdrop = document.querySelector('.bg-black\\/60.absolute') as HTMLElement;
    fireEvent.click(backdrop);
    await closed();
    expect(rowValue()).toBe(LABEL);
    await publishTap();
    expect(sentBody().redirect).toEqual({ label: LABEL, url: LINK });
  });

  it('D3. focus is on the row after Concluir, Remover botão, Escape and the backdrop', async () => {
    await picked();
    // Concluir
    open();
    type(labelField(), LABEL);
    type(linkField(), LINK);
    fireEvent.click(done());
    await closed();
    expect(document.activeElement).toBe(row());
    // Escape
    open();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await closed();
    expect(document.activeElement).toBe(row());
    // the backdrop
    (document.activeElement as HTMLElement).blur();
    open();
    fireEvent.click(document.querySelector('.bg-black\\/60.absolute') as HTMLElement);
    await closed();
    expect(document.activeElement).toBe(row());
    // Remover botão
    (document.activeElement as HTMLElement).blur();
    open();
    fireEvent.click(removeButton() as HTMLElement);
    await closed();
    expect(document.activeElement).toBe(row());
  });
});

describe('StoryComposer - the inert preview of the pill (12.10-11, UI-D-970, A-UI-10)', () => {
  const pill = () => document.querySelector('[data-testid="story-redirect-pill"]');

  it('V1. with no button applied the frame has no pill node', async () => {
    await picked();
    expect(pill()).toBeNull();
  });

  it('V2. once applied an aria-hidden copy with the FULL label sits above the Destaque row, with no anchor and no tab stop', async () => {
    const long = 'Garanta a sua vaga agora!'.slice(0, 24);
    render(
      <StoryComposer
        historyHref="/stories/meus"
        places={[{ key: 'home', label: 'Início', communityId: null, rows: [] }]}
      />,
    );
    await completeUpload('image', IMAGE);
    await apply(long, LINK);
    const node = pill() as HTMLElement;
    expect(node).not.toBeNull();
    expect(node.getAttribute('aria-hidden')).toBe('true');
    expect(node.getAttribute('data-mode')).toBe('preview');
    expect(node.tagName).not.toBe('A');
    expect(node.querySelector('a')).toBeNull();
    expect(node.getAttribute('tabindex')).toBeNull();
    expect(node.textContent).toBe(long);
    const destination = document.querySelector('[data-story-destination]') as HTMLElement;
    // The pill precedes the "Destaque" row in the stack, and the "Botão" row follows it.
    expect(
      node.compareDocumentPosition(destination) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      destination.compareDocumentPosition(row() as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('V3. the row truncates a long label alone (class contract) while the preview carries it whole', async () => {
    await picked();
    await apply('x'.repeat(24), LINK);
    const value = document.querySelector('[data-story-redirect-value]') as HTMLElement;
    expect(value.className).toContain('truncate');
    expect(value.className).toContain('min-w-0');
    expect(value.className).toContain('flex-1');
    const chevronAndWord = (row() as HTMLElement).querySelectorAll('.shrink-0');
    expect(chevronAndWord.length).toBeGreaterThanOrEqual(2);
    expect(pill()?.textContent).toBe('x'.repeat(24));
  });
});

describe('StoryComposer - the member variant has no button (12.10-11, REDIR-23)', () => {
  const LIMITS = {
    photoMaxBytes: 5 * 1024 * 1024,
    photosPerPost: 4,
    video: { enabled: true, maxDurationSeconds: 60, maxBytes: 100 * 1024 * 1024 },
  };

  it('M1. no row, no sheet, no preview in the DOM, and the publish body never carries redirect', async () => {
    render(<StoryComposer historyHref="/stories/meus" member={{ limits: LIMITS }} />);
    await completeUpload('image', IMAGE);
    expect(row()).toBeNull();
    expect(screen.queryByText(redirect.label)).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('[data-testid="story-redirect-pill"]')).toBeNull();
    await publishTap();
    expect(publish).toHaveBeenCalledTimes(1);
    expect('redirect' in sentBody()).toBe(false);
  });

  it('M2. an administrator with no highlight choice (no places) still gets the row', async () => {
    await picked();
    expect(document.querySelector('[data-story-destination]')).toBeNull();
    expect(row()).not.toBeNull();
  });
});

describe('StoryComposer - in flight, double taps and a refused publish (12.10-11, EDGE-REDIR-28)', () => {
  it('F1. while a publish is pending the row is disabled and the sheet cannot be opened; two taps on Publicar send ONE request', async () => {
    let settle: (value: unknown) => void = () => {};
    publish.mockImplementation(
      () =>
        new Promise((resolve) => {
          settle = resolve;
        }),
    );
    await picked();
    await apply();
    const submit = screen.getByRole('button', { name: SUBMIT });
    // Two real taps are two events with a render between them: the first starts the transition, so the button
    // the second tap lands on is disabled and the shipped guard sends nothing.
    await act(async () => {
      fireEvent.click(submit);
    });
    await act(async () => {
      fireEvent.click(submit);
    });
    expect(publish).toHaveBeenCalledTimes(1);
    expect((row() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(row() as HTMLButtonElement);
    expect(screen.queryByRole('dialog')).toBeNull();
    // Settle the pending action so React's global transition queue does not leak into the next case.
    await act(async () => {
      settle({ ok: false, code: 'generic' });
    });
  });

  it('F2. two taps on Concluir apply once: the row and the body are the same as with one', async () => {
    await picked();
    open();
    type(labelField(), LABEL);
    type(linkField(), LINK);
    const concluir = done();
    fireEvent.click(concluir);
    fireEvent.click(concluir);
    await closed();
    expect(rowValue()).toBe(LABEL);
    await publishTap();
    expect(sentBody().redirect).toEqual({ label: LABEL, url: LINK });
  });

  it('F3. a refused publish keeps the applied button and a reopening shows it', async () => {
    publish.mockResolvedValue({ ok: false, code: 'generic' });
    await picked();
    await apply();
    await publishTap();
    await waitFor(() => expect((row() as HTMLButtonElement).disabled).toBe(false));
    expect(rowValue()).toBe(LABEL);
    open();
    expect(labelField().value).toBe(LABEL);
    expect(linkField().value).toBe(LINK);
  });
});

describe('StoryComposer - the words (12.10-11, REDIR-36)', () => {
  /** UI-SPEC "Story: composer row, sheet, viewer, history", verbatim. */
  const SENTENCES: [string, string][] = [
    ['publish.redirect.label', 'Botão'],
    ['publish.redirect.none', 'Nenhum'],
    ['publish.redirect.sheet.title', 'Botão do story'],
    [
      'publish.redirect.sheet.helper',
      'Aparece perto da base do story. Quem tocar abre o link em uma nova aba.',
    ],
    ['publish.redirect.sheet.label', 'Texto do botão'],
    ['publish.redirect.sheet.placeholder', 'Saiba mais'],
    ['publish.redirect.sheet.linkLabel', 'Endereço do link'],
    ['publish.redirect.sheet.linkPlaceholder', 'https://'],
    ['publish.redirect.sheet.linkHelper', 'Use um endereço que comece com https://.'],
    ['publish.redirect.sheet.fixedNote', 'Depois de publicar não dá para mudar o botão.'],
    ['publish.redirect.sheet.done', 'Concluir'],
    ['publish.redirect.sheet.remove', 'Remover botão'],
    ['publish.redirect.sheet.errors.labelRequired', 'Escreva o texto do botão.'],
    ['publish.redirect.sheet.errors.linkRequired', 'Informe o endereço do link.'],
    ['publish.redirect.sheet.errors.linkNotHttps', 'O endereço precisa começar com https://.'],
    [
      'publish.redirect.sheet.errors.linkInvalid',
      'Esse endereço não é válido. Confira e tente de novo.',
    ],
    [
      'publish.redirect.errors.refused',
      'Não foi possível usar o botão. Confira o texto e o link e tente de novo.',
    ],
    ['publish.redirect.errors.forbidden', 'Você não pode adicionar um botão a este story.'],
    ['history.hasRedirect', 'Com botão'],
  ];

  it('W1. every sentence of the story-side subtree is the UI-SPEC one verbatim', () => {
    for (const [key, text] of SENTENCES) expect([key, lookup(catalog, key)]).toEqual([key, text]);
    expect(lookup(catalog, 'publish.redirect.sheet.errors.labelTooLong', { max: 24 })).toBe(
      'O texto do botão pode ter até 24 caracteres.',
    );
    expect(lookup(catalog, 'publish.redirect.sheet.counter', { count: 7, max: 24 })).toBe('7/24');
  });

  it('W2. the open sheet shows exactly the catalog words: title, helper, fields, note, Concluir', async () => {
    await picked();
    open();
    const dialog = within(screen.getByRole('dialog', { name: sheet.title }));
    expect(dialog.getByText(sheet.helper)).toBeTruthy();
    expect(dialog.getByLabelText(sheet.label)).toBeTruthy();
    expect(dialog.getByPlaceholderText(sheet.placeholder)).toBeTruthy();
    expect(dialog.getByLabelText(sheet.linkLabel)).toBeTruthy();
    expect(dialog.getByPlaceholderText(sheet.linkPlaceholder)).toBeTruthy();
    expect(dialog.getByText(sheet.linkHelper)).toBeTruthy();
    expect(dialog.getByText(sheet.fixedNote)).toBeTruthy();
    expect(dialog.getByRole('button', { name: sheet.done })).toBeTruthy();
    expect(counter().textContent).toBe('0/24');
  });

  it('W3. the label field has NO native length attribute: 30 typed characters stay and the counter reads 30/24', async () => {
    await picked();
    open();
    type(labelField(), 'b'.repeat(30));
    expect(labelField().hasAttribute('maxlength')).toBe(false);
    expect(labelField().value).toBe('b'.repeat(30));
    expect(counter().textContent).toBe('30/24');
  });

  it('W4. no string of the story-side subtree carries a UI-D-959 forbidden word', () => {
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
    const leaves = (node: unknown, path: string): [string, string][] =>
      node !== null && typeof node === 'object'
        ? Object.entries(node).flatMap(([key, v]) => leaves(v, `${path}.${key}`))
        : [[path, String(node)]];
    const entries = [
      ...leaves((catalog.publish as { redirect: unknown }).redirect, 'publish.redirect'),
      ['history.hasRedirect', String((catalog.history as { hasRedirect: string }).hasRedirect)],
    ] as [string, string][];
    expect(entries.length).toBeGreaterThanOrEqual(20);
    for (const [path, value] of entries) {
      for (const word of FORBIDDEN) expect([path, word.test(fold(value))]).toEqual([path, false]);
    }
  });

  it('W5. the typed label and address never reach a toast', async () => {
    await picked();
    await apply();
    await publishTap();
    const shown = JSON.stringify(toast.show.mock.calls);
    expect(shown).not.toContain(LABEL);
    expect(shown).not.toContain(LINK);
  });
});

/* ── Plan 12: a refused button is named on the row, the line and the frame's card (REDIR-22, REDIR-28, UI-D-970) ── */

describe('StoryComposer - a refused button (12.10-12, D-967, D-974)', () => {
  const errors = redirect as unknown as {
    errors: { refused: string; forbidden: string };
  };
  const CAPTION = 'Uma legenda que fica';
  const wait = { timeout: 5000 };
  const alerts = () => screen.queryAllByRole('alert');
  const lineOf = () => {
    const id = row()?.getAttribute('aria-describedby');
    return id ? document.getElementById(id) : null;
  };

  /** Applies a button, types a caption, taps Publicar with the action answering `answer`, settles it explicitly. */
  async function refuseWith(answer: unknown) {
    await picked();
    await apply();
    fireEvent.change(screen.getByLabelText(lookup(catalog, 'publish.captionLabel')), {
      target: { value: CAPTION },
    });
    let settle: (value: unknown) => void = () => {};
    publish.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          settle = resolve;
        }),
    );
    await publishTap();
    await act(async () => {
      settle(answer);
    });
  }

  it('Q1. a field word keeps the button, the caption and the values; the row takes the danger ring; the line names the field; the frame alert carries the refused sentence', async () => {
    await refuseWith({ ok: false, code: 'redirect', redirect: 'label_too_long' });
    await waitFor(() => expect(alerts()).toHaveLength(1), wait);
    expect(alerts()[0]?.textContent).toBe(errors.errors.refused);

    expect(row()?.className).toContain('ring-danger');
    const line = lineOf();
    expect(line?.textContent).toBe(ERR.labelTooLong);
    expect(line?.getAttribute('role')).toBeNull();
    expect(line?.className).toContain('text-danger');
    // Announced once: the line is not an alert and the alert is the card alone.
    expect(alerts().some((node) => node === line)).toBe(false);

    expect(rowValue()).toBe(LABEL);
    expect(
      (screen.getByLabelText(lookup(catalog, 'publish.captionLabel')) as HTMLInputElement).value,
    ).toBe(CAPTION);
    open();
    expect(labelField().value).toBe(LABEL);
    expect(linkField().value).toBe(LINK);
  });

  it.each([
    ['label_required', ERR.labelRequired],
    ['link_required', ERR.linkRequired],
    ['link_invalid', ERR.linkInvalid],
  ] as const)('Q2. the word %s names its field with the sheet sentence', async (word, sentence) => {
    await refuseWith({ ok: false, code: 'redirect', redirect: word });
    await waitFor(() => expect(lineOf()?.textContent).toBe(sentence), wait);
    expect(row()?.className).toContain('ring-danger');
    expect(alerts()[0]?.textContent).toBe(errors.errors.refused);
  });

  it('Q3. the incomplete word shows the card and the ring and no line', async () => {
    await refuseWith({ ok: false, code: 'redirect', redirect: 'incomplete' });
    await waitFor(() => expect(alerts()).toHaveLength(1), wait);
    expect(alerts()[0]?.textContent).toBe(errors.errors.refused);
    expect(row()?.className).toContain('ring-danger');
    expect(lineOf()).toBeNull();
    expect(row()?.hasAttribute('aria-describedby')).toBe(false);
  });

  it('Q4. the member word shows the card with the role sentence, not the generic one', async () => {
    await refuseWith({ ok: false, code: 'member_no_redirect' });
    await waitFor(() => expect(alerts()).toHaveLength(1), wait);
    expect(alerts()[0]?.textContent).toBe(errors.errors.forbidden);
    expect(alerts()[0]?.textContent).not.toBe(lookup(catalog, 'publish.errors.failed'));
    expect(rowValue()).toBe(LABEL);
  });

  it('Q5. the next publish clears the ring, the line and the card', async () => {
    await refuseWith({ ok: false, code: 'redirect', redirect: 'link_invalid' });
    await waitFor(() => expect(lineOf()).not.toBeNull(), wait);
    publish.mockResolvedValueOnce({ ok: true });
    await publishTap();
    await waitFor(() => expect(alerts()).toHaveLength(0), wait);
    expect(row()?.className).not.toContain('ring-danger');
    expect(lineOf()).toBeNull();
  });

  it('Q6. applying or removing in the sheet clears the ring, the line and the card', async () => {
    await refuseWith({ ok: false, code: 'redirect', redirect: 'label_too_long' });
    await waitFor(() => expect(lineOf()).not.toBeNull(), wait);
    open();
    type(labelField(), 'Outro texto');
    fireEvent.click(done());
    await closed();
    expect(alerts()).toHaveLength(0);
    expect(row()?.className).not.toContain('ring-danger');
    expect(lineOf()).toBeNull();
    expect(rowValue()).toBe('Outro texto');

    publish.mockResolvedValueOnce({ ok: false, code: 'redirect', redirect: 'link_invalid' });
    await publishTap();
    await waitFor(() => expect(lineOf()).not.toBeNull(), wait);
    open();
    fireEvent.click(screen.getByRole('button', { name: sheet.remove }));
    await closed();
    expect(alerts()).toHaveLength(0);
    expect(lineOf()).toBeNull();
    expect(row()?.className).not.toContain('ring-danger');
    expect(rowValue()).toBe(redirect.none);
  });

  it('Q7. no alert, line or announcement carries the typed label or address', async () => {
    await refuseWith({ ok: false, code: 'redirect', redirect: 'link_invalid' });
    await waitFor(() => expect(lineOf()).not.toBeNull(), wait);
    const shown = `${alerts()
      .map((node) => node.textContent)
      .join('|')}|${lineOf()?.textContent}`;
    expect(shown).not.toContain(LABEL);
    expect(shown).not.toContain(LINK);
    expect(JSON.stringify(toast.show.mock.calls)).not.toContain(LABEL);
  });
});
