// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LessonFormDefaults } from '@/lib/courses-view';

/**
 * 12.12-13 task 3 (VID-22; A-UI-7, D-991, UI-D-1032; T-12.12-78, T-12.12-79): the sixth state of the lesson form's video
 * block and the lesson form around it, against the REAL catalogs. The card is read-only: no upload field, no remove
 * button, no readiness poll, and no body of the form ever carries it.
 */

const { toast, push, refresh, create, update, remove, replace, open, readVideo, readiness } =
  vi.hoisted(() => ({
    toast: { show: vi.fn(), dismiss: vi.fn() },
    push: vi.fn(),
    refresh: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    replace: vi.fn(),
    open: vi.fn(),
    readVideo: vi.fn(),
    readiness: vi.fn(),
  }));

MotionGlobalConfig.skipAnimations = true;

vi.mock('next-intl', async (orig) => {
  const actual = await orig<typeof import('next-intl')>();
  const { join } = await import('node:path');
  const { loadMessages } = await import('@/i18n/messages');
  const messages = loadMessages(join(process.cwd(), 'messages', 'pt-BR'));
  return {
    ...actual,
    useTranslations: (namespace?: string) =>
      actual.createTranslator({ locale: 'pt-BR', messages, namespace: namespace as never }),
  };
});

vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));

vi.mock('@rede-social/ui', async (orig) => ({
  ...(await orig<typeof import('@rede-social/ui')>()),
  useToast: () => toast,
}));

vi.mock('../../lesson-actions', () => ({
  createLessonAction: create,
  updateLessonAction: update,
  deleteLessonAction: remove,
  replaceMaterialsAction: replace,
  materialUrlAction: open,
  lessonVideoAction: readVideo,
}));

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

vi.mock('@/components/media/useAssetReadiness', () => ({
  useAssetReadiness: (assetId: string | null) => {
    readiness(assetId);
    return assetId ? { phase: 'waiting' } : { phase: 'idle' };
  },
}));

vi.mock('@/components/media/VideoPlayer', () => ({
  VideoPlayer: () => <div data-testid="video-player-stub" />,
}));

const { LessonForm } = await import('./LessonForm');
const { VideoBlock } = await import('./VideoBlock');

const COURSE = '11111111-1111-4111-8111-111111111111';
const MODULE = '22222222-2222-4222-8222-222222222222';
const LESSON = '33333333-3333-4333-8333-333333333333';
const LIBRARY = '99999999-9999-4999-8999-999999999999';
const ASSET = '44444444-4444-4444-8444-444444444444';

const CARD = { id: LIBRARY, videoId: 'dQw4w9WgXcQ', title: 'Gravação da aula' };

const SAVED: LessonFormDefaults = {
  title: 'Pontos de aplicação',
  description: 'Onde marcar.',
  video: null,
  isFree: false,
  requiresPrevious: false,
  materials: [],
};

const block = () => document.querySelector('[data-lesson-video]') as HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('VideoBlock, the YouTube state (UI-D-1032)', () => {
  it('1. a card draws the sixth state: the linked row in its thumb variant, no upload field, no remove button', () => {
    render(<VideoBlock video={null} youtube={CARD} onChange={vi.fn()} />);
    expect(block().dataset.videoState).toBe('youtube');
    expect(block().querySelector('[data-youtube-linked][data-variant="thumb"]')).not.toBeNull();
    expect(screen.getByText('Gravação da aula')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Gerenciar em Vídeos' }).getAttribute('href')).toBe(
      `/videos/gerenciar/${LIBRARY}`,
    );
    expect(screen.queryByTestId('video-upload')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enviar vídeo' })).toBeNull();
    expect(document.querySelector('[data-lesson-video-remove]')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('2. a hosted video held beside the card is neither previewed, removable nor polled', () => {
    render(
      <VideoBlock
        video={{ assetId: ASSET, status: 'processing', durationSeconds: null }}
        youtube={CARD}
        onChange={vi.fn()}
      />,
    );
    expect(block().dataset.videoState).toBe('youtube');
    expect(screen.queryByTestId('video-player-stub')).toBeNull();
    expect(document.querySelector('[data-lesson-video-processing]')).toBeNull();
    expect(readiness).not.toHaveBeenCalledWith(ASSET);
  });

  it('3. a flagged card carries the warning pill', () => {
    render(<VideoBlock video={null} youtube={{ ...CARD, unavailable: true }} onChange={vi.fn()} />);
    expect(screen.getByText('Indisponível no YouTube')).toBeTruthy();
  });

  it('4. without a card the shipped states render exactly as before', () => {
    const { rerender } = render(<VideoBlock video={null} onChange={vi.fn()} />);
    expect(block().dataset.videoState).toBe('empty');
    expect(screen.getByTestId('video-upload')).toBeTruthy();
    rerender(
      <VideoBlock
        video={{ assetId: ASSET, status: 'ready', durationSeconds: 754 }}
        onChange={vi.fn()}
      />,
    );
    expect(block().dataset.videoState).toBe('ready');
    expect(document.querySelector('[data-lesson-video-remove]')).not.toBeNull();
    expect(document.querySelector('[data-youtube-linked]')).toBeNull();
  });
});

describe('LessonForm with a linked YouTube video (D-991, T-12.12-79)', () => {
  const renderEdit = (initial: LessonFormDefaults) =>
    render(
      <LessonForm
        mode="edit"
        courseId={COURSE}
        lessonId={LESSON}
        moduleId={MODULE}
        moduleTitle="Fundamentos"
        modulePosition={2}
        hasProducts={true}
        isFirstLesson={false}
        initial={initial}
      />,
    );
  const submitButton = () => document.querySelector('button[type="submit"]') as HTMLButtonElement;
  const titleInput = () => document.getElementById('lesson-title') as HTMLInputElement;

  async function saveRenamed(initial: LessonFormDefaults) {
    update.mockResolvedValue({ ok: true, lesson: null });
    renderEdit(initial);
    fireEvent.change(titleInput(), { target: { value: 'Pontos (rev.)' } });
    await act(async () => {
      fireEvent.submit(submitButton().closest('form') as HTMLFormElement);
    });
    return update.mock.calls[0]?.[2] as Record<string, unknown>;
  }

  it('5. the update body has the same key list with and without a card', async () => {
    const without = await saveRenamed(SAVED);
    cleanup();
    update.mockReset();
    const withCard = await saveRenamed({ ...SAVED, youtube: CARD });
    expect(Object.keys(withCard)).toEqual(Object.keys(without));
    expect(Object.keys(withCard)).toEqual(['title']);
    expect(JSON.stringify(withCard)).not.toContain('dQw4w9WgXcQ');
    expect(JSON.stringify(withCard)).not.toContain(LIBRARY);
  });

  it('6. the dirty check ignores the card: an untouched form with a card cannot be saved', () => {
    renderEdit({ ...SAVED, youtube: CARD });
    expect(document.querySelector('[data-lesson-video]')?.getAttribute('data-video-state')).toBe(
      'youtube',
    );
    expect(submitButton().disabled).toBe(true);
    expect(update).not.toHaveBeenCalled();
  });
});
