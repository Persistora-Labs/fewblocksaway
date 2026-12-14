import type { SignupMode } from '@fewblocksaway/shared';

/**
 * Landing-page copy that depends on how people get in. The join card (components/BetaJoin.tsx)
 * offers the waitlist and invite codes in invite mode (the default for deployed environments) and
 * only sign-in in open mode, so the rest of the page has to promise the same thing. Until the mode
 * has loaded, the copy says only what is true in both modes.
 */
export interface SignupCopy {
  heroBadge: string;
  howTitle: string;
  firstStep: { title: string; body: string };
  areaBadge: string;
  /** Under "the rest of the Research Triangle". Only the waitlist lets people choose an area there. */
  nextAreasNote: string | null;
  faq: Array<{ q: string; a: string }>;
}

const SHARED_FAQ: SignupCopy['faq'] = [
  {
    q: 'Is there an app to download?',
    a: 'No download needed. FewBlocksAway runs in your phone’s browser, and you can add it to your home screen so it opens like an app.',
  },
  {
    q: 'Does it cost anything?',
    a: 'No. FewBlocksAway is free to join and use.',
  },
];

const INVITE: SignupCopy = {
  heroBadge: 'Invite-only beta · Morrisville & Cary, NC',
  howTitle: 'From invite to first game in minutes',
  firstStep: { title: 'Get an invite', body: 'Use the link from your group’s organizer, or join the waitlist and we’ll email you when there’s a spot.' },
  areaBadge: 'Beta: invite-only',
  nextAreasNote: 'Join the waitlist and pick your area; it helps decide where we open next.',
  faq: [
    {
      q: 'Why is it invite-only?',
      a: 'We’re starting small in Morrisville and Cary so that the first people who join find real activity close by, and so we can fix problems quickly. We open more spots as local groups join.',
    },
    {
      q: 'Who can join?',
      a: 'Adults 18 and older. The beta is focused on Morrisville and Cary. If you live elsewhere in the Triangle, join the waitlist and choose your area; that tells us where to open next.',
    },
    {
      q: 'What do you do with my email?',
      a: 'We use it to send your invite and occasional beta updates, and nothing else. We don’t sell it or share it. Every email lets you leave the list, and waitlist requests are deleted automatically after a year.',
    },
    ...SHARED_FAQ,
  ],
};

/** True whether or not signup is open: no waitlist, no promise that an invite is or isn't needed. */
const EITHER: SignupCopy = {
  heroBadge: 'Beta · Morrisville & Cary, NC',
  howTitle: 'From sign-up to first game in minutes',
  firstStep: { title: 'Create your account', body: 'Start right here on this page. It’s free.' },
  areaBadge: 'Beta',
  nextAreasNote: null,
  faq: [
    {
      q: 'Why start in Morrisville and Cary?',
      a: 'So that the first people who join find real activity close by, and so we can fix problems quickly. More of the Triangle comes next, as local activity grows.',
    },
    {
      q: 'Who can join?',
      a: 'Adults 18 and older. The beta is focused on Morrisville and Cary, so that’s where you’ll find the most going on at first.',
    },
    {
      // Matches the draft privacy policy: the identity provider holds the address for sign-in.
      q: 'What do you do with my email?',
      a: 'We use it to sign you in. It’s held by our sign-in provider, it isn’t shown to other members, and we don’t sell it.',
    },
    ...SHARED_FAQ,
  ],
};

const OPEN: SignupCopy = {
  ...EITHER,
  heroBadge: 'Open beta · Morrisville & Cary, NC',
  firstStep: { title: 'Create your account', body: 'Sign in right here on this page. It’s free, and you don’t need an invite.' },
  areaBadge: 'Beta: open to join',
};

export function signupCopy(mode: SignupMode | undefined): SignupCopy {
  return mode === 'invite' ? INVITE : mode === 'open' ? OPEN : EITHER;
}
