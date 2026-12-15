# Cost estimate

**Target:** ≤ $50/month for production plus staging until product–market fit.
**Region:** us-east-1. Staging is deployed; production is not. Every figure for growth is an estimate from a model, not a bill.

## Actual spend (read-only Cost Explorer check, 2026-12-14)

| Period | Total | Breakdown |
| --- | --- | --- |
| November 2026 | $0 | — |
| December 1–14, 2026 | $16 | Amazon Registrar (the `persistoralab.com` renewal). Lambda, API Gateway, DynamoDB, S3, CloudFront, Cognito and CloudWatch round to $0: staging traffic is inside the free tiers. |

Staging on 2026-12-14: DynamoDB on demand with 17 items (about 4.5 KB); Lambda 512 MB arm64;
API and Lambda log groups with 14-day retention and 0 bytes stored.

## Unit prices used

| Service | Price used | Source |
| --- | --- | --- |
| DynamoDB on-demand | $0.125 per million read request units; $0.625 per million write request units; storage $0.25/GB-month; PITR $0.20/GB-month | Rates checked on [aws.amazon.com/dynamodb/pricing](https://aws.amazon.com/dynamodb/pricing/) (after the Nov 2024 cut); storage/PITR from memory |
| Cognito user pools | 10,000 MAU free per account/organization for direct and social sign-in (Lite and Essentials). Beyond that, Essentials is $0.015/MAU; Lite is $0.0055/MAU up to 100k MAU, then $0.0046 | Checked on [aws.amazon.com/cognito/pricing](https://aws.amazon.com/cognito/pricing/) |
| API Gateway HTTP API | $1.00 per million requests | From memory — verify |
| Lambda arm64 | $0.20 per million requests + $0.0000133334 per GB-second; always-free 1M requests and 400k GB-s/month | From memory — verify |
| CloudFront | always-free 1 TB egress and 10M requests/month; then about $0.085/GB in North America | From memory — verify |
| API Gateway → internet egress | about $0.09/GB | From memory — verify |
| CloudWatch | Logs $0.50/GB ingested; 10 alarms free, then $0.10/alarm-month | From memory — verify |
| Route 53 | $0.50/hosted zone-month + $0.40 per million queries | From memory — verify |
| SSM Parameter Store (standard), Budgets (first two), Cost Anomaly Detection | Free | From memory — verify |

Check every "verify" row in the [AWS Pricing Calculator](https://calculator.aws/) before committing money.

## Traffic model (assumptions)

- An average **monthly** active user makes **300 API requests a month** (about 10 sessions of 30 calls).
- An average request costs:
  - Lambda: 512 MB for ~80 ms. The local load test measured ~0.6 ms of CPU per request; the rest of the 80 ms budget is DynamoDB round-trips and cold starts.
  - DynamoDB: ~10 read units and ~1 write unit (rate-limit counters, notifications and content writes, averaged over mostly-read traffic).
  - Logs: ~1 KB.
- From these assumptions, the cost **per million API requests** is about $4. Itemized:

  | Item | Per million requests |
  | --- | --- |
  | API Gateway | $1.00 |
  | Lambda requests | $0.20 |
  | Lambda compute | $0.53 |
  | DynamoDB reads | $1.25 |
  | DynamoDB writes | $0.63 |
  | Logs | $0.50 |
  | **Total** | **≈ $4.10** |

- Images: up to 4 per post, ≤ 1,600 px and ≤ 1.5 MB, usually 150–300 kB after client re-encoding. Assume ~20 MB of CDN egress per MAU/month.

## Monthly estimate by scale (production)

These assume the Cognito Lite tier.

| MAU | API requests | Request-driven | Cognito | CDN + API egress | Storage, logs, fixed | **Total / month** |
| --- | --- | --- | --- | --- | --- | --- |
| 100 | 30 k | ~$0 (free tiers) | $0 | $0 | ~$1.50 | **≈ $2** |
| 1,000 | 0.3 M | ~$1 | $0 | $0 | ~$1.50 | **≈ $3** |
| 10,000 | 3 M | ~$12 | $0 | ~$0 (inside 1 TB free) | ~$2 | **≈ $15** |
| 15,000 | 4.5 M | ~$18 | ~$28 | ~$0 | ~$2 | **≈ $48** ← budget ceiling |
| 100,000 | 30 M | ~$123 | ~$495 | ~$100 | ~$15 | **≈ $730** |
| 1,000,000 | 300 M | ~$1,230 | ~$4,635 | ~$1,900 | ~$100 | **≈ $7,900** |
| 10,000,000 | 3 B | ~$12,000 | not modelled — replace (below) | ~$15,000 (tiered CDN pricing) | ~$1,000 | **order of $30–60k** |

Staging adds about $1–2/month at idle: a second table, function, distribution and pool, all pay-per-use. It shares the Cognito free tier with production.

### What this tells us

1. **The $50 budget holds to roughly 12–15k MAU.** Below 10k MAU the bill is dominated by fixed items (alarms, the hosted zone) and is under $20.
2. **Cognito is the biggest line item from 10k MAU to 1M MAU.** Plan the decision at ~8k MAU:
   - **Option A: stay on Lite.** This is the default in Terraform.
   - **Option B: replace Cognito** with first-party OIDC (Google and Apple directly) plus email one-time codes via SES. This removes per-MAU cost but makes us responsible for auth security. Use Essentials only if its extra features are needed.
3. **Egress is the next lever.** Before ~100k MAU, add thumbnails (a 400 px variant for feeds) and long-lived cache headers on media.
4. **DynamoDB is not the bottleneck on cost** at any modeled scale, provided the read amplification of the nearby feed stays ~10 RRU per request. See the [data model](../architecture/data-model.md) and the [scaling plan](../architecture/scaling-plan.md).

## Capacity by scale

The cost table above assumes 300 requests per MAU per month. To size **concurrency and
throttles**, also assume:

- **peak hour = 10 × the monthly average rate** (evenings and weekends, one time zone);
- **average Lambda duration 150 ms** when warm. Measured on staging on 2026-12-14: p50 124 ms,
  p95 221 ms for signed-out reads at 8 req/s.

Lambda concurrency needed ≈ peak req/s × 0.15 s.

| MAU | Average req/s | Peak req/s | Lambda concurrency at peak | Fits today's limits? |
| --- | --- | --- | --- | --- |
| 100 | 0.01 | 0.1 | < 1 | Yes |
| 1,000 | 0.1 | 1.2 | < 1 | Yes |
| 10,000 | 1.2 | 12 | 2 | Over staging's 10 req/s throttle; inside production's 50 req/s default |
| 100,000 | 12 | 116 | 17 | **No**: over the account's Lambda quota of 10 and production's 50 req/s throttle |
| 1,000,000 | 116 | 1,160 | 175 | Needs the quota raised (for example to 1,000) and throttles raised |
| 10,000,000 | 1,160 | 11,600 | 1,750 | Needs a quota above 1,000, sharded hot keys and the Stage 4 changes in the [scaling plan](../architecture/scaling-plan.md) |

**Bursts matter more than averages in the beta.** One shared link opened by 200 people in a
WhatsApp group within a minute is about 200 × 6 calls ÷ 60 s = **20 req/s**: twice staging's
throttle and about 3 concurrent executions. Production's default (50 req/s, burst 100) absorbs
that; the account quota of 10 leaves little room for two such bursts at once plus staging.

These are models, not measurements. The only measured staging throughput is 8 req/s
(all `200`) and 100 req/s (90 % `429`, because of the throttle and the quota); see the
[readiness checklist](../launch/readiness-checklist.md#2b-failed-not-fixed-owner-decisions).

## Cost impact of the private-beta meetups change (2026-12-14)

| Change | Extra cost |
| --- | --- |
| Saved state on activity lists | One `BatchGetItem` of up to 20 keys per signed-in activity page: up to 10 read units (eventually consistent), even when nothing is saved. Activity lists are about 30 % of traffic, so the average request rises by up to ~3 read units: **about +$0.38 per million requests (+9 %)**. If it matters, keep one "saved ids" item per member instead. |
| Waitlist state | Looked up only for activities with `waitlistCount > 0`, so usually nothing. |
| Waitlist, saves, edits, recurring dates | Writes only when a member uses them; a recurring series writes one activity per date (at most 8). |
| Calendar files and share links | Built in the browser; no API calls. |

At 100 to 10,000 MAU this stays inside the free tiers or adds cents per month.

## Cost impact of notifications, discovery, counters and previews (2026-12-15)

Estimates from the traffic model above plus these assumptions per monthly active member:
30 notifications, 2 activities joined, 10 active days, 15 Home loads. Nothing here has been
billed: the reminder schedule is off and none of this is deployed.

| Item | How it costs | Per MAU per month |
| --- | --- | --- |
| Notifications | A notification with a dedupe key is a 2-item transaction (4 write units); others 1. Average ~3 write units. | ~90 WRU ≈ $0.00006 |
| Reminder queue | 2 items written in the activity-create transaction, 2 deletes by the sweep | ~2 WRU, negligible |
| Reminder sweep (fixed) | Every 15 min: 2,880 Scheduler invocations (inside the 14M free tier), ~7 small queries and ~200 ms of Lambda per run; 2 extra alarms ($0.10 each beyond the 10 free) | ≈ $0.20 per environment per month, flat |
| Counters | One conditional user write per active day, one day-item update, one month-item update per month, plus event counters | ~25 WRU ≈ $0.000016 |
| Home discovery | One call reads ~100 read units (geo query of ≤ 60 activities, joins, circles, view lookups), plus a request and ~150 ms of Lambda. The client reuses the result for 5 minutes. | ~15 calls ≈ $0.00022 |
| Link previews (`/s/*`) | Cached by CloudFront for 5 minutes; one small Lambda call per miss | negligible |
| Feedback, announcements, attendance, invites | Writes only when used | negligible |

**Added monthly cost by scale (production):**

| MAU | Notifications | Reminder sweep | Counters | Home discovery | **Added** | **New total** (with the table above) |
| --- | --- | --- | --- | --- | --- | --- |
| 100 | ~$0 | $0.20 | ~$0 | ~$0.02 | **≈ $0.25** | **≈ $2** |
| 1,000 | $0.06 | $0.20 | $0.02 | $0.22 | **≈ $0.50** | **≈ $3.50** |
| 10,000 | $0.56 | $0.20 | $0.16 | $2.20 | **≈ $3** | **≈ $18** |
| 100,000 | $5.60 | $0.30 | $1.60 | $22 | **≈ $30** | **≈ $760** |
| 1,000,000 | $56 | $0.50 | $16 | $220 | **≈ $290** | **≈ $8,200** |

**Private beta (≤ 1,000 MAU, staging plus production): about $4–6/month**, well under the
$50 target; the $16/year domain renewal is already counted in actual spend.

Optional, not built and not approved:

| Item | Price | 1k MAU | 10k MAU | 100k MAU | 1M MAU |
| --- | --- | --- | --- | --- | --- |
| Email via SES (4 emails per member per month) | $0.10 per 1,000 emails | $0.40 | $4 | $40 | $400 |
| Web push | No AWS charge for delivery; one Lambda call per batch | ~$0 | ~$0 | ~$1 | ~$10 |

Home discovery is the largest new line at scale. Before 100k MAU, cache the per-area sections
(they are the same for everyone in an area cell and radius, before personal reasons) for a few
minutes, which would cut most of its read units.

**Measured locally (2026-12-15, not AWS).** 100 sequential signed-in calls each through the
Vite proxy to the local API with the in-memory store: `/discover/home` p50 9.3 ms, p95 10.3 ms;
`/notifications` p50 6.7 ms, p95 10.0 ms; `/activities/:id/roster` p50 6.4 ms, p95 7.8 ms;
`/me/organizer-stats` p50 6.3 ms, p95 8.5 ms; `/admin/overview?days=90` p50 6.7 ms, p95
7.8 ms; for comparison `/activities/nearby` p50 7.1 ms, p95 8.2 ms. These show CPU cost only;
DynamoDB round-trips on staging will dominate and have not been measured for these routes.

## Guardrails (in Terraform, not yet applied)

- An AWS Budgets monthly cost budget with email alerts at 50 %, 80 % and 100 % of actual spend, and 100 % forecasted.
- Cost Anomaly Detection on a per-service monitor.
- API Gateway stage throttling (burst/rate limits), plus per-account rate limits in the app. Together these cap the cost of abuse.
- Lambda reserved concurrency (optional variable). It is a hard ceiling on parallel executions and therefore on spend rate.
- No NAT gateways, load balancers, OpenSearch, ElastiCache, WAF or provisioned capacity.

## Not included

- **Domains.** The interim domain `fewblocksaway.persistoralab.com` adds nothing: `persistoralab.com` ($16/year, auto-renew on) and its hosted zone ($0.50/month) already exist. `fewblocksaway.com`, once registered, would add $16/year plus $0.50/month for its own hosted zone.
- **Apple Developer Program membership**, needed for Sign in with Apple: $99/year.
- **Legal review.**
- **SES dedicated IPs.** Not needed.
