# FewBlocksAway launch plan, v1.3

| | |
| --- | --- |
| Version | 1.3, 2026-12-14. Change it in a PR, bump the version, and keep a line in the history below. |
| Status | Draft for the owner's review. Nothing in it has been approved yet. |
| Market | Morrisville and Cary, NC first, then the rest of the Research Triangle, one area at a time. |
| Related | [Launch readiness checklist](readiness-checklist.md) · [AWS, domain and costs](aws-and-domain.md) · [Beta release runbook](../runbooks/beta-release.md) · [Beta access runbook](../runbooks/beta-access.md) · [Draft messages](messages-draft.md) · [Growth principles](../growth/launch-plan.md) · [Roadmap](../../ROADMAP.md) |

**Every numerical target in this plan is an initial hypothesis.** The targets are guesses for
a small local community app, not benchmarks. Revisit them at the end of each phase using what
the phase actually showed, and record any change in the version history.

The [growth principles](../growth/launch-plan.md) still apply: real people and real activities
only, with no seeded accounts, bought engagement or fabricated activity. The public site shows
activity counts or testimonials only when they are real and the people involved agreed.

## Definitions

These use features that exist in the app today (see [API spec](../api/api-spec.md)).

**Meaningful action.** Any one of:

| Action | API |
| --- | --- |
| Create an activity | `POST /v1/activities` |
| Join someone else's activity | `POST /v1/activities/:id/join` |
| Create a post | `POST /v1/posts` |
| Comment on someone else's post or activity | `POST /v1/posts/:id/comments`, `POST /v1/activities/:id/comments` |
| Create a circle, or join someone else's circle | `POST /v1/circles`, `POST /v1/circles/:id/join` |

Reactions, saves, follows, profile edits and reading do not count. Content that moderators
removed does not count. Accounts used by the team for testing never count.

**Activated user.** An account created with an invite during the phase (it has an
`inviteCode`) that:

1. completed onboarding (`onboarded = true`), and
2. took at least one meaningful action within 14 days of creating the account.

**Weekly active members (WAM).** Distinct members with at least one meaningful action in a
calendar week, Monday to Sunday, America/New_York.

**Retention.** An activated user counts as retained in week N if they took a meaningful action
in that week. Retention is measured by actions, because the app does not record visits or page
views and this plan does not add any.

**Eligible post, first response.** An eligible post is a published post, or a scheduled public
activity, created by a member who is not on the team. Its first response is the first comment
by another member who is not on the team, or, for an activity, the first join by one. The
response-time metric is the share of eligible posts that got a first response within 48 hours.
It counts only posts whose 48 hours have passed. Posts and activities that were removed, hidden
or cancelled are left out. While only Morrisville and Cary are invited, this covers the launch
area. Splitting it by area is a Phase 5 item.

**Team accounts.** Accounts with the admin role. They are left out of every metric, both as
members and as responders.

**Launch blocker.** A defect that loses data, exposes personal data or location beyond the
documented privacy behavior, blocks signup, onboarding, posting or joining for a group of
users, or makes reports or blocking fail.

## Measuring with minimal personal data

- **No new tracking.** No analytics SDK, no pixels, no page-view or click logging, and no new
  fields on users. Everything comes from items the app already stores for its own features:
  - account `createdAt` and `onboarded`;
  - the invite code an account used, which identifies its group (cohort);
  - author and `createdAt` on activities, posts and comments;
  - `joinedAt` on activity participants and circle members.
- **Aggregates only.** Reports hold counts, percentages and medians per week and per invite
  cohort. They hold no names, usernames, emails, user ids or location cells. Show any cohort
  smaller than 5 people as "fewer than 5".
- **How the numbers get collected:**
  - **Every phase.** The admin-only `GET /v1/admin/metrics?week=` endpoint computes the
    weekly aggregates on demand from items the app already keeps (`domain/metrics.ts`,
    integration test `apps/api/test/metrics.test.ts`). The "Beta metrics" card on `/admin`
    shows the endpoint's numbers. Groups under 5 show "<5".
  - **Weekly log.** After each week closes (Monday), the owner opens that week on `/admin`, uses
    "Copy row for metrics log", and pastes the row into
    [`docs/launch/metrics-log.md`](metrics-log.md). Never record names there.
  - **Scale limit.** The endpoint reads every member's own lists, so it is meant for the beta.
    Above 500 members it reports a partial count with a warning instead of risking the API
    timeout. Replace it with running aggregates before then (Phase 4).
- **Waitlist.** Each request stores only the email, the chosen area and when consent was given.
  Its id is a salted hash of the email, and the request is deleted automatically after 365
  days. Remove a request on `/admin` as soon as someone asks.

## Phases at a glance

