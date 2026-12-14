import { RADIUS_CHOICES_KM, RADIUS_CHOICES_MI } from '@fewblocksaway/shared';

/**
 * Home has two separate controls. The feed tab picks *which* posts (scope); the distance filter
 * limits *how far* to look. Only some tabs use the distance (GET /feed, docs/api/api-spec.md):
 *
 * - Nearby: always. With no distance limit it is the same list as Global.
 * - Trending: when the member has an area; without one it ranks posts from everywhere.
 * - Global, For you, Following: never. They are not about place.
 *
 * The distance filter also sets the activity rail above the feed, so it stays on screen for every
 * tab. Copy and actions must not offer a distance change where it would do nothing.
 */
export type Radius = number | 'global';
export type FeedTab = 'nearby' | 'following' | 'interest' | 'trending' | 'global';
export type Unit = 'mi' | 'km';

export const distanceApplies = (tab: FeedTab, hasLocation: boolean) => tab === 'nearby' || (tab === 'trending' && hasLocation);

/** "10 mi", or "Any distance" for no limit. */
export const radiusLabel = (radius: Radius, unit: Unit) => (radius === 'global' ? 'Any distance' : `${radius} ${unit}`);

/** The next distance choice up; past the largest, no limit. */
export function widerRadius(radius: number, unit: Unit): Radius {
  const choices: readonly number[] = unit === 'mi' ? RADIUS_CHOICES_MI : RADIUS_CHOICES_KM;
  return choices.find((r) => r > radius) ?? 'global';
}

export interface FeedEmpty {
  title: string;
  body: string;
  /** A wider distance to offer, only where the distance changes this tab. */
  widen?: Radius;
  /** Offer to edit interests (For you). */
  editInterests?: boolean;
  /** Offer Explore (Following). */
  explore?: boolean;
}

/** What an empty feed tab says and offers, given the active tab and distance. */
export function emptyFeed(tab: FeedTab, radius: Radius, unit: Unit, hasLocation: boolean): FeedEmpty {
  if (tab === 'following') {
    return { title: 'Follow people to fill this feed', body: 'Find neighbors in Explore, or follow organizers of activities you join.', explore: true };
  }
  if (tab === 'interest') {
    return {
      title: 'No posts in your interests yet',
      body: 'For you shows recent posts about your interests from anywhere, so distance doesn’t change it. Add more interests, or be the first to post.',
      editInterests: true,
    };
  }
  if (tab === 'global') {
    return { title: 'No posts yet', body: 'Global shows recent public posts from everywhere, so distance doesn’t change it. Be the first to post.' };
  }
  const what = tab === 'trending' ? 'Nothing trending' : 'No posts';
  if (distanceApplies(tab, hasLocation) && radius !== 'global') {
    return { title: `${what} within ${radiusLabel(radius, unit)} yet`, body: 'Try a wider distance, or be the first to post.', widen: widerRadius(radius, unit) };
  }
  return { title: `${what} yet`, body: 'Be the first to post.' };
}
