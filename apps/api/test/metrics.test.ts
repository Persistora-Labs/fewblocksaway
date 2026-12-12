import { describe, expect, it } from 'vitest';
import { inviteItem } from '../src/domain/beta';
import { weekBounds } from '../src/domain/metrics';
import { issueDevToken } from '../src/lib/auth';
import { keys, MEMBERS_PK } from '../src/store/keys';
import { activityBody, CARY, DAY, HOUR, setup } from './helpers';

/**
 * The clock starts Thursday 2026-12-10 15:00 UTC (10:00 in Cary), so "this week" is Monday
 * 2026-12-07 to Monday 2026-12-14, America/New_York.
 */
async function beta() {
  const t = setup(undefined, { SIGNUP_MODE: 'invite' });
  await t.table.put(inviteItem({ code: 'betakeystart', label: 'Owner bootstrap', maxUses: 1, expiresAt: new Date(Date.parse(t.nowIso()) + DAY).toISOString(), createdBy: 'test', createdAt: t.nowIso() }));
  const owner = await t.user('owner', { invite: 'betakeystart' });
  await t.makeAdmin(owner.id);
  const invite = async (label: string, maxUses: number) => {
    const res = await t.call('POST', '/v1/admin/invites', { token: owner.token, body: { label, maxUses, expiresInDays: 7 } });
    expect(res.status).toBe(201);
    return res.body.invite.code as string;
  };
  const metrics = async (week?: string) => {
    const res = await t.call('GET', `/v1/admin/metrics${week ? `?week=${week}` : ''}`, { token: owner.token });
    expect(res.status).toBe(200);
    return res.body.metrics;
  };
  return { ...t, owner, invite, metrics };
}

