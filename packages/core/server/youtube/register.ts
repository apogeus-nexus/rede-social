/**
 * RED STUB (12.12-03 task 3): deliberately inert, replaced in full by the GREEN commit. It exists only so the failing
 * tests can import the module and fail on their assertions instead of on a missing file.
 */
import type { YoutubeVideoKind } from '@rede-social/contracts/youtube';
import type { Tx } from '../../db/tenant-tx';

export type RegisterInput = {
  videoId: string;
  kind: YoutubeVideoKind;
  title: string;
  description?: string;
  inSection?: boolean;
};

export async function registerYouTubeVideo(
  _tx: Tx,
  _ctx: { userId: string; tenantId: string },
  _input: RegisterInput,
): Promise<string> {
  return '';
}

export async function findLiveVideoByVideoId(
  _tx: Tx,
  _tenantId: string,
  _videoId: string,
): Promise<{ id: string; kind: YoutubeVideoKind; postId?: string } | null> {
  return null;
}
