# Runbook: beta access (invites, waitlist, opening signup)

While `SIGNUP_MODE=invite` (the default in every deployed environment), a new account needs a
valid invite code. People who already have an account can always sign in. This runbook covers
day-to-day invites, the one-time production bootstrap, and opening or closing signup.

**Every command below that writes to AWS needs the owner's explicit approval first.** Record
each one in the ops log: who ran it, when, and why.

## How it works

- **Signup mode.** `GET /v1/signup` returns `{"mode":"invite"}` or `{"mode":"open"}`. The
  landing page reads it to choose between the waitlist and plain sign-in.
- **Invite codes.** Each code is 12 characters from `abcdefghjkmnpqrstuvwxyz23456789`. Input
  ignores case, spaces and dashes. Each invite has a use limit (1–500), an expiry (1–90 days)
  and can be revoked. Creating an account uses one invite use, and that happens atomically with
  the account creation. A spent, expired or revoked code is refused with a clear reason, and no
  account is created.
- **Invite links.** `https://<site>/?invite=<code>`. The landing page checks the code, keeps it
  in the tab while the person signs in, and sends it with the first `POST /v1/session`.
- **Cohorts.** Each account records the invite code it used (`inviteCode` on its private
  item). That is how the [launch plan](../launch/launch-plan-v1.md) counts activation per
  group without tracking anyone.
- **Waitlist.** `POST /v1/waitlist` stores the email, the area and the consent time. The answer
  is the same whether or not the email was already on the list, so nobody can check whether an
  address signed up. Requests are deleted automatically after 365 days.

## Day to day (on `/admin`, as an admin)

- **Invite a group.** Beta invites → "Who it's for" (for example, "Morrisville badminton
  group") → set the use limit and expiry → Create invite link. Copy the link and send it
  yourself. FewBlocksAway sends no email.
- **Invite someone from the waitlist.** Waitlist → Create invite. This makes a single-use link
  valid for 14 days and marks the request as invited. Email it yourself, using the
  [draft wording](../launch/messages-draft.md) as a starting point.
- **Revoke a link.** Beta invites → Revoke. People who already joined keep their accounts.
- **Delete a waitlist request.** Use the bin icon. Do this as soon as someone asks to be removed.

## Local development

- `npm run dev:invite -w @fewblocksaway/api` runs the API in invite-only mode
  (`apps/api/invite-mode.env`). The `api-invite` entry in `.claude/launch.json` does the same.
- `npm run create-invite -w @fewblocksaway/api -- "<label>" [maxUses] [expiresInDays]` writes an
  invite to local data only. It refuses to run unless `STAGE` is `local`.
- `npm run grant-admin -w @fewblocksaway/api -- <username>` works on local data only. Stop the
  API first, because the local table is a JSON file.

## Production bootstrap

The first account in an invite-only environment needs an invite, but only an admin can create
one. Break the loop once, with two owner-approved writes.

Set these first:

```sh
TABLE=fewblocksaway-production           # Terraform output / table name
SITE=https://<site host>              # Terraform output site_url
API=https://<api host>                # Terraform output api_url (no trailing slash)
export AWS_REGION=us-east-1
```

**1. Write a single-use invite that expires in 48 hours.** The item matches what
`inviteItem()` in `apps/api/src/domain/beta.ts` writes. The commands use GNU `date`; on macOS,
use `date -u -v+2d ...`.

```sh
CODE=$(LC_ALL=C tr -dc 'abcdefghjkmnpqrstuvwxyz23456789' </dev/urandom | head -c 12)
NOW=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
EXP=$(date -u -d '+2 days' +%Y-%m-%dT%H:%M:%S.000Z)
aws dynamodb put-item --table-name "$TABLE" \
  --condition-expression 'attribute_not_exists(pk)' \
  --item "{\"pk\":{\"S\":\"INVITE#$CODE\"},\"sk\":{\"S\":\"INVITE\"},\"type\":{\"S\":\"invite\"},\"code\":{\"S\":\"$CODE\"},\"label\":{\"S\":\"Owner bootstrap\"},\"maxUses\":{\"N\":\"1\"},\"uses\":{\"N\":\"0\"},\"status\":{\"S\":\"active\"},\"expiresAt\":{\"S\":\"$EXP\"},\"createdBy\":{\"S\":\"owner-cli\"},\"createdAt\":{\"S\":\"$NOW\"},\"gsi4pk\":{\"S\":\"INVITES#ALL\"},\"gsi4sk\":{\"S\":\"$NOW#$CODE\"}}"
curl -fsS "$API/v1/invites/$CODE"     # expect {"valid":true,"reason":null}
echo "$SITE/?invite=$CODE"
```

**2. Sign up with it.** Open the link, sign in, finish onboarding, and note your username.

**3. Make that account an admin.**

```sh
USERNAME=<your username>
UID_=$(aws dynamodb get-item --table-name "$TABLE" \
  --key "{\"pk\":{\"S\":\"USERNAME#$USERNAME\"},\"sk\":{\"S\":\"USERNAME\"}}" \
  --query Item.uid.S --output text)
aws dynamodb update-item --table-name "$TABLE" \
  --key "{\"pk\":{\"S\":\"USER#$UID_\"},\"sk\":{\"S\":\"PROFILE\"}}" \
  --condition-expression 'attribute_exists(pk)' \
  --update-expression 'SET #r = :admin' \
  --expression-attribute-names '{"#r":"role"}' \
  --expression-attribute-values '{":admin":{"S":"admin"}}'
```

**4. Check.** Reload `/admin`: the Beta invites and Waitlist cards show up. Bootstrap invites
from now on are made there.

To remove admin access, run the same `update-item` with `{"S":"user"}`. See
[moderation](moderation.md#granting-moderator--admin-access).

## Opening signup (Phase 4)

Open signup only with the owner's written approval, once the
[Phase 4 entry gate](../launch/launch-plan-v1.md#phase-4-public-triangle-launch) is met.
This section is for production. Staging's open signup with Google sign-in is in
[google-event-signup.md](google-event-signup.md).

1. In `envs/production/terraform.tfvars`, set `signup_mode = "open"`.
2. Run `terraform plan -out tfplan`. Expect exactly one in-place change, to
   `module.fewblocksaway.aws_lambda_function.api`, whose `environment.variables.SIGNUP_MODE` goes
   from `"invite"` to `"open"`. Show the plan to the owner.
3. After approval, run `terraform apply tfplan`.
4. Deploy the API (GitHub → Actions → Deploy → production). Terraform changes `$LATEST` only;
   the `live` alias moves when the deploy publishes a new version.
5. Run `curl -fsS "$API/v1/signup"`. Expect `{"mode":"open"}`. Then sign up with a fresh
   email and no invite.

## Closing signup again

Use the fastest path that works:

- **Within minutes, if the previous Lambda version was invite-only.** A published version keeps
  the environment it was published with, so moving `live` back closes signup:
  ```sh
  aws lambda update-alias --function-name fewblocksaway-production-api --name live --function-version <previous>
  ```
- **Properly.** Set `signup_mode = "invite"`, then plan, approve, apply and deploy, as when
  opening. Existing accounts are not affected. Only new signups need an invite again.
