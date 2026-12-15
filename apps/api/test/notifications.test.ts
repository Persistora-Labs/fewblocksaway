import { describe, expect, it } from 'vitest';
import { DEAD_REMINDERS_PK, runReminderSweep } from '../src/domain/reminders';
import { deliver } from '../src/domain/notifications';
import { keys } from '../src/store/keys';
import { DAY, HOUR, activityBody, setup } from './helpers';

const kinds = async (t: ReturnType<typeof setup>, token: string) =>
  ((await t.call('GET', '/v1/notifications?digest=0', { token })).body.items as { kind: string; text: string; category: string }[]);

describe('activity reminders', () => {
  it('sends the day-before and two-hour reminders once each, to everyone going', async () => {
    const t = setup();
    const org = await t.user('host');
    const guest = await t.user('guest');
    const created = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { startsAt: new Date(Date.parse(t.nowIso()) + 3 * DAY).toISOString() }) });
    const id = created.body.activity.id;
    await t.call('POST', `/v1/activities/${id}/join`, { token: guest.token });

    // Nothing is due yet.
    expect((await runReminderSweep(t.deps)).due).toBe(0);

    t.advance(2 * DAY + 5 * 60_000); // 23h55m before the start
    const first = await runReminderSweep(t.deps);
    expect(first).toMatchObject({ due: 1, sent: 2, failed: 0 });
    // Overlapping or repeated sweeps send nothing twice.
    expect((await runReminderSweep(t.deps)).sent).toBe(0);
    const guestNotes = (await kinds(t, guest.token)).filter((n) => n.kind === 'activity_reminder');
    expect(guestNotes).toHaveLength(1);
    expect(guestNotes[0]!.text).toMatch(/^Tomorrow at/);
    expect(guestNotes[0]!.category).toBe('reminders');

    t.advance(22 * HOUR);
    expect((await runReminderSweep(t.deps)).sent).toBe(2);
    expect((await kinds(t, guest.token)).filter((n) => n.kind === 'activity_reminder')).toHaveLength(2);
  });

  it('skips cancelled activities and members who turned reminders off', async () => {
    const t = setup();
    const org = await t.user('host');
    const quiet = await t.user('quiet');
    const a = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso()) })).body.activity;
    const b = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { title: 'Sunday hike' }) })).body.activity;
    await t.call('POST', `/v1/activities/${a.id}/join`, { token: quiet.token });
    await t.call('POST', `/v1/activities/${b.id}/join`, { token: quiet.token });
    const prefs = await t.call('PUT', '/v1/me/notification-preferences', { token: quiet.token, body: { categories: { reminders: { inApp: false, email: false, push: false } } } });
    expect(prefs.status).toBe(200);
    expect(prefs.body.preferences.categories.reminders.inApp).toBe(false);
    expect(prefs.body.preferences.categories.comments.inApp).toBe(true);
    await t.call('POST', `/v1/activities/${b.id}/cancel`, { token: org.token });

    t.advance(DAY + HOUR);
    const r = await runReminderSweep(t.deps);
    expect(r.due).toBe(2);
    expect(r.skipped).toBe(1); // the cancelled one
    expect(r.sent).toBe(1); // only the organizer of the other; the guest opted out
    expect((await kinds(t, quiet.token)).some((n) => n.kind === 'activity_reminder')).toBe(false);
    // Essential notices still arrive even with every optional category off.
    expect((await kinds(t, quiet.token)).some((n) => n.kind === 'activity_cancelled')).toBe(true);
  });

  it('retries a failing reminder and dead-letters it after five attempts', async () => {
    const t = setup();
    const org = await t.user('host');
    const a = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso()) })).body.activity;
    t.advance(DAY + HOUR);
    const realGet = t.table.get.bind(t.table);
    t.table.get = async (k) => {
      if (k.pk === `ACT#${a.id}` && k.sk === 'META') throw new Error('simulated outage');
      return realGet(k);
    };
    for (let i = 1; i <= 4; i++) expect(await runReminderSweep(t.deps)).toMatchObject({ failed: 1, deadLettered: 0 });
    expect(await runReminderSweep(t.deps)).toMatchObject({ failed: 1, deadLettered: 1 });
    expect((await t.table.query({ pk: DEAD_REMINDERS_PK })).items).toHaveLength(1);
    t.table.get = realGet;
    expect((await runReminderSweep(t.deps)).due).toBe(0);
  });
});

