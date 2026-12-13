# FewBlocksAway

**Find your people. Near you.**

FewBlocksAway is a free, location-aware community for meeting people close by: pickup games, hikes, coding nights, parents' coffee mornings, and the circles that form around them. It is private by design: no one sees your coordinates, your movements or your exact distance.

Built by [Persistora Labs](https://github.com/Persistora-Labs).

| | Address | State (2026-12-13) |
| --- | --- | --- |
| Project website (GitHub Pages) | [persistora-labs.github.io/fewblocksaway](https://persistora-labs.github.io/fewblocksaway/) | ✅ Live since 2026-12-13. Built from [`site/`](site) by the [Pages workflow](.github/workflows/pages.yml) on each push to `main` that changes it. |
| App domain (interim) | `fewblocksaway.persistoralab.com`, with `api.` and `auth.` in front for the API and sign-in; staging at `staging.fewblocksaway.persistoralab.com` | Decided 2026-12-13. The DNS zone is ready, but **not pointed at the app yet**: that takes a Terraform apply with `manage_dns`, with the owner's approval. Until then the app runs on AWS default hostnames. |
| Planned domain | `fewblocksaway.com` | Available, but Route 53 rejected its registration twice on 2026-12-13; it waits on AWS Support or another registrar. |
| Source code | [github.com/Persistora-Labs/fewblocksaway](https://github.com/Persistora-Labs/fewblocksaway) | Public, [Apache-2.0](LICENSE) |

> **Status: pre-launch, Phase 1 (staging).** The full product runs locally and is covered by tests. A staging environment exists; production does not. See [what's verified](#whats-verified) and the [next phases](#next-phases).

## Features

- **Activities:** create, join or leave; spots limit; discussion; cancel. "Happening near you" leads the home screen.
- **Feeds:** Nearby, Following, For you (shared interests), Trending, Global. Posts support images, hashtags, reactions, comments and saves.
- **Circles:** public, or private with approval; owners/moderators; rules; circle posts and activities.
- **Discovery:**
  - Radius 1–100 mi (or km) or Global.
  - Search across activities, circles, people and #tags.
  - People near you (mutual opt-in, ≤ 25 mi).
  - City landing pages.
- **Invite-only beta:** invite links with use limits and expiry, a privacy-minimal waitlist, and admin tools to issue and revoke invites.
- **Safety:** 18+, block, report, auto-hide after 3 reports, moderation queue, emergency takedown, audit log, rate limits.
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
| Product | [PRD](docs/product/prd.md) · [Competitive analysis](docs/product/competitive-analysis.md) · [MVP prioritization](docs/product/mvp-prioritization.md) · [Launch plan v1](docs/launch/launch-plan-v1.md) · [Launch & growth](docs/growth/launch-plan.md) · [Roadmap](ROADMAP.md) · [Backlog](docs/backlog.md) |
| Architecture | [Overview](docs/architecture/overview.md) · [AWS architecture](docs/architecture/aws.md) · [Data model](docs/architecture/data-model.md) · [API spec](docs/api/api-spec.md) · [Scaling plan](docs/architecture/scaling-plan.md) · [Infrastructure assessment](docs/architecture/infrastructure-assessment.md) · [ADRs](docs/adr) |
| Security & ops | [Threat model](docs/security/threat-model.md) · [Cost estimate](docs/operations/cost-estimate.md) · [AWS, domain and costs](docs/launch/aws-and-domain.md) · [Runbooks](docs/runbooks) · [Terraform](infrastructure/terraform/README.md) |
| Legal (drafts, not in effect) | [Privacy](docs/legal/privacy-policy.md) · [Terms](docs/legal/terms-of-service.md) · [Community guidelines](docs/legal/community-guidelines.md) |

## What's verified

| Area | State |
| --- | --- |
| API behavior | ✅ Integration tests through HTTP with the in-memory table |
| Web app | ✅ Type-check and production build; flows checked by hand in a browser (desktop and mobile, light and dark) |
| Landing page and invite-only signup | ✅ Integration tests (`apps/api/test/beta.test.ts`); checked by hand in a browser against the local API in invite mode (desktop and 375 px) |
| Local load | ✅ ~1.6–1.8k req/s on one process, p95 8 ms at concurrency 10 (application layer only) |
| DynamoDB adapter, Cognito sign-in, Lambda in AWS | ⬜ Not yet run; first job in staging |
| Terraform | 🟡 `envs/account` and `envs/staging` applied (state dated 2026-12-11); `envs/production` planned read-only (51 creates), not applied |
| Staging deploy from `main` | ❌ Fails at AWS sign-in since the rename (2026-12-13): the deploy role does not trust the renamed repository yet. Fixed by the staging rebuild in [Phase 1](#up-next-phase-1). |
| Project website | ✅ Published to GitHub Pages; home and architecture pages load with no console errors |

## Next phases

Each phase starts when the previous one's exit criteria are met; the [roadmap](ROADMAP.md) has the details. The proposed timing comes from the draft [launch plan v1.1](docs/launch/launch-plan-v1.md), which the owner has not approved, so no date is promised.

| Phase | State | Proposed timing | Scope |
| --- | --- | --- | --- |
| 0. Foundation | ✅ Done | | Monorepo, API, PWA, tests, docs, Terraform and CI. The full product runs locally. |
| 1. Staging | 🟡 In progress | Dec 2026 | Domain, identity providers, a working staging deploy, and verification of every AWS path. |
| 2. Private beta in the Triangle | ⬜ Next | Jan–Mar 2027 | Legal review, support mailboxes, production apply (with approval). A private alpha with one local group, then an invite-only beta with real organizers in Morrisville and Cary. Email reminders, recurring activities, Open Graph share images. Exit: ≥ 20 activities a week reaching ≥ 2 participants, and week-4 retention ≥ 20 %. |
| 3. Public launch in the Triangle | ⬜ | Apr 2027 | Open signup, city pages and referral links, local partnerships, circle-moderator tools, waitlists and co-hosts. Decide Cognito vs. first-party auth before 10k monthly active users. |
| 4. Expand | ⬜ | From May 2027 | One adjacent metro at a time, chosen by organic signups, with the [scaling work](docs/architecture/scaling-plan.md) it needs. Direct messages only with reporting, rate limits and a safety review. Native wrappers only if PWA limits hurt retention. |

### Up next (Phase 1)

Steps marked **owner** change GitHub settings, DNS or AWS and need the owner's explicit approval ([AGENTS.md](AGENTS.md) hard rule 1).

1. ✅ **Turn on GitHub Pages** (done 2026-12-13): source GitHub Actions; the repository's website link points to the site.
2. ✅ **Decide the domain** (done 2026-12-13): `fewblocksaway.persistoralab.com` for now, in the `persistoralab.com` zone the account already has. `fewblocksaway.com` follows once AWS Support or another registrar lets it be registered. The [cutover steps](docs/launch/aws-and-domain.md#cutover-once-the-domain-is-controlled) point the app, API and sign-in at a domain.
3. **Rebuild staging** (owner): its AWS resources still carry the pre-rename names. Plan and apply `envs/staging` so they take the new name, the deploy role trusts the renamed repository, the API gets `SIGNUP_MODE=invite`, and staging moves to `staging.fewblocksaway.persistoralab.com` (`manage_dns = true`). Then re-run the deploy workflow.
4. **Configure Google and Apple sign-in** in Cognito (owner).
5. **Verify in staging:** Cognito sign-in, the DynamoDB adapter, media upload through CloudFront, CSP and security headers, alarms, the load test (p95 < 300 ms at 100 req/s) and a point-in-time restore drill. Record the evidence in the repository.
6. **Review** the [launch plan](docs/launch/launch-plan-v1.md) and the [draft messages](docs/launch/messages-draft.md) (owner).

Phase 1 is done when step 5 is verified. The matching issues are drafted, not filed, in the [backlog](docs/backlog.md) under "Milestone: Staging".

## Security

Please report vulnerabilities privately; see [SECURITY.md](SECURITY.md).

## License

[Apache License 2.0](LICENSE). Copyright 2026 Persistora Labs. See [NOTICE](NOTICE).
