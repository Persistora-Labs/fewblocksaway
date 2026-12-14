# Launch readiness checklist

Audit of `main` at `1fd12b6` plus the fix in this change, run on **2026-12-14**. Every line says
what was checked and how. Nothing here is marked passed without a test run, a build, a browser
check or a read-only inspection; everything else is listed as untested or as an owner gate.

**Recommendation: no launch yet.** Staging is a working open beta for testers, and the code is
in good shape. Production does not exist, though, the legal texts are unreviewed drafts that
say they are "not yet in effect", the contact mailboxes they name are on a domain nobody controls,
and alarms notify nobody. Keep staging as a tester beta; do not invite the public, and do not
create production, until the owner gates in [section 4](#4-owner-gates) are closed.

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

## 2. Failed (and fixed)

| Defect | Evidence | Fix |
| --- | --- | --- |
| **A blocked person could open the blocker's profile and was told "You blocked this account", with an Unblock option.** This revealed the block, put it on the wrong person, and broke "two-way blocks hide each party everywhere" ([threat model](../security/threat-model.md)). `GET /v1/users/:username` returned `200` with `isBlocked: true` to the blocked side. | Local probe and browser screenshot, 2026-12-14 | The person who was blocked now gets `404 Profile not found` on the profile and its posts and activities. `isBlocked` means only "you blocked them", so a mutual block still lets each side unblock. Test: `apps/api/test/safety.test.ts` ("hides the blocker's profile…"), which fails without the fix. |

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
| Load on staging (p95 < 300 ms at 100 req/s) | Sends sustained traffic to AWS; may trigger alarms and costs | Owner approval, then `npm run load` against staging |
| **PITR restore drill** | Restores create a table (AWS write) | Owner approval; follow [data restore](../runbooks/data-restore.md) on staging and record timings |
| **API rollback drill** | Moves the `live` alias (AWS write) | Owner approval; follow [deploy and rollback](../runbooks/deploy-and-rollback.md#roll-back-the-api-about-1-minute) on staging |
| Alarm delivery | The subscription is unconfirmed (below) | Confirm it, then trigger a test alarm with `aws cloudwatch set-alarm-state` (approval) |
| Dark mode and keyboard/screen-reader pass in this audit | Not repeated here | A short manual pass before inviting people |

## 4. Owner gates

Only the owner can close these. None of them may be marked done by changing text.

| Gate | State on 2026-12-14 | Blocks |
| --- | --- | --- |
| **Legal review** of the [privacy policy](../legal/privacy-policy.md), [terms](../legal/terms-of-service.md) and [community guidelines](../legal/community-guidelines.md) | Drafts. The privacy policy and terms say "not yet in effect"; governing law, dispute resolution, liability limits and the operating entity are open. Meanwhile signup asks people to "agree to the Terms". | Any launch beyond testers |
| **Approved policy text** published in the app (version, effective date) | Not done; `/privacy` and `/terms` show the drafts | Any launch beyond testers |
| **Working support, privacy and safety mailboxes** | Not set up. The drafts name `privacy@fewblocksaway.com` and `legal@fewblocksaway.com`, but `fewblocksaway.com` is not registered, so those addresses cannot receive mail. Choose addresses on a domain you control (for example under `persistoralab.com`), set them up, test them, then update the texts. | Any launch beyond testers; data-rights requests |
| **Alarm email** | The staging SNS email subscription is `PendingConfirmation`, so alarms notify nobody | Relying on staging alarms; repeat for production |
| **Production** apply and first deploy | Not applied. Needs: tfvars (alarm email, `cognito_email_from` with SES, Google client), GitHub `production` environment with required reviewers (it does not exist yet), plan → approve → apply → deploy | Launch |
| **Production signup mode** | `invite` by default. Opening it is an owner decision ([beta access](../runbooks/beta-access.md#opening-signup-phase-4)) | Public launch |
| **Domain**: keep `fewblocksaway.persistoralab.com` or register `fewblocksaway.com` | Interim domain in use; `fewblocksaway.com` registration was rejected twice | Mailbox addresses, long-term URLs |
| **Account-wide resource rename** and Terraform state move (`envs/account`) | Still pre-rename names | Clean infrastructure, not launch |
| Review of the [launch plan](launch-plan-v1.md) and [draft messages](messages-draft.md) | Not approved | Outreach |
| Approvals for the untested checks in section 3 that write to AWS or create accounts | Not given | Closing section 3 |

## 5. Plans ready for approval

None of these has been run. Each needs the owner's explicit "yes" in the conversation.

1. **Confirm the staging alarm email.** Owner action in the inbox. Then, with approval:
   `aws cloudwatch set-alarm-state --alarm-name fewblocksaway-staging-api-errors --state-value ALARM --state-reason "test"`,
   check the email arrives, and let the alarm return to `OK` by itself.
2. **API rollback drill (staging, about 5 minutes).** Note the version on `live` (8 on
   2026-12-14). Point `live` at the previous version, check `GET /v1/health`, point it back,
   check again. Record times in this file.
3. **PITR restore drill (staging, about 30 minutes).** Restore `fewblocksaway-staging` to
   `fewblocksaway-staging-restore-<yyyymmddhhmm>`, wait for `ACTIVE`, compare item counts, then
   delete the restored table (a second approval, since deletion is permanent). Record times.
4. **Staging load test.** `npm run load` against the staging API at 100 req/s for 60 seconds,
   outside tester hours. Expected cost: cents. Watch the p95 alarm.
5. **Staging end-to-end with test accounts.** Two consenting Google accounts and one test
   inbox for email/password and password reset. Run section 1's flow list on staging, then delete
   the test accounts from Settings.
6. **Production.** Only after section 4's legal and mailbox gates: fill
   `envs/production/terraform.tfvars` (never committed), create the GitHub `production`
   environment with required reviewers and a `main`-only branch rule, `terraform plan` (expect
   about 51 creates), review, apply, confirm the alarm email, deploy with the manual workflow, and
   repeat the staging checks.

## How this was checked

- Local: `npm ci`, `npm run seed -- --reset`, `npm run dev`; a throwaway HTTP probe against
  `http://localhost:8787` with dev-only `@example.test` accounts; the built-in browser at 1024 px
  and 375 px.
- Staging: `curl` against public endpoints, and read-only AWS CLI calls (`describe-*`, `list-*`,
  `get-*`). No writes, no deploys, no new accounts, no content published.
- GitHub: `gh` read-only API calls for rulesets, environments and alerts.
