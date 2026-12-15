import { describe, expect, it } from 'vitest';
import { deliver } from '../src/domain/notifications';
import { DAY, activityBody, setup } from './helpers';

describe('admin overview (aggregate counters)', () => {
  it('is for admins only', async () => {
    const t = setup();
    const member = await t.user('member');
    expect((await t.call('GET', '/v1/admin/overview')).status).toBe(401);
    expect((await t.call('GET', '/v1/admin/overview', { token: member.token })).status).toBe(403);
  });

  it('counts sign-ups, onboarding, distinct active members, activities, joins and two-person activities', async () => {
    const t = setup();
    const admin = await t.user('teamlead');
    await t.makeAdmin(admin.id);
    const org = await t.user('host');
    const guest = await t.user('guest');
    const a = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { repeat: { every: 'week', count: 2 } }) })).body.activity;
    await t.call('POST', `/v1/activities/${a.id}/join`, { token: guest.token });
    // Many requests from one member on one day count once.
    for (let i = 0; i < 3; i++) await t.call('GET', '/v1/me', { token: guest.token });
    t.advance(DAY);
    await t.call('GET', '/v1/me', { token: guest.token });

    const res = await t.call('GET', '/v1/admin/overview?days=7', { token: admin.token });
    expect(res.status).toBe(200);
    const o = res.body.overview;
    expect(o.totals.members).toBe(3);
    expect(o.window.signups).toBe(3);
    expect(o.window.onboarded).toBe(3);
    expect(o.window.activities).toBe(2);
    expect(o.window.joins).toBe(1);
    expect(o.window.reachedTwo).toBe(1);
    expect(o.window.reachedTwoRate).toBe(0.5);
    expect(o.days[0].active).toBe(1); // today: the guest (admins are not counted)
    expect(o.days[1].active).toBe(2); // yesterday: host and guest
    expect(o.cities[0]).toEqual({ label: 'Cary, NC', activities: 2 });
    expect(o.categories[0]).toEqual({ id: 'sports', activities: 2 });
    // Counts only: no account ids, usernames or locations anywhere in the payload.
    const raw = JSON.stringify(o);
    for (const id of [org.id, guest.id, admin.id]) expect(raw).not.toContain(id);
    expect(raw).not.toMatch(/host|guest|dqv|cell/);
  });

  it('tracks suspensions and deletions in the totals', async () => {
    const t = setup();
    const admin = await t.user('teamlead');
    await t.makeAdmin(admin.id);
    const bad = await t.user('spammer');
    const leaver = await t.user('leaver');
    expect((await t.call('POST', `/v1/admin/users/${bad.id}/status`, { token: admin.token, body: { status: 'suspended' } })).status).toBe(200);
    expect((await t.call('DELETE', '/v1/me', { token: leaver.token, body: { confirm: 'leaver' } })).status).toBe(200);
    const o = (await t.call('GET', '/v1/admin/overview', { token: admin.token })).body.overview;
    expect(o.totals.suspended).toBe(1);
    expect(o.totals.members).toBe(2);
  });
});

describe('account deletion and notifications', () => {
  it('removes notifications and their dedupe markers with the account', async () => {
    const t = setup();
    const u = await t.user('leaver');
    await deliver(t.deps, u.id, { kind: 'activity_update', actorId: null, text: 'x', link: '/', dedupeKey: 'k:1' });
    expect((await t.call('DELETE', '/v1/me', { token: u.token, body: { confirm: 'leaver' } })).status).toBe(200);
    const left = (await t.table.query({ pk: `USER#${u.id}` })).items.map((i) => String(i.sk));
    expect(left.filter((sk) => sk.startsWith('NOTIF#') || sk.startsWith('NDEDUP#'))).toEqual([]);
  });
});

describe('in-app beta feedback', () => {
  it('stores feedback anonymously unless the member asks for a reply; admins read it', async () => {
    const t = setup();
    const admin = await t.user('teamlead');
    await t.makeAdmin(admin.id);
    const m = await t.user('member');
    expect((await t.call('POST', '/v1/feedback', { token: m.token, body: { kind: 'problem', body: 'The map pin is confusing', page: '/a/123' } })).status).toBe(201);
    expect((await t.call('POST', '/v1/feedback', { token: m.token, body: { kind: 'idea', body: 'Add pickleball ladders', mayContact: true } })).status).toBe(201);
    expect((await t.call('POST', '/v1/feedback', { token: m.token, body: { kind: 'idea', body: 'x', page: 'https://evil.example' } })).status).toBe(400);
    expect((await t.call('GET', '/v1/admin/feedback', { token: m.token })).status).toBe(403);
    const items = (await t.call('GET', '/v1/admin/feedback', { token: admin.token })).body.items;
    expect(items).toHaveLength(2);
    expect(items.find((i: { kind: string }) => i.kind === 'problem').from).toBeNull();
    expect(items.find((i: { kind: string }) => i.kind === 'idea').from.username).toBe('member');
  });
});

describe('feedback and account deletion', () => {
  it('anonymizes feedback when its author deletes the account', async () => {
    const t = setup();
    const admin = await t.user('teamlead');
    await t.makeAdmin(admin.id);
    const m = await t.user('leaver');
    await t.call('POST', '/v1/feedback', { token: m.token, body: { kind: 'idea', body: 'More hikes please', mayContact: true } });
    await t.call('DELETE', '/v1/me', { token: m.token, body: { confirm: 'leaver' } });
    const items = (await t.call('GET', '/v1/admin/feedback', { token: admin.token })).body.items;
    expect(items[0].body).toBe('More hikes please');
    expect(items[0].from).toBeNull();
    expect(JSON.stringify(await t.table.query({ index: 'gsi4', pk: 'FEEDBACK#ALL' }))).not.toContain(m.id);
  });
});
