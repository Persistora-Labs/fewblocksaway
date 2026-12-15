# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/). FewBlocksAway has not been released yet; earlier
history is in the git log.

## [Unreleased]

### Added

- **Notifications, discovery, growth and organizer tools** (2026-12-15, branch
  `feat/notifications-discovery-growth`; local only, not deployed):
  - **In-app notifications with preferences**: eight categories, per-category opt-out in
    Settings ("Changes to your plans" always on), dedupe markers so retries and races notify
    once, new notices for replies, people leaving, waitlist joins and changed meeting points.
  - **Reminders** 24 h and 2 h before, from a queue written with the activity and swept every
    15 minutes by EventBridge Scheduler, with retries, a dead-letter queue and alarms. The
    schedule is **off by default** (`reminders_enabled`); locally the API sweeps every minute.
    A weekly "new near you" summary is built when a member opens notifications.
  - **Home discovery**: today, this weekend, recommended (each card says why), new near you,
    popular nearby and your circles, in the member's time zone (`GET /v1/discover/home`).
  - **Link previews** (`/s/a/:id`, `/s/c/:slug`, `/s/i/:code`) with Open Graph tags for public
    activities and circles only; behind `share_previews_enabled` and a CloudFront `/s/*` route.
  - **Circle invite links** with a use limit and expiry, revocable, joining private circles
    without approval (`/join/:code`).
  - **QR codes** for activity share links and circle invite links, drawn in the browser (no QR
    service sees the link) and saveable as an SVG for flyers. Uses `uqr` (MIT, no dependencies).
  - **Organizer tools**: up to 3 co-organizers, announcements to everyone going, self-confirmed
    "I went", roster with waitlist order, hosting history and 90-day stats, Duplicate.
  - **Admin overview** from aggregate counters (DAU/MAU, returning, sign-ups and onboarding,
    activities and the share reaching 2 people, joins, invited sign-ups, cities, categories,
    open reports, suspended accounts, API errors); no scans, no names.
  - **In-app beta feedback**, anonymous unless the member allows a reply.
  - **Time zones**: activities store an IANA zone; recurring dates keep their local time across
    daylight saving changes; activity pages note the local time where it happens when the
    viewer is elsewhere.
  - **Staging write-path verification script** (`tests/staging/verify.mjs`), opt-in, refuses
    production and needs `--confirm-writes` for staging.
  - Docs: [notifications](docs/architecture/notifications.md),
    [analytics and discovery](docs/architecture/analytics.md),
    [organizer tools](docs/product/organizer-tools.md),
    [notifications runbook](docs/runbooks/notifications.md); API spec, data model, threat
    model, cost estimate, scaling plan and beta plan updated.

- **Meetup tools for the private beta** (2026-12-14):
  - **Waitlists** for full activities (up to 50 people). A freed spot, or a capacity increase,
    goes to the first person waiting in one transaction, with a notification; people with a
    block either way with the organizer are skipped.
  - **Recurring activities**: weekly or every two weeks, 2–8 dates, each joined separately;
    the organizer can cancel one date or that date and every later one. A series counts against
    the daily activity limit.
  - **Organizer edits** (`PATCH /v1/activities/:id`): title, description, meeting point and
    capacity; participants are notified.
  - **Saved activities** (`PUT`/`DELETE /v1/activities/:id/save`, `GET /v1/me/saved-activities`),
    shown on the profile's Saved tab; visibility is re-checked on every read.
  - **Add to calendar**: an RFC 5545 `.ics` file with a 2-hour reminder, built in the browser
    (`packages/shared/src/calendar.ts`); no organizer, email or coordinates in it.
  - **Share sheet**: WhatsApp, Text, Email, copy link and the device's own share menu, with an
    absolute date and the member's referral parameter.
  - **Quick-start templates** for the eleven launch activity types (`ACTIVITY_TEMPLATES`), on
    Create, Explore and the empty Home; new interests "Coding nights" and "Community events".
  - Home shows **Your plans** for the next 7 days and puts activities matching your interests first.
- **Playwright end-to-end tests** (`npm run e2e`, `tests/e2e/`): six journeys on desktop and
  phone, against a throwaway local API; a CI job runs them.
- **Docs:** [private-beta security review](docs/security/beta-security-review.md),
  [North Carolina private-beta plan](docs/growth/nc-private-beta.md) with a privacy-preserving
  analytics plan, capacity by scale in the [cost estimate](docs/operations/cost-estimate.md),
  and verified AWS settings with an approval-ready remediation plan in the
  [scaling plan](docs/architecture/scaling-plan.md).

- **Launch readiness checklist** ([`docs/launch/readiness-checklist.md`](docs/launch/readiness-checklist.md)),
  2026-12-14: what passed, what failed and was fixed, what is untested, and the owner gates,
  with evidence for each, a launch/no-launch recommendation (no launch yet) and approval-ready
  plans for the alarm, rollback, restore and load checks. Staging was inspected read-only, then
  the owner approved the alarm test, an API rollback drill (about 5 s), a PITR restore drill
  (about 4 minutes, contents matched) and a load test. The load test found that the account's
  Lambda concurrency quota (10) and staging's API throttle (10 req/s) stop the 100 req/s target.

