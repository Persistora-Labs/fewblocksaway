# Runbook: beta release (landing page + invite-only signup)

This runbook releases the branch `feat/landing-and-launch-plan` to staging and then to
production. It extends [deploy and rollback](deploy-and-rollback.md); read that first.

**Approval gates.** The steps marked **[APPROVAL]** need the owner's explicit approval in the
conversation before anyone runs them: Terraform plan review and apply, AWS CLI writes, DNS
changes, and production deploys. Signup stays invite-only until the owner separately approves
opening it.

## 0. What this release changes

**Code**

- **Web:** new public landing page (`/`) with the waitlist, an invite-code entry and sign-in.
  The admin page gains Beta metrics, Beta invites and Waitlist cards. Social metadata in `index.html` uses
  `VITE_SITE_URL`.
- **API:**
  - new `GET /v1/signup`, `GET /v1/invites/:code` and `POST /v1/waitlist`;
  - admin-only `/v1/admin/invites*`, `/v1/admin/waitlist*` and `GET /v1/admin/metrics`;
  - new accounts' private items are listed under gsi4 `MEMBERS#ALL` for the metrics. Accounts
    created before this release are not counted. That affects only staging's test accounts,
    because production has none yet;
  - `POST /v1/session` requires a valid invite for **new** accounts when `SIGNUP_MODE=invite`;
  - no schema migration: new item types live in the existing table and its `gsi4` index.

**Infrastructure.** One new variable, `signup_mode`, which defaults to `"invite"`. It becomes
the Lambda environment variable `SIGNUP_MODE`.

| Environment | What `terraform plan` should show |
| --- | --- |
| staging (applied 2026-12-11; code deployed from `0b2a28f`) | **5 to add, 3 to change, 0 to destroy.** Only the `SIGNUP_MODE = "invite"` entry in `aws_lambda_function.api`'s environment comes from this release. The rest is drift: infrastructure already on `main` that staging has not had applied yet. That is the account-purge queue from `e97cf12`, and possibly the deploy-role change from `25a556d`, committed at about the same time as the staging state. That is `aws_sqs_queue.purge` and `purge_dlq`, `aws_sqs_queue_redrive_allow_policy.purge_dlq`, `aws_lambda_event_source_mapping.purge`, `aws_cloudwatch_metric_alarm.purge_dlq[0]`, updated `aws_iam_role_policy.lambda` and `deploy`, and `PURGE_QUEUE_URL` in the Lambda environment. |
| production (no state yet) | **51 to add, 0 to change, 0 to destroy** with the example defaults. Everything is created: the DynamoDB table, two S3 buckets, the CloudFront distribution with its functions and header policies, the HTTP API and stage, the Lambda function with alias and log groups, the SQS queue and dead-letter queue, the SSM parameters, the Cognito pool, client and domain, the IAM roles, SNS and alarms. With `manage_dns`, also ACM, Route 53 records and SES. **Any update or destroy in this plan is a stop sign.** |

These are the results of read-only plans run on 2026-12-12 with `-lock=false`. The staging plan
used the `terraform.tfvars` values recorded in state, except the Basic Auth password, which was
replaced with a placeholder. That placeholder adds two in-place changes to
`aws_cloudfront_function.web_viewer_request` and `media_viewer_request` that **must not appear**
when the owner plans with the real `terraform.tfvars`. Re-plan before applying: the counts above
are what to expect, not a substitute for the owner's own plan.

**Already safe without the apply.** A deployed API with no `SIGNUP_MODE` set defaults to
invite-only (`apps/api/src/config.ts`), so deploying this code to staging before the apply
cannot open signup.

**GitHub.** An optional new environment variable `SITE_URL`, set from the `site_url` output.
It makes canonical and Open Graph URLs absolute.

## 1. Local gate (no approval needed)

```sh
git switch feat/landing-and-launch-plan
npm ci
npm run typecheck && npm run lint && npm test && npm run build
(cd infrastructure/terraform && terraform fmt -check -recursive)
```

Then open a pull request to `main` and wait for CI to pass (typecheck, lint, test, build,
audit, gitleaks, terraform validate). Merge only after review.

## 2. Staging

1. **[APPROVAL]** Plan and apply:
   ```sh
   cd infrastructure/terraform/envs/staging
   terraform init -backend-config=backend.hcl
   terraform plan -out tfplan        # expect the single in-place Lambda change above
   terraform apply tfplan
   ```
2. Deploy. A merge to `main` deploys staging automatically when `STAGING_AUTO_DEPLOY=true`.
   Otherwise run it by hand:
   ```sh
   gh workflow run deploy.yml -f environment=staging
   gh run watch
   ```
