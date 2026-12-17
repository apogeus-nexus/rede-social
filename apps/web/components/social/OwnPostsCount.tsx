import { FollowCounts } from '@rede-social/module-social/ui';
import { Skeleton } from '@rede-social/ui';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { getAuthorCount } from '@/lib/feed';
import { formatFollowCount } from '@/lib/format-follow-count';

export interface OwnPostsCountProps {
  /** The caller's own membership: the count is their own, never anyone else's. */
  membershipId: string;
}

/**
 * The skeleton of the admin's totals card (UI-D-1005): the card's chrome and height with placeholders, busy, and
 * never a "0".
 */
export function OwnPostsCountSkeleton() {
  return (
    <div
      aria-busy
      className="grid grid-cols-3 rounded-2xl border border-border bg-bg-secondary py-4"
    >
      {['posts', 'likes', 'comments'].map((cell) => (
        <div key={cell} className="flex flex-col items-center gap-1">
          <span className="flex h-6 items-center">
            <Skeleton variant="text" width="2rem" className="h-4" />
          </span>
          <span className="flex h-4 items-center">
            <Skeleton variant="text" width="4rem" className="h-3" />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Exported for the unit test only: the awaited half, rendered without the Suspense. */
export async function OwnPostsCountData({ membershipId }: OwnPostsCountProps) {
  const [result, t] = await Promise.all([getAuthorCount(membershipId), getTranslations('social')]);

  // Only an answered count draws. A locked, absent or failed read draws NOTHING: the shipped counts error
  // sentence speaks of followers, which the admin has none of (D-467), and the grid below carries its own
  // retry line. A locked answer cannot happen on one's own profile, and would never print a number anyway.
  if (result.status !== 'ok') return null;

  const { count, likes, comments } = result;
  return (
    <FollowCounts
      card
      posts={{ value: formatFollowCount(count), label: t('counts.posts', { count }) }}
      {...(likes === undefined
        ? {}
        : {
            likes: {
              value: formatFollowCount(likes),
              label: t('counts.likes', { count: likes }),
            },
          })}
      {...(comments === undefined
        ? {}
        : {
            comments: {
              value: formatFollowCount(comments),
              label: t('counts.comments', { count: comments }),
            },
          })}
    />
  );
}

/**
 * The admin's own `/perfil` has no follower counts (D-467), so the totals card holds publications, likes and comments
 * alone (12.6, D-910; 12.11, UI-D-1005), directly under the hero and above the grid. A small server component with its
 * own `Suspense`, so its loading state is the card's skeleton and the grid below is an independent read. The HOST
 * decides who gets it: this makes no role check, and it is mounted for the admin only, so no other role triggers a
 * request.
 */
export function OwnPostsCount({ membershipId }: OwnPostsCountProps) {
  return (
    <Suspense fallback={<OwnPostsCountSkeleton />}>
      <OwnPostsCountData membershipId={membershipId} />
    </Suspense>
  );
}
