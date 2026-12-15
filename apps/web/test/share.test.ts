import { describe, expect, it } from 'vitest';
import { shareMessage, shareTargets, withRef } from '../src/lib/share';

const activity = { title: 'Pickleball open play', venueName: 'Bond Park courts', when: 'Saturday · 9:00 AM' };

describe('activity sharing', () => {
  it('builds WhatsApp, text and email links with the same message', () => {
    const link = 'https://staging.fewblocksaway.persistoralab.com/a/abc?ref=sam';
    const targets = shareTargets(activity, link);
    expect(targets.map((t) => t.id)).toEqual(['whatsapp', 'sms', 'email']);
    const text = shareMessage(activity, link);
    expect(text).toBe(`Pickleball open play · Saturday · 9:00 AM at Bond Park courts. Want to come? ${link}`);
    expect(targets[0]!.href).toBe(`https://wa.me/?text=${encodeURIComponent(text)}`);
    expect(decodeURIComponent(targets[1]!.href.split('body=')[1]!)).toBe(text);
    expect(targets[2]!.href).toContain(`subject=${encodeURIComponent(activity.title)}`);
  });

  it('adds only a valid username as the referral, and never anything else', () => {
    expect(withRef('https://x.invalid/a/1', 'sam.k')).toBe('https://x.invalid/a/1?ref=sam.k');
    expect(withRef('https://x.invalid/a/1?ref=old', null)).toBe('https://x.invalid/a/1');
    expect(withRef('https://x.invalid/a/1', 'Bad Name<script>')).toBe('https://x.invalid/a/1');
  });
});
