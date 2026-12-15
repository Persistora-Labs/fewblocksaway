import { describe, expect, it } from 'vitest';
import { DAY, HOUR, activityBody, setup } from './helpers';

async function hosted(t: ReturnType<typeof setup>) {
  const org = await t.user('host');
  const helper = await t.user('helper');
  const guest = await t.user('guest');
  const a = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { maxParticipants: 6 }) })).body.activity;
  await t.call('POST', `/v1/activities/${a.id}/join`, { token: helper.token });
  await t.call('POST', `/v1/activities/${a.id}/join`, { token: guest.token });
  return { org, helper, guest, a };
}

describe('co-organizers', () => {
  it('can edit and announce but not cancel or appoint others', async () => {
    const t = setup();
    const { org, helper, guest, a } = await hosted(t);
    const outsider = await t.user('outsider');
    expect((await t.call('PUT', `/v1/activities/${a.id}/cohosts/${outsider.id}`, { token: org.token })).status).toBe(400); // not going
    expect((await t.call('PUT', `/v1/activities/${a.id}/cohosts/${guest.id}`, { token: helper.token })).status).toBe(403);
    expect((await t.call('PUT', `/v1/activities/${a.id}/cohosts/${helper.id}`, { token: org.token })).body.cohostIds).toEqual([helper.id]);

    const view = (await t.call('GET', `/v1/activities/${a.id}`, { token: helper.token })).body.activity;
    expect(view.isCohost).toBe(true);
    expect((await t.call('PATCH', `/v1/activities/${a.id}`, { token: helper.token, body: { venueName: 'Court 3' } })).status).toBe(200);
    expect((await t.call('PATCH', `/v1/activities/${a.id}`, { token: guest.token, body: { venueName: 'Court 9' } })).status).toBe(403);
    expect((await t.call('POST', `/v1/activities/${a.id}/cancel`, { token: helper.token })).status).toBe(403);
    expect((await t.call('PUT', `/v1/activities/${a.id}/cohosts/${guest.id}`, { token: helper.token })).status).toBe(403);
    const roles = (await t.call('GET', `/v1/activities/${a.id}/participants`, { token: guest.token })).body.items.map((p: { username: string; role: string }) => `${p.username}:${p.role}`);
    expect(roles).toContain('helper:cohost');
    // A co-organizer can step down; only the organizer removes others.
    expect((await t.call('DELETE', `/v1/activities/${a.id}/cohosts/${helper.id}`, { token: guest.token })).status).toBe(403);
    expect((await t.call('DELETE', `/v1/activities/${a.id}/cohosts/${helper.id}`, { token: helper.token })).body.cohostIds).toEqual([]);
  });
});

describe('announcements', () => {
  it('reach everyone going once, and only they can read them', async () => {
    const t = setup();
    const { org, guest, a } = await hosted(t);
    const outsider = await t.user('outsider');
    const res = await t.call('POST', `/v1/activities/${a.id}/announcements`, { token: org.token, body: { body: 'Courts 3 and 4 tonight. Bring water!' } });
    expect(res.status).toBe(201);
    expect(res.body.notified).toBe(2);
    expect((await t.call('POST', `/v1/activities/${a.id}/announcements`, { token: guest.token, body: { body: 'spam' } })).status).toBe(403);
    const notes = (await t.call('GET', '/v1/notifications?digest=0', { token: guest.token })).body.items;
    expect(notes.filter((n: { kind: string }) => n.kind === 'announcement')).toHaveLength(1);
    expect((await t.call('GET', `/v1/activities/${a.id}/announcements`, { token: guest.token })).body.items[0].body).toMatch(/Courts 3 and 4/);
    expect((await t.call('GET', `/v1/activities/${a.id}/announcements`, { token: outsider.token })).body).toEqual({ items: [], restricted: true });
  });
});

describe('attendance (self-confirmed)', () => {
  it('lets participants confirm after the start, and shows organizers who confirmed', async () => {
    const t = setup();
    const { org, helper, guest, a } = await hosted(t);
    const outsider = await t.user('outsider');
    expect((await t.call('PUT', `/v1/activities/${a.id}/attendance`, { token: guest.token })).body.error.code).toBe('not_started');
    t.advance(2 * DAY + HOUR);
    expect((await t.call('PUT', `/v1/activities/${a.id}/attendance`, { token: guest.token })).status).toBe(200);
    expect((await t.call('PUT', `/v1/activities/${a.id}/attendance`, { token: guest.token })).status).toBe(200); // idempotent
    expect((await t.call('PUT', `/v1/activities/${a.id}/attendance`, { token: outsider.token })).status).toBe(403);
    const roster = (await t.call('GET', `/v1/activities/${a.id}/roster`, { token: org.token })).body;
    expect(roster.attendedCount).toBe(1);
    expect(roster.going.find((p: { username: string }) => p.username === 'guest').attended).toBe(true);
    expect(roster.going.find((p: { username: string }) => p.username === 'helper').attended).toBe(false);
    // Each member sees only their own confirmation on the activity.
    expect((await t.call('GET', `/v1/activities/${a.id}`, { token: guest.token })).body.activity.attended).toBe(true);
    expect((await t.call('GET', `/v1/activities/${a.id}`, { token: helper.token })).body.activity.attended).toBe(false);
    expect((await t.call('GET', `/v1/activities/${a.id}/roster`, { token: helper.token })).status).toBe(403);
    // Withdrawing is always possible.
    await t.call('DELETE', `/v1/activities/${a.id}/attendance`, { token: guest.token });
    expect((await t.call('GET', `/v1/activities/${a.id}/roster`, { token: org.token })).body.attendedCount).toBe(0);
    t.advance(8 * DAY);
    expect((await t.call('PUT', `/v1/activities/${a.id}/attendance`, { token: guest.token })).body.error.code).toBe('attendance_closed');
  });
});

describe('organizer history and statistics', () => {
  it('summarizes a weekly group', async () => {
    const t = setup();
    const org = await t.user('host');
    const regular = await t.user('regular');
    const once = await t.user('oncer');
    const series = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { repeat: { every: 'week', count: 3 } }) });
    const ids = (await t.call('GET', '/v1/me/organizing', { token: org.token })).body.items.map((x: { id: string }) => x.id);
    expect(ids).toHaveLength(3);
    expect(series.body.series.count).toBe(3);
    await t.call('POST', `/v1/activities/${ids[0]}/join`, { token: regular.token });
    await t.call('POST', `/v1/activities/${ids[1]}/join`, { token: regular.token });
    await t.call('POST', `/v1/activities/${ids[1]}/join`, { token: once.token });
    t.advance(16 * DAY);
    const stats = (await t.call('GET', '/v1/me/organizer-stats', { token: org.token })).body;
    expect(stats).toMatchObject({ held: 2, upcoming: 1, reachedTwo: 2, totalJoins: 3, uniqueParticipants: 2, regulars: 1, series: 1 });
    const past = (await t.call('GET', '/v1/me/organizing?when=past', { token: org.token })).body.items;
    expect(past).toHaveLength(2);
  });
});

describe('organizer deletes their account', () => {
  it('tells the people going that the activity is cancelled', async () => {
    const t = setup();
    const { org, guest, a } = await hosted(t);
    expect((await t.call('DELETE', '/v1/me', { token: org.token, body: { confirm: 'host' } })).status).toBe(200);
    const notes = (await t.call('GET', '/v1/notifications?digest=0', { token: guest.token })).body.items;
    expect(notes.filter((n: { kind: string; link: string }) => n.kind === 'activity_cancelled' && n.link === `/a/${a.id}`)).toHaveLength(1);
  });
});
