import { describe, expect, it } from 'vitest';
import { landingPath, onboardingPath, safeNext, signInPath } from '../src/lib/navigation';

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
});
