import { INVITE_CODE_ALPHABET, INVITE_CODE_LENGTH, type InviteProblem } from '@fewblocksaway/shared';
import { createHash, randomInt } from 'node:crypto';
import type { Deps } from '../context';
import { ApiError } from '../lib/errors';
import { ALL_INVITES_PK, keys } from '../store/keys';
import type { Condition, TransactOp } from '../store/table';
import type { InviteItem } from './model';

/** ~59 bits from a CSPRNG; guessing is further limited by per-IP rate limits. */
export function newInviteCode(): string {
  let code = '';
  for (let i = 0; i < INVITE_CODE_LENGTH; i++) code += INVITE_CODE_ALPHABET[randomInt(INVITE_CODE_ALPHABET.length)];
  return code;
}

/** Why an invite cannot be used right now, or null if it can. */
export function inviteProblem(invite: InviteItem | undefined, now: Date): InviteProblem | null {
  if (!invite) return 'not_found';
  if (invite.status === 'revoked') return 'revoked';
  if (invite.expiresAt <= now.toISOString()) return 'expired';
  if (invite.uses >= invite.maxUses) return 'used_up';
  return null;
}

const PROBLEM_MESSAGES: Record<InviteProblem, string> = {
  not_found: 'We couldn’t find that invite code. Check it and try again.',
  expired: 'This invite has expired. Ask the person who sent it for a new one.',
  used_up: 'This invite has already been used as many times as it allows. Ask for a new one.',
  revoked: 'This invite is no longer valid. Ask the person who sent it for a new one.',
};

export function inviteError(problem: InviteProblem | 'missing'): ApiError {
  if (problem === 'missing') {
    return new ApiError(403, 'invite_required', 'FewBlocksAway is invite-only during the beta. Join the waitlist, or use the invite link you were sent.');
  }
  return new ApiError(403, 'invite_invalid', PROBLEM_MESSAGES[problem], { invite: problem });
}

/** Spends one use of an invite inside the account-creation transaction. */
export function consumeInviteOp(code: string, now: Date): TransactOp {
  const usable: Condition = {
    and: [
      { attr: 'status', op: '=', value: 'active' },
      { attr: 'expiresAt', op: '>', value: now.toISOString() },
      { attr: 'uses', op: '<', attrRef: 'maxUses' },
    ],
  };
  return { update: keys.invite(code), spec: { add: { uses: 1 } }, condition: usable };
}

export function inviteItem(input: { code: string; label: string; maxUses: number; expiresAt: string; createdBy: string; createdAt: string; waitlistId?: string }): InviteItem {
  return {
    ...keys.invite(input.code),
    type: 'invite',
    code: input.code,
    label: input.label,
    maxUses: input.maxUses,
    uses: 0,
    status: 'active',
    expiresAt: input.expiresAt,
    createdBy: input.createdBy,
    createdAt: input.createdAt,
    ...(input.waitlistId ? { waitlistId: input.waitlistId } : {}),
    gsi4pk: ALL_INVITES_PK,
    gsi4sk: `${input.createdAt}#${input.code}`,
  };
}

/**
 * Waitlist ids are a salted hash of the normalized email: duplicates collide on purpose, and the
 * address itself never appears in a key, an index or a log line.
 *
 * The salt is IP_HASH_SALT. Do not rotate it while the waitlist is in use: after a rotation the
 * same email hashes to a new id, so a repeat request becomes a second entry.
 */
export function waitlistId(deps: Deps, email: string): string {
  return createHash('sha256').update(`waitlist:${deps.config.ipHashSalt}:${email.trim().toLowerCase()}`).digest('base64url').slice(0, 24);
}
