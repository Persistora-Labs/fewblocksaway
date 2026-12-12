import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { inviteItem } from '../src/domain/beta';
import { issueDevToken } from '../src/lib/auth';
import { keys } from '../src/store/keys';
import { DAY, setup } from './helpers';

const INVITE_MODE = { SIGNUP_MODE: 'invite' };

/** Invite mode with one admin, signed up through a bootstrap invite written straight to the table. */
async function inviteSetup() {
  const t = setup(undefined, INVITE_MODE);
  await t.table.put(inviteItem({ code: 'betakeystart', label: 'Owner bootstrap', maxUses: 1, expiresAt: new Date(Date.parse(t.nowIso()) + DAY).toISOString(), createdBy: 'test', createdAt: t.nowIso() }));
  const admin = await t.user('owner', { invite: 'betakeystart' });
  await t.makeAdmin(admin.id);
  const createInvite = async (body: Record<string, unknown> = {}) => {
    const res = await t.call('POST', '/v1/admin/invites', { token: admin.token, body: { label: 'Morrisville badminton group', maxUses: 2, expiresInDays: 7, ...body } });
    expect(res.status).toBe(201);
    return res.body.invite as { code: string; url: string; uses: number; maxUses: number };
  };
  const newSession = async (email: string, invite?: string) => {
    const token = await issueDevToken(t.config, email);
    return { token, res: await t.call('POST', '/v1/session', { token, ...(invite !== undefined ? { body: { invite } } : {}) }) };
  };
  return { ...t, admin, createInvite, newSession };
}

describe('signup mode', () => {
  it('is open locally and in tests, invite-only by default when deployed, and rejects unknown values', async () => {
    expect(setup().config.signupMode).toBe('open');
    expect((await setup().call('GET', '/v1/signup')).body).toEqual({ mode: 'open' });
    expect((await setup(undefined, INVITE_MODE).call('GET', '/v1/signup')).body).toEqual({ mode: 'invite' });
    const deployed = {
      STAGE: 'production',
      COGNITO_REGION: 'us-east-1',
      COGNITO_USER_POOL_ID: 'pool',
      COGNITO_CLIENT_ID: 'client',
      CURSOR_SECRET: 'c',
      IP_HASH_SALT: 's',
    } as NodeJS.ProcessEnv;
    expect(loadConfig(deployed).signupMode).toBe('invite');
    expect(loadConfig({ ...deployed, SIGNUP_MODE: 'open' }).signupMode).toBe('open');
    expect(() => loadConfig({ ...deployed, SIGNUP_MODE: 'everyone' })).toThrow(/SIGNUP_MODE/);
  });
});

