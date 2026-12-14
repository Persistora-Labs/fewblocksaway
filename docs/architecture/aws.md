# AWS architecture

| | |
| --- | --- |
| As of | 2026-12-13 |
| Scope | Where FewBlocksAway runs in AWS: the account layout, the region, what each environment contains, how requests and deploys flow, and the guardrails. |
| Related | [Architecture overview](overview.md) · [Terraform README](../../infrastructure/terraform/README.md) · [AWS, domain and costs](../launch/aws-and-domain.md) · [ADR 0002](../adr/0002-serverless-on-aws.md) |

![FewBlocksAway AWS architecture: one AWS Organization; a dedicated member account in us-east-1 with account-wide resources and, per environment, CloudFront, S3, API Gateway, Lambda, DynamoDB, Cognito, SQS, SSM and CloudWatch](../../site/assets/aws-architecture.svg)

## Accounts and region

| | |
| --- | --- |
| AWS Organization | One organization with all features enabled and service control policies (SCPs) turned on. |
| Management account | Owns the organization: consolidated billing and SCPs. FewBlocksAway runs nothing here. |
| Workload account | A **dedicated FewBlocksAway member account**. Every FewBlocksAway resource lives in it: the account-wide resources (`envs/account`) and both environments (`envs/staging`, `envs/production`). |
| Region | **`us-east-1` (N. Virginia)** for everything. The launch area is on the US East Coast, CloudFront requires its ACM certificates in `us-east-1`, and its list prices are among the lowest. See [PRD](../product/prd.md#9-assumptions) assumption 5. |
| Operator access | The AWS CLI named profile `persistora`. CI has no stored AWS keys: it assumes a deploy role through GitHub OIDC. |
| Identifiers | **Not in this repository.** The repository is public, so the account IDs, the organization ID and the Terraform state bucket name are kept out of it ([AGENTS.md](../../AGENTS.md) hard rule 2). Ask the owner. |

Why a dedicated member account: the account first considered for FewBlocksAway has an SCP that denies
describe/list calls on Cognito, DynamoDB, Lambda, API Gateway and other services. Terraform must
read every resource it manages on each plan, so it can't manage them there. A separate member
account also keeps FewBlocksAway's blast radius, IAM and bill apart from anything else in the
organization.

## Environments

All three use the same code. Staging and production use the same Terraform module
(`infrastructure/terraform/modules/fewblocksaway`) with different variables.

| Environment | Where | State | Access |
| --- | --- | --- | --- |
| local | Developer machine; data in `.data/` | Runs with `npm run dev`, no AWS needed | Developer only |
| staging | Member account, `us-east-1` | **Applied** (rebuilt with `manage_dns` on 2026-12-13); `staging.fewblocksaway.persistoralab.com` | Reachable like production (no edge login since 2026-12-13), invite-only signup, `noindex`; test accounts and a few invited testers; data can be wiped by a rebuild |
| production | Member account, `us-east-1` | **Planned, not applied** (read-only plan: 51 creates) | Public once launched; deploys need a reviewer's approval in GitHub |

Until an environment is applied with `manage_dns = true`, it uses AWS hostnames: the CloudFront
hostname for the site, the API Gateway hostname for the API and the Cognito prefix domain for
sign-in. The interim domain is `fewblocksaway.persistoralab.com` (production) and
`staging.fewblocksaway.persistoralab.com` (staging), because `fewblocksaway.com` is not
registered yet. See [AWS, domain and costs](../launch/aws-and-domain.md#domain-and-dns).

## What each environment contains

| Layer | Service | Notes |
| --- | --- | --- |
| Edge | CloudFront | One distribution. `/media/*` → media bucket; everything else → web bucket with an SPA fallback. CloudFront Functions, a response headers policy (CSP, HSTS and others), PriceClass_100, HTTP/2 and HTTP/3. |
| Static files | S3 web bucket | Private; readable only by the distribution through Origin Access Control. |
| Media | S3 media bucket | Private, same OAC. Images are re-encoded on the device and stripped of metadata again by the API. |
| API | API Gateway HTTP API | `$default` route → Lambda proxy. CORS allows only the site origin. Stage throttling and JSON access logs. |
| Compute | Lambda `fewblocksaway-<env>-api` | One function, alias `live`. Node 22, arm64, 512 MB, 10 s, no VPC. |
| Data | DynamoDB `fewblocksaway-<env>` | Single table, on-demand, 5 GSIs, TTL, PITR (35 days), deletion protection in production. |
| Identity | Cognito user pool | Hosted UI with Authorization Code + PKCE. Email, plus Google and Apple when configured. Lite tier. |
| Async work | SQS account-purge queue | With a dead-letter queue; triggers the same Lambda (batch of 1). |
| Secrets | SSM Parameter Store | Two generated SecureStrings, read once at cold start. |
| Monitoring | CloudWatch + SNS | Log groups (14 days staging, 30 days production) and alarms to an SNS email topic. |
| Deploys | IAM deploy role | Trusts only the account's GitHub OIDC provider, for this repository and this environment. |

The account-wide root (`envs/account`) adds the GitHub OIDC provider, an AWS Budgets monthly
budget ($50, alerts at 50/80/100% actual and 100% forecast) and Cost Anomaly Detection.

There is no VPC, NAT gateway, load balancer, WAF, provisioned capacity or customer-managed KMS
key, and nothing runs when there is no traffic.

## Request paths

1. **App shell.** The browser loads HTML, JS and CSS from CloudFront, which reads the web bucket.
   The service worker caches the shell.
2. **Sign-in.** The browser runs Authorization Code + PKCE against the Cognito hosted UI and gets
   tokens.
3. **API calls.** The browser calls API Gateway with a bearer JWT. API Gateway applies throttling
   and CORS, then invokes the Lambda `live` alias. The Lambda verifies the JWT against the pool's
   JWKS and reads and writes DynamoDB through the `Table` interface.
4. **Location.** The browser sends only a precision-6 geohash cell (about 1 km), never
   coordinates. Others see distance buckets such as "Within 5 mi".
5. **Images.** The browser uploads re-encoded bytes to the API, which checks and strips them and
   writes them to the media bucket. CloudFront serves them under `/media/*`.
6. **Account deletion.** `DELETE /me` puts a purge job on SQS; the same Lambda processes it, and
   failed jobs land in the dead-letter queue, which has an alarm.

## Deploy path

1. **CI** (`.github/workflows/ci.yml`) runs type-check, lint, tests, build, a dependency audit,
   a secret scan and `terraform validate` on every pull request and on `main`.
2. **Deploy** (`.github/workflows/deploy.yml`) gets a GitHub OIDC token and assumes the
   environment's deploy role. No AWS keys are stored in GitHub.
3. The role may only sync the web bucket, invalidate the distribution, and update the Lambda code,
   publish a version and move the `live` alias. A failed smoke test moves the alias back.
4. **Terraform never runs in CI.** A person plans, reviews and applies infrastructure, with the
   owner's approval for each apply.

## Guardrails

| Concern | Control |
| --- | --- |
| Cost | $50/month budget with email alerts, Cost Anomaly Detection, API stage throttling, per-user and per-IP rate limits, optional Lambda reserved concurrency, no idle compute. |
| Access | Least-privilege Lambda role scoped to its own table, bucket prefixes, parameters, queue and pool. The deploy role is limited to the deploy actions above. |
| Data | Private buckets with Block Public Access and TLS-only policies. DynamoDB PITR. No coordinates, tokens or emails in logs. |
| Web | Strict CSP with no third-party scripts, HSTS, `X-Frame-Options: DENY` and a `Permissions-Policy` that only allows geolocation for the site itself. |
| Secrets | Generated by Terraform into SSM; Terraform state sits in a private, encrypted, versioned bucket. |

Estimated monthly cost for production: about $1 at 100 MAU, $2 at 1,000 MAU and $12–15 at 10,000
MAU. These are model estimates, not bills; see [AWS, domain and costs](../launch/aws-and-domain.md#cost-estimate).

## What is verified

| Area | State |
| --- | --- |
| Account layout and region | Checked read-only on 2026-12-13: the CLI profile reaches a member account in an organization with all features and SCPs enabled, region `us-east-1`. |
| Staging resources | Exist in the member account (checked read-only on 2026-12-13). |
| Production | Not applied. |
| DynamoDB adapter, Cognito sign-in, Lambda in AWS end to end | Not yet verified in staging; see the [roadmap](../../ROADMAP.md). |
