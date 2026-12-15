import { describe, expect, it } from 'vitest';
import { activityIcs, icsEscape, icsFileName, icsFold } from '../src/calendar';

const base = {
  id: '01JTESTACTIVITY',
  title: 'Badminton doubles, all levels',
  description: 'Bring water; rackets to share.\nWe meet at court 3.',
  startsAt: '2026-12-19T14:00:00.000Z',
  endsAt: null,
  venueName: 'Bond Park community center',
  areaLabel: 'Cary, NC',
  shareUrl: 'https://staging.fewblocksaway.persistoralab.com/a/01JTESTACTIVITY',
  status: 'scheduled' as const,
};

describe('activity calendar file', () => {
  it('builds a valid event with a reminder and no private data', () => {
    const ics = activityIcs(base, new Date('2026-12-14T10:00:00Z'));
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain('DTSTART:20261219T140000Z');
    // No end time → two hours long.
    expect(unfolded).toContain('DTEND:20261219T160000Z');
    expect(unfolded).toContain('DTSTAMP:20261214T100000Z');
    expect(unfolded).toContain('SUMMARY:Badminton doubles\\, all levels');
    expect(unfolded).toContain('LOCATION:Bond Park community center\\, Cary\\, NC');
    expect(unfolded).toContain('Bring water\\; rackets to share.\\nWe meet at court 3.');
    expect(unfolded).toContain('TRIGGER:-PT120M');
    expect(unfolded).toContain('STATUS:CONFIRMED');
    expect(unfolded).not.toMatch(/ORGANIZER|ATTENDEE|GEO:|mailto/);
  });

  it('marks cancelled activities and keeps an explicit end time', () => {
    const ics = activityIcs({ ...base, status: 'cancelled', endsAt: '2026-12-19T15:30:00.000Z' });
    expect(ics).toContain('STATUS:CANCELLED');
    expect(ics).toContain('DTEND:20261219T153000Z');
  });

  it('folds long lines at 75 octets without splitting characters', () => {
    const long = `DESCRIPTION:${'🏸'.repeat(40)}`;
    const folded = icsFold(long);
    const enc = new TextEncoder();
    for (const line of folded.split('\r\n')) expect(enc.encode(line).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(long);
  });

  it('escapes and names files safely', () => {
    expect(icsEscape('a\\b;c,d\ne')).toBe('a\\\\b\\;c\\,d\\ne');
    expect(icsFileName('Café run: 5K!')).toBe('cafe-run-5k.ics');
    expect(icsFileName('🏸🏸')).toBe('activity.ics');
    expect(icsFileName('--- Doubles ---')).toBe('doubles.ics');
    expect(icsFileName(`${'-'.repeat(50_000)}x${'-'.repeat(50_000)}`)).toBe('x.ics');
  });
});