describe('invite-only account creation', () => {
  it('refuses new accounts without a usable invite and creates nothing', async () => {
    const t = await inviteSetup();
    const none = await t.newSession('stranger@example.test');
    expect(none.res.status).toBe(403);
    expect(none.res.body.error.code).toBe('invite_required');

    const bogus = await t.newSession('stranger@example.test', 'not-a-code');
    expect(bogus.res.status).toBe(403);
    expect(bogus.res.body.error.code).toBe('invite_invalid');
    expect(bogus.res.body.error.fields.invite).toBe('not_found');

    const unknown = await t.newSession('stranger@example.test', 'abcdefghjkmn');
    expect(unknown.res.body.error.fields.invite).toBe('not_found');

    // No identity mapping was written, so the person can still sign up later with an invite.
    expect((await t.call('GET', '/v1/me', { token: none.token })).status).toBe(401);
    const invite = await t.createInvite();
    const later = await t.newSession('stranger@example.test', invite.code);
    expect(later.res.status).toBe(201);
  });

  it('spends one use per new account, stops at maxUses, and lets existing accounts sign in without one', async () => {
    const t = await inviteSetup();
    const invite = await t.createInvite({ maxUses: 2 });
    expect(invite.url).toBe(`http://localhost:5173/?invite=${invite.code}`);

    const a = await t.newSession('a@example.test', invite.code.toUpperCase().replace(/(.{4})/g, '$1-').slice(0, -1));
    expect(a.res.status).toBe(201);
    const b = await t.newSession('b@example.test', invite.code);
    expect(b.res.status).toBe(201);
    const c = await t.newSession('c@example.test', invite.code);
    expect(c.res.status).toBe(403);
    expect(c.res.body.error.fields.invite).toBe('used_up');

    expect((await t.table.get(keys.invite(invite.code)))?.uses).toBe(2);
    const priv = await t.table.get(keys.userPrivate(a.res.body.me.id));
    expect(priv?.inviteCode).toBe(invite.code);

    // Returning to an existing account needs no invite and spends nothing.
    const again = await t.call('POST', '/v1/session', { token: a.token });
    expect(again.status).toBe(200);
    expect(again.body.created).toBe(false);
    expect((await t.table.get(keys.invite(invite.code)))?.uses).toBe(2);
  });

  it('rejects expired and revoked invites, and checks a code without spending it', async () => {
    const t = await inviteSetup();
    const short = await t.createInvite({ expiresInDays: 1, maxUses: 5 });
    const check = await t.call('GET', `/v1/invites/${short.code}`);
    expect(check.body).toEqual({ valid: true, reason: null });
    expect((await t.table.get(keys.invite(short.code)))?.uses).toBe(0);
    expect((await t.call('GET', '/v1/invites/nope')).body).toEqual({ valid: false, reason: 'not_found' });

    const revoked = await t.createInvite();
    const rev = await t.call('POST', `/v1/admin/invites/${revoked.code}/revoke`, { token: t.admin.token });
    expect(rev.status).toBe(200);
    expect(rev.body.invite.status).toBe('revoked');
    expect((await t.call('GET', `/v1/invites/${revoked.code}`)).body.reason).toBe('revoked');
    expect((await t.newSession('r@example.test', revoked.code)).res.body.error.fields.invite).toBe('revoked');

    t.advance(DAY + 1000);
    expect((await t.call('GET', `/v1/invites/${short.code}`)).body.reason).toBe('expired');
    expect((await t.newSession('late@example.test', short.code)).res.body.error.fields.invite).toBe('expired');
  });

  it('keeps invite management for admins only', async () => {
    const t = await inviteSetup();
    const invite = await t.createInvite();
    const member = await t.user('member', { invite: invite.code });
    expect((await t.call('GET', '/v1/admin/invites')).status).toBe(401);
    expect((await t.call('GET', '/v1/admin/invites', { token: member.token })).status).toBe(403);
    expect((await t.call('POST', '/v1/admin/invites', { token: member.token, body: { label: 'x', maxUses: 1, expiresInDays: 1 } })).status).toBe(403);
    expect((await t.call('GET', '/v1/admin/waitlist', { token: member.token })).status).toBe(403);
    const list = await t.call('GET', '/v1/admin/invites', { token: t.admin.token });
    expect(list.body.items.map((i: { code: string }) => i.code)).toContain(invite.code);
    expect((await t.call('POST', '/v1/admin/invites', { token: t.admin.token, body: { label: 'x', maxUses: 0, expiresInDays: 1 } })).status).toBe(400);
  });

  it('leaves open mode unchanged: no invite needed', async () => {
    const t = setup();
    const token = await issueDevToken(t.config, 'open@example.test');
    expect((await t.call('POST', '/v1/session', { token })).status).toBe(201);
  });
});