| Phase | Audience | Proposed timing | Recurring AWS cost (estimate) |
| --- | --- | --- | --- |
| 1. Local readiness | The team | Dec 2026, about 1 week | $0 new. Staging idles at about $1–2/month if it is applied. |
| 2. Private alpha | 10–20 people from one local group | Jan 2027, 3–4 weeks | About $2–3/month (production plus staging) |
| 3. Invite-only beta | 2–3 groups in Morrisville and Cary | Feb–Mar 2027, 6–8 weeks | About $2–4/month |
| 4. Public Triangle launch | Anyone in the Triangle (open signup) | Apr 2027, after the gate below | About $3–4/month up to 1,000 MAU, hosted zone included |
| 5. Repeatable expansion | One adjacent area at a time | From May 2027 | About $13–17/month at 10,000 MAU. Above that, Cognito adds about $0.0055 per MAU. |

All figures cover production plus staging. The domain itself is not included. The cost model behind them is in
[AWS, domain and costs](aws-and-domain.md#cost-estimate).

## Roles

| Role | Who | Responsible for |
| --- | --- | --- |
| Owner / product lead | You | Every approval (AWS, DNS, deploys, opening signup), outreach, user conversations, moderation until there is a second moderator |
| Engineer | Engineer (Claude Code under the owner's direction) | Code, tests, runbooks, release preparation, metrics endpoint. Takes no production action without the owner's approval in the conversation. |
| Moderator | The owner at first; later a trusted organizer granted admin | Reports within 24 hours, following the [moderation runbook](../runbooks/moderation.md) |
| Group organizers | Leads of the groups that join, such as a badminton club | Inviting their own members, posting their real recurring activities |

## Phase 1: Local readiness

**Audience:** the team only. **Timing:** about one week, December 2026.

**Work items**

| Item | Owner/role | State on 2026-12-12 |
| --- | --- | --- |
| Public landing page in the web app, with waitlist and invite flow | Engineer | Done on branch `feat/landing-and-launch-plan`. Browser-verified locally on desktop and at 375 px. |
| Invite-only signup (`SIGNUP_MODE`), invite codes, admin invite and waitlist tools | Engineer | Done, with integration tests (`apps/api/test/beta.test.ts`) |
| `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` pass | Engineer | See the release notes in the PR |
| Browser checks of landing, waitlist, invite signup, onboarding, creating and joining an activity, admin tools | Engineer | Done locally against the dev API in invite mode |
| Decide the domain (see [AWS, domain and costs](aws-and-domain.md#domain-and-dns)) | Owner | Decided 2026-12-13: `fewblocksaway.persistoralab.com` for now. Route 53 rejected `fewblocksaway.com` twice; registering it waits on AWS Support or another registrar. |
| Review this plan and the [draft messages](messages-draft.md) | Owner | Open |
| Confirm staging's state and signup mode | Owner + Engineer | Superseded. Staging was rebuilt on 2026-12-13 and, with the owner's approval, switched to open signup with Google for testers ([Google signup runbook](../runbooks/google-event-signup.md)); the live alias reports `SIGNUP_MODE=open` (read-only check, 2026-12-14). Production keeps the `invite` default. |

**Exit criteria**

- All four commands pass on the release commit in CI.
- The browser checks above pass on the release build.
- The owner has approved this plan, or a revised version of it.
- The domain decision is made.

**Pause if:** any check fails, or the privacy review of the landing copy finds a claim the app
does not keep.

## Phase 2: Private alpha

**Audience:** 10–20 real people from one existing local group, for example a Morrisville
badminton group, invited through its organizer with one multi-use invite link.

**Timing:** January 2027, 3–4 weeks.

**Work items**

| Item | Owner/role |
| --- | --- |
| Approve and run the production `terraform apply` and the first production deploy ([runbook](../runbooks/beta-release.md)) | Owner approves; Engineer prepares and verifies |
| Bootstrap the owner's account and admin role in production ([beta access](../runbooks/beta-access.md#production-bootstrap)) | Owner (an AWS write, so it needs approval) |
| Read the [terms](../legal/terms-of-service.md), [privacy policy](../legal/privacy-policy.md) and [guidelines](../legal/community-guidelines.md); get a legal review before Phase 4 | Owner |
| Set up a support/safety mailbox and put it in the privacy policy | Owner |
| Ask one organizer, and send the invite only with their agreement ([draft](messages-draft.md#1-private-alpha-invite-sent-by-the-owner-to-one-organizer)) | Owner |
| Weekly 15-minute check-in with the organizer; fix launch blockers within 48 hours | Owner, Engineer |
| Admin metrics endpoint and `/admin` card (see Measuring) | Engineer. Built on 2026-12-12 on branch `feat/landing-and-launch-plan` and not yet deployed. |
| Log each week's row in [`metrics-log.md`](metrics-log.md) | Owner |
| Confirm every alarm reaches the owner's inbox | Owner |

**Exit criteria (initial hypotheses)**

- At least 10 invited people completed onboarding.
- At least 5 of them took a meaningful action.
- No open launch blockers.
- No privacy incident.
- Reports handled within 24 hours.

**Pause if:**

- a launch blocker stays open for more than 48 hours;
- any privacy or safety incident occurs (follow [incident response](../runbooks/incident-response.md));
- the organizer asks to stop;
- forecast spend passes 80% of the approved budget.

## Phase 3: Invite-only beta

**Audience:** 2–3 groups in Morrisville and Cary, such as a sports club, a newcomers' group and
a parents' circle, plus people from the waitlist in those two towns.

**Timing:** February to March 2027, 6–8 weeks.

**Work items**

| Item | Owner/role |
| --- | --- |
| One invite link per group (one cohort each). Waitlist invites in small weekly batches. | Owner |
| Track activation, retention and first-response time weekly on `/admin` | Owner |
| Add a second moderator | Owner |
| Fix the top issues from member feedback; no large new features | Engineer |
| Rehearse a rollback and a PITR restore ([data restore](../runbooks/data-restore.md)) | Engineer, with owner approval |
| Decide and set up the domain if not done in Phase 2 | Owner (DNS change, needs approval) |

**Exit criteria (initial hypotheses)**

- 25 activated users.
- In at least one week, at least 10 distinct members took a meaningful action (WAM ≥ 10).
- At least half of eligible posts got a first response within 48 hours.
- Week-4 retention of activated users is reported, with no target yet. Phase 3 sets the
  baseline for it.

**Pause if:**

- activation stays below 10 after 4 weeks; stop inviting new groups and talk to members first;
- harassment or safety reports keep coming from one group;
- any privacy incident occurs;
- forecast spend passes 80% of the approved budget.

## Phase 4: Public Triangle launch

**Audience:** anyone 18+ in the Research Triangle. Signup is open, and outreach is small and
personal.

**Timing:** April 2027, but only once the entry gate is met.

**Entry gate: every item must be true, and the owner approves opening in writing**

- The Phase 3 targets were met in **two consecutive weeks**.
- Signup, monitoring, moderation and rollback were verified in production in the last 30
  days. Record the evidence in the release PR.
- The domain (fewblocksaway.com or the chosen alternative) serves the site over HTTPS.
- Legal review of the terms and privacy policy is done.

**Work items**

| Item | Owner/role |
| --- | --- |
| Set `signup_mode = "open"`, then plan, approve, apply and deploy ([beta access](../runbooks/beta-access.md#opening-signup-phase-4)) | Owner approves; Engineer runs and verifies |
| Publish the site on the domain | Owner (DNS) |
| Publish the [public announcement](messages-draft.md#2-public-launch-announcement) after approving its final text | Owner |
| Outreach: organizers in Raleigh, Durham and Apex; libraries and rec centers. No paid ads. | Owner |
| Daily alarm and report check for the first two weeks | Owner |

**Exit criteria (initial hypotheses)**

- The Phase 3 engagement targets hold for 4 weeks after opening.
- The moderation 24-hour response time is met.
- Costs are within the approved budget.

**Pause** (switch back to invite-only; see [beta access](../runbooks/beta-access.md#closing-signup-again))
**if:**

- spam or abusive signups outpace moderation;
- the API 5xx rate is above 1% for a day;
- any privacy incident occurs;
- forecast spend passes 80% of the budget.

## Phase 5: Repeatable expansion

**Audience:** one adjacent area at a time, in this order: Apex, Raleigh, Durham, RTP, Chapel
Hill, Holly Springs, Wake Forest. Revise the order using real waitlist demand by area,
reported as counts only.

**Timing:** from May 2027. Each area runs for at least 6–8 weeks before the next one opens.

**Per-area playbook**

1. Find 2–3 organizers in the area.
2. Run the Phase 3 loop with one cohort per group.
3. Mark the area as open on the landing page and its city page.
4. Measure with the same definitions. Before the second area opens, the engineer adds a
   per-area split to the metrics, using the same coarse areas the app already shows. The
   on-demand computation must already have been replaced with running aggregates (it stops at
   500 members).

**Exit criteria per area (initial hypotheses)**

- The same targets as Phase 3, reached in that area within 8 weeks.
- Monthly costs within the owner-approved budget, $50/month for production plus staging
  today. Revisit the Cognito plan at about 8,000 MAU ([cost estimate](../operations/cost-estimate.md)).

**Pause if:**

- an area misses its targets after 8 weeks; stay put and find out why;
- earlier areas fall below target;
- forecast spend passes 80% of the budget.

## Version history

| Version | Date | Change |
| --- | --- | --- |
| 1.0 | 2026-12-12 | First version: five phases, definitions, measurement approach, draft messages. |
| 1.1 | 2026-12-12 | The metrics endpoint and `/admin` card replace hand tallies, with a weekly [metrics log](metrics-log.md). Defined team accounts and tightened the first-response definition to match what is computed. Recorded the read-only staging and production plan results. |
| 1.2 | 2026-12-13 | Domain decided for now: `fewblocksaway.persistoralab.com`, until `fewblocksaway.com` can be registered. |
| 1.3 | 2026-12-14 | Recorded staging's open signup for testers and linked the [launch readiness checklist](readiness-checklist.md). No phase, target or approval changed. |
