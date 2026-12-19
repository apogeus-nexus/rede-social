// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-10 Task 3 (VID-25, D-999, A-10-1; T-12.12-59): the composer's EDIT screen of a post that holds a YouTube video
 * (a Short). The video is not replaceable here (the API refuses any media key with `youtube_not_replaceable`), so the
 * photo, video and file pickers give way to a read-only frame with one catalog line, and the update body names the
 * caption (and, when it changed, the button) and NONE of the three media keys. Create and every other edit are as they
 * were. The harness is the sibling `ComposerForm.test.tsx`'s: real pt-BR catalogs, the upload hook and the two server
 * actions stubbed at their seams.
 */

const { catalogs, createPost, updatePost } = await vi.hoisted(async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const read = (name: string) =>
    JSON.parse(readFileSync(join(process.cwd(), 'messages', 'pt-BR', `${name}.json`), 'utf8'));
  return {
    catalogs: {
      feed: read('feed').feed as Record<string, unknown>,
      media: read('media').media as Record<string, unknown>,
      communities: read('communities').communities as Record<string, unknown>,
      videos: read('videos.member').videos.member as Record<string, unknown>,
    },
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
          : namespace === 'videos.member'
            ? catalogs.videos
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
  useToast: () => ({ show: vi.fn(), dismiss: vi.fn() }),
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
vi.mock('@/components/media/VideoPlayer', () => ({ VideoPlayer: () => null }));
vi.mock('@/components/media/useAssetReadiness', () => ({
  useAssetReadiness: () => ({ phase: 'idle' }),
}));
vi.mock('@/components/videos/YouTubeCover', () => ({
  YouTubeCover: ({ videoId }: { videoId: string }) => (
    <div data-testid="youtube-cover-stub" data-video-id={videoId} />
  ),
}));

const { ComposerForm } = await import('./ComposerForm');
type Draft = NonNullable<Parameters<typeof ComposerForm>[0]['initial']>;

const composer = catalogs.feed.composer as Record<string, string>;
const SAVE = composer.save as string;
const PUBLISH = composer.publish as string;
const CAPTION_LABEL = composer.captionLabel as string;
const NOTE = (catalogs.videos.shortEdit as Record<string, string>).note as string;

const YT_ID = 'abcDEF123_-';
const IMAGE_ID = '0b9a3c2e-5d1f-4e7a-9c3b-2f6d8e1a4b71';

function shortDraft(over: Record<string, unknown> = {}): Draft {
  return {
    caption: 'Legenda antiga',
    images: [],
    video: null,
    attachments: [],
    hasLinkPreview: false,
    community: null,
    youtubeVideoId: YT_ID,
    ...over,
  } as Draft;
}

function typeCaption(value: string) {
  fireEvent.change(screen.getByLabelText(CAPTION_LABEL), { target: { value } });
}

const saveButton = () => screen.getByRole('button', { name: SAVE }) as HTMLButtonElement;

beforeEach(() => {
  createPost.mockReset();
  updatePost.mockReset();
  createPost.mockResolvedValue({ ok: true, postId: 'POST_NEW' });
  updatePost.mockResolvedValue({ ok: true, postId: 'OLD_POST' });
});
afterEach(cleanup);

describe('ComposerForm - the edit screen of a Short', () => {
  it('draws the read-only frame (the cover of the id) and the catalog line, and no media picker at all', () => {
    const { container } = render(
      <ComposerForm mode="edit" postId="OLD_POST" tenantName="Rede Demo" initial={shortDraft()} />,
    );
    const frame = container.querySelector('[data-composer-short]') as HTMLElement;
    expect(frame).not.toBeNull();
    expect(
      frame.querySelector('[data-testid="youtube-cover-stub"]')?.getAttribute('data-video-id'),
    ).toBe(YT_ID);
    expect(screen.getByText(NOTE)).toBeTruthy();
    expect(NOTE).toBe(
      'O vídeo do YouTube não pode ser trocado aqui. Para usar outro, publique de novo.',
    );
    // The frame is decorative: its play glyph is hidden from assistive technology.
    expect(frame.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');

    for (const label of [composer.addPhotos, composer.addVideo, composer.addFile]) {
      expect(screen.queryAllByLabelText(label as string)).toHaveLength(0);
    }
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(container.querySelector('[data-composer-thumbs]')).toBeNull();
  });

  it('sends the caption and NONE of imageAssetIds, videoAssetId or attachmentAssetIds', async () => {
    render(
      <ComposerForm mode="edit" postId="OLD_POST" tenantName="Rede Demo" initial={shortDraft()} />,
    );
    typeCaption('Legenda nova');
    fireEvent.click(saveButton());
    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(1));

    const [postId, body] = updatePost.mock.calls[0] as [string, Record<string, unknown>];
    expect(postId).toBe('OLD_POST');
    expect(body).toEqual({ caption: 'Legenda nova' });
    for (const key of ['imageAssetIds', 'videoAssetId', 'attachmentAssetIds']) {
      expect(key in body).toBe(false);
    }
  });

  it('a Short whose caption is cleared is still saveable (its video is its media) and sends an empty caption only', async () => {
    render(
      <ComposerForm mode="edit" postId="OLD_POST" tenantName="Rede Demo" initial={shortDraft()} />,
    );
    typeCaption('');
    expect(saveButton().disabled).toBe(false);
    fireEvent.click(saveButton());
    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(1));
    expect(updatePost.mock.calls[0]?.[1]).toEqual({ caption: '' });
  });
});

describe('ComposerForm - every other screen is as it was', () => {
  it('an edit with no youtubeVideoId keeps the pickers and names the three media keys', async () => {
    const { container } = render(
      <ComposerForm
        mode="edit"
        postId="OLD_POST"
        tenantName="Rede Demo"
        initial={shortDraft({
          youtubeVideoId: undefined,
          images: [{ assetId: IMAGE_ID, variantWidths: [320] }],
        })}
      />,
    );
    expect(container.querySelector('[data-composer-short]')).toBeNull();
    expect(screen.getAllByLabelText(composer.addPhotos as string).length).toBeGreaterThan(0);
    typeCaption('Legenda nova');
    fireEvent.click(saveButton());
    await waitFor(() => expect(updatePost).toHaveBeenCalledTimes(1));
    expect(updatePost.mock.calls[0]?.[1]).toEqual({
      caption: 'Legenda nova',
      imageAssetIds: [IMAGE_ID],
      videoAssetId: null,
      attachmentAssetIds: [],
    });
  });

  it('the create screen ignores a youtubeVideoId: pickers present, no frame', () => {
    const { container } = render(
      <ComposerForm mode="create" tenantName="Rede Demo" initial={shortDraft()} />,
    );
    expect(container.querySelector('[data-composer-short]')).toBeNull();
    expect(screen.getAllByLabelText(composer.addPhotos as string).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: PUBLISH })).toBeTruthy();
  });
});
