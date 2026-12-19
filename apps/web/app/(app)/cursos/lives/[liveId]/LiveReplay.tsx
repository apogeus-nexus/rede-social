'use client';

import { Button } from '@rede-social/ui';
import { Play } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { LessonPlayer } from '@/app/(app)/cursos/[courseId]/aulas/[lessonId]/LessonPlayer';
import { LessonSessionProvider } from '@/app/(app)/cursos/[courseId]/aulas/[lessonId]/LessonSession';
import type { VideoPlayerStatus } from '@/components/media/VideoPlayer';
import { YouTubePlayer } from '@/components/videos/YouTubePlayer';
import { youtubeBlockTitle } from '@/lib/video-blocks-view';

/**
 * The live page's replay (08.5-09, UI-D-435, A-UI-7, D-433): "Assistir ao replay" swaps the cover
 * box for the shipped player of the replay lesson, through the plan-08 wiring.
 *
 *  - **One mint per tap** (A-UI-7): the `VideoPlayer` mounts — and so asks for its playback token —
 *    only after the tap; a page view mints nothing.
 *  - **The swap is in place**: the player frame sits in a box of the cover's own 16:10 size, so the
 *    page below does not move (E10 loading). A mint failure shows the shipped player error inside
 *    that box (E10 error); the box only grows when the player's own retry needs the room.
 *  - **Playback starts and focus follows**: focus moves to the player box at once (the button that
 *    held it leaves), then to the `<mux-player>` once it upgrades, which is asked to `play()`.
 *  - **Progress** (D-427, D-430): `LessonPlayer` resumes at the replay lesson's
 *    `lastPositionSeconds` and writes through the 15-second reporter and the pagehide beacon, for
 *    `replay.lessonId`. There is no completion button on this page; a server-decided ≥ 90% completes
 *    the lesson as on the player. A lock or removal answer stops the writes (UI-D-433).
 *  - "Materiais da gravação" (`MemberMaterials`) shares this session, so a lock seen on a material
 *    tap stops the player too.
 *
 * 2026-10-22 (the courses area redesign on the social-igoralves prototype): the player box FADES in
 * where the cover was (0.25 s, `motion/react`; instant under "reduzir movimento").
 */

interface ReplayState {
  playing: boolean;
  play: () => void;
}

const ReplayContext = createContext<ReplayState | null>(null);

function useReplay(): ReplayState {
  const value = useContext(ReplayContext);
  if (!value) throw new Error('useReplay outside LiveReplayProvider');
  return value;
}

export interface LiveReplayProviderProps {
  /** The live page's own URL: where a removed replay lesson sends the member (a fresh read). */
  liveHref: string;
  /** The replay lesson's stored completion (the server's). */
  completed: boolean;
  children: ReactNode;
}

/** Wraps the live page's body in the replay's state and the replay lesson's session. */
export function LiveReplayProvider({ liveHref, completed, children }: LiveReplayProviderProps) {
  const [playing, setPlaying] = useState(false);
  return (
    <LessonSessionProvider courseHref={liveHref} initialCompleted={completed}>
      <ReplayContext.Provider value={{ playing, play: () => setPlaying(true) }}>
        {children}
      </ReplayContext.Provider>
    </LessonSessionProvider>
  );
}

export interface LiveReplayMediaProps {
  /** The server-rendered cover box (16:10, pills): shown until the tap. */
  cover: ReactNode;
  lessonId: string;
  video: { assetId: string; status: VideoPlayerStatus; startTime: number };
}

/** How often, and for how long, the swap waits for `<mux-player>` to upgrade before playing it. */
const PLAYER_PROBE_STEP_MS = 120;
const PLAYER_PROBE_TIMEOUT_MS = 6000;

/**
 * The cover box until the tap; the replay player in a box of the same size after it.
 *
 * 2026-10-23 (the wide live page): the player's box keeps the cover's proportion, 16:9 from `lg`
 * like the page's cover, so the swap never changes the height.
 */
