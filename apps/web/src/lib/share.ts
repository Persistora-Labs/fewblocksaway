import { type CalendarActivity, activityIcs, icsFileName } from '@fewblocksaway/shared';

/**
 * Sharing an activity into the apps people already use to plan things (WhatsApp, Messages,
 * email). Links carry only what the public activity page shows; the optional `ref` is the
 * sharer's username so a new member can be credited to them (never a location or an id).
 */
export interface ShareTarget {
  id: 'whatsapp' | 'sms' | 'email';
  label: string;
  href: string;
}

export function withRef(url: string, ref?: string | null): string {
  const u = new URL(url, typeof location === 'undefined' ? 'https://fewblocksaway.invalid' : location.origin);
  if (ref && /^[a-z0-9._]{3,24}$/.test(ref)) u.searchParams.set('ref', ref);
  else u.searchParams.delete('ref');
  return u.toString();
}

export function shareMessage(a: { title: string; venueName: string; when: string }, link: string): string {
  return `${a.title} · ${a.when} at ${a.venueName}. Want to come? ${link}`;
}

export function shareTargets(a: { title: string; venueName: string; when: string }, link: string): ShareTarget[] {
  const text = shareMessage(a, link);
  return [
    { id: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(text)}` },
    // `sms:?&body=` works on both iOS and Android.
    { id: 'sms', label: 'Text message', href: `sms:?&body=${encodeURIComponent(text)}` },
    { id: 'email', label: 'Email', href: `mailto:?subject=${encodeURIComponent(a.title)}&body=${encodeURIComponent(text)}` },
  ];
}

/** Saves the activity as an .ics file that any calendar app opens, with a reminder built in. */
export function downloadCalendarFile(a: CalendarActivity): void {
  const blob = new Blob([activityIcs(a)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = icsFileName(a.title);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