describe('beta waitlist', () => {
  const join = (email: string, area = 'us-nc-morrisville') => ({ email, area, consent: true });

  it('saves a request, answers duplicates the same way, and keeps the original', async () => {
    const t = await inviteSetup();
    const first = await t.call('POST', '/v1/waitlist', { body: join('Neighbor@Example.test ') });
    expect(first.status).toBe(202);
    expect(first.body).toEqual({ ok: true });

    t.advance(60_000);
    const dup = await t.call('POST', '/v1/waitlist', { body: join('  neighbor@example.TEST', 'us-nc-cary') });
    expect(dup.status).toBe(202);
    expect(dup.body).toEqual(first.body);

    const list = await t.call('GET', '/v1/admin/waitlist', { token: t.admin.token });
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ email: 'neighbor@example.test', area: 'us-nc-morrisville', invitedAt: null });

    // The address is stored once, as a value; no key or index attribute contains it.
    const items = [...(t.table as unknown as { items: Map<string, Record<string, unknown>> }).items.values()];
    const keyFields = items.flatMap((i) => Object.entries(i).filter(([k]) => k === 'pk' || k === 'sk' || /^gsi\d(pk|sk)$/.test(k)).map(([, v]) => String(v)));
    expect(keyFields.some((v) => v.includes('neighbor'))).toBe(false);
    const stored = items.find((i) => i.type === 'waitlist');
    expect(typeof stored?.ttl).toBe('number');
  });

  it('rejects invalid requests with field errors and saves nothing', async () => {
    const t = await inviteSetup();
    const bad = await t.call('POST', '/v1/waitlist', { body: { email: 'not-an-email', area: 'us-nc-cary', consent: true } });
    expect(bad.status).toBe(400);
    expect(bad.body.error.fields.email).toBeTruthy();
    const noConsent = await t.call('POST', '/v1/waitlist', { body: { email: 'ok@example.test', area: 'us-nc-cary', consent: false } });
    expect(noConsent.status).toBe(400);
    expect(noConsent.body.error.fields.consent).toBeTruthy();
    const area = await t.call('POST', '/v1/waitlist', { body: { email: 'ok@example.test', area: 'atlantis', consent: true } });
    expect(area.status).toBe(400);
    expect(area.body.error.fields.area).toBeTruthy();
    expect((await t.call('GET', '/v1/admin/waitlist', { token: t.admin.token })).body.items).toHaveLength(0);
  });

  it('turns a request into a single-use invite once, and removes requests on demand', async () => {
    const t = await inviteSetup();
    await t.call('POST', '/v1/waitlist', { body: join('first@example.test') });
    t.advance(1000);
    await t.call('POST', '/v1/waitlist', { body: join('second@example.test', 'us-nc-cary') });
    const list = (await t.call('GET', '/v1/admin/waitlist', { token: t.admin.token })).body.items;
    expect(list.map((w: { email: string }) => w.email)).toEqual(['first@example.test', 'second@example.test']);

    const issued = await t.call('POST', `/v1/admin/waitlist/${list[0].id}/invite`, { token: t.admin.token });
    expect(issued.status).toBe(201);
    expect(issued.body.invite.maxUses).toBe(1);
    expect(issued.body.invite.label).toBe('Waitlist · Morrisville');
    const twice = await t.call('POST', `/v1/admin/waitlist/${list[0].id}/invite`, { token: t.admin.token });
    expect(twice.status).toBe(409);
    const marked = (await t.call('GET', '/v1/admin/waitlist', { token: t.admin.token })).body.items[0];
    expect(marked.invitedAt).toBe(t.nowIso());

    expect((await t.newSession('first@example.test', issued.body.invite.code)).res.status).toBe(201);
    expect((await t.newSession('someone-else@example.test', issued.body.invite.code)).res.body.error.fields.invite).toBe('used_up');

    const removed = await t.call('DELETE', `/v1/admin/waitlist/${list[1].id}`, { token: t.admin.token });
    expect(removed.status).toBe(200);
    expect((await t.call('DELETE', `/v1/admin/waitlist/${list[1].id}`, { token: t.admin.token })).status).toBe(404);
    expect((await t.call('GET', '/v1/admin/waitlist', { token: t.admin.token })).body.items).toHaveLength(1);
  });
});

