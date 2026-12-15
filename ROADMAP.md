# Roadmap

Dates are not promised; each phase starts when the previous phase's exit criteria are met.

The beta launch itself (local readiness → private alpha → invite-only beta → public Triangle launch → expansion) is planned in detail in [launch plan v1](docs/launch/launch-plan-v1.md), which is awaiting the owner's review. What is verified today, what is not, and the owner gates before any launch are in the [launch readiness checklist](docs/launch/readiness-checklist.md) (2026-12-14: no launch yet).

## Phase 0 — Foundation ✅ (local)

- Monorepo, shared schemas, API modules, web PWA, tests, docs, Terraform (written, not applied), CI.
- Exit: full product runs locally; 47 API integration tests pass; production build passes; flows checked in a browser.

## Phase 1 — Staging 🟡 (in progress)

1. ✅ Decide the domain: `fewblocksaway.persistoralab.com` for now (2026-12-13). `fewblocksaway.com` was chosen, but Route 53 rejected its registration twice; it follows once AWS Support or another registrar lets it be registered (see [AWS, domain and costs](docs/launch/aws-and-domain.md#domain-and-dns)).
2. ✅ Decide where to run: a dedicated FewBlocksAway member account in the AWS Organization holds both environments ([AWS architecture](docs/architecture/aws.md)).
3. ✅ With approval, apply `envs/account`: budget, anomaly detection, GitHub OIDC (2026-12-11). Still to do, with approval: re-apply it so the budget and cost-anomaly resources take the new name, and move the Terraform state to a bucket and keys with the new name.
4. ✅ With approval, rebuild `envs/staging` under the new name on `staging.fewblocksaway.persistoralab.com` (2026-12-13: 67 added, 46 destroyed). The deploy role trusts the renamed repository again.
5. 🟡 Configure the Google and Apple identity providers. Google is configured on staging, together with open signup for testers ([runbook](docs/runbooks/google-event-signup.md)); sign-in with an existing account worked on 2026-12-14. Apple is not configured.
6. ✅ Run the deploy workflow to staging (2026-12-13, smoke test passed).
7. ✅ With approval, turn on GitHub Pages (Source: GitHub Actions): the [project website](https://persistora-labs.github.io/fewblocksaway/) publishes from `site/` (live since 2026-12-13).
8. Verify in staging ([evidence and plans](docs/launch/readiness-checklist.md)):
   - Cognito sign-in: 🟡 Google with an existing account works; a new account, email/password and password reset are not verified;
   - DynamoDB adapter: 🟡 reads work; writes not verified;
   - media upload through CloudFront: not verified;
   - ✅ CSP and security headers, CORS and `noindex` (2026-12-14);
   - alarms: 🟡 six alarms exist and the alarm action works (tested 2026-12-14); the email subscription is unconfirmed, so none is delivered;
   - the load test (p95 < 300 ms at 100 req/s): ❌ throttled at 10 req/s by the staging API limit and the account's Lambda concurrency quota of 10; 8 req/s passed (p95 221 ms). Needs a quota increase and throttle decision (owner);
   - ✅ PITR restore drill (about 4 minutes) and API rollback drill (about 5 s), 2026-12-14.
   - Write paths (idempotent create, concurrent joins, waitlist promotion, unauthorized organizer actions, recurring create and cancel, media upload with GPS stripped, account deletion): an opt-in script is ready (`tests/staging/verify.mjs`, passed 9/9 against a local API on 2026-12-15) and needs the owner's approval and three synthetic test accounts to run on staging.

Exit: everything above verified, with the evidence recorded in the repo.

## Phase 2 — Private beta in the Triangle

- Legal review of the terms, privacy policy and guidelines; set up support/privacy/safety mailboxes on a domain we control (the drafts name `fewblocksaway.com` addresses, which cannot receive mail while that domain is unregistered).
- Production apply and deploy, with approval.
- Invite 20–40 real organizers of existing groups in Cary, Morrisville, Raleigh, Durham, Apex and RTP. Their real recurring activities are the launch content.
- Ship the "should have" items: email reminders (SES, needs approval), Open Graph share images (the preview pages exist; a generated image per activity does not), and the remaining admin metrics (D7/D30, referral conversion, weekly reports). ✅ Built 2026-12-14: recurring activities, waitlists, organizer edits, saved activities, calendar files, messaging-app share links, quick-start templates. ✅ Built 2026-12-15 (local, not deployed): in-app notifications with preferences and reminders (schedule off by default), explainable Home discovery, link previews, circle invite links, co-organizers, announcements, self-confirmed attendance, organizer stats, duplicate, admin overview from counters (including activities reaching 2 people), in-app feedback, time-zone-safe recurrence.
- Follow the [North Carolina private-beta plan](docs/growth/nc-private-beta.md): 100 genuine members through real local groups.

Exit: ≥ 20 activities/week reaching ≥ 2 participants, and week-4 retention ≥ 20 %.

## Phase 3 — Public launch (Triangle)

- City pages and referral links in organizer outreach; local partnerships (rec centers, libraries, universities).
- Circle-moderator tools (✅ invite links and co-hosts built 2026-12-15), ✅ QR codes for share and invite links (2026-12-15), web push.
- Decide on Cognito tier vs. first-party auth before 10k MAU.

## Phase 4 — Expand

- Second and third metros, chosen by organic sign-ups visible in city analytics.
- Following-feed fan-out on write, sharded global streams, thumbnails (see [scaling plan](docs/architecture/scaling-plan.md)).
- Direct messages, only with reporting, rate limits and a safety review in place.
- Native app wrappers if PWA limits (push on iOS, background) hurt retention.
