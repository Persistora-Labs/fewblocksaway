# North Carolina private beta: 100 genuine members

| | |
| --- | --- |
| Version | 0.1, 2026-12-14. Draft for the owner's review; nothing here is approved. |
| Area | Morrisville, Cary, Apex, Raleigh, Durham and RTP |
| Goal | **100 genuine members** who joined through real local groups, with real activities happening every week |
| Related | [Launch plan v1.3](../launch/launch-plan-v1.md) (phases, definitions, gates) · [Growth principles](launch-plan.md) · [Readiness checklist](../launch/readiness-checklist.md) · [Draft messages](../launch/messages-draft.md) |

This plan fills in Phase 3 of the [launch plan](../launch/launch-plan-v1.md#phase-3-invite-only-beta)
for six towns and a 100-member target. Its definitions (meaningful action, activated user, team
accounts) apply unchanged. It starts only after the Phase 3 gates: production applied,
legal texts approved, mailboxes working.

**Rules that do not bend.** No fake accounts, bots, seeded activities or bought engagement.
No activity count, member count or testimonial is shown publicly unless it is real and the
people agreed. Development sample data stays local and labeled "[Dev sample]".

## Why organizers first

A member who opens the app and finds nothing nearby leaves. Members follow activities, and
activities come from organizers. So the beta recruits **organizers of groups that already meet**
and gives them a better tool for what they do today in WhatsApp threads:

| What the organizer needs | What the app does now |
| --- | --- |
| "Who's actually coming?" | Spots, participant list, "N spots left" |
| "We're full; who's next?" | Waitlist with automatic promotion and a notification (new) |
| "Same time every week" | Weekly or every-two-weeks series, up to 8 dates; cancel one date or the rest (new) |
| "Post it in our group chat" | Share sheet: WhatsApp, Text, Email, copy link, with an absolute date (new) |
| "Put it in my calendar" | Calendar file with a 2-hour reminder, no personal data (new) |
| "Change the court number" | Organizer edits, participants notified (new) |
| "Nobody new finds us" | Nearby discovery, Explore by activity type, interest pages, city pages; Home sections for today, this weekend and recommended, each with its reason (new) |
| "Remind people the day before" | In-app reminders 24 h and 2 h before (new; the schedule needs owner approval to turn on) |
| "Court 3 tonight, not 2" | Announcements to everyone going (new) |
| "I can't run every week alone" | Up to 3 co-organizers who can edit and announce (new) |
| "Who actually showed up?" | Participants confirm "I went" themselves; organizer sees counts and regulars (new) |
| "Same thing next week" | Duplicate an activity in one tap (new) |
| "Invite my group into a private circle" | Circle invite links with a use limit and expiry (new) |
| "Send me the link with a preview" | WhatsApp/iMessage previews for public activities and circles (new; needs the CloudFront change applied) |

## Who and where (in order)

| Wave | Weeks | Towns | Groups to approach | Target |
| --- | --- | --- | --- | --- |
| 1 | 1–2 | Morrisville, Cary | 2 pickup groups (badminton, pickleball or cricket), 1 board-game or coffee group | 3 organizers, 25 members |
| 2 | 3–4 | Apex, RTP | 1 hiking or fitness group, 1 coding or networking meetup | +2 organizers, 50 members total |
| 3 | 5–6 | Raleigh, Durham | 1 tennis or running group, 1 community-events or newcomer group | +3 organizers, 80 members total |
| 4 | 7–8 | All six | Organizers invite their own members; referral links from members | 100 members total |

Approach each organizer in person or with a personal message from the owner, with their
permission to follow up. Use public places they already meet at; never ask anyone to share a
home address. If an organizer says no, do not message their members.

**Capacity check.** 100 members is about 8 organizers with 10–15 people each. Moderation stays
with the owner (reports reviewed within 24 hours) until a trusted organizer is made a
moderator.

## Weekly cadence

| Day | Owner does |
| --- | --- |
| Monday | Copy last week's row from `/admin` → "Beta metrics" into the [metrics log](../launch/metrics-log.md). Review reports. |
| Tuesday | Check in with each organizer: what was hard this week? Log product issues as GitHub issues, without names. |
| Thursday | Post or help post the weekend's activities; check each has a share link out. |
| Sunday | Note which activities reached two or more participants. |

## Growth loops, privacy-conscious

- **Share links** (`/a/<id>`) render signed out and carry `?ref=<username>` when a member
  shares. The referral is recorded once, at the first sign-in, as `referredBy`; unknown or
  deleted usernames are ignored. The referrer's identity is never shown to the new member's
  contacts, and no contact lists are uploaded.
- **Invite codes** per group, so each group is a cohort. Codes can be capped and revoked.
- **Circle invite links** (`/join/<code>`, shared as `/s/i/<code>` when previews are on): the
  organizer brings their existing group into a private circle without approving each person.
  Capped, expiring and revocable; the preview of a private circle shows no name.
- **Rich previews** in WhatsApp and Messages for public activities and circles only, so a shared
  link shows what, when and roughly where (area label), never a private item.
- **Calendar files** keep the activity visible in people's own calendars without reminders
  from us.
- **Quick-start templates** for the eleven launch activity types make a first activity take
  about a minute (measured: 4–5 s of scripted interaction in the e2e test; a person typing will
  take longer).

Not used: contact-book upload, follow suggestions from phone numbers, auto-posting to other
apps, unrestricted direct messages, live location.

## Analytics plan (privacy-preserving)

Principles, unchanged from the [launch plan](../launch/launch-plan-v1.md#measuring-with-minimal-personal-data):
no analytics SDK, no pixels, no page-view or click logging, aggregates only, groups under 5
shown as "<5", team accounts excluded, no names in any report.

| Metric | Definition | Source | Status |
| --- | --- | --- | --- |
| Registration conversion | Accounts created ÷ invite codes handed out, per cohort | Invite code use count; accounts' `inviteCode` | Partial: accounts per cohort are on `/admin`; "codes handed out" is the owner's own count |
| Onboarding completion | Onboarded ÷ accounts created, per cohort | `onboarded`, `createdAt` | **Built** (`/admin` metrics) |
| First activity creation | Share of onboarded members who created an activity within 7 days | Activities' `organizerId`, `createdAt` | Gap: add to `GET /v1/admin/metrics` |
| Participation | Share of activated members who joined someone else's activity in the week | Participant `joinedAt` | Partial: joins count as meaningful actions; not split out |
| Weekly active members (WAM) | Distinct members with a meaningful action in the week | Existing items | **Built** |
| Activities with ≥ 2 participants | Activities that started in the week with `participantCount ≥ 2`, not cancelled or removed | Activity items | Gap: add to the metrics endpoint |
| D7 / D30 retention | Of members created on day 0, share with a meaningful action on days 7–13 / 30–36 | `createdAt` and actions | Gap: weekly retention is built; day-based is a small change |
| Referral conversion | Accounts with `referredBy` that became activated ÷ accounts with `referredBy` | `referredBy`, activation | Gap. Clicks are not counted on purpose (no visit logging), so this is conversion after sign-up only |
| Safety reports | Reports per week, per 100 WAM; share resolved within 24 hours; auto-hides | Report items, resolutions | Partial: the moderation queue lists them; weekly counts not on `/admin` yet |
| Cost per active user | Monthly AWS cost (Cost Explorer, excluding the domain) ÷ monthly active members | Cost Explorer (owner) + `/admin` | Manual, monthly |

The gaps are one small change to `domain/metrics.ts` with an integration test; it is item 4 in
the next engineering tasks of the readiness report.

**Now also on `/admin` → Overview (2026-12-15):** daily and monthly active members, returning
members, sign-ups and onboarding rate, activities created and the share that reached two
people, joins, invited sign-ups as a share of sign-ups, activities by city and category, open
reports, suspended accounts and API errors, from aggregate counters (no scans, no names). Counts
start when the counters are deployed.

## Feedback loop

- **In the app:** Settings → Beta feedback (idea, problem or praise). Anonymous unless the
  member allows a reply. The owner reads it on `/admin` weekly (Monday, with the metrics).
- **Organizer check-ins:** the Tuesday conversation above; log issues without names.
- **What we do with it:** each week pick at most two problems to fix and tell organizers what
  changed. Feedback text is never published or quoted without permission.

## Targets (hypotheses, revisit after wave 2)

| Measure | Target by week 8 |
| --- | --- |
| Genuine members | 100 |
| Onboarding completion | ≥ 80 % |
| Activities with ≥ 2 participants | ≥ 20 per week |
| WAM ÷ members | ≥ 35 % |
| D30 retention of activated members | ≥ 20 % |
| Reports resolved within 24 hours | 100 % |
| AWS cost | Under $5/month for production plus staging (model: about $4–6 with reminders on; the hard ceiling is the $50 budget) |
| Organizers hosting weekly | ≥ 6 of the ~8 recruited organizers host at least one activity a week by week 6 |
| Reminder and announcement complaints | No more than 1 opt-out from reminders per 10 members (a sign they are useful, not noise) |
| Feedback | ≥ 15 feedback messages by week 8, each read within a week |

**Stop or pause if:** a launch blocker appears (see the launch plan), a privacy complaint is
substantiated, or reports cannot be reviewed within 24 hours.