describe('beta review fixes', () => {
  const join = (email: string, area = 'us-nc-morrisville') => ({ email, area, consent: true });

  it('gives a racing first sign-in the account the other request just created, not an invite error', async () => {
    const t = await inviteSetup();
    const invite = await t.createInvite({ maxUses: 1 });
    const token = await issueDevToken(t.config, 'two-tabs@example.test');
    // The second tab's request completes while this one sits between its checks and its write.
    const realTransact = t.table.transact.bind(t.table);
    let other: Awaited<ReturnType<typeof t.call>> | undefined;
    let raced = false;
    t.table.transact = async (ops) => {
      if (!raced) {
        raced = true;
        other = await t.call('POST', '/v1/session', { token, body: { invite: invite.code } });
      }
      return realTransact(ops);
    };
    const res = await t.call('POST', '/v1/session', { token, body: { invite: invite.code } });
    t.table.transact = realTransact;
    expect(other?.status).toBe(201);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ created: false, me: { id: other?.body.me.id } });
    // The invite was spent once, and someone else still can't use it.
    expect((await t.newSession('someone-else@example.test', invite.code)).res.body.error.fields.invite).toBe('used_up');
  });

  it('lets a group on one network join the waitlist and sign up with a shared invite', async () => {
    const t = await inviteSetup();
    const sameNetwork = createApp(t.deps, { getIp: () => '10.9.9.9' });
    const call = async (method: string, path: string, opts: { token?: string; body?: unknown } = {}) =>
      (
        await sameNetwork.request(path, {
          method,
          headers: { ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}), 'Content-Type': 'application/json' },
          ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
        })
      ).status;
    for (let i = 0; i < 40; i++) expect(await call('POST', '/v1/waitlist', { body: join(`person${i}@example.test`) })).toBe(202);
    const invite = await t.createInvite({ maxUses: 40 });
    for (let i = 0; i < 40; i++) {
      expect(await call('GET', `/v1/invites/${invite.code}`)).toBe(200);
      expect(await call('POST', '/v1/session', { token: await issueDevToken(t.config, `member${i}@example.test`), body: { invite: invite.code } })).toBe(201);
    }
  });

  it('re-issues a waitlist invite only after the earlier one expired unused', async () => {
    const t = await inviteSetup();
    await t.call('POST', '/v1/waitlist', { body: join('late@example.test') });
    const id = (await t.call('GET', '/v1/admin/waitlist', { token: t.admin.token })).body.items[0].id;
    const first = await t.call('POST', `/v1/admin/waitlist/${id}/invite`, { token: t.admin.token });
    expect(first.status).toBe(201);
    expect((await t.call('POST', `/v1/admin/waitlist/${id}/invite`, { token: t.admin.token })).body.error.code).toBe('already_invited');

    t.advance(15 * DAY);
    const again = await t.call('POST', `/v1/admin/waitlist/${id}/invite`, { token: t.admin.token });
    expect(again.status).toBe(201);
    expect(again.body.invite.code).not.toBe(first.body.invite.code);
    const entry = (await t.call('GET', '/v1/admin/waitlist', { token: t.admin.token })).body.items[0];
    expect(entry.invitedAt).toBe(t.nowIso());

    // Once an invite has been used, the person has an account: no second invite.
    expect((await t.newSession('late@example.test', again.body.invite.code)).res.status).toBe(201);
    t.advance(15 * DAY);
    expect((await t.call('POST', `/v1/admin/waitlist/${id}/invite`, { token: t.admin.token })).body.error.code).toBe('already_joined');
  });

  it('replaces a request whose expiry has passed but which the database has not removed yet', async () => {
    const t = await inviteSetup();
    await t.call('POST', '/v1/waitlist', { body: join('yearly@example.test') });
    t.advance(366 * DAY);
    expect((await t.call('POST', '/v1/waitlist', { body: join('yearly@example.test', 'us-nc-cary') })).status).toBe(202);
    const items = (await t.call('GET', '/v1/admin/waitlist', { token: t.admin.token })).body.items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ area: 'us-nc-cary', createdAt: t.nowIso() });
  });

  it('answers 404 for malformed waitlist ids', async () => {
    const t = await inviteSetup();
    expect((await t.call('POST', '/v1/admin/waitlist/not-an-id/invite', { token: t.admin.token })).status).toBe(404);
    expect((await t.call('DELETE', '/v1/admin/waitlist/not-an-id', { token: t.admin.token })).status).toBe(404);
  });
});