export function LiveReplayMedia({ cover, lessonId, video }: LiveReplayMediaProps) {
  const { playing } = useReplay();
  const reduce = useReducedMotion();
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!playing) return;
    boxRef.current?.focus();
    let elapsed = 0;
    const timer = setInterval(() => {
      elapsed += PLAYER_PROBE_STEP_MS;
      const element = boxRef.current?.querySelector('mux-player') as
        | (HTMLElement & { play?: () => Promise<void> | undefined })
        | null;
      if (element) {
        clearInterval(timer);
        element.focus();
        try {
          void element.play?.()?.catch(() => {
            // The browser refused autoplay: the player's own play control stays one tap away.
          });
        } catch {
          // Same: an element without a working `play` keeps its own controls.
        }
        return;
      }
      if (elapsed >= PLAYER_PROBE_TIMEOUT_MS) clearInterval(timer);
    }, PLAYER_PROBE_STEP_MS);
    return () => clearInterval(timer);
  }, [playing]);

  if (!playing) return <>{cover}</>;

  return (
    <motion.div
      ref={boxRef}
      tabIndex={-1}
      data-testid="live-replay-player"
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduce ? 0 : 0.25, ease: 'easeOut' }}
      className="flex aspect-[16/10] w-full flex-col justify-center bg-black focus-visible:outline-none lg:aspect-video"
    >
      <LessonPlayer
        lessonId={lessonId}
        assetId={video.assetId}
        status={video.status}
        startTime={video.startTime}
        writes
      />
    </motion.div>
  );
}

/** The cover's own proportion: 16:10, 16:9 from `lg`. The box of the player keeps it, so the swap never moves the page. */
const REPLAY_BOX = 'aspect-[16/10] lg:aspect-video';

export interface LiveYouTubeMediaProps {
  /** The server-rendered cover box: shown until the tap (and never for a flagged video). */
  cover: ReactNode;
  /** The recording's card: only `videoId`, `title` and `unavailable`, never a library id. */
  youtube: { videoId: string; title?: string; unavailable?: true };
  /** The live's title: the frame's name when the card has none (UI-D-1050). */
  fallbackTitle: string;
}

/**
 * The cover box until the tap; the plan 09 `YouTubePlayer` in a box of the same proportion after it (Phase 12.12 plan
 * 13, VID-23; D-992, D-994, D-1000, UI-D-1033, A-UI-9; T-12.12-75, T-12.12-80).
 *
 *  - **One tap, nothing before it**: no player mounts, nothing is minted or requested until the tap (the tap is the
 *    gesture that lets it autoplay); focus then moves to the box (`tabIndex=-1`, UI-D-1050); the box fades in over
 *    0.25 s, instantly under reduced motion, like the hosted swap.
 *  - **Flagged recording** (D-1000): the server says it cannot play, so the box shows the player's unavailable state
 *    from the start, with no cover and no tap (the host draws no button for it).
 *  - **No progress** (D-993): this component writes nothing; a YouTube recording has no position and no completion.
 *  - The host routes here only when the zone carries a card; a hosted replay on the same live is not played (A-UI-9).
 */
export function LiveYouTubeMedia({ cover, youtube, fallbackTitle }: LiveYouTubeMediaProps) {
  const { playing } = useReplay();
  const reduce = useReducedMotion();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const flagged = youtube.unavailable === true;

  useEffect(() => {
    if (playing && !flagged) boxRef.current?.focus();
  }, [playing, flagged]);

  const title = youtubeBlockTitle(youtube, fallbackTitle);

  if (flagged) {
    return (
      <YouTubePlayer
        mode="embed"
        videoId={youtube.videoId}
        title={title}
        unavailable
        aspectClassName={REPLAY_BOX}
        className="rounded-none"
        coverSize="maxresdefault"
      />
    );
  }

  if (!playing) return <>{cover}</>;

  return (
    <motion.div
      ref={boxRef}
      tabIndex={-1}
      data-testid="live-replay-player"
      data-source="youtube"
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduce ? 0 : 0.25, ease: 'easeOut' }}
      className={`w-full bg-black focus-visible:outline-none ${REPLAY_BOX}`}
    >
      <YouTubePlayer
        mode="embed"
        autoplay
        videoId={youtube.videoId}
        title={title}
        aspectClassName={REPLAY_BOX}
        className="rounded-none"
        coverSize="maxresdefault"
      />
    </motion.div>
  );
}

/** "Assistir ao replay" (brand, `Play` 18): leaves once tapped. */
export function LiveReplayButton({ label }: { label: string }) {
  const { playing, play } = useReplay();
  if (playing) return null;
  return (
    <Button
      type="button"
      variant="brand"
      size="md"
      fullWidth
      className="gap-2"
      data-testid="live-replay-button"
      onClick={play}
    >
      <Play aria-hidden size={18} />
      {label}
    </Button>
  );
}
