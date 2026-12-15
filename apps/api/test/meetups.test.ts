import { describe, expect, it } from 'vitest';
import { keys } from '../src/store/keys';
import { DAY, activityBody, setup } from './helpers';

async function fullActivity(t: ReturnType<typeof setup>, spots = 2) {
  const org = await t.user('host');
  const first = await t.user('first');
  const created = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { maxParticipants: spots }) });
  expect(created.status).toBe(201);
  const id = created.body.activity.id as string;
  expect((await t.call('POST', `/v1/activities/${id}/join`, { token: first.token })).status).toBe(200);
  return { org, first, id };
}

describe('activity waitlist', () => {
  it('queues people for a full activity and promotes the first in line when a spot opens', async () => {
    const t = setup();
    const { org, first, id } = await fullActivity(t);
    const [w1, w2] = [await t.user('waiter_one'), await t.user('waiter_two')];

    // Full: joining fails, the waitlist accepts, in order.
    expect((await t.call('POST', `/v1/activities/${id}/join`, { token: w1.token })).body.error.code).toBe('activity_full');
    const q1 = await t.call('POST', `/v1/activities/${id}/waitlist`, { token: w1.token });
    expect(q1.status).toBe(201);
    expect(q1.body).toEqual({ joined: false, waitlisted: true });
    t.advance(1000);
    expect((await t.call('POST', `/v1/activities/${id}/waitlist`, { token: w2.token })).status).toBe(201);
    let view = (await t.call('GET', `/v1/activities/${id}`, { token: w1.token })).body.activity;
    expect(view.waitlisted).toBe(true);
    expect(view.waitlistCount).toBe(2);
    // Joining the waitlist twice is harmless.
    expect((await t.call('POST', `/v1/activities/${id}/waitlist`, { token: w1.token })).body.waitlisted).toBe(true);
    expect((await t.call('GET', `/v1/activities/${id}`, { token: w1.token })).body.activity.waitlistCount).toBe(2);

    // A spot opens: the first person waiting gets it, and is told.
    expect((await t.call('DELETE', `/v1/activities/${id}/join`, { token: first.token })).status).toBe(200);
    view = (await t.call('GET', `/v1/activities/${id}`, { token: w1.token })).body.activity;
    expect(view.joined).toBe(true);
    expect(view.waitlisted).toBe(false);
    expect(view.participantCount).toBe(2);
    expect(view.waitlistCount).toBe(1);
    const notes = await t.call('GET', '/v1/notifications', { token: w1.token });
    expect(notes.body.items[0].text).toMatch(/A spot opened up/);
    expect((await t.call('GET', `/v1/activities/${id}`, { token: w2.token })).body.activity.waitlisted).toBe(true);

    // The organizer adds spots: the rest of the waitlist moves in.
    const edit = await t.call('PATCH', `/v1/activities/${id}`, { token: org.token, body: { maxParticipants: 4 } });
    expect(edit.status).toBe(200);
    expect(edit.body.activity.participantCount).toBe(3);
    expect(edit.body.activity.waitlistCount).toBe(0);
    expect((await t.call('GET', `/v1/activities/${id}`, { token: w2.token })).body.activity.joined).toBe(true);
  });

  it('refuses the waitlist while spots are free, and leaving it keeps counts right', async () => {
    const t = setup();
    const org = await t.user('host');
    const guest = await t.user('guest');
    const created = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { maxParticipants: 2 }) });
    const id = created.body.activity.id;
    const early = await t.call('POST', `/v1/activities/${id}/waitlist`, { token: guest.token });
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('spots_available');

    const late = await t.user('late');
    expect((await t.call('POST', `/v1/activities/${id}/join`, { token: guest.token })).status).toBe(200);
    expect((await t.call('POST', `/v1/activities/${id}/waitlist`, { token: late.token })).status).toBe(201);
    expect((await t.call('DELETE', `/v1/activities/${id}/waitlist`, { token: late.token })).status).toBe(200);
    expect((await t.call('DELETE', `/v1/activities/${id}/waitlist`, { token: late.token })).status).toBe(200);
    const view = (await t.call('GET', `/v1/activities/${id}`, { token: late.token })).body.activity;
    expect(view.waitlisted).toBe(false);
    expect(view.waitlistCount).toBe(0);
    // Nobody waiting: a freed spot simply stays free.
    await t.call('DELETE', `/v1/activities/${id}/join`, { token: guest.token });
    expect((await t.call('GET', `/v1/activities/${id}`, { token: late.token })).body.activity.participantCount).toBe(1);
  });

  it('skips someone who blocked the organizer while waiting', async () => {
    const t = setup();
    const { org, first, id } = await fullActivity(t);
    const grumpy = await t.user('grumpy');
    const patient = await t.user('patient');
    await t.call('POST', `/v1/activities/${id}/waitlist`, { token: grumpy.token });
    t.advance(1000);
    await t.call('POST', `/v1/activities/${id}/waitlist`, { token: patient.token });
    expect((await t.call('POST', `/v1/users/${org.id}/block`, { token: grumpy.token })).status).toBe(200);
    await t.call('DELETE', `/v1/activities/${id}/join`, { token: first.token });
    expect(await t.table.get(keys.participant(id, grumpy.id))).toBeUndefined();
    expect(await t.table.get(keys.activityWaitlist(id, grumpy.id))).toBeUndefined();
    expect(await t.table.get(keys.participant(id, patient.id))).toBeDefined();
  });

  it('skips a suspended account so its place goes to the next active person', async () => {
    const t = setup();
    const { first, id } = await fullActivity(t);
    const banned = await t.user('banned');
    const patient = await t.user('patient');
    await t.call('POST', `/v1/activities/${id}/waitlist`, { token: banned.token });
    t.advance(1000);
    await t.call('POST', `/v1/activities/${id}/waitlist`, { token: patient.token });
    await t.table.update(keys.user(banned.id), { set: { status: 'suspended' } });
    await t.call('DELETE', `/v1/activities/${id}/join`, { token: first.token });
    expect(await t.table.get(keys.participant(id, banned.id))).toBeUndefined();
    expect(await t.table.get(keys.activityWaitlist(id, banned.id))).toBeUndefined();
    expect(await t.table.get(keys.participant(id, patient.id))).toBeDefined();
    const view = await t.call('GET', `/v1/activities/${id}`, { token: patient.token });
    expect(view.body.activity).toMatchObject({ participantCount: 2, waitlistCount: 0 });
  });

  it('removes a deleted account from waitlists and hands its spot to the next person', async () => {
    const t = setup();
    const { first, id } = await fullActivity(t);
    const waiting = await t.user('waiting');
    const leaver = await t.user('leaver');
    await t.call('POST', `/v1/activities/${id}/waitlist`, { token: waiting.token });
    // The leaver is on another activity's waitlist too; deletion must clean it up.
    const { id: other } = await (async () => {
      const o = await t.user('other_host');
      const c = await t.call('POST', '/v1/activities', { token: o.token, body: activityBody(t.nowIso(), { maxParticipants: 2 }) });
      await t.call('POST', `/v1/activities/${c.body.activity.id}/join`, { token: waiting.token });
      return c.body.activity;
    })();
    expect((await t.call('POST', `/v1/activities/${other}/waitlist`, { token: leaver.token })).status).toBe(201);
    const exported = await t.call('GET', '/v1/me/export', { token: leaver.token });
    expect(exported.body.activityWaitlists).toEqual([{ activityId: other, joinedAt: expect.any(String) }]);

    expect((await t.call('DELETE', '/v1/me', { token: first.token, body: { confirm: 'first' } })).status).toBe(200);
    expect((await t.call('DELETE', '/v1/me', { token: leaver.token, body: { confirm: 'leaver' } })).status).toBe(200);
    expect(await t.table.get(keys.participant(id, waiting.id))).toBeDefined();
    expect(await t.table.get(keys.activityWaitlist(other, leaver.id))).toBeUndefined();
    const otherView = (await t.call('GET', `/v1/activities/${other}`, { token: waiting.token })).body.activity;
    expect(otherView.waitlistCount).toBe(0);
  });
});

