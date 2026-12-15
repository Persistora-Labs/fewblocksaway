/**
 * Time-zone helpers built on Intl only (no tz database shipped to the browser).
 *
 * Activities are stored as UTC instants. A recurring series must keep its *local* wall-clock
 * time (Saturday 9:00 AM stays 9:00 AM across a daylight-saving change), so occurrences are
 * computed in the organizer's IANA time zone, not by adding 7 × 24 hours.
 */

/** The launch region's zone. Used only when an older client sends no time zone. */
export const DEFAULT_TIME_ZONE = 'America/New_York';

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** True for a zone name the runtime knows (e.g. "America/New_York", "Asia/Kolkata", "UTC"). */
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64) return false;
  try {
    formatter(tz);
    return true;
  } catch {
    return false;
  }
}

export interface WallTime {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** The wall-clock reading of an instant in a zone. */
export function wallTime(instantMs: number, timeZone: string): WallTime {
  const parts = formatter(timeZone).formatToParts(new Date(instantMs));
  const get = (t: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour') % 24, minute: get('minute'), second: get('second') };
}

/** Offset of the zone from UTC at an instant, in ms (e.g. -5 h for New York in winter). */
export function zoneOffsetMs(instantMs: number, timeZone: string): number {
  const w = wallTime(instantMs, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

/**
 * The instant at which the zone's clock reads `w`. In a spring-forward gap (a time that does not
 * exist) this lands one hour later; in a fall-back overlap it picks the first occurrence.
 */
export function instantOf(w: WallTime, timeZone: string): number {
  const naive = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  // The two offsets in force around the target (equal except near a transition).
  const offsets = new Set([zoneOffsetMs(naive - 86400_000, timeZone), zoneOffsetMs(naive + 86400_000, timeZone)]);
  const exact = [...offsets].map((o) => naive - o).filter((t) => zoneOffsetMs(t, timeZone) === naive - t);
  if (exact.length) return Math.min(...exact);
  // A skipped (spring-forward) time: move forward by the gap, as calendars do.
  return Math.max(...[...offsets].map((o) => naive - o));
}

/**
 * Adds whole calendar days in a zone, keeping the local time of day. 2027-03-06 09:00 New York
 * (EST) plus 7 days is 2027-03-13 09:00 EDT: 167 elapsed hours, not 168.
 */
export function addLocalDays(iso: string, days: number, timeZone: string): string {
  const ms = Date.parse(iso);
  const w = wallTime(ms, timeZone);
  // Date.UTC normalizes day overflow (Jan 35 -> Feb 4), so plain addition is safe.
  const shifted = new Date(Date.UTC(w.year, w.month - 1, w.day + days));
  const target: WallTime = { ...w, year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
  return new Date(instantOf(target, timeZone) + (ms % 1000)).toISOString();
}

/** Calendar date (YYYY-MM-DD) of an instant in a zone. */
export function localDate(instantMs: number, timeZone: string): string {
  const w = wallTime(instantMs, timeZone);
  return `${w.year}-${String(w.month).padStart(2, '0')}-${String(w.day).padStart(2, '0')}`;
}

/** Day of week (0 = Sunday) of an instant in a zone. */
export function localWeekday(instantMs: number, timeZone: string): number {
  const w = wallTime(instantMs, timeZone);
  return new Date(Date.UTC(w.year, w.month - 1, w.day)).getUTCDay();
}
