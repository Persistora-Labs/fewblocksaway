import type { InviteCheck, SignupStatus, WaitlistJoinInput } from '@fewblocksaway/shared';
import { useQuery } from '@tanstack/react-query';
import { get, post } from './api';

/**
 * Invite-only beta helpers. An invite code arrives in a link (`/?invite=<code>`) or is typed in.
 * It lives in sessionStorage for the tab, so it survives the redirect to the sign-in provider and
 * reaches POST /session, which spends it when the account is created.
 */
const INVITE_KEY = 'nc.invite';

export const normalizeInvite = (s: string) => s.toLowerCase().replace(/[\s-]/g, '');

export function getInvite(): string | null {
  try {
    return sessionStorage.getItem(INVITE_KEY);
  } catch {
    return null;
  }
}

export function setInvite(code: string) {
  sessionStorage.setItem(INVITE_KEY, normalizeInvite(code));
}

export function clearInvite() {
  sessionStorage.removeItem(INVITE_KEY);
}

/** Remember an invite from the URL. Anything that is not code-shaped is ignored. */
export function captureInviteFromUrl(search: string) {
  const raw = new URLSearchParams(search).get('invite');
  if (raw && /^[a-z0-9-\s]{8,64}$/i.test(raw)) setInvite(raw);
}

export function useSignupStatus() {
  return useQuery({
    queryKey: ['public', 'signup'],
    queryFn: ({ signal }) => get<SignupStatus>('/signup', signal),
    staleTime: 5 * 60_000,
  });
}

export function useInviteCheck(code: string | null) {
  return useQuery({
    queryKey: ['public', 'invite', code],
    enabled: Boolean(code),
    queryFn: ({ signal }) => get<InviteCheck>(`/invites/${encodeURIComponent(code!)}`, signal),
    staleTime: 60_000,
    retry: false,
  });
}

export const joinWaitlist = (input: WaitlistJoinInput) => post<{ ok: true }>('/waitlist', input);

export const INVITE_REASONS: Record<NonNullable<InviteCheck['reason']>, string> = {
  not_found: 'We couldn’t find that invite code. Check it and try again.',
  expired: 'This invite has expired. Ask the person who sent it for a new one.',
  used_up: 'This invite has already been used as many times as it allows.',
  revoked: 'This invite is no longer valid.',
};
