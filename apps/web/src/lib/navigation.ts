/**
 * Where to send someone after sign-in and first-time profile setup.
 *
 * A destination travels as `?next=<path>`: through the landing page (`/?signin=1&next=…`), the
 * identity provider round trip (kept in sessionStorage as `nc.next`) and onboarding
 * (`/welcome?next=…`). The member gate in main.tsx decides between onboarding and the destination.
 */

const BASE = 'https://fewblocksaway.invalid';

/** Accept only paths on this app, including after URL normalization. */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/') || /[\\\s]/.test(next)) return null;
  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return null;
  }
  if (url.origin !== BASE || url.pathname === '/auth/callback' || url.pathname === '/welcome') return null;
  return url.pathname + url.search + url.hash;
}

/** The landing page's sign-in card, returning to `next` afterwards. */
export const signInPath = (next: string) => {
  const target = safeNext(next);
  return target && target !== '/' ? `/?signin=1&next=${encodeURIComponent(target)}` : '/?signin=1';
};

/**
 * The landing page's own "Sign in" link. The page may already carry a destination (`/?next=…`,
 * from a signed-out "Join" link); switching to the sign-in card must keep it.
 */
export const landingSignInPath = (search: string) => signInPath(new URLSearchParams(search).get('next') ?? '/');

/**
 * Navigation state the landing header's "Sign in" sends. Clicking it while the URL already is that
 * link changes nothing in the URL, so the join card also switches on this marker.
 */
export const SIGN_IN_REQUEST = { signIn: true } as const;
export const isSignInRequest = (state: unknown) => typeof state === 'object' && state !== null && (state as { signIn?: unknown }).signIn === true;

/** First-time profile setup, returning to `next` afterwards. */
export const onboardingPath = (next: string | null) => {
  const target = safeNext(next);
  return target && target !== '/' ? `/welcome?next=${encodeURIComponent(target)}` : '/welcome';
};

/**
 * `/` continuing to `next`: the landing page when signed out (its join card keeps `next`), the
 * member gate when signed in, which waits for the account, sends a new account through onboarding,
 * then opens `next`. The auth callback goes here once tokens are stored.
 */
export const landingPath = (next: string | null) => {
  const target = safeNext(next);
  return target && target !== '/' ? `/?next=${encodeURIComponent(target)}` : '/';
};
