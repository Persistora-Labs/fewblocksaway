import type { Deps } from '../context';
import { keys } from '../store/keys';
import { isConditionFailed } from '../store/table';
import type { UserItem } from './model';

/**
 * Aggregate counters for the admin overview (docs/architecture/analytics.md).
 *
 * Plain numbers on a handful of items, bumped with atomic ADDs as things happen, so reading the
 * overview never scans or walks per-member data:
 *
 *   STATS#<YYYY-MM-DD> / DAY      active, returning, signups, onboarded, activities, joins,
 *                                 reachedTwo, referredSignups, inviteSignups, apiErrors
 *   STATS#<YYYY-MM>    / MONTH    active, signups
 *   STATS#<YYYY-MM>    / CITY#<a> activities (the public area label, e.g. "Cary, NC")
 *   STATS#TOTAL        / ALL      members, suspended
 *
 * Privacy: counts only. No member id, name, email or location below area level is written here,
 * and the items carry no TTL-free personal data. Admin and team accounts are excluded from
 * "active", like the beta metrics.
 *
 * Accuracy: counting starts when this code is deployed; older events are not backfilled. A failed
 * counter write is logged and dropped rather than failing the member's request.
 */

export type DayCounter =
  | 'active'
  | 'returning'
  | 'signups'
  | 'onboarded'
  | 'activities'
  | 'joins'
  | 'reachedTwo'
  | 'referredSignups'
  | 'inviteSignups'
  | 'apiErrors';

const day = (d: Date) => d.toISOString().slice(0, 10);
const month = (d: Date) => d.toISOString().slice(0, 7);
const KEEP_DAYS = 800;

async function safely(what: string, f: () => Promise<unknown>): Promise<void> {
  try {
    await f();
  } catch (e) {
    console.warn(JSON.stringify({ level: 'warn', msg: 'counter write failed', what, error: String(e) }));
  }
}

export async function count(deps: Deps, counters: Partial<Record<DayCounter | `cat_${string}`, number>>, opts: { monthSignups?: number } = {}): Promise<void> {
  const now = deps.now();
  const ttl = Math.floor(now.getTime() / 1000) + KEEP_DAYS * 86400;
  await safely('day', () => deps.table.update(keys.statsDay(day(now)), { add: counters as Record<string, number>, set: { ttl } }));
  if (opts.monthSignups) await safely('month', () => deps.table.update(keys.statsMonth(month(now)), { add: { signups: opts.monthSignups! }, set: { ttl } }));
}

export async function countTotal(deps: Deps, add: { members?: number; suspended?: number }): Promise<void> {
  await safely('total', () => deps.table.update(keys.statsTotal(), { add: add as Record<string, number> }));
}

export async function countCityActivity(deps: Deps, areaLabel: string, n = 1): Promise<void> {
  const now = deps.now();
  const label = areaLabel.replace(/^Near /, '').slice(0, 60);
  await safely('city', () =>
    deps.table.update(keys.statsCity(month(now), label), { add: { activities: n }, set: { label, ttl: Math.floor(now.getTime() / 1000) + KEEP_DAYS * 86400 } }),
  );
}

/**
 * Marks a member active today. The conditional write on their own item makes it once per member
 * per day (and per month), so the counters are distinct-member counts, not request counts.
 */
export async function markActive(deps: Deps, u: UserItem): Promise<void> {
  if (u.role === 'admin' || u.status !== 'active' || !u.onboarded) return;
  const now = deps.now();
  const today = day(now);
  if (u.lastActiveDay === today) return;
  const thisMonth = month(now);
  try {
    await deps.table.update(
      keys.user(u.id),
      { set: { lastActiveDay: today, lastActiveMonth: thisMonth } },
      { and: [{ attr: 'status', op: '=', value: 'active' }, { or: [{ notExists: 'lastActiveDay' }, { attr: 'lastActiveDay', op: '<>', value: today }] }] },
    );
  } catch (e) {
    if (isConditionFailed(e)) return; // another request today got there first
    console.warn(JSON.stringify({ level: 'warn', msg: 'active marker failed', error: String(e) }));
    return;
  }
  // "Returning": joined more than a week ago and came back on a later day.
  const returning = now.getTime() - Date.parse(u.createdAt) > 7 * 86400_000 && Boolean(u.lastActiveDay);
  await count(deps, { active: 1, ...(returning ? { returning: 1 } : {}) });
  if (u.lastActiveMonth !== thisMonth) {
    const ttl = Math.floor(now.getTime() / 1000) + KEEP_DAYS * 86400;
    await safely('month-active', () => deps.table.update(keys.statsMonth(thisMonth), { add: { active: 1 }, set: { ttl } }));
  }
}

/** A join (direct or from the waitlist), and the first time an activity reaches two people. */
export async function countJoin(deps: Deps, activityId: string): Promise<void> {
  await count(deps, { joins: 1 });
  try {
    await deps.table.update(
      keys.activity(activityId),
      { set: { reachedTwoAt: deps.now().toISOString() } },
      { and: [{ exists: 'pk' }, { notExists: 'reachedTwoAt' }, { attr: 'participantCount', op: '>=', value: 2 }] },
    );
  } catch (e) {
    if (!isConditionFailed(e)) console.warn(JSON.stringify({ level: 'warn', msg: 'reachedTwo marker failed', error: String(e) }));
    return;
  }
  await count(deps, { reachedTwo: 1 });
}