describe('beta metrics', () => {
  it('counts members, meaningful actions, activation, first responses and cohorts without naming anyone', async () => {
    const t = await beta();
    const group = await t.invite('Morrisville badminton group', 10);
    const hiking = await t.invite('Cary hiking', 3);
    const [ana, ben, cai, dev, eve, fay] = await Promise.all(['ana', 'ben', 'cai', 'dev', 'eve', 'fay'].map((n) => t.user(n, { invite: group })));
    const gus = await t.user('gus', { invite: hiking });
    const hal = await t.user('hal', { invite: hiking });
    // Signed up with the invite but never finished onboarding.
    const pending = await t.call('POST', '/v1/session', { token: await issueDevToken(t.config, 'pending@example.test'), body: { invite: hiking } });
    expect(pending.status).toBe(201);

    // Ana organizes; Ben joins an hour later and Cai comments.
    const act = await t.call('POST', '/v1/activities', { token: ana!.token, body: activityBody(t.nowIso()) });
    expect(act.status).toBe(201);
    const actId = act.body.activity.id as string;
    t.advance(HOUR);
    expect((await t.call('POST', `/v1/activities/${actId}/join`, { token: ben!.token })).status).toBe(200);
    expect((await t.call('POST', `/v1/activities/${actId}/comments`, { token: cai!.token, body: { body: 'Is there parking nearby?' } })).status).toBe(201);
    // Dev's post gets an answer only from the team, which does not count as a response.
    const devPost = await t.call('POST', '/v1/posts', { token: dev!.token, body: { body: 'Anyone up for pickleball this weekend?' } });
    expect(devPost.status).toBe(201);
    expect((await t.call('POST', `/v1/posts/${devPost.body.post.id}/comments`, { token: t.owner.token, body: { body: 'Welcome to the beta!' } })).status).toBe(201);
    // Eve replies to her own post: the post counts, the comment does not.
    const evePost = await t.call('POST', '/v1/posts', { token: eve!.token, body: { body: 'Looking for a running buddy near Lake Crabtree' } });
    expect((await t.call('POST', `/v1/posts/${evePost.body.post.id}/comments`, { token: eve!.token, body: { body: 'Mornings work best for me' } })).status).toBe(201);
    // Gus starts a circle and Hal joins it. Fay does nothing.
    const circle = await t.call('POST', '/v1/circles', {
      token: gus!.token,
      body: { name: 'Cary Trail Walkers', description: 'Easy weekend walks', visibility: 'public', interests: ['hiking'], rules: [], location: { cell: CARY, areaLabel: 'Cary, NC' } },
    });
    expect(circle.status).toBe(201);
    expect((await t.call('POST', `/v1/circles/${circle.body.circle.id}/join`, { token: hal!.token })).status).toBe(200);

    // Within 48 hours of posting, responses are still pending.
    const early = await t.metrics();
    expect(early.week).toEqual({ start: '2026-12-07T05:00:00.000Z', end: '2026-12-14T05:00:00.000Z', label: 'Week of 2026-12-07' });
    expect(early.responses).toEqual({ eligible: 0, respondedWithin48h: 0, share: null, awaitingWindow: 3, medianHoursToFirstResponse: null });

    t.advance(49 * HOUR); // Saturday: same week, every 48-hour window has closed
    const m = await t.metrics();
    expect(m.members).toEqual({ total: 9, invited: 9, onboarded: 8, invitedOnboarded: 8, invitedOnboardedWithAction: 7, activated: 7, teamExcluded: 1, truncated: false });
    expect(m.thisWeek).toEqual({
      activeMembers: 7,
      actions: { activity_created: 1, activity_joined: 1, post_created: 2, comment_created: 1, circle_created: 1, circle_joined: 1 },
    });
    expect(m.responses).toEqual({ eligible: 3, respondedWithin48h: 1, share: 1 / 3, awaitingWindow: 0, medianHoursToFirstResponse: 1 });
    expect(m.retention).toEqual({ activatedBeforeWeek: 0, activeThisWeek: 0, byActivationWeek: [] });
    // Cohorts of fewer than five are never shown as exact counts.
    expect(m.cohorts).toEqual([
      { label: 'Morrisville badminton group', accounts: 6, onboarded: 6, activated: 5 },
      { label: 'Cary hiking', accounts: null, onboarded: null, activated: null },
    ]);

    // Aggregates only: no ids, usernames, emails or location cells anywhere in the response.
    const raw = JSON.stringify(m);
    for (const u of [t.owner, ana!, ben!, cai!, dev!, eve!, fay!, gus!, hal!]) {
      expect(raw).not.toContain(u.id);
      expect(raw).not.toMatch(new RegExp(`"${u.username}"`));
    }
    expect(raw).not.toContain('@');
    expect(raw).not.toContain(CARY);

    // Next week: Ana comes back. Retention counts members activated before the week.
    t.advance(3 * DAY); // Tuesday 2026-12-15
    expect((await t.call('POST', '/v1/posts', { token: ana!.token, body: { body: 'Thanks for coming out on Saturday!' } })).status).toBe(201);
    const next = await t.metrics();
    expect(next.week.label).toBe('Week of 2026-12-14');
    expect(next.thisWeek.activeMembers).toBe(1);
    expect(next.retention).toEqual({
      activatedBeforeWeek: 7,
      activeThisWeek: 1,
      byActivationWeek: [{ week: '2026-12-07', weeksAgo: 1, activated: 7, activeThisWeek: 1 }],
    });
    // Any date picks its week. A closed week reads the same later, even after new sign-ups.
    const late = await t.user('ivy', { invite: group });
    expect((await t.call('POST', '/v1/posts', { token: late.token, body: { body: 'Just joined, hello Morrisville!' } })).status).toBe(201);
    const again = await t.metrics('2026-12-09');
    expect(again.members).toEqual(m.members);
    expect(again.thisWeek).toEqual(m.thisWeek);
    expect(again.cohorts).toEqual(m.cohorts);
    // The week before the beta started has no accounts.
    expect((await t.metrics('2026-12-01')).members).toMatchObject({ total: 0, activated: 0 });
  });

  it('leaves out deleted accounts and new accounts are listed for it from sign-up', async () => {
    const t = await beta();
    const code = await t.invite('Friends', 2);
    const stay = await t.user('stayer', { invite: code });
    const leave = await t.user('leaver', { invite: code });
    const priv = await t.table.get(keys.userPrivate(stay.id));
    expect(priv).toMatchObject({ gsi4pk: MEMBERS_PK });
    expect(String(priv!.gsi4sk)).toMatch(new RegExp(`#${stay.id}$`));
    expect((await t.metrics()).members.total).toBe(2);
    // An activation week with fewer than five people is not shown as exact counts.
    expect((await t.call('POST', '/v1/posts', { token: stay.token, body: { body: 'Hello from the trail' } })).status).toBe(201);
    t.advance(7 * DAY);
    expect((await t.metrics()).retention.byActivationWeek).toEqual([{ week: '2026-12-07', weeksAgo: 1, activated: null, activeThisWeek: null }]);

    expect((await t.call('DELETE', '/v1/me', { token: leave.token, body: { confirm: 'leaver' } })).status).toBe(200);
    expect((await t.metrics()).members).toMatchObject({ total: 1, invited: 1, activated: 1 });
  });

  it('is for administrators only and checks the week', async () => {
    const t = await beta();
    const code = await t.invite('Friends', 1);
    const member = await t.user('member', { invite: code });
    expect((await t.call('GET', '/v1/admin/metrics', { token: member.token })).status).toBe(403);
    expect((await t.call('GET', '/v1/admin/metrics')).status).toBe(401);
    expect((await t.call('GET', '/v1/admin/metrics?week=last-week', { token: t.owner.token })).status).toBe(400);
  });

  it('uses Monday-to-Monday weeks in Eastern time across daylight saving changes', () => {
    const now = new Date('2026-12-10T15:00:00Z');
    // Clocks fall back on Sunday 2026-11-01.
    expect(weekBounds(now, '2026-10-29')).toMatchObject({ start: new Date('2026-10-26T04:00:00Z'), end: new Date('2026-11-02T05:00:00Z') });
    // Clocks spring forward on Sunday 2027-03-14.
    expect(weekBounds(now, '2027-03-14')).toMatchObject({ start: new Date('2027-03-08T05:00:00Z'), end: new Date('2027-03-15T04:00:00Z') });
    // Sunday late evening in Cary is still the previous week, even though it is Monday in UTC.
    expect(weekBounds(new Date('2026-12-14T03:30:00Z')).label).toBe('Week of 2026-12-07');
  });
});
