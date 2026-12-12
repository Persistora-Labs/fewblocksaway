# Beta metrics log

One row per closed week, Monday to Sunday in America/New_York. The definitions are in the
[launch plan](launch-plan-v1.md#definitions).

**How to add a row.** Counts are as of the end of the week, so a closed week reads the same
later. Only an account deleted since then lowers it. On the Monday after a week closes, open `/admin` in production and go to
that week with "Previous week". Press **Copy row for metrics log** and paste the row at the
bottom of the table. Add a short note if something explains the numbers, such as "organizer
away" or "rain cancelled Saturday".

**Rules**

- Totals only. Never write names, usernames, emails, invite codes or places finer than a town.
- The `/admin` card already hides groups under 5 people. Do not work them out by hand from other
  numbers.
- Record only real numbers from production. Never record local, seed or staging data, and never
  backfill estimates. A missed week stays empty with a note.
- This file is public in the repository. Anything that should not be public stays out of it.

| Week of (Monday) | Accounts | Invited and onboarded | Activated | Active this week | Meaningful actions | First response within 48 h | Returning activated | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
