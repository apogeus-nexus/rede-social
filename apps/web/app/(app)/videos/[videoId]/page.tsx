import { PageHeader } from '@rede-social/ui';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { z } from 'zod';
import { ReadMoreText } from '@/app/(app)/cursos/ReadMoreText';
import { YouTubePlayer } from '@/components/videos/YouTubePlayer';
import { loadVideo } from '@/lib/videos';

/**
 * `/videos/{id}` (Phase 12.12 plan 10, VID-32; D-998, UI-D-1018..UI-D-1021) - one video of the Vídeos section.
 *
 * The id is validated as a uuid BEFORE any request (a guess, `gerenciar` or a stray path never reaches the API);
 * the API's bare 404 (a video that is not a live Section row, whatever the reason) is the shell's `notFound()`, so a
 * video that exists only as a lesson, a replay or an event block is never reachable by a guessed id (D-994). Any
 * other failure is thrown to the segment's `error.tsx`.
 *
 * The header carries only the back link (the page's single `h1` is the video's title). Then, in one column: the
 * player in embed mode, the title (it wraps in full) and the description. No like, comment, share, count,
 * "next video" or link out to YouTube.
 */
export default async function VideoPage({ params }: { params: Promise<{ videoId: string }> }) {
  const { videoId } = await params;
  if (!z.uuid().safeParse(videoId).success) notFound();

  const [load, t] = await Promise.all([loadVideo(videoId), getTranslations('videos.member')]);
  if (load.status === 'not_found') notFound();
  const { video } = load;
  const description = video.description?.trim() ? video.description : null;

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col">
      <PageHeader backHref="/videos" backLabel={t('back')} className="md:static md:px-0" />
      <div className="flex flex-col gap-2 px-4 pb-8">
        <YouTubePlayer
          videoId={video.videoId}
          title={video.title}
          mode="embed"
          coverSize="maxresdefault"
          unavailable={video.unavailable === true}
        />
        <h1 className="text-xl font-bold leading-snug text-text [overflow-wrap:anywhere]">
          {video.title}
        </h1>
        {description ? (
          <ReadMoreText
            id="video-description"
            text={description}
            clampLines={4}
            moreLabel={t('page.more')}
            lessLabel={t('page.less')}
          />
        ) : null}
      </div>
    </div>
  );
}
