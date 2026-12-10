// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const type = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } });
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
