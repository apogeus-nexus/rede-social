// @vitest-environment happy-dom
import type { LearnLesson } from '@rede-social/module-courses/contracts';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-13 task 1 (VID-22; D-992, D-993, D-994, UI-D-1031, A-UI-9, UI-D-1024; T-12.12-75, T-12.12-77): the lesson
 * page with a YouTube card. The page is rendered from the RSC itself over the REAL catalog; the plan 09 player,
 * the hosted player and the client islands that have their own suites are probes. The point: the card plays in
 * the lesson's own stage slot, nothing is written as progress, the completion zone stays, and a locked lesson
 * never mounts a player.
 */

const { messages } = await vi.hoisted(async () => {
  const { loadMessages } = await import('@/i18n/messages');
  const { join } = await import('node:path');
  return { messages: loadMessages(join(process.cwd(), 'messages', 'pt-BR')) };
});

vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return { getTranslations: async () => createTranslator({ locale: 'pt-BR', messages }) };
});

const spies = vi.hoisted(() => ({
  saveProgress: vi.fn(),
  completeLesson: vi.fn(),
  player: vi.fn(),
  hosted: vi.fn(),
  reporter: vi.fn(),
}));

vi.mock('@/app/(app)/cursos/learn-actions', () => ({
  saveProgressAction: spies.saveProgress,
  completeLessonAction: spies.completeLesson,
}));
vi.mock('@/lib/progress-reporter', () => ({ createProgressReporter: spies.reporter }));
const learn = vi.hoisted(() => ({ getLearnLesson: vi.fn() }));
vi.mock('@/lib/courses-learn', () => ({
  getLearnCourse: async () => ({ status: 'error' }),
  getLearnLesson: learn.getLearnLesson,
}));
vi.mock('@/lib/bootstrap', () => ({
  requireBootstrap: async () => ({
    permissions: [],
    modules: [{ key: 'courses' }],
    membership: { role: 'member' },
    user: { id: 'user-1' },
  }),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  },
}));
vi.mock('./LessonLocked', () => ({
  LessonLocked: () => <div data-testid="lock-page-probe" />,
  LessonErrorCard: () => <div data-testid="error-card-probe" />,
}));
vi.mock('@/lib/courses', () => ({ getCourse: vi.fn(), getLesson: vi.fn() }));
vi.mock('@/app/(app)/cursos/[courseId]/aulas/LessonForm', () => ({ LessonForm: () => null }));
vi.mock('@/components/videos/YouTubePlayer', () => ({
  YouTubePlayer: (props: Record<string, unknown>) => {
    spies.player(props);
    return <div data-testid="youtube-player-probe" />;
  },
}));
vi.mock('./LessonPlayer', () => ({
  LessonPlayer: (props: Record<string, unknown>) => {
    spies.hosted(props);
    return <div data-testid="hosted-player-probe" />;
  },
}));
vi.mock('./CompletionZone', () => ({
  CompletionZone: () => <div data-testid="completion-probe" />,
}));
vi.mock('./LessonSession', () => ({
  LessonSessionProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('./LessonNav', () => ({ LessonNav: () => null }));
vi.mock('./LessonOutline', () => ({ LessonOutline: () => null }));
vi.mock('./LessonTabs', () => ({ LessonTabs: () => null }));
vi.mock('./MemberMaterials', () => ({ MemberMaterials: () => null }));
vi.mock('@/app/(app)/cursos/ReadMoreText', () => ({ ReadMoreText: () => null }));

const { MemberLessonPage } = await import('./MemberLessonPage');

const COURSE = '44444444-4444-4444-8444-444444444444';
const LESSON = '33333333-3333-4333-8333-333333333333';
const NEIGHBOUR = '55555555-5555-4555-8555-555555555555';

function lesson(overrides: Partial<LearnLesson> = {}): LearnLesson {
  return {
    id: LESSON,
    courseId: COURSE,
    courseTitle: 'Harmonização facial do zero',
    coverAssetId: null,
    instructorName: 'Dra. Ana',
    instructorPhotoAssetId: null,
    moduleId: '66666666-6666-4666-8666-666666666666',
    moduleTitle: 'Técnica',
    moduleNumber: 2,
    lessonNumber: 3,
    title: 'Pontos de aplicação',
    description: 'Como marcar os pontos.',
    isFree: false,
    videoAssetId: null,
    videoStatus: 'none',
    durationSeconds: null,
    materials: [],
    progress: { completedAt: null, lastPositionSeconds: 0 },
    moduleLessons: [
      {
        id: LESSON,
        title: 'Pontos de aplicação',
        position: 3,
        durationSeconds: null,
        hasVideo: false,
        lockReason: null,
        completedAt: null,
        lastPositionSeconds: 0,
        isFree: false,
      },
    ],
    moduleProgress: { done: 0, total: 1 },
    previous: null,
    next: { id: NEIGHBOUR, lockReason: null },
    ...overrides,
  } as LearnLesson;
}

async function draw(l: LearnLesson, preview = false) {
  const element = (await MemberLessonPage({ lesson: l, preview })) as ReactElement;
  return render(element);
}

/** The props the player probe received on its first call. */
const playerProps = (): Record<string, unknown> =>
  (spies.player.mock.calls.at(0) ?? [{}])[0] as Record<string, unknown>;

const stage = () => screen.queryByTestId('member-lesson-stage');

beforeEach(() => {
  for (const spy of Object.values(spies)) spy.mockClear();
});
afterEach(cleanup);

describe('the lesson page with a YouTube card (VID-22)', () => {
  it('3. renders the player once, in embed mode, inside the lesson stage, with the card id, title and flag', async () => {
    await draw(lesson({ youtube: { videoId: 'dQw4w9WgXcQ', title: 'Gravação da aula' } }));
    expect(spies.player).toHaveBeenCalledTimes(1);
    const props = playerProps();
    expect(props).toMatchObject({
      mode: 'embed',
      videoId: 'dQw4w9WgXcQ',
      title: 'Gravação da aula',
      unavailable: false,
      aspectClassName: 'aspect-video',
      coverSize: 'maxresdefault',
    });
    expect(props.autoplay).toBeUndefined();
    const box = stage();
    expect(box?.getAttribute('data-source')).toBe('youtube');
    expect(box?.querySelector('.ms-hero [data-testid="youtube-player-probe"]')).not.toBeNull();
    expect(screen.getByTestId('completion-probe')).toBeTruthy();
  });

  it('3b. a card with no title uses the lesson title for the frame', async () => {
    await draw(lesson({ youtube: { videoId: 'dQw4w9WgXcQ' } }));
    expect(playerProps().title).toBe('Pontos de aplicação');
  });

  it('4. never renders the hosted player, never calls progress, save or the beacon, even when a hosted video is also held', async () => {
    const beacon = vi.fn();
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true });
    await draw(
      lesson({
        videoAssetId: '77777777-7777-4777-8777-777777777777',
        videoStatus: 'ready',
        durationSeconds: 600,
        progress: { completedAt: null, lastPositionSeconds: 42 },
        youtube: { videoId: 'dQw4w9WgXcQ' },
      }),
    );
    expect(spies.hosted).not.toHaveBeenCalled();
    expect(screen.queryByTestId('hosted-player-probe')).toBeNull();
    expect(spies.reporter).not.toHaveBeenCalled();
    expect(spies.saveProgress).not.toHaveBeenCalled();
    expect(spies.completeLesson).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    expect(screen.queryByTestId('member-lesson-duration')).toBeNull();
  });

  it('4b. with no card and a hosted video the hosted player renders exactly as before; with neither there is no stage', async () => {
    await draw(
      lesson({
        videoAssetId: '77777777-7777-4777-8777-777777777777',
        videoStatus: 'ready',
        durationSeconds: 600,
      }),
    );
    expect(spies.hosted).toHaveBeenCalledTimes(1);
    expect(spies.player).not.toHaveBeenCalled();
    expect(stage()?.getAttribute('data-source')).toBeNull();
    cleanup();
    await draw(lesson());
    expect(stage()).toBeNull();
    expect(spies.player).not.toHaveBeenCalled();
  });

  it("5. a flagged card still renders the completion zone; the unavailable state is the player component's", async () => {
    await draw(lesson({ youtube: { videoId: 'dQw4w9WgXcQ', unavailable: true } }));
    expect(playerProps().unavailable).toBe(true);
    expect(screen.getByTestId('completion-probe')).toBeTruthy();
  });

  it('6. in preview the same stage renders and the completion zone stays absent', async () => {
    await draw(lesson({ youtube: { videoId: 'dQw4w9WgXcQ' } }), true);
    expect(stage()?.getAttribute('data-source')).toBe('youtube');
    expect(spies.player).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('completion-probe')).toBeNull();
  });
});

