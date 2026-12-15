# Analytics and discovery ranking

## Admin overview (aggregate counters)

`GET /v1/admin/overview?days=1..90` (admins only; `requireAdmin` on the server, the page is
hidden for others) reads about 40 items: one counter item per day in the window, three month
items, one total item, this month's city items and the open-reports index. **No table scans,
no per-member rows, no names.**

| Item | Key | Fields |
| --- | --- | --- |
| Day | `STATS#<YYYY-MM-DD>` / `DAY` | `active`, `returning`, `signups`, `onboarded`, `activities`, `joins`, `reachedTwo`, `referredSignups`, `inviteSignups`, `apiErrors`, `cat_<category>` |
| Month | `STATS#<YYYY-MM>` / `MONTH` | `active`, `signups` |
| City | `STATS#<YYYY-MM>` / `CITY#<area label>` | `activities` (area label as shown publicly, never a cell) |
| Total | `STATS#TOTAL` / `ALL` | `members`, `suspended` |

Definitions:

- **Active (DAU, MAU):** distinct members who made an authenticated request that day or
  month. Marked by one conditional write of `lastActiveDay` / `lastActiveMonth` on the member's
  own item, so each member counts once per day. Admin accounts, suspended accounts and accounts
  that have not finished onboarding are excluded. Day and month counter items expire after
  800 days (TTL).
- **Returning:** active today, signed up more than 7 days ago, and active on some earlier day.
- **Reached two:** an activity's participant count first reached 2 (conditional `reachedTwoAt`
  on the activity, so it counts once even if people leave and rejoin).
- **Invitation conversion:** sign-ups with a referral or beta invite ÷ all sign-ups.
- **API errors:** responses with status ≥ 500, counted in the app's error handler.

Counter writes never fail a request: errors are logged and swallowed. Counts begin when the
counters were deployed; earlier activity is not backfilled (the overview says so). Costs are
not shown in the app: read them in Cost Explorer (see the
[cost estimate](../operations/cost-estimate.md)).

Hot keys: every active member updates today's `STATS#<day>` item once a day. At 300k daily
active members that is about 3.5 writes/s on one item on average and well under DynamoDB's
1,000 writes/s per partition at a 10× peak. Shard the day item (`DAY#<0..9>`) before 1M DAU.

## Home discovery

`GET /v1/discover/home?radius=&unit=&tz=` returns ranked sections in one call: recommended
(with reasons), today, this weekend, new near you, popular nearby, and the member's own
circles. It reads one geo query of at most 60 upcoming activities within the chosen radius
(160 km for "any distance"), the member's last 40 joins and their circles. Sections are
computed in the member's time zone (`tz`, validated against the IANA database).

**Ranking is plain rules, and each card says why** (`apps/api/src/domain/recommend.ts`):

| Signal | Points | Reason shown |
| --- | --- | --- |
| Shares your interests | +3 per match, up to 2 matches | "Matches your interest: Cricket" |
| Same category as activities you joined before | +1 per past join, up to +2 | "Like sports you’ve joined before" |
| From one of your circles | +3 | "From your circle Cary Racket Sports" |
| Close by | +2 within 5 km, +1 within 15 km | none (the card already shows the distance bucket) |
| Starts within 3 days | +1 | "Coming up soon" |
| 1–2 spots left | +1 | "2 spots left" |
| Full | −4 | "Full: waitlist open" |
| 3 or more going | +1 to +2 | "5 going" |
| Created in the last 7 days | +1 | "New this week" |

Only activities with a positive score appear in "Recommended", at most 3 reasons per card,
ties broken by start time.

No machine learning, no paid service, nothing about other members' behavior beyond public
counts.

**Privacy.** Discovery ranks *activities*, never people. "Similar people" stays in Explore and
uses the existing people index, which is mutual opt-in, capped at 25 mi, floored at 8 km
distance buckets and excludes blocks in both directions. Recommendations never reveal who else
joined or where anyone lives; activity distances are the same buckets the rest of the API uses,
and the geo query starts from the member's own area cell, so changing the radius cannot be used
to triangulate a person.

## Tests

`apps/api/test/analytics.test.ts` (counters, admin-only access, feedback) and
`apps/api/test/discovery.test.ts` (sections, reasons, blocks, private activities, time zones).
