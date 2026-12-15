import { addLocalDays } from '@fewblocksaway/shared';
import { describe, expect, it } from 'vitest';
import { keys } from '../src/store/keys';
import { activityBody, setup } from './helpers';

describe('recurring activities across daylight-saving changes', () => {
  it('keeps the local start time when the clocks go back (New York, November)', async () => {
    const t = setup(new Date('2026-10-20T12:00:00Z'));
    const org = await t.user('host');
    // Saturday 2026-10-24, 9:00 AM EDT = 13:00Z. Clocks go back on 2026-11-01.
    const res = await t.call('POST', '/v1/activities', {
      token: org.token,
      body: activityBody(t.nowIso(), { startsAt: '2026-10-24T13:00:00.000Z', timeZone: 'America/New_York', repeat: { every: 'week', count: 3 } }),
    });
    expect(res.status).toBe(201);
    const organized = await t.call('GET', `/v1/users/host/activities`, { token: org.token });
    const starts = ((organized.body.items ?? []) as { startsAt: string }[]).map((a) => a.startsAt).sort();
    expect(starts).toEqual(['2026-10-24T13:00:00.000Z', '2026-10-31T13:00:00.000Z', '2026-11-07T14:00:00.000Z']);
  });

  it('keeps the local start time when the clocks go forward, in any zone', () => {
    // 2027-03-06 19:00 EST -> 2027-03-13 19:00 EST -> 2027-03-20 19:00 EDT
    expect(addLocalDays('2027-03-07T00:00:00.000Z', 7, 'America/New_York')).toBe('2027-03-14T00:00:00.000Z');
    expect(addLocalDays('2027-03-07T00:00:00.000Z', 14, 'America/New_York')).toBe('2027-03-20T23:00:00.000Z');
    // London changes on 2027-03-28.
    expect(addLocalDays('2027-03-21T09:00:00.000Z', 7, 'Europe/London')).toBe('2027-03-28T08:00:00.000Z');
    // No DST: plain 7 days.
    expect(addLocalDays('2027-03-21T09:00:00.000Z', 7, 'Asia/Kolkata')).toBe('2027-03-28T09:00:00.000Z');
  });

  it('rejects an unknown time zone', async () => {
    const t = setup();
    const org = await t.user('host');
    const res = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { timeZone: 'Mars/Olympus_Mons' }) });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.timeZone).toBeDefined();
  });
});

describe('concurrency', () => {
  it('never lets more people join than there are spots', async () => {
    const t = setup();
    const org = await t.user('host');
    const people = [];
    for (let i = 0; i < 12; i++) people.push(await t.user(`racer${i}`));
    const a = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { maxParticipants: 5 }) })).body.activity;
    const results = await Promise.all(people.map((p) => t.call('POST', `/v1/activities/${a.id}/join`, { token: p.token })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(4);
    expect(results.filter((r) => r.status === 409)).toHaveLength(8);
    const item = (await t.table.get(keys.activity(a.id)))!;
    const members = await t.table.query({ pk: `ACT#${a.id}`, sk: { beginsWith: 'MEMBER#' } });
    expect(item.participantCount).toBe(5);
    expect(members.items).toHaveLength(5);
  });

  it('keeps waitlist promotion consistent under concurrent leaves and sign-ups', async () => {
    const t = setup();
    const org = await t.user('host');
    const going = [];
    for (let i = 0; i < 3; i++) going.push(await t.user(`going${i}`));
    const waiting = [];
    for (let i = 0; i < 6; i++) waiting.push(await t.user(`wait${i}`));
    const a = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { maxParticipants: 4 }) })).body.activity;
    for (const p of going) await t.call('POST', `/v1/activities/${a.id}/join`, { token: p.token });
    for (const p of waiting.slice(0, 3)) {
      await t.call('POST', `/v1/activities/${a.id}/waitlist`, { token: p.token });
      t.advance(1000);
    }
    // Everyone going leaves while three more people ask for the waitlist, all at once.
    await Promise.all([
      ...going.map((p) => t.call('DELETE', `/v1/activities/${a.id}/join`, { token: p.token })),
      ...waiting.slice(3).map((p) => t.call('POST', `/v1/activities/${a.id}/waitlist`, { token: p.token })),
    ]);
    const item = (await t.table.get(keys.activity(a.id)))!;
    const members = (await t.table.query({ pk: `ACT#${a.id}`, sk: { beginsWith: 'MEMBER#' } })).items;
    const queue = (await t.table.query({ pk: `ACT#${a.id}`, sk: { beginsWith: 'WAIT#' } })).items;
    expect(item.participantCount).toBe(members.length);
    expect(item.waitlistCount).toBe(queue.length);
    expect(members.length).toBeLessThanOrEqual(4);
    // The first three in line were promoted before anyone who signed up during the leaves.
    const memberIds = new Set(members.map((m) => String(m.uid)));
    for (const p of waiting.slice(0, 3)) expect(memberIds.has(p.id)).toBe(true);
    // Nobody is both going and waiting.
    for (const w of queue) expect(memberIds.has(String(w.uid))).toBe(false);
  });

  it('refuses a capacity cut below the live participant count, even mid-race', async () => {
    const t = setup();
    const org = await t.user('host');
    const others = [];
    for (let i = 0; i < 4; i++) others.push(await t.user(`player${i}`));
    const a = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { maxParticipants: 10 }) })).body.activity;
    await t.call('POST', `/v1/activities/${a.id}/join`, { token: others[0]!.token });
    const [edit, ...joins] = await Promise.all([
      t.call('PATCH', `/v1/activities/${a.id}`, { token: org.token, body: { maxParticipants: 3 } }),
      ...others.slice(1).map((p) => t.call('POST', `/v1/activities/${a.id}/join`, { token: p.token })),
    ]);
    const item = (await t.table.get(keys.activity(a.id)))!;
    expect(Number(item.participantCount)).toBeLessThanOrEqual(Number(item.maxParticipants));
    expect(edit.status === 200 || edit.status === 400).toBe(true);
    expect(joins.length).toBe(3);
  });

  it('does not re-create a deleted activity when a waitlist entry is removed late', async () => {
    const t = setup();
    const { leaveWaitlist } = await import('../src/domain/waitlist');
    await t.table.put({ ...keys.activityWaitlist('gone', 'someone'), type: 'activity_waitlist', activityId: 'gone', uid: 'someone', joinedAt: t.nowIso() });
    await leaveWaitlist(t.deps, 'gone', 'someone');
    expect(await t.table.get(keys.activity('gone'))).toBeUndefined();
    expect(await t.table.get(keys.activityWaitlist('gone', 'someone'))).toBeUndefined();
  });
});
