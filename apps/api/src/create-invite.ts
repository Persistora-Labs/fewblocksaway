/**
 * Create an invite code in the LOCAL development store, e.g. to sign up the first account when
 * the local API runs with SIGNUP_MODE=invite.
 *
 *   npm run create-invite -w @fewblocksaway/api -- "<label>" [maxUses=1] [expiresInDays=14]
 *
 * Stop the local API first (it keeps the store in memory and writes it on exit). Once an admin
 * account exists, create invites from /admin instead. For staging/production see
 * docs/runbooks/beta-access.md: the first invite there is a reviewed, owner-approved write.
 */
import { inviteCreateSchema } from '@fewblocksaway/shared';
import { resolve } from 'node:path';
import { loadConfig } from './config';
import { inviteItem, newInviteCode } from './domain/beta';
import { inviteUrl } from './domain/views';
import { localDeps } from './deps';

if ((process.env.STAGE ?? 'local') !== 'local') {
  console.error(`Refusing to run: STAGE is "${process.env.STAGE}". This script is for local development data only.`);
  process.exit(1);
}
const config = loadConfig({ ...process.env, STAGE: 'local' });
const parsed = inviteCreateSchema.safeParse({
  label: process.argv[2] ?? '',
  maxUses: Number(process.argv[3] ?? 1),
  expiresInDays: Number(process.argv[4] ?? 14),
});
if (!parsed.success) {
  console.error('Usage: npm run create-invite -w @fewblocksaway/api -- "<label>" [maxUses 1-500] [expiresInDays 1-90]');
  process.exit(1);
}
const deps = localDeps(config, resolve(process.env.DATA_DIR ?? '../../.data'));
const now = new Date();
const item = inviteItem({
  code: newInviteCode(),
  label: parsed.data.label,
  maxUses: parsed.data.maxUses,
  expiresAt: new Date(now.getTime() + parsed.data.expiresInDays * 86400_000).toISOString(),
  createdBy: 'local-script',
  createdAt: now.toISOString(),
});
await deps.table.put(item, { notExists: 'pk' });
deps.table.flush();
console.log(`Invite "${item.label}" (${item.maxUses} use${item.maxUses === 1 ? '' : 's'}, expires ${item.expiresAt.slice(0, 10)}):`);
console.log(`  code: ${item.code}`);
console.log(`  link: ${inviteUrl(deps, item.code)}`);
