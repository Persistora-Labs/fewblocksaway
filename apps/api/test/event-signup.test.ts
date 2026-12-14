import { describe, expect, it } from 'vitest';
import { issueDevToken } from '../src/lib/auth';
import { CARY, activityBody, setup } from './helpers';

/**
 * The shared-link flow staging runs with signup_mode = "open" and Google sign-in: a host creates
 * an activity and shares its link; a guest opens it, signs in for the first time, finishes the
 * profile, and joins. Signing in never RSVPs by itself.
 */
describe('a guest from a shared activity link (open signup)', () => {
  it('can read the activity, must finish onboarding before joining, then joins once', async () => {
    const t = setup(undefined, { SIGNUP_MODE: 'open' });
    const host = await t.user('host');
    const created = await t.call('POST', '/v1/activities', { token: host.token, body: activityBody(t.nowIso()) });
    expect(created.status).toBe(201);
    const id = created.body.activity.id as string;
    expect(created.body.activity.shareUrl).toContain(`/a/${id}`);

    // Signed out: the shared page is readable, joining needs an account.
    const anonymous = await t.call('GET', `/v1/activities/${id}`);
    expect(anonymous.status).toBe(200);
    expect(anonymous.body.activity.joined).toBe(false);
    expect((await t.call('POST', `/v1/activities/${id}/join`)).status).toBe(401);

    // First sign-in: an account without an invite, not onboarded, and not an RSVP.
    const token = await issueDevToken(t.config, 'guest@example.test');
    const session = await t.call('POST', '/v1/session', { token, body: {} });
    expect(session.status).toBe(201);
    expect(session.body.me.onboarded).toBe(false);
    const before = await t.call('GET', `/v1/activities/${id}`, { token });
    expect(before.status).toBe(200);
    expect(before.body.activity.joined).toBe(false);
    const early = await t.call('POST', `/v1/activities/${id}/join`, { token });
    expect(early.status).toBe(403);
    expect(early.body.error.code).toBe('onboarding_required');

    const onboard = await t.call('POST', '/v1/me/onboarding', {
      token,
      body: {
        username: 'guest',
        displayName: 'Guest',
        birthDate: '1990-05-05',
        interests: ['badminton'],
        location: { cell: CARY, areaLabel: 'Cary, NC' },
        settings: { discoverable: false, profileVisibility: 'members' },
        acceptTerms: true,
      },
    });
    expect(onboard.status).toBe(200);
    const countBefore = (await t.call('GET', `/v1/activities/${id}`, { token: host.token })).body.activity.participantCount as number;

    // Join activity, twice (a double tap): one RSVP.
    expect((await t.call('POST', `/v1/activities/${id}/join`, { token })).status).toBe(200);
    expect((await t.call('POST', `/v1/activities/${id}/join`, { token })).status).toBe(200);
    const after = await t.call('GET', `/v1/activities/${id}`, { token });
    expect(after.body.activity.joined).toBe(true);
    expect(after.body.activity.participantCount).toBe(countBefore + 1);

    // The host sees the guest in Who's going.
    const going = await t.call('GET', `/v1/activities/${id}/participants`, { token: host.token });
    expect(going.status).toBe(200);
    expect(going.body.items.map((u: { username: string }) => u.username)).toContain('guest');
  });
});
