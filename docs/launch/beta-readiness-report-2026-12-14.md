# Private-beta readiness report, 2026-12-14

| | |
| --- | --- |
| Branch | `feat/private-beta-meetups`, from `main` at `58f1508` |
| Evidence | [Readiness checklist](readiness-checklist.md) · [Security review](../security/beta-security-review.md) · [Cost estimate](../operations/cost-estimate.md) · [Scaling plan](../architecture/scaling-plan.md) · [NC private-beta plan](../growth/nc-private-beta.md) |
| Rules followed | No AWS, DNS, GitHub-settings or production changes. AWS was read only (`get-*`, `describe-*`, `list-*`, Cost Explorer). No accounts were created on staging, and no fake users were created outside the local seed script. |

## 1. Readiness score: 64 / 100

| Area | Weight | Score | Evidence | What holds it back |
| --- | --- | --- | --- | --- |
| Product and UX | 15 | 12 | Core journeys, plus waitlists, series, saves, calendar and share; e2e sign-up to first activity under 60 s; Lighthouse mobile 92 / 100 / 100 / 100 | No email reminders or link-preview images; PWA not tried on real phones |
| Code quality and tests | 15 | 14 | 132 unit and integration tests, 12 e2e runs, typecheck, lint, build, Terraform validate | The e2e CI job has not run on GitHub yet |
| Security and privacy | 20 | 15 | 2 defects on `main` fixed with regression tests, plus 1 in new code; location invariants re-checked | No independent penetration test; `npm audit` not run; staging signup is open |
| Verified on AWS (staging) | 15 | 6 | Reads, headers, CORS, Cognito with Google (existing account), PITR, rollback | New accounts, email sign-up and reset, all writes, and media through CloudFront are unverified |
| Performance and scale | 10 | 6 | Staging 8 req/s p95 221 ms; local p95 19 ms; capacity model | 100 req/s is blocked by the Lambda quota (10) and the staging throttle (10 req/s) |
| Operations | 15 | 9 | Six alarms, restore drill (about 4 min), API rollback (about 5 s), runbooks | The alarm email is unconfirmed (nobody is notified); production does not exist; web rollback not drilled |
| Legal and support | 10 | 2 | Drafts exist | No legal review; the mailboxes named in the drafts cannot receive mail |
| **Total** | **100** | **64** | | |

The weights and scores are a judgement, not a standard; the evidence column is what counts.

## 2. Critical issues

1. **Production does not exist, and its gates are open.** There has been no legal review, the
   support, privacy and safety mailboxes don't exist, and the alarm email subscription is
   unconfirmed.
2. **The account-wide Lambda concurrency quota is 10**, shared by staging and production.
   Staging's API throttle is 10 req/s, burst 20. A single shared link opened by about 200
   people within a minute is about 20 req/s (modelled).
3. **Writes on AWS are unverified.** Nothing has been created through the DynamoDB adapter on
   staging: no activities, posts, media through CloudFront, new accounts, email sign-up or
   password reset.
4. **Coordinated false reporting** could hide any content using three throwaway accounts. This
   is fixed in this branch but **not deployed**, and staging runs with open signup.

## 3. Features and fixes implemented

**Features**

- **Waitlists** (up to 50 people), promoted automatically in order, with a notification. People
  blocked by the organizer, or blocking them, and inactive accounts are skipped.
- **Recurring activities:** weekly or every two weeks, 2–8 dates. The organizer can cancel one
  date or all later dates. A series counts against the daily rate limit.
- **Organizer edits** of the title, description, meeting point and capacity. Participants are
  notified, and a capacity increase promotes people from the waitlist.
- **Saved activities**, with visibility re-checked on every read.
- **Calendar file (.ics)** with a 2-hour reminder. It contains no organizer, email or
  coordinates.
- **Share sheet:** WhatsApp, Text, Email, copy, and the device's own share. It uses an absolute
  date and a referral link.
- **Quick-start templates** for 11 launch activity types, on Create, Explore and the empty
  Home. Two new interests.
- **Home:** "Your plans" for the next 7 days, and your interests first. **Explore:** chips for
  each activity type, and an honest empty state.

**Fixes**

- **Security:** the reporter-age and moderator-cleared rules for auto-hide; only the owner can
  remove a circle moderator; promotion skips suspended accounts.
- **Accessibility:** light-mode contrast now meets WCAG AA (Lighthouse accessibility went from
  96 to 100).

**Tooling**

- Playwright e2e suite with a CI job, and `npm run e2e`.
- The Vite port and proxy target can be set through the environment, for isolated test servers.

## 4. Files changed

- **API:**
  - `domain/waitlist.ts` (new), `modules/activities.ts`, `modules/safety.ts`,
    `modules/circles.ts`, `modules/users.ts`;
  - `domain/accounts.ts`, `domain/model.ts`, `domain/views.ts`, `lib/guards.ts`,
    `store/keys.ts`.
- **API tests:** `meetups.test.ts` and `security-beta.test.ts` (new), `safety.test.ts`,
  `regressions.test.ts`.
- **Shared:** `calendar.ts` and its test (new), `constants.ts`, `schemas.ts`, `types.ts`,
  `index.ts`.
- **Web:**
  - `components/ActivitySheets.tsx` (new), `lib/share.ts` and its test (new),
    `components/ActivityCard.tsx`;
  - `pages/Create.tsx`, `Detail.tsx`, `Explore.tsx`, `Home.tsx`, `Profile.tsx`;
  - `styles.css`, `vite.config.ts`.
- **E2E:** `playwright.config.ts`, `tests/e2e/*`, the `e2e` job in `.github/workflows/ci.yml`,
  `package.json`, `package-lock.json`, `.gitignore`, `.claude/launch.json`.
