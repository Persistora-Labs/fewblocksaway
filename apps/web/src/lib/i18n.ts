/**
 * Locale and time-zone helpers. Everything formats with the browser's locale (`undefined`), so
 * dates, times and numbers follow the member's own conventions; only the time zone of an
 * activity can differ from the viewer's, and then we say so.
 */
import { DEFAULT_TIME_ZONE, isValidTimeZone } from '@fewblocksaway/shared';

/** The browser's IANA zone, or the service default when the browser can't tell us. */
export function browserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && isValidTimeZone(tz) ? tz : DEFAULT_TIME_ZONE;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/**
 * "Times shown in Eastern Time" when an activity's zone differs from the viewer's, else null.
 * The activity's own clock is what the organizer meant; the viewer's clock is what we display.
 */
export function zoneNote(activityZone: string | undefined, iso: string, viewerZone = browserTimeZone()): string | null {
  if (!activityZone || activityZone === viewerZone) return null;
  const at = new Date(iso);
  const theirs = at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZone: activityZone, timeZoneName: 'short' });
  return `${theirs} where it happens`;
}
