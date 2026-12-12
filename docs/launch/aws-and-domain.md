# AWS, domain and costs for the beta

| | |
| --- | --- |
| As of | 2026-12-12 |
| Scope | What the beta needs from AWS and DNS, what is already in the repository, and what the owner has to verify or approve. |
| Related | [Launch plan](launch-plan-v1.md) · [Beta release runbook](../runbooks/beta-release.md) · [Terraform README](../../infrastructure/terraform/README.md) · [Cost estimate](../operations/cost-estimate.md) |

With the owner's go-ahead, a read-only inspection was done on 2026-12-12: Terraform state
listing, `terraform plan -lock=false`, and Lambda and S3 reads. Nothing was written. The DNS
findings come from public lookups only.

## Owner verification checklist

| # | What to confirm | Why it matters | How |
| --- | --- | --- | --- |
| 1 | Who controls `nearcircle.com` | Public records suggest it is listed for sale (see below). Phase 4 needs a domain. | Registrar account access, or a purchase receipt |
| 2 | Staging's real state | **Checked 2026-12-12.** State for `account` and `staging` exists; staging serves `/v1/health`; its `live` alias runs code from `0b2a28f`. The staging plan also shows not-yet-applied infrastructure from `main` (see the [release runbook](../runbooks/beta-release.md#0-what-this-release-changes)). | Owner re-plans with the real `terraform.tfvars` before applying |
| 3 | Production has not been applied | **Checked 2026-12-12.** There is no production state, and the plan is 51 creates, 0 changes, 0 destroys. | Owner reviews their own plan before applying |
| 4 | Budget alert amount and recipients | The cost guardrails live in `envs/account` | `terraform output` in `envs/account`, or the Budgets console |
| 5 | GitHub `production` environment | It needs required reviewers and the variables listed in the release runbook | GitHub → Settings → Environments |
| 6 | Alarm emails arrive | SNS email subscriptions must be confirmed from the inbox | Check the inbox after the apply |

## Domain and DNS

Public lookups on 2026-12-12 (Cloudflare resolver 1.1.1.1 and the Verisign RDAP service):

| Record | Finding |
| --- | --- |
| Registration | Registrar GoDaddy.com, LLC. Created 2007-03-30, expires 2028-03-30. Normal registrar locks (transfer, update and delete prohibited). DNSSEC unsigned. |
| Name servers | `ns1.squadhelp.com`, `ns2.squadhelp.com`: a domain marketplace's parking name servers |
| `A` (apex and `www`) | One parking IP address, no `AAAA` |
| HTTPS | `https://nearcircle.com` redirects (302) to a "NearCircle" listing on a domain marketplace (atom.com) |
| `TXT` | Includes a domain-marketplace (Afternic) ownership-verification record |
| `MX` | None |

**Conclusion.** The domain appears to be held by a reseller and offered for sale. Nothing
public shows that NearCircle controls it. The owner should pick one of these:

1. **Already own it** (for example, bought recently and not yet moved). Then follow the cutover
   below.
2. **Buy it** through the marketplace listing. The price is unknown and is not part of any
   estimate here.
3. **Use another domain.** Nothing in the code depends on `nearcircle.com`: Terraform takes
   `site_domain` and `hosted_zone_id`, and the web build takes `VITE_SITE_URL`.

Until a domain is ready, the beta runs on the CloudFront hostname (`https://<id>.cloudfront.net`),
the API on the API Gateway hostname, and sign-in on the Cognito prefix domain. That works for a
private alpha but looks untrustworthy for a public launch, so the domain is a Phase 4 entry
requirement.

### Cutover once the domain is controlled

**Each step that changes DNS or AWS needs the owner's explicit approval.**

1. Create the public hosted zone, and note its id and its four name servers:
   ```sh
   aws route53 create-hosted-zone --name nearcircle.com --caller-reference "nearcircle-$(date +%s)"
   ```
2. At the registrar, replace the name servers with the zone's four `awsdns` name servers.
   Confirm the delegation from outside:
   ```sh
   dig +short NS nearcircle.com @1.1.1.1
   ```
3. In `envs/production/terraform.tfvars`, set `manage_dns = true`,
   `site_domain = "nearcircle.com"` and `hosted_zone_id = "<zone id>"`. Then run
   `terraform plan -out tfplan`, get approval, and run `terraform apply tfplan`. That apply
   creates:
   - an ACM certificate in us-east-1, DNS-validated, covering `nearcircle.com`,
     `api.nearcircle.com` and `auth.nearcircle.com`;
   - A/AAAA alias records for the site;
   - the API's regional custom domain;
   - the Cognito custom domain (created after the site record exists, as Cognito requires);
   - an SES domain identity with DKIM records.

   With `manage_dns`, the default `execute-api` endpoint is turned off.
4. Copy the changed outputs to the GitHub `production` environment: `site_url` → `SITE_URL`,
   `api_url` → `API_URL`, `cognito_domain` → `COGNITO_DOMAIN`. Then redeploy, because the new
   hostnames reach traffic only with a new web build and a new Lambda version.
5. `www.nearcircle.com` is **not** created by Terraform today. Either leave it unset, or add a
   `www` record that redirects to the apex (a small follow-up change).
6. Staging can use `staging.nearcircle.com` in the same zone (see
   `envs/staging/terraform.tfvars.example`).

## How the beta is hosted

All of this is in `infrastructure/terraform/modules/nearcircle`. No new AWS resource types were
added for the beta.