- **Project website** in `site/` (plain HTML and CSS, no build step, no scripts): what
  FewBlocksAway is, the privacy model, how it is built, AWS at a glance, status and roadmap, plus
  an architecture page. `.github/workflows/pages.yml` publishes it to GitHub Pages at
  `https://persistora-labs.github.io/fewblocksaway/` once Pages is set to deploy from GitHub
  Actions.
- **AWS architecture** document (`docs/architecture/aws.md`) and diagram
  (`site/assets/aws-architecture.svg`): the organization and dedicated member account, the
  `us-east-1` region, each environment's services, request and deploy paths, and guardrails.
  The README has a matching AWS section. Account and organization IDs stay out of the repository.
- **Apache License 2.0.** FewBlocksAway is now licensed under Apache-2.0 (`LICENSE`, `NOTICE`),
  like the other Persistora Labs repositories. Until now no license had been chosen.
- **Repository standards shared with the other Persistora Labs repositories:** a code of
  conduct, this changelog, `CODEOWNERS`, a pull request template, issue forms, and Dependabot
  version updates for npm, GitHub Actions and Terraform.

- **Public landing page** at `/` for signed-out visitors: what FewBlocksAway is for (with
  clearly labeled illustrative examples), how it works, a plain-language explanation of the
  location privacy behavior, the launch area (Morrisville and Cary), an FAQ, page metadata and
  social sharing tags (absolute URLs from `VITE_SITE_URL`).
- **Invite-only beta.** `SIGNUP_MODE` (`invite` by default when deployed, `open` locally) makes
  a new account require an invite code, which is spent atomically with account creation.
  Existing members always sign in. New endpoints: `GET /v1/signup`, `GET /v1/invites/:code`,
  `POST /v1/waitlist` and admin-only invite and waitlist management. The admin page gains
  "Beta invites" and "Waitlist" cards. Terraform variable `signup_mode`.
- **Waitlist** that stores only the email, the chosen area and the consent time, under a
  salted hash of the email, expiring after 365 days. Duplicates get the same answer and keep the
  original request.
- **Beta metrics** for the launch plan: admin-only `GET /v1/admin/metrics?week=` and a "Beta
  metrics" card on `/admin`. It shows activated members, weekly active members, meaningful actions
  by type, first response within 48 hours, retention by activation week, and invite cohorts. It
  holds aggregate counts only: team accounts are left out and groups under 5 are hidden. It is
  computed on demand from existing items, with no new tracking. New accounts are listed under gsi4
  `MEMBERS#ALL` on their private item so the endpoint needs no scan. A "Copy row" button fills
  [`docs/launch/metrics-log.md`](docs/launch/metrics-log.md).
- **Launch documents:** [launch plan v1](docs/launch/launch-plan-v1.md), [AWS, domain and
  costs](docs/launch/aws-and-domain.md), [draft messages](docs/launch/messages-draft.md), and the
  [beta release](docs/runbooks/beta-release.md) and [beta access](docs/runbooks/beta-access.md)
  runbooks.

### Changed

- **Docs match staging's real state** (2026-12-14). The README, roadmap, project website,
  Terraform README, staging `terraform.tfvars.example`, launch plan (v1.3) and Google signup
  runbook now say that staging is an open beta for testers with Google sign-in, that production
  will start invite-only, and exactly which staging checks are still unverified. They also name
  the unreviewed legal drafts and the missing mailboxes as owner gates. Nothing about signup
  access changed.

