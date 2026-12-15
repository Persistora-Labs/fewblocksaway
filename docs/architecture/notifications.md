# Notifications and reminders

**Status (2026-12-15):** in-app notifications, preferences and reminders are implemented and
tested locally. The reminder schedule exists in Terraform but is **off** (`reminders_enabled =
false`) and has not been applied anywhere. Email and push are **not** implemented: no SES
identity, no push keys, and no message has ever been sent.

## What members get

| Kind | Category | When | Dedupe key |
| --- | --- | --- | --- |
| `activity_cancelled` | plans (always on) | The organizer cancels, or the organizer's account is deleted | `cancel:<activityId>` |
| `activity_update` | plans | The organizer changes time, meeting point or capacity | none (each change is news) |
| `waitlist_promoted` | plans | A spot opens and the first person waiting is moved in | `promo:<activityId>` |
| `activity_reminder` | reminders | 24 h and 2 h before something you're going to | `rem:<day\|soon>:<activityId>` |
| `announcement` | announcements | An organizer or co-organizer posts to everyone going | `ann:<announcementId>` |
| `activity_join`, `activity_leave`, `waitlist_joined` | organizer | People join, leave or wait for something you host | none |
| `comment`, `reply` | comments | Comments on your posts and activities; replies to your comment | none |
| `circle_join` | circles | Join requests, approvals and invite-link joins | none |
| `follow`, `reaction` | social | New followers and reactions | none |
| `nearby` | nearby | At most weekly: new public activities within 10 mi that match your interests | `nearby:<date>` |
| `moderation` | safety (always on) | Content removed, account warnings | none |

"Plans" and "safety" cannot be turned off: a cancellation or a moved meeting point is
something a member needs to know. Everything else can be switched off per category in
Settings → Notifications (`PUT /v1/me/notification-preferences`). Suspended or deleted
recipients get nothing.

## Design

```
write path (join, cancel, edit, announce…)          EventBridge Scheduler (every 15 min, off by default)
        │                                                        │
        ▼                                                        ▼
 deliver() / deliverMany()  ◄──────────────  runReminderSweep()  (Lambda alias, same function)
        │  preference check (essential categories bypass)        │  reads REMIND#<hour> buckets
        │  TransactWrite: NDEDUP marker (notExists) + NOTIF      │  for the last 6 hours
        ▼                                                        │  retries: attempts counter,
 USER#uid / NOTIF#<id>  (TTL 90 days)                            │  after 5 → REMIND#DEAD + metric
        ▲                                                        │
        └──────────── GET /v1/notifications (poll every 60 s; weekly nearby digest built here)
```

**Why this shape (simplest reliable option).** We evaluated EventBridge Scheduler with one
schedule per reminder, SQS delay queues, DynamoDB Streams + Lambda, and a periodic sweep:

| Option | Verdict |
| --- | --- |
| One Scheduler schedule per reminder | Exact timing, but two schedules per activity to create, update and delete on every edit or cancel; schedule names leak into another service; harder to test locally. |
| SQS delay queues | Maximum delay is 15 minutes, so reminders 24 h ahead need re-queueing. |
| DynamoDB Streams | Good for fan-out on write, not for "at time T". |
| **Periodic sweep of hour buckets** (chosen) | One schedule. Queue items are written in the same transaction as the activity, so a reminder exists exactly when the activity does. Edits and cancels need no extra calls: the sweep re-reads the activity and skips cancelled or moved ones. Runs locally with `setInterval`. Cost is one small query per hour bucket per run. |

**Idempotency and dedupe.** Every notification that can be triggered twice (retries, two
tabs, the sweep running again) carries a dedupe key. `deliver()` writes the notification and a
`USER#uid / NDEDUP#<key>` marker in one transaction conditioned on the marker not existing, so
a repeat is a no-op, not a duplicate. Markers expire with the notification (90 days).

**Retries and dead letters.**

- Scheduler retries a failed invocation twice (maximum event age 10 minutes) and then sends
  the event to an SQS dead-letter queue with a CloudWatch alarm.
- Inside a sweep, each reminder item counts its own attempts. After 5 failures the item moves
  to `REMIND#DEAD` and the API logs `metric: ReminderDeadLetter`, which a metric filter turns
  into an alarm. See the [runbook](../runbooks/notifications.md).
- A sweep that fails entirely throws, so Scheduler's retry and DLQ apply.

**Time zones.** Reminder times are absolute instants (`startsAt` minus 24 h or 2 h), so they
need no zone handling. Recurring dates are computed in the activity's own IANA zone
(`packages/shared/src/time.ts`), which keeps "every Tuesday at 6 pm" at 6 pm across daylight
saving changes.

**Nearby digest.** Built lazily when a member opens notifications, at most once a week, never
in the first 3 days after sign-up. It reads public activities around the member's own area
cell, so it says nothing about any other person. A weekly batch job would need a scan of all
members, which this design avoids.

## Email and push (not implemented; plan)

Preferences already store `email` and `push` flags (both forced to `false` today). When the
owner approves:

1. **Email (SES).** Verify the domain identity, request production access, keep a
   suppression list, add `List-Unsubscribe` headers and a one-click unsubscribe route. Send only
   `plans` and `reminders` by default, from the same `deliver()` call, after the in-app write
   succeeds. Respect quiet hours (`notifyPrefs.quietHours`, already in the schema).
2. **Web push.** VAPID keys in SSM, a `PUSH#` subscription item per device, payloads with no
   personal data beyond the notification text.

Both need owner approval: SES production access and any message to a real address are
outward-facing. Cost at 10k MAU with 4 emails per member a month: 40k emails ≈ $4.

## Code

- `apps/api/src/domain/notifications.ts`: categories, preferences, `deliver`, `deliverMany`.
- `apps/api/src/domain/reminders.ts`: queue items, sweep, scheduled-task entry point.
- `apps/api/src/domain/digest.ts`: weekly nearby summary.
- `apps/api/src/lambda.ts`: routes `{ source: 'fewblocksaway.scheduler', task: 'reminders' }`.
- `infrastructure/terraform/modules/fewblocksaway/scheduler.tf`: schedule, role, DLQ, alarms.
- Tests: `apps/api/test/notifications.test.ts`, `apps/api/test/correctness.test.ts`.