3. Smoke-test as in [step 5](#5-smoke-checks) with the staging URLs. Since 2026-12-13 staging
   has no edge login. If `staging_basic_auth_b64` is set again, use
   `curl -u '<user>:<password>'` for site URLs; API URLs never need it.

## 3. Production infrastructure

1. Fill in `backend.hcl` and `terraform.tfvars` from their `.example` files. Leave
   `signup_mode = "invite"`, and keep `manage_dns = false` until the domain is controlled (see
   [AWS and domain](../launch/aws-and-domain.md#domain-and-dns)).
2. Run the plan and give it to the owner:
   ```sh
   cd infrastructure/terraform/envs/production
   terraform init -backend-config=backend.hcl
   terraform plan -out tfplan
   ```
3. **[APPROVAL]** `terraform apply tfplan`. Then confirm the alarm email subscription from the
   inbox.
4. Copy the outputs into GitHub → Settings → Environments → `production` → Variables:

   | Variable | From |
   | --- | --- |
   | `AWS_REGION` | `us-east-1` |
   | `DEPLOY_ROLE_ARN` | `terraform output -raw deploy_role_arn` |
   | `API_FUNCTION_NAME` | `terraform output -raw api_function_name` |
   | `API_URL` | `terraform output -raw api_url` |
   | `WEB_BUCKET` | `terraform output -raw web_bucket_name` |
   | `CLOUDFRONT_DISTRIBUTION_ID` | `terraform output -raw cloudfront_distribution_id` |
   | `COGNITO_DOMAIN` | `terraform output -raw cognito_domain` |
   | `COGNITO_CLIENT_ID` | `terraform output -raw cognito_client_id` |
   | `COGNITO_PROVIDERS` | Only the providers configured on the pool; empty means email only |
   | `SITE_URL` | `terraform output -raw site_url` |
   | `DEPLOY_ENABLED` | `true`, set last |

   The `production` environment must have required reviewers.

## 4. Production deploy

**[APPROVAL]** The owner approves this specific release (commit SHA) for production.

```sh
gh workflow run deploy.yml -f environment=production --ref main
gh run watch                          # a reviewer approves the job in GitHub
```

The workflow tests and builds, then publishes a Lambda version, moves `live`, smoke-tests
`/v1/health` (and rolls back by itself if that fails), uploads the web build, and invalidates
the entry points.

Then do the [production bootstrap](beta-access.md#production-bootstrap). It is two more
**[APPROVAL]** writes: the first invite, and the admin role.

## 5. Smoke checks

```sh
SITE=$(terraform -chdir=infrastructure/terraform/envs/production output -raw site_url)
API=$(terraform -chdir=infrastructure/terraform/envs/production output -raw api_url)

curl -fsS "$API/v1/health"                                  # {"ok":true}
curl -fsS "$API/v1/signup"                                  # {"mode":"invite"}
curl -fsS "$API/v1/invites/aaaaaaaaaaaa"                    # {"valid":false,"reason":"not_found"}
curl -sS -o /dev/null -w '%{http_code}\n' "$API/v1/admin/metrics"   # 401 without a token
curl -sS -o /dev/null -w '%{http_code}\n' -X POST "$API/v1/waitlist" \
  -H 'content-type: application/json' -H "origin: $SITE" \
  -d '{"email":"not-an-email","area":"us-nc-cary","consent":true}'   # 400, nothing saved
curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' "http://${SITE#https://}/"   # 301 -> https
curl -fsSI "$SITE/" | grep -iE 'strict-transport-security|content-security-policy|x-content-type-options'
curl -fsS "$SITE/" | grep -o '<meta property="og:url" content="[^"]*"'   # absolute https URL
curl -fsSI "$SITE/icons/og.png" | head -1                   # HTTP/2 200
```

Then check in a browser, on a phone and on a desktop:

1. The landing page loads over HTTPS with no console errors. The header, the join card,
   keyboard focus (Tab shows "Skip to main content") and the FAQ all work.
2. **Waitlist.** Submit the owner's own email. Expect "You're on the list". Submitting it again
   shows the same message. The request appears on `/admin`; delete it there afterwards.
3. **Invite.** Open `/?invite=<code>` from an admin-made single-use link. Expect "You're
   invited". Sign in with Cognito, onboard, and land on Home. The invite shows `1/1 used`.
4. **Refusal.** A fresh email with no invite gets "One more step: your invite", and no account
   is created.
5. **Main flow.** Create an activity with one account and join it with another. The count
   updates.
6. Delete the second test account (Settings → Delete account). Team test accounts never count
   in launch metrics.
7. **Metrics.** The Beta metrics card on `/admin` loads for the owner. After step 6 it shows
   0 accounts, because the owner is a team account and is never counted.
8. CloudWatch shows no new alarms, and the Lambda log group has no errors.

Record the results (pass or fail, time, commit SHA) in the release PR.

## 6. Rollback

- **API:** `live` points back at the previous version within seconds. The previous version
  also brings back the environment it was published with.
  ```sh
  aws lambda list-versions-by-function --function-name fewblocksaway-production-api \
    --query 'Versions[-5:].[Version,LastModified,Description]' --output table
  aws lambda update-alias --function-name fewblocksaway-production-api --name live --function-version <previous>
  curl -fsS "$API/v1/health"
  ```
- **Web:** re-run the deploy workflow on the previous good commit
  (`gh workflow run deploy.yml -f environment=production --ref <tag-or-branch>`).
- **Infrastructure:** revert the Terraform change, then plan, approve and apply. Never destroy
  the table or the buckets to roll back: restore from PITR instead
  ([data restore](data-restore.md)).
- **New data written by this release** (invites and waitlist requests) does not need cleanup
  on rollback. Older code ignores these items, and waitlist items expire on their own.
