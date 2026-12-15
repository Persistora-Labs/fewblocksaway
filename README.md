# FewBlocksAway

**Find your people. Near you.**

FewBlocksAway is a free, location-aware community for meeting people close by: pickup games, hikes, coding nights, parents' coffee mornings, and the circles that form around them. It is private by design: no one sees your coordinates, your movements or your exact distance.

Built by [Persistora Labs](https://github.com/Persistora-Labs).

| | Address | State (2026-12-14) |
| --- | --- | --- |
| Project website (GitHub Pages) | [persistora-labs.github.io/fewblocksaway](https://persistora-labs.github.io/fewblocksaway/) | ✅ Live since 2026-12-13. Built from [`site/`](site) by the [Pages workflow](.github/workflows/pages.yml) on each push to `main` that changes it. |
| App domain (interim) | `fewblocksaway.persistoralab.com`, with `api.` and `auth.` in front for the API and sign-in; staging at `staging.fewblocksaway.persistoralab.com` | Decided 2026-12-13. ✅ **Staging is live** at [staging.fewblocksaway.persistoralab.com](https://staging.fewblocksaway.persistoralab.com) since 2026-12-13, as an **open beta for testers**: anyone can sign up with Google or email, no invite needed (signup mode `open`, checked 2026-12-14). Search engines are told not to index it, and its data can be wiped by a rebuild. Production is not applied yet, so `fewblocksaway.persistoralab.com` itself does not resolve; when it is created, its signup starts invite-only. |
| Planned domain | `fewblocksaway.com` | Available, but Route 53 rejected its registration twice on 2026-12-13; it waits on AWS Support or another registrar. |
| Source code | [github.com/Persistora-Labs/fewblocksaway](https://github.com/Persistora-Labs/fewblocksaway) | Public, [Apache-2.0](LICENSE) |

> **Status: pre-launch, Phase 1 (staging). Not ready for a public launch.** The full product runs locally and is covered by tests. Staging runs on its own domain as an open beta for testers; production does not exist yet, and the legal texts are unreviewed drafts. See the [launch readiness checklist](docs/launch/readiness-checklist.md), [what's verified](#whats-verified) and the [next phases](#next-phases).

## Features

- **Activities:** create, join or leave; spots limit; discussion; cancel. "Happening near you" leads the home screen, your interests first.
  - Quick-start templates for badminton, tennis, pickleball, cricket, hiking, fitness, board games, coding, coffee, networking and community events.
  - Weekly or every-two-weeks series (up to 8 dates); cancel one date or the rest.
  - Waitlist when full, with automatic promotion and a notification.
  - Organizer edits (participants notified), saved activities, "Your plans" on Home.
  - Calendar file (.ics) with a reminder, and share links for WhatsApp, Text and Email.
  - Organizer tools: up to 3 co-organizers, announcements, self-confirmed "I went", roster, Duplicate, 90-day hosting stats ([details](docs/product/organizer-tools.md)).
  - Recurring dates keep their local time across daylight saving changes.
- **Notifications:** in-app, eight categories with per-category opt-out (changes to your plans always on), reminders 24 h and 2 h before (scheduled sweep, off by default in AWS), weekly "new near you". No email or push yet ([design](docs/architecture/notifications.md)).
- **Feeds:** Nearby, Following, For you (shared interests), Trending, Global. Posts support images, hashtags, reactions, comments and saves.
- **Circles:** public, or private with approval; owners/moderators; rules; circle posts and activities.
- **Discovery:**
  - Radius 1–100 mi (or km) or Global.
  - Search across activities, circles, people and #tags.
  - People near you (mutual opt-in, ≤ 25 mi).
  - Home sections: today, this weekend, recommended (each card says why), new and popular nearby ([ranking](docs/architecture/analytics.md#home-discovery)).
  - Link previews for public activities and circles; circle invite links with use limits and expiry.
  - City landing pages.
- **Signup modes:** `invite` (the default for every deployed environment) needs an invite link with use limits and expiry, offers a privacy-minimal waitlist, and gives admins tools to issue and revoke invites. `open` lets anyone sign up; staging runs in `open` mode for testers. The landing page follows the mode the API reports.
- **Safety:** 18+, block, report, auto-hide after 3 reports from accounts at least a day old (not again after a moderator cleared it), moderation queue, emergency takedown, audit log, rate limits.
- **Privacy:**
  - Location is snapped to ~1 km on the device, and distances are buckets ("Within 5 mi").
  - Image metadata (including GPS) is stripped.
  - Data export and account deletion.
- **PWA:** installable, offline shell, light/dark, mobile-first, keyboard and screen-reader friendly.

## Quick start (local, no AWS needed)

Requires Node ≥ 22.

```sh
npm install
npm run seed -- --reset   # optional: dev-only sample accounts and content, clearly marked "[Dev sample]"
npm run dev               # API on http://localhost:8787, web on http://localhost:5173
```

Open http://localhost:5173 and sign in with any email. Local development sign-in sends no message and exists only when `STAGE=local`/`test`. To try moderation, make an account admin:

```sh
npm run grant-admin -w @fewblocksaway/api -- <username>
```

Local data lives in `.data/` (git-ignored). Delete it, or run `npm run seed -- --reset`, to start over.

| Command | What it does |
| --- | --- |
| `npm run dev` | API + web with hot reload |
| `npm test` | API integration tests (Vitest, in-memory table) |
| `npm run typecheck` | TypeScript across all workspaces |
| `npm run lint` | ESLint |
| `npm run build` | Lambda bundle (`apps/api/dist`) + web build (`apps/web/dist`) |
| `npm run e2e` | Playwright journeys (desktop and phone) against a throwaway local API on port 8790 and web on 5190. First run `npx playwright install chromium`, or set `PW_CHANNEL=msedge` to use an installed Edge. |
| `npm run load` | Read-path load test against the local API (see the [scaling plan](docs/architecture/scaling-plan.md)) |

## AWS

FewBlocksAway runs in its own account inside an AWS Organization, in one region.

| | |
| --- | --- |
| AWS Organization | One organization, all features enabled, service control policies (SCPs) on |
| Management account | Owns the organization: consolidated billing and SCPs. FewBlocksAway runs nothing here. |
| Account in use | A **dedicated FewBlocksAway member account**. It holds the account-wide resources (`envs/account`: GitHub OIDC provider, $50/month budget, Cost Anomaly Detection) and both environments. |
| Region | **`us-east-1` (N. Virginia)** for everything |
| Environments | `staging`: applied · `production`: planned, not applied |
| Access | Operators use the AWS CLI profile `persistora`; CI assumes a deploy role through GitHub OIDC, with no stored AWS keys |
| Account and organization IDs | Kept out of this public repository ([AGENTS.md](AGENTS.md) hard rule 2). Ask the owner. |

![FewBlocksAway AWS architecture](site/assets/aws-architecture.svg)

Details: [AWS architecture](docs/architecture/aws.md) · [Terraform README](infrastructure/terraform/README.md) · [AWS, domain and costs](docs/launch/aws-and-domain.md).

## Repository

```
apps/api          Hono API: modules, domain, store (DynamoDB + in-memory), Lambda + Node entry points
apps/web          React 19 + Vite + Tailwind 4 PWA
packages/shared   Zod schemas, constants, geohash and text helpers shared by both
infrastructure/   Terraform: environment module, staging/production/account roots
site/             Project website (plain HTML/CSS), published to GitHub Pages by .github/workflows/pages.yml
docs/             Product, architecture, security, operations, ADRs, runbooks, legal drafts
tests/load        Load test script
```

## Documentation

| Topic | Documents |
| --- | --- |
| Product | [PRD](docs/product/prd.md) · [Competitive analysis](docs/product/competitive-analysis.md) · [MVP prioritization](docs/product/mvp-prioritization.md) · [Launch readiness checklist](docs/launch/readiness-checklist.md) · [Launch plan v1](docs/launch/launch-plan-v1.md) · [Launch & growth](docs/growth/launch-plan.md) · [NC private beta](docs/growth/nc-private-beta.md) · [Roadmap](ROADMAP.md) · [Backlog](docs/backlog.md) |
| Architecture | [Overview](docs/architecture/overview.md) · [AWS architecture](docs/architecture/aws.md) · [Data model](docs/architecture/data-model.md) · [API spec](docs/api/api-spec.md) · [Scaling plan](docs/architecture/scaling-plan.md) · [Infrastructure assessment](docs/architecture/infrastructure-assessment.md) · [ADRs](docs/adr) |
| Security & ops | [Threat model](docs/security/threat-model.md) · [Beta security review](docs/security/beta-security-review.md) · [Cost estimate](docs/operations/cost-estimate.md) · [AWS, domain and costs](docs/launch/aws-and-domain.md) · [Runbooks](docs/runbooks) · [Terraform](infrastructure/terraform/README.md) |
| Legal (drafts, not in effect) | [Privacy](docs/legal/privacy-policy.md) · [Terms](docs/legal/terms-of-service.md) · [Community guidelines](docs/legal/community-guidelines.md) |

## What's verified

| Area | State |
| --- | --- |
| API behavior | ✅ Integration tests through HTTP with the in-memory table |
| Web app | ✅ Type-check and production build; flows checked by hand in a browser (desktop and mobile, light and dark) |
| Landing page and signup modes | ✅ Integration tests (`apps/api/test/beta.test.ts`, `event-signup.test.ts`); checked in a browser against the local API in invite and open mode (desktop and 375 px). Staging shows the open-mode page. |
| Local end-to-end flows | ✅ 2026-12-14: onboarding and age gate, return to a shared activity after sign-up, activities, posts with images (metadata stripped), private circles, blocks, reports, export and deletion, against the local API (dev sign-in). See the [checklist](docs/launch/readiness-checklist.md#1-passed). |
| Browser journeys (Playwright) | ✅ 2026-12-15: 16 passed (8 journeys × desktop and phone) locally in Microsoft Edge (`PW_CHANNEL=msedge`): the earlier six plus organizer announcement, co-organizer and duplicate, and a private-circle invite link. The CI job passed on the `main` merge of PR #30. |
| Lighthouse (mobile, local production build) | ✅ 2026-12-14: landing 92 performance, 100 accessibility, 100 best practices, 100 SEO (LCP 2.6 s); `/privacy` 91/100/100/100. Staging landing before this change: 97/96/96/66 (SEO low because staging is `noindex`). |
| Local load | ✅ ~1.6–1.8k req/s on one process, p95 8 ms at concurrency 10 (application layer only). Re-run 2026-12-14 on a busy machine: 825 req/s, p95 19 ms, 0 errors. |
| DynamoDB adapter, Cognito sign-in, Lambda in AWS | 🟡 On staging (2026-12-14), Google sign-in with an existing account, the signed-in Home, Explore and activity details worked, so the DynamoDB adapter serves reads. **Not verified yet:** a brand-new account, email/password sign-up and password reset, writes (activities, posts, circles, media through CloudFront), signed-in load, and alarm email delivery. |
| Staging operations drills | ✅ 2026-12-14, owner-approved: the alarm action fires, an API rollback takes about 5 s, and a PITR restore took about 4 minutes and matched the live table. ❌ At 100 req/s, requests are throttled: staging's API Gateway limit is 10 req/s, and the AWS account's Lambda concurrency quota is 10 (shared with the future production). See the [checklist](docs/launch/readiness-checklist.md#2b-failed-not-fixed-owner-decisions). |
| Security headers, CORS, `noindex` on staging | ✅ Checked 2026-12-14 ([checklist](docs/launch/readiness-checklist.md#staging-read-only-2026-12-14)) |
| Terraform | 🟡 `envs/staging` rebuilt under the new name with `manage_dns` on (2026-12-13: 67 added, 46 destroyed). `envs/account` applied 2026-12-11; its budget and cost-anomaly resources still carry the pre-rename names. `envs/production` planned read-only (51 creates), not applied. |
| Staging deploy | ✅ A manual deploy to the rebuilt staging passed on 2026-12-13, API smoke test included. Pushes to `main` deploy to staging after CI passes. |
| Project website | ✅ Published to GitHub Pages; home and architecture pages load with no console errors |

## Next phases

Each phase starts when the previous one's exit criteria are met; the [roadmap](ROADMAP.md) has the details. The proposed timing comes from the draft [launch plan v1.2](docs/launch/launch-plan-v1.md), which the owner has not approved, so no date is promised.

| Phase | State | Proposed timing | Scope |
| --- | --- | --- | --- |
| 0. Foundation | ✅ Done | | Monorepo, API, PWA, tests, docs, Terraform and CI. The full product runs locally. |
| 1. Staging | 🟡 In progress | Dec 2026 | Domain, identity providers, a working staging deploy, and verification of every AWS path. |
| 2. Private beta in the Triangle | ⬜ Next | Jan–Mar 2027 | Legal review, support mailboxes, production apply (with approval). A private alpha with one local group, then an invite-only beta with real organizers across Morrisville, Cary, Apex, Raleigh, Durham and RTP ([plan](docs/growth/nc-private-beta.md)). Recurring activities and waitlists are built; email reminders and Open Graph share images remain. Exit: ≥ 20 activities a week reaching ≥ 2 participants, and week-4 retention ≥ 20 %. |
| 3. Public launch in the Triangle | ⬜ | Apr 2027 | Open signup, city pages and referral links, local partnerships, circle-moderator tools and co-hosts. Decide Cognito vs. first-party auth before 10k monthly active users. |
| 4. Expand | ⬜ | From May 2027 | One adjacent metro at a time, chosen by organic signups, with the [scaling work](docs/architecture/scaling-plan.md) it needs. Direct messages only with reporting, rate limits and a safety review. Native wrappers only if PWA limits hurt retention. |

### Up next (Phase 1)

Steps marked **owner** change GitHub settings, DNS or AWS and need the owner's explicit approval ([AGENTS.md](AGENTS.md) hard rule 1).

1. ✅ **Turn on GitHub Pages** (done 2026-12-13): source GitHub Actions; the repository's website link points to the site.
2. ✅ **Decide the domain** (done 2026-12-13): `fewblocksaway.persistoralab.com` for now, in the `persistoralab.com` zone the account already has. `fewblocksaway.com` follows once AWS Support or another registrar lets it be registered. The [cutover steps](docs/launch/aws-and-domain.md#cutover-once-the-domain-is-controlled) point the app, API and sign-in at a domain.
3. ✅ **Rebuild staging** (done 2026-12-13, with the owner's approval): `envs/staging` re-created under the new name with `manage_dns = true` and `SIGNUP_MODE=invite`. Staging is at `https://staging.fewblocksaway.persistoralab.com`, the API at `api.staging.…` and sign-in at `auth.staging.…`. The deploy role trusts the renamed repository, the GitHub `staging` environment variables point at the new resources, and a deploy passed. Staging data started empty (it held no accounts).
4. **Confirm the staging alarm email** (owner): the rebuild created a new SNS email subscription, still `PendingConfirmation` on 2026-12-14; accept it from the inbox, or alarms send nothing.
5. **Rename the account-wide resources** (owner): plan and apply `envs/account` so the budget, cost-anomaly monitor and its subscription take the new name. Also move the Terraform state to a bucket and keys with the new name (`terraform init -migrate-state`). Until then, `backend.hcl` must use the existing pre-rename state keys (ask the owner), not the keys in `backend.hcl.example`: a fresh key starts from empty state and would plan to create everything twice.
6. 🟡 **Google and Apple sign-in** (owner). Google is configured on staging, with open signup ([runbook](docs/runbooks/google-event-signup.md)); sign-in with an existing account worked on 2026-12-14. Apple is not configured.
7. **Verify in staging:** new-account and email sign-in, password reset, writes through the DynamoDB adapter, media upload through CloudFront, alarm email delivery, and signed-in load. Headers, CORS, `noindex`, the alarm action, the API rollback drill and the restore drill are done. The load target (p95 < 300 ms at 100 req/s) first needs a higher Lambda concurrency quota and throttle settings to match (owner). Evidence and the approval-ready plans are in the [launch readiness checklist](docs/launch/readiness-checklist.md).
8. **Review** the [launch plan](docs/launch/launch-plan-v1.md) and the [draft messages](docs/launch/messages-draft.md) (owner).
9. **Legal and mailboxes** (owner, before anyone beyond testers): legal review of the privacy policy, terms and guidelines, and working support, privacy and safety mailboxes. The drafts name addresses on `fewblocksaway.com`, which is not registered, so they cannot receive mail yet.

Phase 1 is done when step 7 is verified. The matching issues are drafted, not filed, in the [backlog](docs/backlog.md) under "Milestone: Staging".

## Security

Please report vulnerabilities privately; see [SECURITY.md](SECURITY.md).

## License

[Apache License 2.0](LICENSE). Copyright 2026 Persistora Labs. See [NOTICE](NOTICE).
