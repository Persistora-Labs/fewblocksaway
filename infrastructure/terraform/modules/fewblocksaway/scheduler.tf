# Activity reminders (apps/api/src/domain/reminders.ts, docs/architecture/notifications.md).
#
# EventBridge Scheduler invokes the API function's "live" alias every 15 minutes with
# {"source":"fewblocksaway.scheduler","task":"reminders"}. The sweep reads a few queue partitions
# in DynamoDB and sends what is due; it is idempotent, so a retried or overlapping invocation
# never notifies anyone twice.
#
# Failure handling, in layers:
#   1. a reminder that fails is left in its queue partition and retried by the next sweep
#      (up to five attempts), then parked under REMIND#DEAD and logged (metric filter + alarm);
#   2. an invocation that fails as a whole is retried by Scheduler (maximum_retry_attempts),
#      then sent to the SQS dead-letter queue below, which is alarmed.
#
# Cost (us-east-1, verify on the pricing page before applying): 2,880 invocations a month,
# inside Scheduler's free tier (14 million a month); Lambda at 128-256 ms per idle sweep is
# well inside the Lambda free tier; the DLQ costs nothing while empty.
#
# Off by default: set reminders_enabled = true in the environment's tfvars, plan, review and
# apply with the owner's approval (AGENTS.md hard rule 1).

data "aws_caller_identity" "current" {}

resource "aws_sqs_queue" "scheduler_dlq" {
  count = var.reminders_enabled ? 1 : 0

  name                      = "${local.name}-scheduler-dlq"
  message_retention_seconds = 1209600 # 14 days
  sqs_managed_sse_enabled   = true
}

data "aws_iam_policy_document" "scheduler_assume" {
  count = var.reminders_enabled ? 1 : 0

  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["scheduler.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_iam_role" "scheduler" {
  count = var.reminders_enabled ? 1 : 0

  name               = "${local.name}-scheduler"
  assume_role_policy = data.aws_iam_policy_document.scheduler_assume[0].json
}

# Least privilege: invoke the live alias only, and write to its own DLQ only.
data "aws_iam_policy_document" "scheduler" {
  count = var.reminders_enabled ? 1 : 0

  statement {
    actions   = ["lambda:InvokeFunction"]
    resources = [aws_lambda_alias.live.arn]
  }
  statement {
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.scheduler_dlq[0].arn]
  }
}

resource "aws_iam_role_policy" "scheduler" {
  count = var.reminders_enabled ? 1 : 0

  name   = "invoke-api-alias"
  role   = aws_iam_role.scheduler[0].id
  policy = data.aws_iam_policy_document.scheduler[0].json
}

resource "aws_scheduler_schedule" "reminders" {
  count = var.reminders_enabled ? 1 : 0

  name                         = "${local.name}-reminders"
  description                  = "Sends due activity reminders (apps/api/src/domain/reminders.ts)."
  schedule_expression          = "rate(${var.reminder_sweep_minutes} minutes)"
  schedule_expression_timezone = "UTC"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = aws_lambda_alias.live.arn
    role_arn = aws_iam_role.scheduler[0].arn
    input    = jsonencode({ source = "fewblocksaway.scheduler", task = "reminders" })

    retry_policy {
      maximum_retry_attempts       = 2
      maximum_event_age_in_seconds = 600
    }

    dead_letter_config {
      arn = aws_sqs_queue.scheduler_dlq[0].arn
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "scheduler_dlq" {
  count = var.reminders_enabled && var.alarms_enabled ? 1 : 0

  alarm_name          = "${local.name}-scheduler-dlq"
  alarm_description   = "A reminder sweep failed after Scheduler's retries. Reminders are delayed, not lost: the queue items stay until a sweep succeeds. See docs/runbooks/notifications.md."
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  dimensions          = { QueueName = aws_sqs_queue.scheduler_dlq[0].name }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.alarm_actions
  ok_actions          = local.alarm_actions
}

# Single reminders that failed five times are logged with "metric":"ReminderDeadLetter".
resource "aws_cloudwatch_log_metric_filter" "reminder_dead_letter" {
  count = var.reminders_enabled ? 1 : 0

  name           = "${local.name}-reminder-dead-letter"
  log_group_name = aws_cloudwatch_log_group.lambda.name
  pattern        = "{ $.metric = \"ReminderDeadLetter\" }"

  metric_transformation {
    name          = "ReminderDeadLetter"
    namespace     = "FewBlocksAway/${var.environment}"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "reminder_dead_letter" {
  count = var.reminders_enabled && var.alarms_enabled ? 1 : 0

  alarm_name          = "${local.name}-reminder-dead-letter"
  alarm_description   = "A reminder failed five times and was parked under REMIND#DEAD. See docs/runbooks/notifications.md."
  namespace           = "FewBlocksAway/${var.environment}"
  metric_name         = "ReminderDeadLetter"
  statistic           = "Sum"
  period              = 3600
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.alarm_actions
  ok_actions          = local.alarm_actions
}
