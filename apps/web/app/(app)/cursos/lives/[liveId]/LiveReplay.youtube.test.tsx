// @vitest-environment happy-dom
import type { LearnLive } from '@rede-social/module-courses/contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * 12.12-13 task 2 (VID-23; D-992, D-994, D-1000, A-UI-9, UI-D-1033; T-12.12-75, T-12.12-80): the live page's replay
 * zone with a YouTube recording. The page is rendered from the RSC itself over the REAL catalog; the plan 09 player
 * and the hosted player are probes, so what is under test is WHICH one mounts, WHEN, in WHAT box, and what the zone
 * draws around it.
 */

const { messages } = await vi.hoisted(async () => {
  const { loadMessages } = await import('@/i18n/messages');
  const { join } = await import('node:path');
  return { messages: loadMessages(join(process.cwd(), 'messages', 'pt-BR')) };
});

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>();
  return { ...actual, useReducedMotion: () => motion.reduce };
});

vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  return { getTranslations: async () => createTranslator({ locale: 'pt-BR', messages }) };
});

const probes = vi.hoisted(() => ({ player: vi.fn(), hosted: vi.fn(), materials: vi.fn() }));

vi.mock('@/components/videos/YouTubePlayer', () => ({
  YouTubePlayer: (props: Record<string, unknown>) => {
    probes.player(props);
    return <div data-testid="youtube-player-probe" />;
  },
}));
vi.mock('@/app/(app)/cursos/[courseId]/aulas/[lessonId]/LessonPlayer', () => ({
  LessonPlayer: (props: Record<string, unknown>) => {
    probes.hosted(props);
    return <div data-testid="hosted-player-probe" />;
  },
}));
vi.mock('@/app/(app)/cursos/[courseId]/aulas/[lessonId]/LessonSession', () => ({
  LessonSessionProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/app/(app)/cursos/[courseId]/aulas/[lessonId]/MemberMaterials', () => ({
  MemberMaterials: (props: Record<string, unknown>) => {
    probes.materials(props);
    return <div data-testid="materials-probe" />;
  },
}));
vi.mock('@/app/(app)/cursos/[courseId]/CourseActionZone', () => ({
  CourseActionZone: () => <div data-testid="lock-zone-probe" />,
}));
vi.mock('@/app/(app)/cursos/ReminderToggle', () => ({ ReminderToggle: () => null }));
vi.mock('@/app/(app)/cursos/ReadMoreText', () => ({ ReadMoreText: () => null }));
vi.mock('./useWindowRefresh', () => ({ WindowRefresh: () => null }));
vi.mock('@/lib/courses-learn', () => ({ getLiveReminder: vi.fn() }));
vi.mock('@/lib/store', () => ({ getLiveAccess: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  },
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

const { MemberLivePage } = await import('./MemberLivePage');

const LIVE = '66666666-6666-4666-8666-666666666666';
const REPLAY = '77777777-7777-4777-8777-777777777777';
const ASSET = '88888888-8888-4888-8888-888888888888';

const replayLesson = {
  lessonId: REPLAY,
  videoAssetId: ASSET,
  videoStatus: 'ready' as const,
  durationSeconds: 3600,
  materials: [
    {
      id: '99999999-9999-4999-8999-999999999999',
      filename: 'Slides.pdf',
      kind: 'pdf' as const,
      mime: 'application/pdf',
      bytes: 2048,
    },
  ],
  progress: { completedAt: null, lastPositionSeconds: 312 },
};

function live(overrides: Partial<LearnLive> = {}): LearnLive {
  return {
    id: LIVE,
    title: 'Tira-dúvidas de outubro',
    coverAssetId: null,
    startsAt: '2026-10-22T22:00:00.000Z',
    durationMin: 60,
    endsAt: '2026-10-22T23:00:00.000Z',
    status: 'recorded',
    locked: false,
    hasReplay: true,
    description: 'Traga as dúvidas do mês.',
    state: 'replay',
    joinUrl: null,
    joinOpensAt: '2026-10-22T21:45:00.000Z',
    serverNow: '2026-10-30T12:00:00.000Z',
    startsToday: false,
    replay: null,
    ...overrides,
  } as LearnLive;
}

async function draw(l: LearnLive) {
  const element = (await MemberLivePage({
    live: l,
    timeZone: 'America/Sao_Paulo',
    storeOn: false,
  })) as ReactElement;
  return render(element);
}

const NOTICE = 'Esta live já aconteceu. A gravação não está disponível.';
const youtubeProps = () => (probes.player.mock.calls.at(0) ?? [{}])[0] as Record<string, unknown>;
const tap = () => fireEvent.click(screen.getByTestId('live-replay-button'));

beforeEach(() => {
  motion.reduce = false;
  for (const probe of Object.values(probes)) probe.mockClear();
});
afterEach(cleanup);

describe('the live replay of a YouTube recording (VID-23, UI-D-1033)', () => {
  it('1. before the tap the server cover shows, no player of any kind is mounted and nothing is requested', async () => {
    await draw(
      live({ youtube: { videoId: 'dQw4w9WgXcQ', title: 'Gravação' }, replay: replayLesson }),
    );
    expect(screen.getByTestId('member-live-cover')).toBeTruthy();
    expect(screen.getByTestId('live-replay-button').textContent).toContain('Assistir ao replay');
    expect(probes.player).not.toHaveBeenCalled();
    expect(probes.hosted).not.toHaveBeenCalled();
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('2. one tap swaps the cover for the player in a box of the cover proportion, autoplaying, focused, fading in', async () => {
    await draw(
      live({ youtube: { videoId: 'dQw4w9WgXcQ', title: 'Gravação' }, replay: replayLesson }),
    );
    tap();
    expect(screen.queryByTestId('member-live-cover')).toBeNull();
    const box = screen.getByTestId('live-replay-player');
    expect(box.getAttribute('data-source')).toBe('youtube');
    expect(box.getAttribute('tabindex')).toBe('-1');
    expect(box.className).toContain('aspect-[16/10]');
    expect(box.className).toContain('lg:aspect-video');
    expect(document.activeElement).toBe(box);
    expect(box.style.opacity).toBe('0');
    expect(youtubeProps()).toMatchObject({
      mode: 'embed',
      autoplay: true,
      videoId: 'dQw4w9WgXcQ',
      title: 'Gravação',
    });
    expect(probes.hosted).not.toHaveBeenCalled();
  });

  it('2b. under reduced motion the box is there at once, not faded in', async () => {
    motion.reduce = true;
    await draw(live({ youtube: { videoId: 'dQw4w9WgXcQ' }, replay: replayLesson }));
    tap();
    expect(screen.getByTestId('live-replay-player').style.opacity).not.toBe('0');
  });

  it('2c. a card with no title names the frame after the live', async () => {
    await draw(live({ youtube: { videoId: 'dQw4w9WgXcQ' } }));
    tap();
    expect(youtubeProps().title).toBe('Tira-dúvidas de outubro');
  });

  it('3. the button leaves with the tap, so a second tap is impossible, and one player is mounted', async () => {
    await draw(live({ youtube: { videoId: 'dQw4w9WgXcQ' }, replay: replayLesson }));
    tap();
    expect(screen.queryByTestId('live-replay-button')).toBeNull();
    expect(screen.getAllByTestId('youtube-player-probe')).toHaveLength(1);
  });

  it('4. a flagged recording: the unavailable state replaces the cover at once, no button, no "no recording" sentence, materials stay', async () => {
    await draw(
      live({ youtube: { videoId: 'dQw4w9WgXcQ', unavailable: true }, replay: replayLesson }),
    );
    expect(screen.queryByTestId('member-live-cover')).toBeNull();
    expect(youtubeProps()).toMatchObject({ videoId: 'dQw4w9WgXcQ', unavailable: true });
    expect(screen.queryByTestId('live-replay-button')).toBeNull();
    expect(document.body.textContent).not.toContain(NOTICE);
    expect(screen.getByTestId('live-replay-materials')).toBeTruthy();
    expect(probes.materials.mock.calls.at(0)?.[0]).toMatchObject({ lessonId: REPLAY });
  });

  it('5. a YouTube recording with no replay lesson: the button, no materials, no lesson id anywhere', async () => {
    await draw(live({ youtube: { videoId: 'dQw4w9WgXcQ' }, replay: null }));
    expect(screen.getByTestId('live-replay-button')).toBeTruthy();
    expect(screen.queryByTestId('live-replay-materials')).toBeNull();
    expect(probes.materials).not.toHaveBeenCalled();
  });

  it('6. a hosted replay with no card plays through the hosted player, as before', async () => {
    await draw(live({ replay: replayLesson }));
    tap();
    expect(probes.hosted).toHaveBeenCalledTimes(1);
    expect(probes.player).not.toHaveBeenCalled();
    expect(screen.getByTestId('live-replay-player').getAttribute('data-source')).toBeNull();
  });

  it('7. when both are held the YouTube recording plays and the hosted file is never read (A-UI-9)', async () => {
    await draw(live({ youtube: { videoId: 'dQw4w9WgXcQ' }, replay: replayLesson }));
    tap();
    expect(probes.hosted).not.toHaveBeenCalled();
    expect(probes.player).toHaveBeenCalled();
  });

  it('8. a locked live and a live with no recording keep their shipped zones; no player ever mounts', async () => {
    await draw(live({ state: 'locked', locked: true, status: 'recorded', replay: null }));
    expect(screen.getByTestId('lock-zone-probe')).toBeTruthy();
    expect(screen.queryByTestId('live-replay-button')).toBeNull();
    cleanup();
    await draw(live({ state: 'ended', replay: null }));
    expect(document.body.textContent).toContain(NOTICE);
    expect(probes.player).not.toHaveBeenCalled();
    expect(probes.hosted).not.toHaveBeenCalled();
  });

  it('9. a replay lesson with no video and no card keeps the shipped sentence', async () => {
    await draw(
      live({
        replay: {
          ...replayLesson,
          videoAssetId: null,
          videoStatus: 'none' as const,
          materials: [],
        },
      }),
    );
    expect(document.body.textContent).toContain(NOTICE);
    expect(screen.queryByTestId('live-replay-button')).toBeNull();
  });
});
