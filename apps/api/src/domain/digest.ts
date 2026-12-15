import type { Deps } from '../context';
import { keys } from '../store/keys';
import { isConditionFailed } from '../store/table';
import { geoQuery } from './geoquery';
import type { ActivityItem, UserItem } from './model';
import { deliver, wantsInApp } from './notifications';
import { loadBlockSet } from './views';

const DAY = 86400_000;
const DIGEST_RADIUS_KM = 16; // 10 miles
const DIGEST_HORIZON_DAYS = 14;

/**
 * "New near you", at most once a week per member, built lazily when they open notifications.
 *
 * Why lazy: a weekly job would have to visit every member (a scan, or a fan-out per new
 * activity across the people index, which is opt-in and must not be used for this). Here the
 * cost is one bounded geo query per active member per week, and inactive members cost nothing.
 *
 * Privacy: it counts public activities around the member's own area cell. Nothing about other
 * people is read, so it cannot be used to locate anyone.
 */
export async function maybeNearbyDigest(deps: Deps, u: UserItem): Promise<boolean> {
  if (!u.cell || !u.onboarded || u.status !== 'active' || !wantsInApp(u, 'nearby')) return false;
  const now = deps.now();
  // New members see Home first; the summary would only repeat it.
  if (now.getTime() - Date.parse(u.createdAt) < 3 * DAY) return false;
  const weekAgo = new Date(now.getTime() - 7 * DAY).toISOString();
  if (u.nearbyDigestAt && u.nearbyDigestAt > weekAgo) return false;
  try {
    // Claim this week's slot first, so two tabs opening at once produce one summary.
    await deps.table.update(
      keys.user(u.id),
      { set: { nearbyDigestAt: now.toISOString() } },
      { or: [{ notExists: 'nearbyDigestAt' }, { attr: 'nearbyDigestAt', op: '<=', value: weekAgo }] },
    );
  } catch (e) {
    if (isConditionFailed(e)) return false;
    throw e;
  }
  const since = u.nearbyDigestAt && u.nearbyDigestAt > weekAgo ? u.nearbyDigestAt : weekAgo;
  const horizon = new Date(now.getTime() + DIGEST_HORIZON_DAYS * DAY).toISOString();
  const nowIso = now.toISOString();
  const mine = new Set(u.interests);
  const blocks = await loadBlockSet(deps, u.id);
  const res = await geoQuery(deps, {
    type: 'ACT',
    originCell: u.cell,
    radiusKm: DIGEST_RADIUS_KM,
    forward: true,
    floor: nowIso,
    pageSize: 20,
    accept: (i) => {
      const a = i as ActivityItem;
      return (
        a.status === 'scheduled' &&
        a.visibility === 'public' &&
        a.organizerId !== u.id &&
        !blocks.has(a.organizerId) &&
        a.createdAt > since &&
        a.startsAt > nowIso &&
        a.startsAt < horizon &&
        a.interests.some((x) => mine.has(x))
      );
    },
  });
  const found = res.items as ActivityItem[];
  if (found.length === 0) return true;
  const first = found[0]!;
  const text =
    found.length === 1
      ? `New near you: “${first.title}” matches your interests`
      : `${found.length >= 20 ? '20+' : found.length} new activities near you match your interests, like “${first.title}”`;
  await deliver(deps, u.id, { kind: 'nearby', actorId: null, text, link: found.length === 1 ? `/a/${first.id}` : '/explore', dedupeKey: `nearby:${nowIso.slice(0, 10)}` });
  return true;
}