- **Docs:**
  - this report, `security/beta-security-review.md` and `growth/nc-private-beta.md` (new);
  - `operations/cost-estimate.md`, `architecture/scaling-plan.md`,
    `architecture/data-model.md`, `api/api-spec.md`;
  - `launch/readiness-checklist.md`, `runbooks/deploy-and-rollback.md`, `backlog.md`;
  - `README.md`, `ROADMAP.md`, `CHANGELOG.md`.

## 5. Test and performance results (actual)

| Check | Result |
| --- | --- |
| `npm run typecheck` / `lint` / `build` | Passed |
| `npm test` | 132 passed in 18 files (114 on `main`) |
| `npm run e2e` | 12 passed: 6 journeys, each on desktop and phone sizes |
| Terraform `fmt -check`, `validate` (3 environments) | Passed; nothing planned or applied |
| Lighthouse, mobile, local production build | Landing 92 / 100 / 100 / 100 (LCP 2.6 s); `/privacy` 91 / 100 / 100 / 100 |
| Lighthouse, staging landing (before this change) | 97 / 96 / 96 / 66 (SEO is low only because of `noindex`) |
| Local load, concurrency 10 | 825 req/s, p95 19 ms, 0 errors, on a busy machine |
| Staging load (earlier, owner-approved) | 8 req/s: p95 221 ms, all `200`. 100 req/s: 90 % `429`, from the throttle and the quota. |

**Not met or not measured:**

- The target of p95 < 300 ms at 100 req/s has not been shown.
- The < 2.5 s initial load is not met on the local mobile simulation (LCP 2.6 s, uncompressed
  preview). Staging, which serves compressed assets from CloudFront, measured LCP 1.9 s
  before this change.
- PWA install and offline behaviour have not been checked on real phones.

## 6. Monthly AWS cost (production plus staging, modelled)

| MAU | Estimate / month | Main driver |
| --- | --- | --- |
| 100 | ≈ $2 | Fixed items (hosted zone, alarms) |
| 1,000 | ≈ $3 | Fixed items |
| 10,000 | ≈ $15 | Requests |
| 100,000 | ≈ $730 | Cognito (≈ $495) |
| 1,000,000 | ≈ $7,900 | Cognito, egress |
| 10,000,000 | ≈ $30–60k | Egress, requests; Cognito must be replaced |

- **Actual spend so far:** $0 of infrastructure. December's $16 is the domain renewal.
- **Cost of this change:** up to +9 % per request on read units, because of the saved-state
  lookup. That is cents a month at beta scale.
- **Budget:** $50/month holds to about 12–15k MAU.

Assumptions are in the [cost estimate](../operations/cost-estimate.md); several unit prices are
marked "verify".

## 7. Remaining production blockers

- **Legal and policy:** legal review of the privacy policy, terms and guidelines; working
  support, privacy and safety mailboxes on a domain the owner controls.
- **Owner settings:** the Lambda quota increase and throttle values; a confirmed alarm email.
- **Verification on staging:** writes and new-account flows with approved test identities, and
  a signed-in load test at the target rate.
- **Production setup:** production tfvars (SES sender, Google client, alarm email); a GitHub
  `production` environment with required reviewers; plan, review, apply and first deploy.
- **Content:** approved policy versions published in the app.

## 8. Owner approvals needed

1. Merge this pull request. **Merging deploys staging automatically**
   (`STAGING_AUTO_DEPLOY=true`).
2. Request a Lambda concurrency increase to 1,000 (Service Quotas, `L-B99A9384`).
3. Change staging's throttle to 25 req/s, burst 50 (`terraform plan`, then apply).
4. Create test identities (two consenting Google accounts and one test inbox), and allow
   test writes on staging followed by clean-up.
5. Re-run the staging load test at 100 req/s once steps 2 and 3 are done.
6. Confirm the staging SNS alarm subscription from the inbox.
7. Legal review and mailboxes.
8. Production: tfvars, the GitHub environment and its reviewers, plan, apply, deploy.
9. Review the [NC private-beta plan](../growth/nc-private-beta.md) and the outreach messages.

## 9. Next 10 engineering tasks

1. Verify staging writes with the approved test accounts: waitlist, series, media through
   CloudFront, email sign-up and password reset. Record the evidence.
2. Signed-in staging load test at 100 req/s, after the quota and throttle change.
3. Email reminders through SES (backlog #14): the day-before reminder, plus a waitlist
   promotion email.
4. The missing metrics on `/admin`: activities with ≥ 2 participants, D7/D30, referral
   conversion and weekly report counts.
5. Open Graph images for activity links (#17), so WhatsApp previews show the title, area and
   date.
6. Tag pending media uploads and expire unattached ones after 7 days (scaling plan).
7. axe-core checks in the e2e suite, plus a manual screen-reader pass (#21).
8. Cut unused JavaScript (Lighthouse reports about 75 KiB) and enforce a bundle budget in CI
   (#22).
9. Run `npm audit` on a schedule and open an issue on failures (#20).
10. Before signup opens: an admin view of invite trees and new-account bursts, to spot fake
    accounts.

## 10. Recommendation

- **NO-GO** for inviting the 100-member North Carolina private beta today. Real members would
  join without reviewed terms, working contact addresses, alarm notifications or a production
  environment. Writes on AWS are also unverified.
- **GO** for continuing the tester beta on staging. After merge, the fixes in this branch
  deploy there.

The NO-GO becomes a GO when items 2–8 of section 8 are closed and task 1 of section 9 passes. Of
those, only the legal review is likely to take more than a few days.
