import { ACTIVITY_CATEGORIES, interestById, localDate, localWeekday } from '@fewblocksaway/shared';
import type { ActivityItem } from './model';

/**
 * Explainable ranking for "Recommended for you" (docs/architecture/analytics.md#home-discovery).
 *
 * A sum of small, named signals. Every signal that contributes becomes a plain-language reason
 * shown on the card, so members can see why something is suggested, and nothing is learned
 * from other people's behavior beyond public counts (going, spots left).
 *
 * Inputs are only the viewer's own data (interests, past categories, circles, area) and the
 * activity's public fields. No other member's location or identity is used.
 */

export interface RankContext {
  interests: Set<string>;
  /** Categories of activities the viewer joined in the past, with counts. */
  pastCategories: Map<string, number>;
  circleIds: Set<string>;
  circleNames: Map<string, string>;
  /** Distance in km from the viewer's area cell to the activity's cell (never shown raw). */
  km: (a: ActivityItem) => number;
  nowMs: number;
}

export interface Ranked {
  item: ActivityItem;
  score: number;
  reasons: string[];
}

const DAY = 86400_000;
const categoryLabel = new Map<string, string>(ACTIVITY_CATEGORIES.map((c) => [c.id, c.label]));

export function rankActivity(a: ActivityItem, ctx: RankContext): Ranked {
  let score = 0;
  const reasons: string[] = [];

  const matches = a.interests.filter((i) => ctx.interests.has(i));
  if (matches.length) {
    score += 3 * Math.min(2, matches.length);
    reasons.push(`Matches your interest: ${matches.map((i) => interestById.get(i)?.label ?? i).join(', ')}`);
  }
  const past = ctx.pastCategories.get(a.category) ?? 0;
  if (past > 0) {
    score += Math.min(2, past);
    reasons.push(`Like ${categoryLabel.get(a.category)?.toLowerCase() ?? 'activities'} you’ve joined before`);
  }
  if (a.circleId && ctx.circleIds.has(a.circleId)) {
    score += 3;
    reasons.push(`From your circle ${ctx.circleNames.get(a.circleId) ?? ''}`.trim());
  }
  const km = ctx.km(a);
  if (km <= 5) score += 2;
  else if (km <= 15) score += 1;

  const startsIn = Date.parse(a.startsAt) - ctx.nowMs;
  if (startsIn < 3 * DAY) {
    score += 1;
    reasons.push('Coming up soon');
  }
  const spots = a.maxParticipants - a.participantCount;
  if (spots <= 0) {
    score -= 4;
    reasons.push('Full: waitlist open');
  } else if (spots <= 2) {
    score += 1;
    reasons.push(`${spots} spot${spots === 1 ? '' : 's'} left`);
  }
  if (a.participantCount >= 3) {
    score += Math.min(2, Math.floor(a.participantCount / 4) + 1);
    reasons.push(`${a.participantCount} going`);
  }
  if (ctx.nowMs - Date.parse(a.createdAt) < 7 * DAY) {
    score += 1;
    reasons.push('New this week');
  }
  return { item: a, score, reasons: reasons.slice(0, 3) };
}

/** Today's date and the coming weekend's dates (Sat, Sun) in the viewer's zone. */
export function dayWindows(nowMs: number, timeZone: string): { today: string; weekend: Set<string> } {
  const today = localDate(nowMs, timeZone);
  const weekday = localWeekday(nowMs, timeZone);
  // Days until Saturday (0 when today is Saturday); on Sunday the weekend is today only.
  const toSat = weekday === 0 ? -1 : 6 - weekday;
  const weekend = new Set<string>();
  for (const d of [toSat, toSat + 1]) if (d >= 0) weekend.add(localDate(nowMs + d * DAY, timeZone));
  return { today, weekend };
}
