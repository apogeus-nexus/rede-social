'use client';

import { type ReactNode, useState } from 'react';

/**
 * The admin preview's local picture (12.9-08, UI-D-942): the object URL of the file the admin just picked, in the
 * same 16:9 `object-cover` box the member's `MediaImage` fills, and the same plain brand area when the browser
 * cannot draw it. Client-side only because the failure fallback is a state; the live card never imports a copy of
 * this (the card passes it only in `preview` mode).
 */
export function ExplorarBannerPreviewImage({
  src,
  fallback,
}: {
  src: string;
  fallback: ReactNode;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) return <>{fallback}</>;
  return (
    <span className="block aspect-video overflow-hidden bg-bg-tertiary">
      {/* biome-ignore lint/performance/noImgElement: a local object URL of the picked file; next/image cannot load it (the CoverField precedent) */}
      <img
        src={src}
        alt=""
        className="h-full w-full object-cover object-center"
        onError={() => setFailedSrc(src)}
      />
    </span>
  );
}