| Area | Setup |
| --- | --- |
| Hosting/CDN | Private S3 bucket behind CloudFront: Origin Access Control, PriceClass_100, HTTP/2 and HTTP/3, IPv6. A viewer-request function provides the SPA fallback (and Basic Auth on staging). Security headers come from a response headers policy (CSP, HSTS and others). The landing page is part of the SPA, so it needs no extra infrastructure. |
| API routing | The web app calls the API on its own hostname (`VITE_API_URL`; `api.<domain>` once DNS is managed). HTTP API `$default` route → Lambda proxy on alias `live`. CORS allows only the site origin, plus `localhost:5173` on staging. Stage throttling is set by `api_throttling_burst_limit` and `api_throttling_rate_limit`. |
| Signup gating | New Lambda environment variable `SIGNUP_MODE`, set from the Terraform variable `signup_mode` (default `"invite"`). A deployed API with no value also defaults to invite-only, so a deploy can never open signup by accident. |
| New endpoints | `GET /v1/signup`, `GET /v1/invites/:code`, `POST /v1/waitlist` (public, rate-limited per hashed IP), and admin-only `/v1/admin/invites*` and `/v1/admin/waitlist*`. They use the existing table and its `gsi4` index. No schema migration. |
| Data | DynamoDB on-demand with PITR (35 days) and deletion protection in production. Waitlist items expire through the table's existing TTL after 365 days. |
| Logging | CloudWatch log groups for Lambda and API access logs, kept 30 days in production and 14 in staging. Access logs leave out client IPs by default. The API logs only errors (request id, path, error). It never logs request bodies, so waitlist emails are not logged. Audit entries record admin actions without emails. |
| Monitoring | SNS email alarms: Lambda errors, throttles and p95 duration; API 5xx; DynamoDB throttles and system errors; purge dead-letter queue. |
| Cost controls | `envs/account` defines an AWS Budgets monthly budget with email alerts at 50/80/100% actual and 100% forecast, plus Cost Anomaly Detection. Other controls: API stage throttling, per-user and per-IP rate limits in the app, optional `lambda_reserved_concurrency` as a hard cap, and nothing that runs when idle (no NAT gateway, load balancer, WAF or provisioned capacity). |

## Cost estimate

Monthly cost for **production only**, us-east-1. Staging adds about $1–2 at idle. These are
model estimates, not bills.

**Prices.** These were read from the AWS pricing pages on 2026-12-12 unless marked *verify*:

- HTTP API: $1.00 per million requests. The 12-month free tier is ignored.
- Lambda: $0.20 per million requests, always-free 1M requests and 400k GB-s. The Arm GB-s
  rate is the repository's $0.0000133334 (*verify*).
- DynamoDB on-demand: $0.125 per million reads, $0.625 per million writes, storage
  $0.25/GB-month, PITR about $0.20/GB-month.
- CloudFront: always-free 1 TB and 10M requests, then $0.085/GB.
- CloudWatch Logs: $0.50/GB ingested, with 5 GB free. Alarms: 10 free, then $0.10 each.
- Route 53: $0.50 per zone; alias queries to CloudFront are free.
- Cognito Lite: 10,000 MAU free, then $0.0055/MAU.
- S3 Standard: $0.023/GB-month and $0.005 per 1,000 PUTs (*verify*).
- Data transfer out from API Gateway: $0.09/GB after 100 GB free (*verify*).

**Assumptions per monthly active user (MAU):**

- **Requests:** 300 API requests a month, about 10 sessions of 30 calls. Each averages
  512 MB × 80 ms on Lambda, 10 read units and 1 write unit on DynamoDB, 1 KB of logs and 3 KB
  of response.
- **Data transfer:** 20 MB through CloudFront (the app shell is about 650 KB of JavaScript
  before compression and is cached by the service worker; the rest is images) and about
  150 CDN requests. About 1 MB of API responses.
- **Storage:** 50 KB in DynamoDB, 5 MB of re-encoded images in S3, and 20 image uploads.

| | 100 MAU | 1,000 MAU | 10,000 MAU |
| --- | --- | --- | --- |
| API requests | 30 k | 300 k | 3 M |
| API Gateway | $0.03 | $0.30 | $3.00 |
| Lambda (requests + compute) | $0 (free tier) | $0 (free tier) | $0.40 (compute still free: 120k GB-s) |
| DynamoDB reads + writes | $0.06 | $0.56 | $5.63 |
| DynamoDB storage + PITR | ~$0 | $0.01 | $0.10 |
| S3 media (storage + uploads) | $0.02 | $0.22 | $2.15 |
| CloudFront (2 / 20 / 200 GB) | $0 (free tier) | $0 (free tier) | $0 (free tier) |
| API data transfer (0.1 / 1 / 9 GB) | $0 | $0 | $0 |
| CloudWatch Logs (0.03 / 0.3 / 3 GB) | $0 | $0 | $0–1.50 (the 5 GB free tier is shared with staging) |
| Cognito Lite | $0 | $0 | $0 (at the 10,000 free limit) |
| Alarms beyond the free 10, Route 53 zone | $0.70 | $0.70 | $0.70 |
| **Total, production** | **≈ $1** | **≈ $2** | **≈ $12–15** |

What moves the numbers:

- **Cognito.** Each MAU above 10,000 adds $0.0055, so 15,000 MAU adds about $27. This is the
  first step change. Decide the auth plan at about 8,000 MAU, as described in the
  [cost estimate](../operations/cost-estimate.md).
- **Image egress.** It stays inside CloudFront's free 1 TB until roughly 50,000 MAU with these
  assumptions.
- **CloudFront flat-rate plans.** AWS now sells flat-rate plans (Free $0, Pro $15/month) that
  bundle WAF and DDoS protection. The Terraform uses pay-as-you-go, and the beta does not need
  a plan. Consider one only if bot signups become a problem.
- **Not included:** the domain purchase or renewal, Apple Developer membership ($99/year, only
  for Sign in with Apple) and legal review.
