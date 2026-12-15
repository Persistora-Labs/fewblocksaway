# Organizer tools

For people who run a regular group: the weekly badminton night, a cricket team, a board game
club. Built for the private beta's organizer-first plan
([nc-private-beta.md](../growth/nc-private-beta.md)).

| Tool | Who | Where | API |
| --- | --- | --- | --- |
| **Duplicate** an activity | Organizer, co-organizers | Activity page → Organizer tools → Duplicate. Opens Create with every detail copied and the date set one week later; the area must be picked again (activity views never include location cells). | client only (`/create?from=<id>`) |
| **Recurring series** | Organizer | Create → Repeat weekly or every 2 weeks, 2–8 dates, kept at the same local time across daylight saving changes. Cancel one date, or that date and later ones. | `POST /activities` with `repeat`, `POST /activities/:id/cancel` |
| **Co-organizers** (up to 3) | Organizer chooses from people going | Organizer tools → "Co-organizer". Co-organizers can edit details and post announcements and see the roster. They cannot cancel or change co-organizers. A co-organizer can step down. | `PUT/DELETE /activities/:id/cohosts/:uid` |
| **Capacity** | Organizer, co-organizers | Edit. Lowering below the number going is refused; raising it moves people in from the waitlist in order. | `PATCH /activities/:id` |
| **Announcements** | Organizer, co-organizers | A message to everyone going (≤ 500 characters, 10 a day), shown on the activity to participants and sent as a notification. | `POST/GET /activities/:id/announcements` |
| **Attendance** | Each participant, for themselves | "I went", from the start time until 7 days after. Organizers see who confirmed; nobody marks anyone else. | `PUT/DELETE /activities/:id/attendance`, `GET /activities/:id/roster` |
| **Roster** | Organizer, co-organizers | Who's going (with roles and confirmations) and the waitlist in order. | `GET /activities/:id/roster` |
| **History** | Organizer | Upcoming and past activities they host. | `GET /me/organizing?when=upcoming\|past` |
| **Stats** | Organizer, about their own activities | Profile: activities held, people joined, regulars (joined 2+), average fill, confirmations, last 90 days. | `GET /me/organizer-stats` |
| **Circle invite links** | Circle owner and moderators | Members tab → Invite links: choose uses (1–100) and expiry (1, 7 or 30 days), share, turn off. A link lets someone join a private circle without waiting for approval. | `POST/GET /circles/:id/invites`, `DELETE /circles/:id/invites/:code`, `POST /circle-invites/:code/accept` |
| **Templates** | Anyone | Quick start on Create for the launch activity types. | `ACTIVITY_TEMPLATES` |
| **Circle calendar** | Circle members | Circle → Activities lists upcoming circle activities; each can be added to a calendar (.ics). | `GET /circles/:id/activities` |

## Consent and privacy choices

- Attendance is self-reported. An organizer cannot mark someone absent, and nothing about
  attendance is visible to other participants.
- Stats are counts about the organizer's own activities; they name nobody.
- Co-organizers see the same roster the organizer sees and nothing else (no contact details,
  no locations).
- Announcements reach only people going; they are not public.

## Not built yet

- A shared circle calendar feed (`webcal://`) and per-series edits ("change all future dates").
- Organizer messaging to the waitlist; no-show tracking (deliberately not planned).
