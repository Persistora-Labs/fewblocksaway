# Launch readiness checklist

Audit of `main` at `1fd12b6` plus the fix in this change, run on **2026-12-14**. Every line says
what was checked and how. Nothing here is marked passed without a test run, a build, a browser
check or a read-only inspection; everything else is listed as untested or as an owner gate.

**Recommendation: no launch yet.** Staging is a working open beta for testers, and the code is
in good shape. Production does not exist, though, the legal texts are unreviewed drafts that
say they are "not yet in effect", the contact mailboxes they name are on a domain nobody controls,
alarms notify nobody, and the AWS account can run only **10 API invocations at once** (its
Lambda concurrency quota), shared by staging and the future production. Keep staging as a tester
beta; do not invite the public, and do not create production, until the owner gates in
[section 4](#4-owner-gates) are closed.

## Environments and signup mode

| | Staging | Production |
| --- | --- | --- |
| Address | `staging.fewblocksaway.persistoralab.com` (API `api.staging.…`, sign-in `auth.staging.…`) | `fewblocksaway.persistoralab.com`, **not created**: the name does not resolve (checked 2026-12-14) |
| Signup mode | **`open`** on the Lambda `live` alias (read-only check, 2026-12-14). The landing page shows "Open beta" because it follows `GET /v1/signup`, which returns `{"mode":"open"}`. | **`invite`**: the Terraform default and `terraform.tfvars.example`; a deployed API with no value also falls back to `invite`. Opening it needs the owner's approval ([beta access](../runbooks/beta-access.md#opening-signup-phase-4)). |
| Sign-in | Cognito with email and **Google**; the app client allows both. Email goes out through `COGNITO_DEFAULT`. | Not created. Plan: SES for Cognito email (`cognito_email_from`), Google, optionally Apple. |
| Data | Disposable: a rebuild starts empty; no deletion protection. PITR on. | Deletion protection on for DynamoDB and Cognito by default; PITR on. |
| Indexing | `X-Robots-Tag: noindex, nofollow` on every web response | Indexable (no `noindex`) |
| Purpose | Testers who know their data may be wiped | Real members, once the gates below are closed |

This audit did not change either environment's signup mode or any other setting.

## 1. Passed

### Code health (local, 2026-12-14)

| Check | Result |
| --- | --- |
| `npm test` | ✅ 114 tests in 14 files passed (113 before this change, plus one new block test) |
| `npm run typecheck` | ✅ passed |
| `npm run lint` | ✅ passed |
| `npm run build` | ✅ Lambda bundle and web build passed |
| CI, CodeQL and Deploy on `main` at `1fd12b6` | ✅ all passed (GitHub Actions) |
| Open code-scanning and Dependabot alerts | ✅ none; secret scanning and push protection on; `main` has an active ruleset |

### Private-beta meetups change (`feat/private-beta-meetups`, local, 2026-12-14)

| Check | Result |
| --- | --- |
| `npm run typecheck`, `npm run lint`, `npm run build` | ✅ passed |
| `npm test` | ✅ 132 tests in 18 files passed (114 on `main`; the new tests are in `meetups.test.ts`, `security-beta.test.ts`, `calendar.test.ts` and `share.test.ts`) |
| `npm run e2e` (Playwright, Edge channel) | ✅ 12 passed in 39–47 s: 6 journeys × desktop and Pixel 7 sizes. Sign-up → onboarding → first published activity took 4–5 s of scripted time, under the 60 s target. |
| Terraform `fmt -check` and `validate` (`account`, `staging`, `production`, `-backend=false`) | ✅ passed; nothing planned or applied |
| Lighthouse 12, mobile, local production build (`vite preview`, uncompressed) | ✅ landing **92 / 100 / 100 / 100** (performance / accessibility / best practices / SEO), LCP 2.6 s, TBT 200 ms, CLS 0; `/privacy` 91 / 100 / 100 / 100 |
| Lighthouse, staging landing (before this change) | 97 / 96 / 96 / 66 (SEO low only because staging sends `noindex`); LCP 1.9 s |
| Browser: template → weekly series → publish; share sheet; Home "Your plans" at 375 px; Explore empty state in dark mode at 375 px | ✅ built-in browser against the local API |
| Local load, concurrency 10 for 20 s | ✅ 825 req/s, 0 errors, p95 19.3–19.5 ms (busy machine; see the [scaling plan](../architecture/scaling-plan.md#measured-baseline-local)) |

### Flows, against the local API (dev sign-in, in-memory store, dev-only test accounts)

A scripted probe through HTTP plus browser checks in the built-in browser, desktop and 375 px.

| Flow | Result |
| --- | --- |
| New account → profile → interests → area → privacy → terms | ✅ browser |
| Age gate: under 18 refused; the same account cannot retry with an adult date; a future date asks to be corrected | ✅ browser and probe |
| Shared activity, signed out → **Join activity** → sign-in → first-time setup → back on the same activity, not yet joined | ✅ browser (375 px), dev sign-in only |
| Activities: create, join, capacity (`activity_full`), leave frees the spot, discussion, cancel | ✅ probe |
| Posts: image upload, reaction; another member's image cannot be attached | ✅ probe |
| Media: EXIF/GPS stripped from stored JPEG; SVG and oversize uploads refused | ✅ probe and integration tests |
| Circles: private circle join is pending, pending member cannot read posts, approval grants access | ✅ probe |
| Blocking: posts, activities, joins, feeds and people discovery hidden both ways | ✅ probe and tests |
| Blocking: the blocked person sees "Profile not found" on the blocker's profile | ✅ **after the fix in this change** (see [section 2](#2-failed-and-fixed)) |
| Reports: three reporters auto-hide a post; duplicates deduplicated; own content cannot be reported; non-admins refused the moderation queue | ✅ probe and tests |
| Location privacy: no `lat`/`lng` fields in any of 41 responses; another member's profile and activity views carry no cell, only a distance bucket ("Within 10 mi") | ✅ probe |
| Data export: own data, no coordinates | ✅ probe; Export button present in Settings |
| Account deletion: wrong confirmation refused; profile, participations and comments gone; old token rejected | ✅ probe; Delete flow present in Settings |
| Mobile layout at 375 px: Home, Explore, Create, Circles, Me, Settings, Notifications, activity, circle, privacy, terms, guidelines, city page | ✅ no page-level horizontal overflow |
| PWA: manifest (standalone, 4 icons, `start_url=/?source=pwa`) locally and on staging; `sw.js` served on staging | ✅ fetched |

### Staging, read-only (2026-12-14)

| Check | Result |
| --- | --- |
| Signed-out landing, city listing, Google sign-in with an existing account, signed-in Home, Explore, activity details | ✅ observed by the owner on 2026-12-14 (not re-run here: it needs the owner's Google account) |
| `GET /v1/health` | ✅ `{"ok":true}` |
| Web security headers | ✅ CSP (`script-src 'self'`, `frame-ancestors 'none'`, `connect-src` limited to the API and sign-in hosts), HSTS 2 years, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` |
| API security headers | ✅ `default-src 'none'` CSP, HSTS with preload, `nosniff`, `Cache-Control: no-store`, COOP, CORP |
| CORS | ✅ the staging origin is allowed; an unknown origin's preflight gets no `Access-Control-Allow-Origin`. `http://localhost:5173` is also allowed, by design for staging only (`local_dev_origins`; production sets `[]`). |
| Search engines | ✅ `X-Robots-Tag: noindex, nofollow` on web responses. `robots.txt` allows the public pages, so crawlers can read the `noindex`. |
| Auth guards | ✅ unauthenticated writes return `401`; the dev sign-in route does not exist (`404`) |
| Media path | ✅ unknown keys `404`; traversal-looking paths fall back to the app's HTML, not to files |
| Cognito | ✅ providers `COGNITO` and `Google`; code flow only; user-existence errors prevented; callbacks are staging and localhost only |
| Backups | ✅ DynamoDB PITR enabled, 35-day window |
| Rollback readiness | ✅ the Lambda keeps published versions (5–8 present) behind the `live` alias; the deploy workflow rolls the alias back on a failed smoke test |
| Alarms | ✅ six alarms exist and are `OK`: API 5xx, errors, p95 duration, throttles, DynamoDB throttles/errors, purge DLQ |

### Staging, owner-approved checks (2026-12-14, UTC)

Approved by the owner in the conversation on 2026-12-14. Each changed staging only, and each was put back.

| Check | Result |
| --- | --- |
| Alarm action | ✅ `set-alarm-state` put `fewblocksaway-staging-api-errors` in `ALARM` at 14:15:38; CloudWatch recorded "Successfully executed action" on the staging alarm topic at 14:15:39; the alarm returned to `OK` by itself at 14:17:08. **Email delivery is not verified**: the only subscription is still `PendingConfirmation`. |
| API rollback drill | ✅ `live` moved 8 → 7 → 8. Each alias update took about 1.3 s; `GET /v1/health` answered `200` on both versions (first request after each move about 1.7 s, a cold start; then 0.13–0.30 s). About 5 s end to end. `live` is back on 8 and `GET /v1/signup` still returns `open`. |
| Load within the staging throttle | ✅ 8 req/s for 60 s on signed-out reads (global feed, signup mode, health): 481 requests, all `200`, p50 124 ms, **p95 221 ms**, p99 302 ms (global feed alone: p95 257 ms). Staging has no public posts, so the feed query returned no items; signed-in feeds were not exercised (no test-account tokens). |
| PITR restore drill | ✅ Restored `fewblocksaway-staging` as of 14:11:31 into `fewblocksaway-staging-restore-202612141416`: requested 14:16:31, `ACTIVE` by 14:20:49 (**about 4 minutes**). Same 18 items with the same breakdown by item type, all 5 GSIs present, on-demand billing. TTL and PITR were **not** carried over (both `DISABLED`), as the [runbook](../runbooks/data-restore.md) warns. Only item types were compared, not personal fields. With the owner's separate approval, the restored table was deleted at 14:28:03; the live table was untouched. |
| Alarms detect real trouble | ✅ the 100 req/s run below put `api-5xx` and `api-throttles` into `ALARM` within about a minute, and both returned to `OK` by 14:28. Nobody was notified (unconfirmed subscription). |

## 2. Failed (and fixed)

| Defect | Evidence | Fix |
| --- | --- | --- |
| **A blocked person could open the blocker's profile and was told "You blocked this account", with an Unblock option.** This revealed the block, put it on the wrong person, and broke "two-way blocks hide each party everywhere" ([threat model](../security/threat-model.md)). `GET /v1/users/:username` returned `200` with `isBlocked: true` to the blocked side. | Local probe and browser screenshot, 2026-12-14 | The person who was blocked now gets `404 Profile not found` on the profile and its posts and activities. `isBlocked` means only "you blocked them", so a mutual block still lets each side unblock. Test: `apps/api/test/safety.test.ts` ("hides the blocker's profile…"), which fails without the fix. |
| **Three brand-new accounts could hide any post or activity by reporting it**, and hide it again after a moderator restored it. | Code review, 2026-12-14; regression tests fail on `main` | Only reporters at least 24 hours old count towards auto-hide; content a moderator cleared is not auto-hidden again. Tests: `apps/api/test/security-beta.test.ts`. See the [security review](../security/beta-security-review.md). |
| **A circle moderator could remove other moderators.** | Code review; regression test fails on `main` | Only the owner can remove a moderator. Same test file. |
| **Light-mode text contrast below WCAG AA** (brand teal 4.2–4.4:1, marigold 4.3:1, secondary grey 4.0–4.3:1). | Lighthouse color-contrast audit, local build | Darker tokens in `apps/web/src/styles.css`; Lighthouse accessibility 100. The PWA manifest and `site/` keep the original teal (not text). |

## 2b. Failed, not fixed (owner decisions)

| Finding | Evidence | What it needs |
| --- | --- | --- |
| **The roadmap target, p95 < 300 ms at 100 req/s, cannot be met as configured.** At 100 req/s for 60 s (6,001 requests from one client), only 602 got `200`; 5,369 got `429` and 30 got `503`. | Load run 14:16:49–14:17:49 UTC. The `429`s are API Gateway's default-route throttle, **10 req/s steady, burst 20** on staging (`api_throttling_*` in `envs/staging`); production's defaults are 50 req/s, burst 100. The `503`s match 30 Lambda throttles at 14:16 while concurrency peaked at exactly 10. | Owner: decide the launch throughput target and set the throttles to match. |
| **Lambda concurrency quota is 10 for the whole account** (`ConcurrentExecutions: 10`, quota `L-B99A9384` = 10, adjustable; no increase requested). Staging and production share it. | `aws lambda get-account-settings`, `service-quotas get-service-quota` (read-only) | Owner: request an increase in Service Quotas (for example to 1,000) before production. See [plan 7](#5-plans-ready-for-approval). |

## 3. Untested

These were not verified in this audit. Do not describe them as working.

| Item | Why not | How to close it |
| --- | --- | --- |
| **New-account** signup on staging (Google or email) | Needs a consenting test identity; creating it creates a real account (owner approval) | Two consenting Google accounts, as in the [Google signup runbook](../runbooks/google-event-signup.md#verify-with-two-real-consenting-google-accounts) |
| **Email/password** sign-up, verification code and **password reset** on staging | Needs a test inbox; sends email through Cognito's default sender | One test inbox, with approval. Note `COGNITO_DEFAULT` has a low daily email limit; production needs SES. |
| Return-to-activity through **real Google/Cognito** | Only exercised with local dev sign-in | Same two-account runbook |
| Apple sign-in | Not configured | Owner decides whether it is needed for the beta |
| Activity, post, circle, media, block, report and moderation flows **on staging** (DynamoDB adapter, S3/CloudFront media) | Each writes real data under someone's account | Run the local probe's steps on staging with approved test accounts, then delete them |
| Media upload and serving **through CloudFront** | As above | As above |
| Admin moderation (resolve, restore, suspend, emergency takedown) in a browser | Covered by integration tests only | Click through `/admin` with an admin test account |
| PWA install and offline shell on a real phone (iOS Safari, Android Chrome) | No device | Install from staging on one iPhone and one Android phone |
| Signed-in load (nearby feed, activities rail, interest feed) on staging | Needs Cognito tokens of test accounts | With test accounts: `BASE=… TOKENS=… npm run load`, after the quota and throttle decisions |
| Alarm **email delivery** | The subscription is unconfirmed (below); the alarm action itself works | Confirm it, then repeat the alarm test |
| Web rollback (re-running the deploy workflow on an older commit) | Not drilled; the API rollback was | Re-run *Deploy* for the previous good commit once, on staging |
| The new **e2e CI job** | Added in this change; GitHub Actions has not run it yet | Watch the first run on the pull request |
| Waitlists, recurring series, saves and edits **on staging** (DynamoDB transactions with the real adapter) | Integration tests use the in-memory table, which implements the same conditions; not run against DynamoDB | After deploy, with approved test accounts: fill an activity, waitlist, leave, check promotion |
| Dark mode and keyboard/screen-reader pass in this audit | Not repeated here | A short manual pass before inviting people |
| Write paths on staging: idempotent create, **concurrent joins**, waitlist promotion, unauthorized organizer actions, recurring create and cancel, media upload with GPS stripped and served through CloudFront, account deletion | Needs three synthetic test accounts and owner approval (writes to staging) | `node tests/staging/verify.mjs --base https://staging… --confirm-writes` with `TOKENS` and `MEDIA_HOST`; add `--delete-third-account` to cover deletion. Passed 9/9 against a local API on 2026-12-15 (concurrent joins: one `200`, one `409`; GPS text chunk stripped; deleted account then `401`). |
| Notifications, reminders, discovery, previews, invites, organizer tools **on staging** (branch `feat/notifications-discovery-growth`) | Not deployed. The reminder schedule and `/s/*` CloudFront route are off by default and need a Terraform apply. | After merge and deploy: run the verify script, then enable `reminders_enabled` and `share_previews_enabled` with approval and check one reminder and one WhatsApp preview. |
| Cognito **token refresh** on staging | Needs a signed-in session older than the access-token lifetime (1 h) | Sign in with a test account, wait over an hour with the tab open, confirm requests still succeed |

## 4. Owner gates

Only the owner can close these. None of them may be marked done by changing text.

| Gate | State on 2026-12-14 | Blocks |
| --- | --- | --- |
| **Legal review** of the [privacy policy](../legal/privacy-policy.md), [terms](../legal/terms-of-service.md) and [community guidelines](../legal/community-guidelines.md) | Drafts. The privacy policy and terms say "not yet in effect"; governing law, dispute resolution, liability limits and the operating entity are open. Meanwhile signup asks people to "agree to the Terms". | Any launch beyond testers |
| **Approved policy text** published in the app (version, effective date) | Not done; `/privacy` and `/terms` show the drafts | Any launch beyond testers |
| **Working support, privacy and safety mailboxes** | Not set up. The drafts name `privacy@fewblocksaway.com` and `legal@fewblocksaway.com`, but `fewblocksaway.com` is not registered, so those addresses cannot receive mail. Choose addresses on a domain you control (for example under `persistoralab.com`), set them up, test them, then update the texts. | Any launch beyond testers; data-rights requests |
| **Alarm email** | The staging SNS email subscription is `PendingConfirmation`, so alarms notify nobody (the alarm action itself was verified 2026-12-14) | Relying on staging alarms; repeat for production |
| **Lambda concurrency quota** | 10 for the account, shared by staging and production | Production, and any real load |
| **API throttle settings** | Staging 10 req/s (burst 20); production default 50 req/s (burst 100); the roadmap's load target is 100 req/s | Choosing the throughput the launch must carry |
| **Production** apply and first deploy | Not applied. Needs: tfvars (alarm email, `cognito_email_from` with SES, Google client), GitHub `production` environment with required reviewers (it does not exist yet), plan → approve → apply → deploy | Launch |
| **Production signup mode** | `invite` by default. Opening it is an owner decision ([beta access](../runbooks/beta-access.md#opening-signup-phase-4)) | Public launch |
| **Domain**: keep `fewblocksaway.persistoralab.com` or register `fewblocksaway.com` | Interim domain in use; `fewblocksaway.com` registration was rejected twice | Mailbox addresses, long-term URLs |
| **Account-wide resource rename** and Terraform state move (`envs/account`) | Still pre-rename names | Clean infrastructure, not launch |
| Review of the [launch plan](launch-plan-v1.md) and [draft messages](messages-draft.md) | Not approved | Outreach |
| Approvals for the untested checks in section 3 that write to AWS or create accounts | Not given | Closing section 3 |
| **Turn on reminders** (`reminders_enabled = true`: Scheduler schedule, IAM role, SQS DLQ, 2 alarms) | Off; Terraform validated, never planned against AWS | Reminders anywhere but local |
| **Turn on link previews** (`share_previews_enabled = true`: CloudFront `/s/*` behavior to the API) | Off; needs `manage_dns` | WhatsApp/Messages previews |
| **Email or push notifications** (SES identity and production access, or VAPID keys) | Not built; would send real messages | Email reminders |

## 5. Plans ready for approval

Plans 2–4 were approved and run on 2026-12-14 (plan 1 in part: the alarm action works, delivery waits on the email confirmation) (results in [section 1](#staging-owner-approved-checks-2026-12-14-utc) and [2b](#2b-failed-not-fixed-owner-decisions)). The others have not been run; each needs the owner's explicit "yes" in the conversation.

1. **Confirm the staging alarm email.** Owner action in the inbox. Then, with approval:
   `aws cloudwatch set-alarm-state --alarm-name fewblocksaway-staging-api-errors --state-value ALARM --state-reason "test"`,
   check the email arrives, and let the alarm return to `OK` by itself.
2. **API rollback drill.** Done (about 5 seconds end to end). Still to drill: the web rollback.
3. **PITR restore drill.** Done (about 4 minutes to `ACTIVE`); the restored table was deleted
   afterwards with approval. Repeat quarterly.
4. **Staging load test.** Done: 100 req/s hit the throttle and the concurrency quota (2b);
   8 req/s passed. Repeat with signed-in tokens after plan 7.
5. **Staging end-to-end with test accounts.** Two consenting Google accounts and one test
   inbox for email/password and password reset. Run section 1's flow list on staging, then delete
   the test accounts from Settings.
6. **Production.** Only after section 4's legal and mailbox gates and plan 7: fill
   `envs/production/terraform.tfvars` (never committed), create the GitHub `production`
   environment with required reviewers and a `main`-only branch rule, `terraform plan` (expect
   about 51 creates), review, apply, confirm the alarm email, deploy with the manual workflow, and
   repeat the staging checks.
7. **Lambda concurrency and throttles (owner, in the AWS console or CLI).** Request a Lambda
   concurrent-executions increase in Service Quotas for `us-east-1` (quota `L-B99A9384`, for
   example to 1,000). Then choose the throttle values
   for the launch target, set `api_throttling_rate_limit`/`api_throttling_burst_limit` in the
   tfvars, plan (expect only the API stage to change), approve and apply. Consider
   `lambda_reserved_concurrency` for production so staging can never starve it.

## How this was checked

- Local: `npm ci`, `npm run seed -- --reset`, `npm run dev`; a throwaway HTTP probe against
  `http://localhost:8787` with dev-only `@example.test` accounts; the built-in browser at 1024 px
  and 375 px.
- Staging: `curl` against public endpoints, and read-only AWS CLI calls (`describe-*`, `list-*`,
  `get-*`). Writes only for the owner-approved checks above (alarm state, alias moves, a PITR
  restore into a separate table, load traffic). No deploys, no new accounts, no content
  published.
- GitHub: `gh` read-only API calls for rulesets, environments and alerts.
