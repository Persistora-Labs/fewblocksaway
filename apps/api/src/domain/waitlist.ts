import type { Deps } from '../context';
import { keys, listPk } from '../store/keys';
import { isConditionFailed } from '../store/table';
import { deliver } from './notifications';
import { countJoin } from './counters';
import type { ActivityItem, UserItem, WaitlistEntryItem } from './model';
import { loadBlockSet } from './views';

/** Everyone waiting for a spot, first come first served. Bounded by ACTIVITY_WAITLIST_MAX. */
export async function waitlistQueue(deps: Deps, activityId: string): Promise<WaitlistEntryItem[]> {
  const page = await deps.table.query({ pk: `ACT#${activityId}`, sk: { beginsWith: 'WAIT#' }, limit: 200 });
  return (page.items as WaitlistEntryItem[]).sort((a, b) => a.joinedAt.localeCompare(b.joinedAt) || a.uid.localeCompare(b.uid));
}

/** The participant item a member gets when they join or are promoted from the waitlist. */
export function participantPut(a: ActivityItem, uid: string, now: string) {
  return {
    ...keys.participant(a.id, uid),
    type: 'participant',
    activityId: a.id,
    uid,
    role: 'participant',
    joinedAt: now,
    gsi3pk: listPk(uid, 'JOINED'),
    gsi3sk: `${a.startsAt}#${a.id}`,
  };
}

/**
 * Fills free spots from the waitlist, in order, one atomic move per person: the waitlist entry
 * goes, the participant item appears and the counts change together, and only while the activity
 * is still scheduled, upcoming and not full. People who blocked the organizer (or were blocked)
 * since they joined the waitlist, and accounts that are no longer active (suspended, or deleted
 * while an older API was live), are skipped and dropped. Safe to call at any time and from
 * concurrent requests: a lost race just stops early. Returns the promoted member ids.
 */
export async function promoteFromWaitlist(deps: Deps, activityId: string): Promise<string[]> {
  const promoted: string[] = [];
  for (let round = 0; round < 50; round++) {
    const a = (await deps.table.get(keys.activity(activityId))) as ActivityItem | undefined;
    const now = deps.now().toISOString();
    if (!a || a.status !== 'scheduled' || a.startsAt <= now || a.participantCount >= a.maxParticipants) break;
    const [next] = await waitlistQueue(deps, a.id);
    if (!next) break;
    const [member, blocks] = await Promise.all([
      deps.table.get(keys.user(next.uid)) as Promise<UserItem | undefined>,
      loadBlockSet(deps, next.uid),
    ]);
    if (member?.status !== 'active' || blocks.has(a.organizerId)) {
      await leaveWaitlist(deps, a.id, next.uid);
      continue;
    }
    try {
      await deps.table.transact([
        { delete: keys.activityWaitlist(a.id, next.uid), condition: { exists: 'pk' } },
        { put: participantPut(a, next.uid, now), condition: { notExists: 'pk' } },
        {
          update: keys.activity(a.id),
          spec: { add: { participantCount: 1, waitlistCount: -1 } },
          condition: {
            and: [
              { attr: 'status', op: '=', value: 'scheduled' },
              { attr: 'participantCount', op: '<', attrRef: 'maxParticipants' },
              { attr: 'startsAt', op: '>', value: now },
            ],
          },
        },
      ]);
    } catch (e) {
      if (!isConditionFailed(e)) throw e;
      // Already a participant (joined directly), or someone else took the spot: tidy up and stop.
      if (await deps.table.get(keys.participant(a.id, next.uid))) {
        await leaveWaitlist(deps, a.id, next.uid);
        continue;
      }
      break;
    }
    promoted.push(next.uid);
    await countJoin(deps, a.id);
    await deliver(deps, next.uid, {
      kind: 'waitlist_promoted',
      actorId: null,
      text: `A spot opened up: you’re now going to “${a.title}”`,
      link: `/a/${a.id}`,
      dedupeKey: `promo:${a.id}`,
    });
  }
  return promoted;
}

/** Removes one waitlist entry and keeps the count right. Returns false if there was none. */
export async function leaveWaitlist(deps: Deps, activityId: string, uid: string): Promise<boolean> {
  try {
    await deps.table.transact([
      { delete: keys.activityWaitlist(activityId, uid), condition: { exists: 'pk' } },
      // Conditional so a purge racing this never re-creates a deleted activity as a bare counter item.
      { update: keys.activity(activityId), spec: { add: { waitlistCount: -1 } }, condition: { exists: 'pk' } },
    ]);
    return true;
  } catch (e) {
    if (!isConditionFailed(e)) throw e;
    // The activity is gone but the entry may remain: remove it on its own.
    const gone = await deps.table.delete(keys.activityWaitlist(activityId, uid)).catch(() => undefined);
    return Boolean(gone) && !(await deps.table.get(keys.activity(activityId)));
  }
}