- **Staging is reachable like production** (2026-12-13, at the owner's request), so a few invited
  testers can use it. `staging_basic_auth_b64` is now optional and unset, so CloudFront no
  longer asks for a login. Signup stays invite-only, and responses still carry
  `X-Robots-Tag: noindex, nofollow`. Setting the variable brings the login back. The applied
  plan was 2 in-place changes to the CloudFront functions.

- **Staging rebuilt on its domain** (2026-12-13, approved by the owner): `envs/staging` was
  re-created under the new name with `manage_dns = true`, so staging now runs at
  `staging.fewblocksaway.persistoralab.com` (API `api.staging.…`, sign-in `auth.staging.…`) and
  deploys from `main` work again. The README, roadmap, Terraform README, architecture docs and
  project website describe the new state and the remaining Phase 1 steps, including renaming the
  `envs/account` resources and moving the Terraform state to keys with the new name.

- **Interim domain `fewblocksaway.persistoralab.com`** (staging: `staging.fewblocksaway.persistoralab.com`),
  decided 2026-12-13 because Route 53 rejected `fewblocksaway.com` twice. It sits in the
  `persistoralab.com` hosted zone that is already in the account, so it costs nothing extra. The
  Terraform examples, `.env.example`, the domain runbook, the architecture docs, the launch plan
  (v1.2), the roadmap and the README use it. No Terraform code changed: the module already
  derives every hostname from `site_domain`.

- **README: addresses and next phases.** A table of the project website (GitHub Pages, live
  since 2026-12-13), the app domain `fewblocksaway.com` (not registered yet) and the
  repository; a "Next phases" section with each phase's state and proposed timing, and the
  remaining Phase 1 steps. The roadmap marks the account and staging applies and GitHub Pages
  done, and adds the staging rebuild.

- **The web client reports non-JSON error responses accurately** instead of failing to parse
  them, and does not retry `4xx` session errors.

- **GitHub Actions are pinned to full commit SHAs** (with the version in a comment), so a moved
  tag cannot change what CI or the deploy workflow runs. Dependabot keeps the pins up to date.
- **Build tooling updated:** Vite 8 (bundled by Rolldown) with `@vitejs/plugin-react` 6,
  esbuild 0.28 for the API bundle, and ESLint 10. The web build's vendor chunks moved from
  `rollupOptions.output.manualChunks` to `rolldownOptions.output.codeSplitting` groups.
- **CI and deploy actions updated:** `actions/checkout` 7, `actions/setup-node` 7,
  `hashicorp/setup-terraform` 4 and `aws-actions/configure-aws-credentials` 6.

### Removed

- **Unused shared code:** `radiusParamSchema` (backlog item 39; the API never used it, and its
  default disagreed with the real per-endpoint radii) and the `bucketBetweenCells` geo helper,
  which nothing called.

### Security

- **Coordinated false reports** could hide any post or activity: three brand-new accounts were
  enough, and could do it again after a moderator restored it. Only reporters whose accounts are
  at least 24 hours old now count towards auto-hide, and content a moderator restored or
  cleared is not hidden automatically again. Regression tests in
  `apps/api/test/security-beta.test.ts`.
- A circle **moderator could remove other moderators**. Only the owner can now.

### Fixed

- **Recurring activities drifted by an hour across daylight saving changes** (dates were
  computed in UTC). They now keep the organizer's local time (2026-12-15).
- **A capacity edit could drop below the number of people going** when someone joined at the
  same moment; the edit is now conditional on the live count (2026-12-15).
- **Two cancels at once notified everyone twice**; cancelling is conditional and notifies once
  (2026-12-15).
- **Leaving a waitlist could re-create a deleted activity** as a stub item; the update is now
  conditional on the activity existing (2026-12-15).
- **Deleting an organizer's account cancelled their upcoming activities without telling the
  people going**; they now get a cancellation notice (2026-12-15).
- **Circle invite links failed silently when the clipboard was blocked**: the link was created
  but not shown. The link is now listed as copyable text (2026-12-15).

- Text contrast now meets WCAG AA (4.5:1) in light mode: the brand teal for text and buttons
  (`#0a7c6a`), the marigold accent text (`#9a5803`) and secondary grey text (`#6e6a61`).
  Lighthouse accessibility on the landing page went from 96 to 100.

- **A blocked person no longer sees the blocker's profile.** Before, `GET /v1/users/:username`
  answered the blocked side with the basics and `isBlocked: true`, so the web app told them
  "You blocked this account" and offered to unblock. That revealed the block and blamed the
  wrong person. They now get "Profile not found", like the blocker's posts and activities, and
  `isBlocked` only reports a block the viewer made. Integration test in
  `apps/api/test/safety.test.ts`.

- **Staging QA, landing page and Home feed (2026-12-14).**
  - The signed-out landing header overflowed narrow phones (about 367px of content at 320px)
    and overflowed again from 768px, where the section shortcuts appeared. The wordmark now
    steps aside below 360px, the shortcuts appear from 1024px, and the row may wrap instead of
    overflowing.
  - On the landing page's sign-in card, clicking the header's Sign in again after switching the
    card to the waitlist now switches it back.
  - The landing header's **Sign in** dropped the page's `next` destination; it now keeps it,
    query included, through the same same-site validation as other sign-in links.
  - Signed-out **Join** links on interest pages dropped the chosen `?city=`; the desktop
    sidebar's Join link dropped the destination entirely. All join links now go through
    `lib/navigation.ts`, and a test fails on hand-built `/?next=` links.
  - With open signup the landing page still promised an invite-only waitlist and an area
    choice that the join card did not offer. Its copy now follows `GET /v1/signup`: invite mode
    is unchanged; open mode drops the waitlist; before the mode loads it promises neither.
  - Home's empty Global feed offered "Show global", which only changed the separate distance
    filter. Empty states now offer a wider distance only on tabs the distance filters (Nearby,
    and Trending with an area); the no-limit distance is labeled "Any distance", and the
    activity rail no longer says "near you" without a distance limit. Explore no longer
    suggests a wider distance when there is no limit.
- **Terraform: the first plan with `manage_dns = true` failed** with "Invalid for_each argument".
  The certificate-validation records were keyed by the certificate's validation options, which
  are unknown until the certificate exists. They are now keyed by the three hostnames
  (`<site_domain>`, `api.` and `auth.`), which are known when planning. Found by a read-only
  staging plan on 2026-12-13; it affects production's first DNS apply too.