describe('recurring activities', () => {
  it('creates independent weekly occurrences and cancels the rest of a series', async () => {
    const t = setup();
    const org = await t.user('coach');
    const player = await t.user('player');
    const created = await t.call('POST', '/v1/activities', {
      token: org.token,
      body: activityBody(t.nowIso(), { repeat: { every: 'week', count: 4 } }),
    });
    expect(created.status).toBe(201);
    expect(created.body.series.count).toBe(4);
    expect(created.body.activity.series).toEqual({ id: created.body.series.id, every: 'week' });

    const mine = await t.call('GET', '/v1/me/activities', { token: org.token });
    const series = mine.body.items as Array<{ id: string; startsAt: string }>;
    expect(series).toHaveLength(4);
    for (let i = 1; i < 4; i++) expect(Date.parse(series[i]!.startsAt) - Date.parse(series[i - 1]!.startsAt)).toBe(7 * DAY);

    // Each occurrence is joined on its own.
    expect((await t.call('POST', `/v1/activities/${series[1]!.id}/join`, { token: player.token })).status).toBe(200);
    const nearby = await t.call('GET', '/v1/activities/nearby?radius=10', { token: player.token });
    expect(nearby.body.items.filter((a: { joined: boolean }) => a.joined)).toHaveLength(1);

    // Cancelling "this and later" from the second week leaves the first week on.
    const cancel = await t.call('POST', `/v1/activities/${series[1]!.id}/cancel`, { token: org.token, body: { scope: 'series' } });
    expect(cancel.body.count).toBe(3);
    const after = await Promise.all(series.map((s) => t.call('GET', `/v1/activities/${s.id}`, { token: org.token })));
    expect(after.map((r) => r.body.activity.status)).toEqual(['scheduled', 'cancelled', 'cancelled', 'cancelled']);
    const notes = await t.call('GET', '/v1/notifications', { token: player.token });
    expect(notes.body.items[0].text).toMatch(/cancelled/);
  });

  it('keeps a series within six months and charges the daily allowance per four occurrences', async () => {
    const t = setup();
    const org = await t.user('planner');
    const tooFar = await t.call('POST', '/v1/activities', {
      token: org.token,
      body: activityBody(t.nowIso(), { startsAt: new Date(Date.parse(t.nowIso()) + 150 * DAY).toISOString(), repeat: { every: '2weeks', count: 8 } }),
    });
    expect(tooFar.status).toBe(400);
    expect((await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { repeat: { every: 'week', count: 9 } }) })).status).toBe(400);

    // New accounts may create 5 per day; each 8-week series costs 2.
    t.advance(2 * DAY);
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { repeat: { every: 'week', count: 8 } }) });
      statuses.push(r.status);
    }
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
  });
});

