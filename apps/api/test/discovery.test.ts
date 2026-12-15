import { describe, expect, it } from 'vitest';
import { dayWindows } from '../src/domain/recommend';
import { CHARLOTTE, DAY, HOUR, activityBody, setup } from './helpers';

// 2026-12-10 is a Thursday; 15:00Z is 10:00 in New York.
describe('home discovery', () => {
  it('builds explained sections from nearby activities, without the viewer’s own', async () => {
    const t = setup();
    const me = await t.user('reader', { interests: ['badminton', 'hiking', 'tech'] });
    const org = await t.user('host');
    const friend = await t.user('friend');
    const today = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { title: 'Lunch badminton', startsAt: new Date(Date.parse(t.nowIso()) + 3 * HOUR).toISOString() }) });
    const saturday = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { title: 'Saturday hike', category: 'outdoors', interests: ['hiking'], startsAt: '2026-12-12T14:00:00.000Z' }) });
    const chess = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { title: 'Chess night', category: 'games', interests: ['board-games'], startsAt: '2026-12-15T23:00:00.000Z', maxParticipants: 3 }) });
    await t.call('POST', `/v1/activities/${chess.body.activity.id}/join`, { token: friend.token });
    const far = await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { title: 'Charlotte badminton', location: { cell: CHARLOTTE, areaLabel: 'Charlotte, NC' } }) });
    const mine = await t.call('POST', '/v1/activities', { token: me.token, body: activityBody(t.nowIso(), { title: 'My own game' }) });
    expect([today, saturday, chess, far, mine].every((r) => r.status === 201)).toBe(true);

    const res = await t.call('GET', '/v1/discover/home?radius=10&unit=mi&tz=America/New_York', { token: me.token });
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.sections.map((s: { id: string; items: { title: string; reasons?: string[] }[] }) => [s.id, s.items]));
    expect(byId.today.map((a: { title: string }) => a.title)).toContain('Lunch badminton');
    expect(byId.weekend.map((a: { title: string }) => a.title).sort()).toEqual(['My own game', 'Saturday hike']);
    const rec = byId.recommended as { title: string; reasons: string[] }[];
    expect(rec.map((a) => a.title)).not.toContain('My own game');
    expect(rec.map((a) => a.title)).not.toContain('Charlotte badminton');
    expect(rec[0]!.reasons.some((r) => r.startsWith('Matches your interest'))).toBe(true);
    expect(byId.popular.map((a: { title: string }) => a.title)).toEqual(['Chess night']);
    // Coordinates and cells never appear; distances are buckets.
    const raw = JSON.stringify(res.body);
    expect(raw).not.toMatch(/"cell"|lat|lng|gsi/);
  });

  it('reports an empty area so the app can invite the first activity', async () => {
    const t = setup();
    const me = await t.user('pioneer');
    const res = await t.call('GET', '/v1/discover/home', { token: me.token });
    expect(res.status).toBe(200);
    expect(res.body.empty).toBe(true);
    expect(res.body.sections).toEqual([]);
  });

  it('hides activities from blocked organizers and requires sign-in', async () => {
    const t = setup();
    const me = await t.user('reader');
    const org = await t.user('host');
    await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso()) });
    await t.call('POST', `/v1/users/${org.id}/block`, { token: me.token });
    const res = await t.call('GET', '/v1/discover/home', { token: me.token });
    expect(res.body.empty).toBe(true);
    expect((await t.call('GET', '/v1/discover/home')).status).toBe(401);
  });

  it('computes today and the weekend in the viewer’s zone', () => {
    const thu = Date.parse('2026-12-10T15:00:00Z');
    expect(dayWindows(thu, 'America/New_York')).toEqual({ today: '2026-12-10', weekend: new Set(['2026-12-12', '2026-12-13']) });
    // 03:00Z Saturday is still Friday evening in New York.
    expect(dayWindows(Date.parse('2026-12-12T03:00:00Z'), 'America/New_York').today).toBe('2026-12-11');
    const sun = Date.parse('2026-12-13T15:00:00Z');
    expect(dayWindows(sun, 'America/New_York').weekend).toEqual(new Set(['2026-12-13']));
    expect(DAY).toBe(86400000);
  });
});
