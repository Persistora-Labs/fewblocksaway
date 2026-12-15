import {
  DEFAULT_NOTIFICATION_PREFS,
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
  type NotificationKind,
  type NotificationPrefs,
} from '@fewblocksaway/shared';
import type { Deps } from '../context';
import { newId } from '../lib/ids';
import { keys } from '../store/keys';
import { isConditionFailed } from '../store/table';
import type { UserItem } from './model';

/**
 * In-app notifications (docs/architecture/notifications.md).
 *
 * Each notification is one item under the recipient (USER#<uid> / NOTIF#<time-ordered id>),
 * kept 90 days. Delivery is synchronous with the action that caused it, except reminders,
 * which a scheduled sweep sends (domain/reminders.ts).
 *
 * Duplicate prevention: a notification with a `dedupeKey` is written in one transaction with a
 * marker item (USER#<uid> / NDEDUP#<key>) that must not exist yet. A retried request, a second
 * sweep over the same reminder, or two racing cancels therefore notify once.
 *
 * Preferences: the recipient's per-category choice is honored at write time. Essential
 * categories ("plans": cancellations, changed details, waitlist promotions) and safety notices are
 * always delivered in-app.
 */

const KIND_CATEGORY: Record<NotificationKind, NotificationCategory> = {
  follow: 'social',
  reaction: 'social',
  activity_join: 'organizer',
  activity_leave: 'organizer',
  waitlist_joined: 'organizer',
  activity_update: 'plans',
  activity_cancelled: 'plans',
  waitlist_promoted: 'plans',
  activity_reminder: 'reminders',
  announcement: 'announcements',
  comment: 'comments',
  reply: 'comments',
  circle_join: 'circles',
  nearby: 'nearby',
  moderation: 'safety',
};

export const categoryOf = (kind: NotificationKind): NotificationCategory => KIND_CATEGORY[kind] ?? 'plans';

const ESSENTIAL = new Set<NotificationCategory>(['safety', ...NOTIFICATION_CATEGORIES.filter((c) => c.essential).map((c) => c.id)]);

/** The member's choices with defaults filled in. */
export function effectivePrefs(stored: NotificationPrefs | undefined): Required<Pick<NotificationPrefs, 'categories'>> & NotificationPrefs {
  return {
    ...stored,
    categories: { ...DEFAULT_NOTIFICATION_PREFS.categories, ...(stored?.categories ?? {}) },
  };
}

/** Whether an in-app notification of this category reaches this member. */
export function wantsInApp(user: Pick<UserItem, 'status'> & { notifyPrefs?: NotificationPrefs } | undefined, category: NotificationCategory): boolean {
  if (!user || user.status !== 'active') return false;
  if (ESSENTIAL.has(category)) return true;
  const prefs = effectivePrefs(user.notifyPrefs);
  return prefs.categories[category as keyof typeof prefs.categories]?.inApp !== false;
}

export interface NotificationInput {
  kind: NotificationKind;
  actorId: string | null;
  text: string;
  link: string;
  /** Same key for the same recipient = delivered once (kept for the notification's lifetime). */
  dedupeKey?: string;
}

const TTL_DAYS = 90;
const DEDUPE_KEY = /^[A-Za-z0-9:_#.-]{1,160}$/;

/** Returns true when a notification was written. Never throws for a duplicate. */
export async function deliver(deps: Deps, to: string, n: NotificationInput, recipient?: UserItem): Promise<boolean> {
  if (n.actorId && n.actorId === to) return false;
  const category = categoryOf(n.kind);
  const user = recipient ?? ((await deps.table.get(keys.user(to))) as UserItem | undefined);
  if (!wantsInApp(user, category)) return false;
  const now = deps.now();
  const ttl = Math.floor(now.getTime() / 1000) + TTL_DAYS * 86400;
  const item = {
    ...keys.notification(to, newId(now.getTime())),
    type: 'notification',
    kind: n.kind,
    category,
    actorId: n.actorId,
    text: n.text,
    link: n.link,
    createdAt: now.toISOString(),
    ttl,
  };
  if (!n.dedupeKey) {
    await deps.table.put(item);
    return true;
  }
  if (!DEDUPE_KEY.test(n.dedupeKey)) throw new Error('invalid notification dedupe key');
  try {
    await deps.table.transact([
      { put: { pk: `USER#${to}`, sk: `NDEDUP#${n.dedupeKey}`, type: 'notification_dedupe', createdAt: item.createdAt, ttl }, condition: { notExists: 'pk' } },
      { put: item },
    ]);
    return true;
  } catch (e) {
    if (isConditionFailed(e)) return false;
    throw e;
  }
}

/** Same notification to many members, loading their preferences in one batch. Returns the count written. */
export async function deliverMany(deps: Deps, to: string[], n: NotificationInput | ((uid: string) => NotificationInput)): Promise<number> {
  const unique = [...new Set(to)];
  let sent = 0;
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    const users = new Map(((await deps.table.batchGet(chunk.map((uid) => keys.user(uid)))) as UserItem[]).map((u) => [u.id, u]));
    for (const uid of chunk) {
      const input = typeof n === 'function' ? n(uid) : n;
      if (await deliver(deps, uid, input, users.get(uid))) sent++;
    }
  }
  return sent;
}