describe('organizer edits', () => {
  it('lets only the organizer edit wording, venue and capacity, and tells people going', async () => {
    const t = setup();
    const org = await t.user('editor');
    const guest = await t.user('guest');
    const stranger = await t.user('stranger');
    const created = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { maxParticipants: 3 }) });
    const id = created.body.activity.id;
    await t.call('POST', `/v1/activities/${id}/join`, { token: guest.token });

    expect((await t.call('PATCH', `/v1/activities/${id}`, { token: stranger.token, body: { title: 'Hijacked' } })).status).toBe(403);
    expect((await t.call('PATCH', `/v1/activities/${id}`, { token: org.token, body: {} })).status).toBe(400);
    const tooSmall = await t.call('PATCH', `/v1/activities/${id}`, { token: org.token, body: { maxParticipants: 1 } });
    expect(tooSmall.status).toBe(400);
    // Time and place cannot be changed through an edit.
    const sneaky = await t.call('PATCH', `/v1/activities/${id}`, { token: org.token, body: { venueName: 'Pickleball courts at Bond Park', startsAt: t.nowIso() } });
    expect(sneaky.status).toBe(200);
    expect(sneaky.body.activity.startsAt).toBe(created.body.activity.startsAt);
    expect(sneaky.body.activity.venueName).toBe('Pickleball courts at Bond Park');

    const notes = await t.call('GET', '/v1/notifications', { token: guest.token });
    expect(notes.body.items[0].text).toMatch(/changed the meeting point of .* to Pickleball courts at Bond Park/);
    // Search follows the new wording.
    const found = await t.call('GET', '/v1/search?type=activities&q=pickleball', { token: stranger.token });
    expect(found.body.items.map((a: { id: string }) => a.id)).toContain(id);

    t.advance(3 * DAY);
    expect((await t.call('PATCH', `/v1/activities/${id}`, { token: org.token, body: { title: 'Too late now' } })).status).toBe(409);
  });
});

describe('saved activities', () => {
  it('saves privately and never grants access to a private circle’s activity', async () => {
    const t = setup();
    const org = await t.user('club_owner');
    const fan = await t.user('fan');
    const circle = await t.call('POST', '/v1/circles', {
      token: org.token,
      body: { name: 'Doubles Club', description: 'Members only', visibility: 'private', interests: ['badminton'], location: 'area' },
    });
    const circleId = circle.body.circle.id;
    expect((await t.call('POST', `/v1/circles/${circleId}/join`, { token: fan.token })).body.membership).toBe('pending');
    await t.call('POST', `/v1/circles/${circleId}/members/${fan.id}/approve`, { token: org.token });
    const open = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso()) });
    const members = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { circleId }) });

    for (const a of [open, members]) expect((await t.call('PUT', `/v1/activities/${a.body.activity.id}/save`, { token: fan.token })).status).toBe(200);
    let saved = await t.call('GET', '/v1/me/saved-activities', { token: fan.token });
    expect(saved.body.items.map((a: { saved: boolean }) => a.saved)).toEqual([true, true]);
    expect((await t.call('GET', `/v1/activities/${open.body.activity.id}`, { token: org.token })).body.activity.saved).toBe(false);

    // Removed from the circle: the saved members-only activity disappears from the list.
    await t.call('DELETE', `/v1/circles/${circleId}/members/${fan.id}`, { token: org.token });
    saved = await t.call('GET', '/v1/me/saved-activities', { token: fan.token });
    expect(saved.body.items.map((a: { id: string }) => a.id)).toEqual([open.body.activity.id]);
    expect((await t.call('DELETE', `/v1/activities/${open.body.activity.id}/save`, { token: fan.token })).status).toBe(200);
    expect((await t.call('GET', '/v1/me/saved-activities', { token: fan.token })).body.items).toHaveLength(0);
  });
});
