import { DEFAULT_TIME_ZONE, REMINDER_OFFSETS, type ReminderKind } from '@fewblocksaway/shared';
import type { Deps } from '../context';
import type { TransactOp } from '../store/table';
import type { ActivityItem } from './model';
import { deliverMany } from './notifications';

/**
 * Activity reminders without a per-reminder schedule.
 *
 * Creating an activity also writes one small queue item per reminder, in the same transaction,
 * under the UTC hour it falls due:
 *
 *   pk REMIND#<YYYY-MM-DDTHH>   sk <dueAt>#<activityId>#<kind>
 *
 * A scheduled task (EventBridge Scheduler, every 15 minutes in AWS; a timer locally) reads the
 * current hour and the few before it, sends what is due and deletes each queue item afterwards.
 * Nothing is scanned, and one sweep costs a handful of queries whether or not anything is due.
 *
 * Reliability:
 *  - idempotent: each reminder carries a dedupe key (rem:<kind>:<activityId>), so a sweep that
 *    is retried, or overlaps another, never notifies anyone twice;
 *  - retries: a queue item whose processing throws stays in place and is retried by the next
 *    sweep; its attempt count is kept on the item;
 *  - dead letters: after MAX_ATTEMPTS the item moves to REMIND#DEAD (logged as an error, which
 *    a metric filter alarms on) instead of retrying forever;
 *  - cancelled, removed or already-started activities are skipped, so cancelling needs no
 *    queue clean-up; leftovers expire by TTL.
 */

const HOUR = 3600_000;
export const REMINDER_LOOKBACK_HOURS = 6;
export const REMINDER_MAX_ATTEMPTS = 5;
export const DEAD_REMINDERS_PK = 'REMIND#DEAD';

const bucket = (ms: number) => `REMIND#${new Date(ms).toISOString().slice(0, 13)}`;

/** Queue items for an activity's reminders that are still in the future. */
export function reminderQueueOps(a: Pick<ActivityItem, 'id' | 'startsAt'>, nowMs: number): TransactOp[] {
  const start = Date.parse(a.startsAt);
  return REMINDER_OFFSETS.flatMap(({ id: kind, hoursBefore }) => {
    const due = start - hoursBefore * HOUR;
    // A reminder that would arrive within 30 minutes of the activity being created is noise.
    if (due < nowMs + 30 * 60_000) return [];
    const dueAt = new Date(due).toISOString();
    return [
      {
        put: {
          pk: bucket(due),
          sk: `${dueAt}#${a.id}#${kind}`,
          type: 'reminder_due',
          activityId: a.id,
          kind,
          dueAt,
          attempts: 0,
          ttl: Math.floor(start / 1000) + 86400,
        },
      },
    ];
  });
}

export interface SweepResult {
  buckets: number;
  due: number;
  sent: number;
  skipped: number;
  failed: number;
  deadLettered: number;
}

const log = (level: 'info' | 'warn' | 'error', fields: Record<string, unknown>) => console[level](JSON.stringify({ level, ...fields }));

function reminderText(a: ActivityItem, kind: ReminderKind): string {
  const tz = a.timeZone ?? DEFAULT_TIME_ZONE;
  const time = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(a.startsAt));
  return kind === 'day' ? `Tomorrow at ${time}: “${a.title}” at ${a.venueName}` : `Starting soon, at ${time}: “${a.title}” at ${a.venueName}`;
}

/** Sends every reminder due at `now`. Safe to run concurrently and repeatedly. */
export async function runReminderSweep(deps: Deps, opts: { lookbackHours?: number } = {}): Promise<SweepResult> {
  const now = deps.now();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const result: SweepResult = { buckets: 0, due: 0, sent: 0, skipped: 0, failed: 0, deadLettered: 0 };
  const lookback = opts.lookbackHours ?? REMINDER_LOOKBACK_HOURS;
  for (let h = lookback; h >= 0; h--) {
    const pk = bucket(nowMs - h * HOUR);
    result.buckets++;
    let startAfter: Record<string, string> | undefined;
    do {
      const page = await deps.table.query({ pk, sk: { lte: `${nowIso}#￿` }, limit: 100, ...(startAfter ? { startAfter } : {}) });
      startAfter = page.lastKey;
      for (const entry of page.items) {
        if (String(entry.dueAt) > nowIso) continue;
        result.due++;
        try {
          const sent = await sendReminder(deps, String(entry.activityId), entry.kind as ReminderKind, nowIso);
          if (sent === null) result.skipped++;
          else result.sent += sent;
          await deps.table.delete({ pk: entry.pk, sk: entry.sk });
        } catch (e) {
          result.failed++;
          const attempts = Number(entry.attempts ?? 0) + 1;
          if (attempts >= REMINDER_MAX_ATTEMPTS) {
            await deps.table.transact([
              { put: { ...entry, pk: DEAD_REMINDERS_PK, sk: `${entry.sk}`, attempts, lastError: String(e).slice(0, 300), failedAt: nowIso } },
              { delete: { pk: entry.pk, sk: entry.sk } },
            ]);
            result.deadLettered++;
            log('error', { msg: 'reminder dead-lettered', metric: 'ReminderDeadLetter', activityId: entry.activityId, kind: entry.kind, error: String(e) });
          } else {
            await deps.table.update({ pk: entry.pk, sk: entry.sk }, { set: { attempts, lastError: String(e).slice(0, 300) } }, { exists: 'pk' }).catch(() => undefined);
            log('warn', { msg: 'reminder failed; will retry', activityId: entry.activityId, kind: entry.kind, attempts, error: String(e) });
          }
        }
      }
    } while (startAfter);
  }
  return result;
}

/** Null when the activity no longer needs a reminder; otherwise how many were written. */
async function sendReminder(deps: Deps, activityId: string, kind: ReminderKind, nowIso: string): Promise<number | null> {
  const a = (await deps.table.get({ pk: `ACT#${activityId}`, sk: 'META' })) as ActivityItem | undefined;
  if (!a || a.status !== 'scheduled' || a.startsAt <= nowIso) return null;
  const people: string[] = [];
  let startAfter: Record<string, string> | undefined;
  do {
    const page = await deps.table.query({ pk: `ACT#${a.id}`, sk: { beginsWith: 'MEMBER#' }, limit: 500, ...(startAfter ? { startAfter } : {}) });
    people.push(...page.items.map((p) => String(p.uid)));
    startAfter = page.lastKey;
  } while (startAfter);
  return deliverMany(deps, people, {
    kind: 'activity_reminder',
    actorId: null,
    text: reminderText(a, kind),
    link: `/a/${a.id}`,
    dedupeKey: `rem:${kind}:${a.id}`,
  });
}

/** Scheduled-task events sent by EventBridge Scheduler (infrastructure/terraform/.../scheduler.tf). */
export interface ScheduledTaskEvent {
  source: 'fewblocksaway.scheduler';
  task: 'reminders';
}

export function isScheduledTask(event: unknown): event is ScheduledTaskEvent {
  const e = event as { source?: unknown; task?: unknown } | null;
  return e?.source === 'fewblocksaway.scheduler' && e.task === 'reminders';
}

export async function runScheduledTask(deps: Deps, event: ScheduledTaskEvent): Promise<SweepResult> {
  const started = Date.now();
  const result = await runReminderSweep(deps);
  log('info', { msg: 'scheduled task', task: event.task, ms: Date.now() - started, ...result });
  // A failure here makes the Scheduler retry (and, after its retries, dead-letter) the invocation.
  if (result.failed > 0 && result.sent === 0 && result.due === result.failed) throw new Error(`reminder sweep failed for all ${result.failed} due items`);
  return result;
}