describe('notification delivery', () => {
  it('delivers a deduplicated notification once, even when called concurrently', async () => {
    const t = setup();
    const u = await t.user('member');
    const results = await Promise.all(
      Array.from({ length: 5 }, () => deliver(t.deps, u.id, { kind: 'activity_update', actorId: null, text: 'x', link: '/', dedupeKey: 'same:1' })),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await kinds(t, u.token)).toHaveLength(1);
  });

  it('cancelling twice at once notifies each participant once', async () => {
    const t = setup();
    const org = await t.user('host');
    const guest = await t.user('guest');
    const a = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso()) })).body.activity;
    await t.call('POST', `/v1/activities/${a.id}/join`, { token: guest.token });
    const [x, y] = await Promise.all([
      t.call('POST', `/v1/activities/${a.id}/cancel`, { token: org.token }),
      t.call('POST', `/v1/activities/${a.id}/cancel`, { token: org.token }),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    expect((await kinds(t, guest.token)).filter((n) => n.kind === 'activity_cancelled')).toHaveLength(1);
  });

  it('tells organizers about drop-outs and waitlist sign-ups, and repliers about replies', async () => {
    const t = setup();
    const org = await t.user('host');
    const a1 = await t.user('alpha');
    const a2 = await t.user('bravo');
    const a = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { maxParticipants: 2 }) })).body.activity;
    await t.call('POST', `/v1/activities/${a.id}/join`, { token: a1.token });
    await t.call('POST', `/v1/activities/${a.id}/waitlist`, { token: a2.token });
    expect((await kinds(t, org.token)).map((n) => n.kind)).toContain('waitlist_joined');
    // a1 leaves; the spot goes to a2, so the organizer hears nothing about a gap.
    await t.call('DELETE', `/v1/activities/${a.id}/join`, { token: a1.token });
    expect((await kinds(t, org.token)).map((n) => n.kind)).not.toContain('activity_leave');
    expect((await kinds(t, a2.token)).map((n) => n.kind)).toContain('waitlist_promoted');
    await t.call('DELETE', `/v1/activities/${a.id}/join`, { token: a2.token });
    expect((await kinds(t, org.token)).map((n) => n.kind)).toContain('activity_leave');

    const c1 = await t.call('POST', `/v1/activities/${a.id}/comments`, { token: a1.token, body: { body: 'Is parking free?' } });
    await t.call('POST', `/v1/activities/${a.id}/comments`, { token: a2.token, body: { body: 'Yes, lot B', parentId: c1.body.comment.id } });
    const replies = (await kinds(t, a1.token)).filter((n) => n.kind === 'reply');
    expect(replies).toHaveLength(1);
    expect(replies[0]!.text).toMatch(/replied to your comment/);
  });

  it('rejects unknown categories and keeps essential notices on', async () => {
    const t = setup();
    const u = await t.user('member');
    expect((await t.call('PUT', '/v1/me/notification-preferences', { token: u.token, body: { categories: { nope: { inApp: false, email: false, push: false } } } })).status).toBe(400);
    await t.call('PUT', '/v1/me/notification-preferences', { token: u.token, body: { categories: { plans: { inApp: false, email: false, push: false } } } });
    await deliver(t.deps, u.id, { kind: 'waitlist_promoted', actorId: null, text: 'spot', link: '/' });
    expect(await kinds(t, u.token)).toHaveLength(1);
  });
});

describe('weekly nearby summary', () => {
  it('summarizes new matching activities near the member at most once a week', async () => {
    const t = setup();
    const reader = await t.user('reader', { interests: ['badminton', 'hiking', 'tech'] });
    const org = await t.user('host');
    t.advance(4 * DAY);
    await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso()) });
    await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { title: 'Chess club', category: 'games', interests: ['board-games'] }) });
    const first = (await t.call('GET', '/v1/notifications', { token: reader.token })).body.items.filter((n: { kind: string }) => n.kind === 'nearby');
    expect(first).toHaveLength(1);
    expect(first[0].text).toMatch(/Saturday doubles badminton/);
    // Same week: no second summary.
    await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { title: 'Evening badminton' }) });
    expect((await t.call('GET', '/v1/notifications', { token: reader.token })).body.items.filter((n: { kind: string }) => n.kind === 'nearby')).toHaveLength(1);
    // Turned off: never.
    await t.call('PUT', '/v1/me/notification-preferences', { token: reader.token, body: { categories: { nearby: { inApp: false, email: false, push: false } } } });
    t.advance(8 * DAY);
    await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { title: 'Late badminton' }) });
    expect((await t.call('GET', '/v1/notifications', { token: reader.token })).body.items.filter((n: { kind: string }) => n.kind === 'nearby')).toHaveLength(1);
    expect(await t.table.get(keys.user(reader.id))).toBeTruthy();
  });
});
