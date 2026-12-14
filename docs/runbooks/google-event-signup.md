# Runbook: Google sign-in and open signup on staging

Target flow: **Continue with Google** → first-time profile → create an activity → share its
link. A guest opens the link, taps **Join activity**, signs in with Google, finishes their
profile, lands back on the same activity and taps **Join activity** to RSVP. Signing in never
RSVPs by itself. New staging accounts need no invite and no waitlist approval.

**Every step that writes to Google Cloud, AWS or GitHub needs the owner's explicit approval
first** ([AGENTS.md](../../AGENTS.md)). Production is not touched by anything here.

**State on 2026-12-14 (read-only check):** applied on staging. The user pool has the Google
provider, the app client allows `COGNITO` and `Google`, the `live` alias runs with
`SIGNUP_MODE=open`, and `GET /v1/signup` returns `{"mode":"open"}`. Google sign-in with an
existing account works. The two-account verification below has not been recorded yet; see the
[launch readiness checklist](../launch/readiness-checklist.md#3-untested).

## Why staging did not do this before (checked 2026-12-13, read-only)

| Check | Staging state | Effect |
| --- | --- | --- |
| Cognito identity providers | none | No Google sign-in exists on the pool |
| App client `supported_identity_providers` | `COGNITO` only | Cognito refuses `identity_provider=Google` |
| GitHub `staging` variable `COGNITO_PROVIDERS` | not set | The web build shows only "Continue with email" |
| Lambda `live` alias, `SIGNUP_MODE` | `invite` | `GET /v1/signup` is `invite`: new accounts need an invite |

The app code already supports all of it. Terraform creates the Google provider and adds it to
the app client once `google_client_id` and `google_client_secret` are set.

## How the web app keeps the destination

- Signed out, **Join activity** (or any member page such as `/create`) opens
  `/?signin=1&next=<path>`. Sign-in keeps `next` in the tab across the Google round trip.
- The auth callback goes to `/?next=<path>`. The member gate waits for the account, sends a new
  account to `/welcome?next=<path>`, and opens `<path>` once the profile is done. Existing
  members go straight to `<path>`.
- Only same-site paths are accepted (`apps/web/src/lib/navigation.ts`); `/welcome` and
  `/auth/callback` are never destinations.

## Configuration, in order

1. **Google OAuth client** (owner, Google Cloud console, project of your choice).
   - Consent screen: External; app name FewBlocksAway (staging); scopes `openid`, `email`,
     `profile` only; authorized domain `persistoralab.com`. While the app's publishing status
     is *Testing*, only listed test users can sign in: add each tester's Google account, or
     publish the app (these scopes need no Google verification).
   - Credentials → OAuth client ID → *Web application*. Authorized redirect URI, exactly:
     `https://auth.staging.fewblocksaway.persistoralab.com/oauth2/idpresponse`
     (Cognito's Google callback, not the app's `/auth/callback`). No JavaScript origins needed.
2. **Terraform inputs** (owner's machine, never committed, never pasted into chat). In the
   staging tfvars file used for applies: `signup_mode = "open"` and
   `google_client_id = "<id>.apps.googleusercontent.com"`. Pass the secret only as an
   environment variable in your own terminal: `$env:TF_VAR_google_client_secret = '<secret>'`.
3. **Plan** with the backend configuration staging was last applied with (its state still lives
   under the pre-rename key). Expected: **1 to add, 3 to change, 0 to destroy**:
   - `aws_cognito_identity_provider.google[0]` created;
   - `aws_cognito_user_pool_client.web`: `supported_identity_providers` gains `"Google"`;
   - `aws_lambda_function.api`: `SIGNUP_MODE` `"invite"` → `"open"`, new published version;
   - `aws_iam_role_policy.deploy`: re-rendered only because it depends on the function; it
     names the unqualified function ARN, so its content does not change.
   Stop if the plan creates the whole stack (wrong state key) or touches anything else.
4. **Apply** that saved plan (owner approval). The `live` alias does not move, so the API still
   answers `invite` until step 6.
5. **GitHub** (owner approval): `gh variable set COGNITO_PROVIDERS --env staging --body Google`.
   Set it only after step 4: the button must not appear before Cognito knows the provider.
6. **Deploy staging from `main`** (the staging environment only accepts `main`): merge the
   code change, or run *Deploy* manually for `staging`. It publishes a new Lambda version (with
   `SIGNUP_MODE=open`), moves `live`, and rebuilds the web app with the Google button.
7. **Docs**: update "Staging access" in [the Terraform README](../../infrastructure/terraform/README.md)
   (signup is now open on staging) and the staging `terraform.tfvars.example` comment.

Rollback: set `signup_mode = "invite"` and remove the Google inputs, plan, apply, unset
`COGNITO_PROVIDERS`, deploy. Accounts already created stay.

## Verify with two real, consenting Google accounts

- Signed out: `curl https://api.staging.fewblocksaway.persistoralab.com/v1/signup` returns
  `{"mode":"open"}`; the landing card shows **Continue with Google** first.
- Account A: Continue with Google → profile → Create → publish a clearly labeled test activity
  → Share (copies the link).
- Account B, in a separate browser profile or private window: open the link → **Join activity**
  → Continue with Google → profile → back on the same activity, not yet going → **Join
  activity** → "You're going".
- A refreshes the activity: 2 going, B listed in Who's going.
- A signs out and signs in from the activity's "Join free" prompt: back on the activity, no
  onboarding.
- Cancel at Google's consent screen: "Sign-in was cancelled…" with a way back to sign-in.
- Afterwards, cancel or delete the test activity. Staging data is disposable, but keep it tidy.

Local automated tests cover the destination handling (`apps/web/test/navigation.test.ts`) and
the guest join lifecycle under open signup (`apps/api/test/event-signup.test.ts`). They do not
exercise Google, Cognito or real tokens.

Reference: [Amazon Cognito: adding Google as an identity provider](https://docs.aws.amazon.com/cognito/latest/developerguide/google.html).
