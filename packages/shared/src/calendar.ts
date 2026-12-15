/**
 * "Add to calendar" for activities: an RFC 5545 iCalendar file built on the device from data the
 * viewer already has. It carries only what the activity page shows (title, time, meeting point,
 * area, link) — no organizer email, no coordinates — and a reminder two hours before, so a
 * calendar app reminds people without FewBlocksAway sending anything.
 */
export interface CalendarActivity {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  venueName: string;
  areaLabel: string;
  shareUrl: string;
  status: 'scheduled' | 'cancelled' | 'removed';
}

/** Activities without an end time are shown as two hours long. */
export const DEFAULT_CALENDAR_HOURS = 2;
export const CALENDAR_REMINDER_MINUTES = 120;

/** Escapes a TEXT value (RFC 5545 §3.3.11). */
export function icsEscape(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Folds a content line at 75 octets without splitting a UTF-8 character (RFC 5545 §3.1). */
export function icsFold(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74; // continuation lines start with a space
    if (bytes + size > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

export function activityIcs(a: CalendarActivity, now: Date = new Date()): string {
  const end = a.endsAt ?? new Date(Date.parse(a.startsAt) + DEFAULT_CALENDAR_HOURS * 3600_000).toISOString();
  const description = [a.description.trim(), `Details and updates: ${a.shareUrl}`].filter(Boolean).join('\n\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Persistora Labs//FewBlocksAway//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${a.id}@fewblocksaway`,
    `DTSTAMP:${utc(now.toISOString())}`,
    `DTSTART:${utc(a.startsAt)}`,
    `DTEND:${utc(end)}`,
    `SUMMARY:${icsEscape(a.title)}`,
    `LOCATION:${icsEscape(`${a.venueName}, ${a.areaLabel}`)}`,
    `DESCRIPTION:${icsEscape(description)}`,
    `URL:${a.shareUrl}`,
    `STATUS:${a.status === 'scheduled' ? 'CONFIRMED' : 'CANCELLED'}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(`Starting soon: ${a.title}`)}`,
    `TRIGGER:-PT${CALENDAR_REMINDER_MINUTES}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

/** A safe download name: "badminton-doubles.ics". */
export function icsFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    // Runs are already one '-', so trimming one at each end is enough (and linear-time).
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return `${slug || 'activity'}.ics`;
}
