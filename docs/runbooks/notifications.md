# Runbook: notifications and reminders

Background: [notifications architecture](../architecture/notifications.md). All commands below
are **read-only** unless marked; anything that writes to AWS needs the owner's approval first
(AGENTS.md).

## Turning reminders on (owner-approved change)

1. In the environment's `terraform.tfvars`, set `reminders_enabled = true` (and optionally
   `reminder_sweep_minutes`, default 15).
2. `terraform plan`. Expect to **add** only: `aws_scheduler_schedule.reminders`, its IAM role
   and policy, `aws_sqs_queue.scheduler_dlq`, two CloudWatch alarms and one log metric filter.
   Nothing else may change.
3. Review with the owner, then apply.
4. Verify: the next sweep logs `"task":"reminders"` with `buckets`, `due`, `sent`, `failed` in
   the Lambda log group within `reminder_sweep_minutes`.

Rollback: set `reminders_enabled = false` and apply. Queue items stay in the table (they expire
with their activity) and are picked up again when re-enabled; a 6-hour look-back means a short
outage only delays reminders.

## Alarm: scheduler DLQ has messages

Meaning: a sweep invocation failed three times (one attempt plus Scheduler's two retries).
Reminders are delayed, not lost.

1. Lambda log group, filter `"task":"reminders"` and `level":"error"`: find the error.
2. Common causes: DynamoDB throttling (on-demand cold partition), a deploy that broke the
   handler, the Lambda alias missing (the schedule targets the `live` alias).
3. After a fix, the next scheduled sweep catches up (6-hour look-back). Purging the DLQ is a
   write: ask the owner.

## Alarm: ReminderDeadLetter

Meaning: one reminder failed five times and was parked at `pk = REMIND#DEAD`.

1. Read the parked items (read-only):
   `aws dynamodb query --table-name <table> --key-condition-expression "pk = :p" --expression-attribute-values '{":p":{"S":"REMIND#DEAD"}}'`
   Each has `activityId`, `kind`, `attempts`, `lastError`, `failedAt`.
2. If the activity has already started, do nothing: the reminder is no longer useful.
   Delete the parked item only with owner approval.
3. If it is still upcoming and the cause is fixed, re-queue (write, owner approval) by putting
   the item back under its `REMIND#<hour>` bucket with `attempts = 0`.

## A member says they got a duplicate

Every repeatable notification has a dedupe key, so a true duplicate means two **different**
events (for example the time changed twice). Look up both notifications for the member
(`pk = USER#<uid>`, `sk begins_with NOTIF#`) and compare `kind` and `createdAt`. A reminder after
a time change is expected: the reminder follows the new time.

## A member says they got nothing

1. Their preferences: `GET /v1/me/notification-preferences` as them, or `notifyPrefs` on their
   user item. "Changes to your plans" cannot be off.
2. Reminders: is the schedule enabled in this environment? (It is off by default.)
3. Their account status: suspended accounts get nothing.
