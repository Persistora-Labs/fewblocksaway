import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SIGN_IN_REQUEST, isSignInRequest, landingPath, landingSignInPath, onboardingPath, safeNext, signInPath } from '../src/lib/navigation';

const BASE = 'https://fewblocksaway.invalid';
const nextOf = (path: string) => safeNext(new URL(path, BASE).searchParams.get('next'));

describe('sign-in destinations', () => {
  it('keeps an activity or creation destination through sign-in, the auth callback and onboarding', () => {
    for (const path of ['/a/event-123?ref=host#discussion', '/create']) {
      // Join activity / a member page while signed out -> the landing page's sign-in card.
      const login = signInPath(path);
      expect(new URL(login, BASE).searchParams.get('signin')).toBe('1');
      expect(nextOf(login)).toBe(path);
      // The auth callback returns through the member gate at `/`.
      const back = landingPath(nextOf(login));
      expect(new URL(back, BASE).pathname).toBe('/');
      expect(nextOf(back)).toBe(path);
      // A new account goes through onboarding, which then opens the destination.
      expect(nextOf(onboardingPath(nextOf(back)))).toBe(path);
    }
  });

  it('drops a destination that is just the home page', () => {
    expect(signInPath('/')).toBe('/?signin=1');
    expect(landingPath(null)).toBe('/');
    expect(landingPath('/')).toBe('/');
    expect(onboardingPath(null)).toBe('/welcome');
    expect(onboardingPath('/')).toBe('/welcome');
  });

  it('rejects external redirects, browser-normalized backslashes and auth loops', () => {
    for (const path of [null, undefined, '', 'https://example.com', '//example.com', '///example.com', '/\\example.com', '/\n/example.com', '/\t/example.com', '/auth/callback?code=x', '/welcome', '/welcome?next=/a/x', '/a/../welcome']) {
      expect(safeNext(path)).toBeNull();
    }
    expect(landingPath('//example.com')).toBe('/');
    expect(onboardingPath('https://example.com')).toBe('/welcome');
    expect(signInPath('/auth/callback')).toBe('/?signin=1');
  });

  it('keeps the destination when the landing page header switches to sign-in', () => {
    // A signed-out "Join" link opens the landing page with a destination...
    const next = '/a/act-123?ref=host';
    const landing = landingPath(next);
    expect(landing).toBe('/?next=%2Fa%2Fact-123%3Fref%3Dhost');
    // ...and the header's Sign in must carry it on, query included.
    const login = landingSignInPath(new URL(landing, BASE).search);
    expect(new URL(login, BASE).searchParams.get('signin')).toBe('1');
    expect(nextOf(login)).toBe(next);
    // Already on the sign-in card: same link.
    expect(landingSignInPath(new URL(login, BASE).search)).toBe(login);
    // No destination, or one that is not ours: plain sign-in.
    expect(landingSignInPath('')).toBe('/?signin=1');
    expect(landingSignInPath('?signin=1')).toBe('/?signin=1');
    for (const bad of ['https://example.com/a/x', '//example.com', '/\\example.com', '/welcome', '/auth/callback?code=x']) {
      expect(landingSignInPath(`?next=${encodeURIComponent(bad)}`)).toBe('/?signin=1');
    }
  });

  it('marks the header Sign in so a repeat click switches the card back', () => {
    // The URL is unchanged on a repeat click; only this marker tells the card to switch.
    expect(isSignInRequest(SIGN_IN_REQUEST)).toBe(true);
    // Anchor jumps (#join) and other navigations carry no state and keep the chosen view.
    for (const state of [null, undefined, {}, { signIn: 'yes' }, 'signIn']) expect(isSignInRequest(state)).toBe(false);
  });

  it('keeps the city chosen on an interest page through join, sign-in and onboarding', () => {
    const page = '/i/badminton?city=us-nc-cary';
    const joinLink = landingPath(page);
    expect(joinLink).toBe('/?next=%2Fi%2Fbadminton%3Fcity%3Dus-nc-cary');
    const login = landingSignInPath(new URL(joinLink, BASE).search);
    expect(nextOf(login)).toBe(page);
    expect(nextOf(landingPath(nextOf(login)))).toBe(page);
    expect(nextOf(onboardingPath(nextOf(login)))).toBe(page);
  });

  it('builds every sign-in and join link with these helpers', () => {
    // Hand-built `/?next=` and `/?signin=1` links dropped the page's query (and skipped encoding).
    const src = fileURLToPath(new URL('../src', import.meta.url));
    const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.replace(/\\/g, '/').endsWith('lib/navigation.ts'));
    const offenders = files.filter((f) => {
      const code = readFileSync(join(src, f), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      return /[`'"]\/\?(?:[^`'"\s]*&)?(?:next|signin)=/.test(code);
    });
    expect(offenders).toEqual([]);
  });
});
