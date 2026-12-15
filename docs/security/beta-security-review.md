# Private-beta security review

| | |
| --- | --- |
| Date | 2026-12-14 |
| Scope | `main` at `58f1508` plus the `feat/private-beta-meetups` branch (waitlists, recurring activities, organizer edits, saved activities, calendar files, share links) |
| Method | Code review of every API module and the new code, integration tests written against each finding, and read-only inspection of staging (headers, CORS, Cognito settings) recorded in the [readiness checklist](../launch/readiness-checklist.md). No penetration test against staging and no writes to AWS. |
| Related | [Threat model](threat-model.md) · [Readiness checklist](../launch/readiness-checklist.md) · [Moderation runbook](../runbooks/moderation.md) |

This review is not a substitute for the independent review the [threat model](threat-model.md#top-open-items-before-launch)
asks for before public launch.

## Confirmed defects (fixed in this branch)

Each has a regression test, in [`apps/api/test/security-beta.test.ts`](../../apps/api/test/security-beta.test.ts) or the meetups tests.
Findings 1 and 2 were on `main`: their tests fail on `origin/main` and pass with the fixes.

### 1. Coordinated false reporting could hide any post (medium)

**What happened.** Three reports from three accounts hid a post automatically, with no
condition on the reporting accounts. With invite-only signup that needs three invites; with
open signup (staging today) anyone could create three accounts in a few minutes and hide any
post or activity in the Triangle until a moderator looked. After a moderator restored the post,
three more fresh accounts could hide it again.

**Fix** ([`modules/safety.ts`](../../apps/api/src/modules/safety.ts)):

- Only reports from accounts **at least 24 hours old** count towards the auto-hide threshold
  (`AUTO_HIDE_MIN_REPORTER_AGE_MS`). Reports from newer accounts still reach the moderation
  queue, so nothing is lost; they just cannot act on their own.
- When a moderator restores the content, or dismisses the reports while it is visible, the
  target is marked `moderatorClearedAt`. Later reports go to the queue, but cannot auto-hide it
  again. A moderator can still remove it.

**Tests:** "reports from brand-new accounts reach moderators but do not hide content";
"content a moderator cleared is not hidden again by more reports".

**Residual risk.** Three aged accounts can still hide content until a moderator reviews it.
That is the intended trade-off: fast removal of genuinely harmful posts matters more during the
beta, and the moderation runbook asks for review within 24 hours. Revisit the threshold when
there is a second moderator.

### 2. A circle moderator could remove another moderator (low)

**What happened.** `DELETE /v1/circles/:id/members/:uid` checked that the actor was a
moderator, but not the target's role. One moderator could remove every other moderator, which
takes over a circle the owner trusted to several people.

**Fix** ([`modules/circles.ts`](../../apps/api/src/modules/circles.ts)): only the owner can
remove a moderator (`403 Only the owner can remove a moderator`). Moderators can still leave
on their own.

**Test:** "a moderator cannot remove another moderator; the owner can".

### 3. Waitlist promotion ignored suspended accounts (low; new code, caught before merge)

**What happened.** In this branch's first version, a member suspended by a moderator while on
a waitlist could still be promoted into the activity, taking a spot and appearing on the
participant list.

**Fix** ([`domain/waitlist.ts`](../../apps/api/src/domain/waitlist.ts)): promotion skips and
removes entries whose account is not `active`, the same way it handles blocks.

**Test:** `apps/api/test/meetups.test.ts`, "skips a suspended account so its place goes to the
next active person" (failed before the fix).

## Reviewed, no defect found

| Area | What was checked | Evidence |
| --- | --- | --- |
| **JWT validation** | Deployed tokens: RS256 only, issuer pinned to the user pool, `token_use=access`, `client_id` equal to the app client, JWKS from the pool. Dev HS256 tokens exist only when `STAGE=local`; the dev sign-in route returns `404` on staging. | [`lib/auth.ts`](../../apps/api/src/lib/auth.ts); staging `404` in the readiness checklist |
| **Object-level authorization (BOLA)** | Every read of an activity or post goes through `viewableActivity` / `viewablePost`, which apply removal, blocks and private-circle membership. Edits, cancels and participant lists check the organizer or circle role. New endpoints (`PATCH`, waitlist, cancel series, save, saved list) use the same helpers; the saved list re-checks audience on every read, so leaving a private circle hides its saved activities. | [`domain/access.ts`](../../apps/api/src/domain/access.ts); `apps/api/test/meetups.test.ts` ("saved activities … private-circle revocation"), `regressions.test.ts` |
| **Cross-account writes** | Item keys are built from the token's user id, never from the request body. A series cancel only touches activities in the organizer's own `ORGANIZED` list with the same `seriesId`. | `modules/activities.ts`; meetups tests |
| **Blocks on new paths** | Waitlist promotion skips and removes anyone with a block either way with the organizer; joining or waitlisting a blocked organizer's activity is refused as before. | meetups test "skips a blocked person" |
| **Race conditions** | Join, waitlist promotion and capacity edits are single DynamoDB transactions conditioned on status, start time and `participantCount < maxParticipants`. A promotion that loses a race is retried for the next person. | `domain/waitlist.ts`; tests |
| **Injection** | DynamoDB expressions use placeholders only; no string-built queries. Search tokens are normalized from validated text. ICS output escapes `\ ; , newline` and folds at 75 octets, so a title cannot inject calendar properties. | `packages/shared/src/calendar.ts`; `calendar.test.ts` |
| **XSS** | React escapes all member text; no `dangerouslySetInnerHTML` with member content. CSP on staging: `script-src 'self'`, `frame-ancestors 'none'`. Share links are built with `encodeURIComponent`; the referral parameter accepts only `[a-z0-9._]{3,24}`. | Staging headers (readiness checklist); `apps/web/test/share.test.ts` |
| **CSRF / CORS** | Auth is a bearer token in a header, not a cookie, so cross-site form posts carry no credentials. CORS allows only configured origins; an unknown origin gets no `Access-Control-Allow-Origin` on staging. | `app.ts`; staging check |
| **Session handling** | Deployed sessions live in `sessionStorage`; an invalid or expired token sends the app back to the landing page and clears it. | e2e `account.spec.ts` |
| **Image upload** | Magic-byte detection (JPEG, PNG, WebP only), metadata and EXIF/GPS stripped server-side, size limits, SVG refused; a member cannot attach another member's upload. | [`lib/images.ts`](../../apps/api/src/lib/images.ts); readiness checklist probe |
| **Location privacy** | No coordinates in schemas, items, views or logs; content cells are precision 6, distances shown as buckets with an 8 km floor for area items. New fields (`series`, `waitlistCount`, `saved`) carry no location. Calendar files contain the meeting-point text the organizer typed, and no `GEO`, `ORGANIZER` or email lines. The data export was re-checked for `lat`/`lng`. | e2e `account.spec.ts` (export), `meetups.spec.ts` (ICS) |
| **Triangulation** | People discovery is mutual opt-in, precision-5 areas, capped at 25 mi, rate-limited (`people` 30/h, `location` changes 10/day). Activity distances use the activity's own cell, not the organizer's home. No change in this branch. | `lib/guards.ts`, `geo.ts`; existing tests |
| **Notification content** | Waitlist and edit notifications contain the activity title and the actor's display name only. | `domain/waitlist.ts` |
| **Deletion completeness** | Account deletion now also leaves waitlists (promoting the next person in line), deletes saved-activity items, and the export includes `savedActivities` and `activityWaitlists`. | meetups test "account deletion…" |
| **Abuse / cost** | Recurring activities count against the daily activity limit (`1 + floor((n-1)/4)` per series, at most 8 dates, within 180 days). Edits have their own limit (20/day). Waitlist joins share the `join` limit (60/h). | meetups test "series limit" (`[201×5, 429]`) |
| **Dependencies** | `npm audit` was not part of this review; Dependabot is enabled and showed no open alerts on 2026-12-14 (readiness checklist). | — |
| **Secrets** | No secrets, account ids or bucket names added. Grep of the diff for `AKIA`, `arn:aws`, account-id patterns: none. | Local grep |
| **IAM** | Unchanged by this branch. The Lambda role is scoped to the table, its indexes and the media bucket (Terraform module). | `infrastructure/terraform/modules/fewblocksaway` |

## Residual risks and follow-ups

| Risk | Severity | Note |
| --- | --- | --- |
| Saving and unsaving activities has no per-account rate limit (the same as saving posts). | Low | Writes are idempotent per key and bounded by the API throttle; add a limit if abuse appears. |
| Open signup on staging allows throwaway accounts. | Medium (staging only) | Production defaults to invite-only. The 24-hour reporter age now blunts report abuse; spam posting is still bounded only by per-account limits. |
| No automated detection of fake-account rings (shared invite trees, creation bursts). | Medium for public launch | Invite codes identify cohorts; add an admin view of invite trees before opening signup. |
| Share links reveal the activity's area label and time to anyone with the link. | By design | The same as the public activity page. Private-circle activities return `404` to outsiders. |
| No independent penetration test. | — | Owner decision before public launch (threat model open item 5). |