describe('the lesson route for a viewer who may not watch (T-12.12-75, D-994)', () => {
  it('7. a locked answer renders the lock page and no player of any kind', async () => {
    learn.getLearnLesson.mockResolvedValue({ status: 'locked', reason: 'lesson' });
    const { default: LessonPage } = await import('./page');
    const element = (await LessonPage({
      params: Promise.resolve({ courseId: COURSE, lessonId: LESSON }),
      searchParams: Promise.resolve({}),
    })) as ReactElement;
    render(element);
    expect(screen.getByTestId('lock-page-probe')).toBeTruthy();
    expect(spies.player).not.toHaveBeenCalled();
    expect(spies.hosted).not.toHaveBeenCalled();
    expect(document.querySelector('iframe')).toBeNull();
    expect(stage()).toBeNull();
  });

  it('8. an open answer carrying a card is handed to the lesson page, card included', async () => {
    const open = lesson({ youtube: { videoId: 'dQw4w9WgXcQ' } });
    learn.getLearnLesson.mockResolvedValue({ status: 'ok', lesson: open });
    const { default: LessonPage } = await import('./page');
    const element = (await LessonPage({
      params: Promise.resolve({ courseId: COURSE, lessonId: LESSON }),
      searchParams: Promise.resolve({}),
    })) as ReactElement<{ lesson: LearnLesson; preview: boolean }>;
    expect(element.type).toBe(MemberLessonPage);
    expect(element.props.lesson.youtube).toEqual({ videoId: 'dQw4w9WgXcQ' });
    expect(spies.player).not.toHaveBeenCalled();
  });
});
