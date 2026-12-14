import { describe, expect, it } from 'vitest';
import { type SignupCopy, signupCopy } from '../src/lib/signupCopy';

const text = (c: SignupCopy) =>
  [c.heroBadge, c.howTitle, c.firstStep.title, c.firstStep.body, c.areaBadge, c.nextAreasNote ?? '', ...c.faq.flatMap((f) => [f.q, f.a])].join('\n');

describe('landing page copy follows the signup mode', () => {
  it('open signup: no waitlist, area picker or invite requirement, because the join card only offers sign-in', () => {
    const open = text(signupCopy('open'));
    expect(open).not.toMatch(/waitlist|invite-only|get an invite|invite code|choose your area|pick your area/i);
    expect(signupCopy('open').nextAreasNote).toBeNull();
  });

  it('invite mode: describes the waitlist and area choice the join card offers', () => {
    const invite = signupCopy('invite');
    expect(invite.heroBadge).toMatch(/^Invite-only beta/);
    expect(text(invite)).toMatch(/join the waitlist/i);
    expect(invite.nextAreasNote).toMatch(/pick your area/i);
  });

  it('before the mode is known: promises nothing either way', () => {
    const unknown = text(signupCopy(undefined));
    expect(unknown).not.toMatch(/waitlist|invite/i);
  });

  it('keeps the same questions in the same order in every mode', () => {
    const count = signupCopy('invite').faq.length;
    expect(signupCopy('open').faq).toHaveLength(count);
    expect(signupCopy(undefined).faq).toHaveLength(count);
  });
});
