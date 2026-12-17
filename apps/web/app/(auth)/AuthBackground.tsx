import type { LoginBackground } from '@rede-social/contracts/branding';
import { youtubeBackgroundSrc } from '@/lib/login-background';

/**
 * The decorative background of the public pages (quick 261217-ody), server-rendered: a tenant's photo,
 * video file or YouTube video, faded so the form stays readable in both themes, inert to pointer and
 * keyboard and out of flow, so the form sits in the same place whether the media loads, is slow or
 * fails. Video and YouTube play muted, looping, inline and without controls, and are not shown to
 * people who ask their device for less motion; a photo does not move, so it stays.
 */
export function AuthBackground({
  background,
  title,
}: {
  background: LoginBackground;
  title: string;
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden opacity-20"
    >
      <Media background={background} title={title} />
    </div>
  );
}

function Media({ background, title }: { background: LoginBackground; title: string }) {
  if (background.type === 'photo') {
    return (
      // biome-ignore lint/performance/noImgElement: the tenant's own file, served as uploaded from its project's Storage; decorative, behind the page.
      <img
        src={background.url}
        alt=""
        decoding="async"
        fetchPriority="low"
        className="h-full w-full object-cover"
      />
    );
  }
  if (background.type === 'video') {
    return (
      <video
        src={background.url}
        muted
        autoPlay
        loop
        playsInline
        disablePictureInPicture
        tabIndex={-1}
        className="h-full w-full object-cover motion-reduce:hidden"
      />
    );
  }
  const src = youtubeBackgroundSrc(background.videoId);
  if (!src) return null;
  return (
    // Oversized to a 16:9 "cover" box so no letterbox shows on any screen shape, then scaled past the
    // edges so the title bar and watermark the player draws there stay off-screen. The player refuses
    // to start without a referrer.
    <iframe
      src={src}
      title={title}
      tabIndex={-1}
      allow="autoplay; encrypted-media"
      referrerPolicy="strict-origin-when-cross-origin"
      className="absolute top-1/2 left-1/2 h-[56.25vw] min-h-full w-screen min-w-[177.78vh] -translate-x-1/2 -translate-y-1/2 scale-125 border-0 motion-reduce:hidden"
    />
  );
}
