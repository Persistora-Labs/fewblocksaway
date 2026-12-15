import { describe, expect, it } from 'vitest';
import { DAY, activityBody, setup } from './helpers';

async function html(t: ReturnType<typeof setup>, path: string) {
  const res = await t.app.request(path);
  return { status: res.status, text: await res.text(), headers: res.headers };
}

describe('link previews (/s/...)', () => {
  it('shows a public activity’s title, local time, area and availability, and keeps the referral', async () => {
    const t = setup();
    const org = await t.user('host');
    const a = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { timeZone: 'America/New_York' }) })).body.activity;
    expect(a.shareUrl).toContain(`/s/a/${a.id}`);
    const res = await html(t, `/s/a/${a.id}?ref=host`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    expect(res.text).toContain('og:title" content="🏸 Saturday doubles badminton"');
    expect(res.text).toMatch(/og:description" content="Sat, Dec 12, 10:00 AM EST · Cary Tennis Park, Cary, NC · 1 going · 3 spots left"/);
    expect(res.text).toContain(`/a/${a.id}?ref=host`);
    // Nothing location-precise or personal.
    expect(res.text).not.toMatch(/dnr|cell|Host|@/);
  });

  it('gives private, cancelled and missing activities the same generic page', async () => {
    const t = setup();
    const org = await t.user('host');
    const circle = (await t.call('POST', '/v1/circles', { token: org.token, body: { name: 'Secret Supper Club', description: 'Members only', visibility: 'private', interests: ['food'] } })).body.circle;
    const hidden = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { title: 'Private dinner', circleId: circle.id }) })).body.activity;
    const cancelled = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { title: 'Called off' }) })).body.activity;
    await t.call('POST', `/v1/activities/${cancelled.id}/cancel`, { token: org.token });
    const pages = await Promise.all([html(t, `/s/a/${hidden.id}`), html(t, `/s/a/${cancelled.id}`), html(t, '/s/a/0000000000doesnotexist')]);
    for (const p of pages) {
      expect(p.status).toBe(200);
      expect(p.text).toContain('You’re invited on FewBlocksAway');
      expect(p.text).not.toMatch(/Private dinner|Called off|Secret Supper|Cary/);
    }
    // Circle-only activities never get a preview link.
    expect(hidden.shareUrl).toContain(`/a/${hidden.id}`);
    expect(hidden.shareUrl).not.toContain('/s/a/');
    // Escaping: an organizer cannot inject markup into the page.
    const evil = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso(), { title: '"><script>alert(1)</script>' }) })).body.activity;
    const page = await html(t, `/s/a/${evil.id}`);
    expect(page.text).not.toContain('<script>');
    expect(page.text).toContain('&lt;script&gt;');
  });

  it('drops an invalid referral parameter', async () => {
    const t = setup();
    const org = await t.user('host');
    const a = (await t.call('POST', '/v1/activities', { token: org.token, body: activityBody(t.nowIso()) })).body.activity;
    const res = await html(t, `/s/a/${a.id}?ref=${encodeURIComponent('"><x')}`);
    expect(res.text).not.toContain('?ref=');
  });
});

describe('circle invite links', () => {
  async function privateCircle(t: ReturnType<typeof setup>) {
    const owner = await t.user('owner');
    const circle = (await t.call('POST', '/v1/circles', { token: owner.token, body: { name: 'Thursday Pickleball', description: 'Invite only group at Bond Park', visibility: 'private', interests: ['pickleball'] } })).body.circle;
    return { owner, circle };
  }

  it('lets a moderator share a link that joins a private circle without approval', async () => {
    const t = setup();
    const { owner, circle } = await privateCircle(t);
    const guest = await t.user('guest');
    const created = await t.call('POST', `/v1/circles/${circle.id}/invites`, { token: owner.token, body: { maxUses: 2, expiresInDays: 7 } });
    expect(created.status).toBe(201);
    const { code, url } = created.body.invite;
    expect(url).toContain(`/s/i/${code}`); // previews are on in tests; the preview forwards to /join/<code>
    // The preview names the circle but nothing private.
    const preview = await t.call('GET', `/v1/circle-invites/${code}`);
    expect(preview.body).toMatchObject({ valid: true, circle: { name: 'Thursday Pickleball', visibility: 'private', description: '', areaLabel: null } });
    const og = await html(t, `/s/i/${code}`);
    expect(og.text).not.toContain('Thursday Pickleball');
    const accepted = await t.call('POST', `/v1/circle-invites/${code}/accept`, { token: guest.token });
    expect(accepted.body).toEqual({ membership: 'member', slug: circle.slug });
    expect((await t.call('GET', `/v1/circles/${circle.slug}`, { token: guest.token })).body.circle.membership).toBe('member');
    // Accepting again is harmless and does not spend a use.
    await t.call('POST', `/v1/circle-invites/${code}/accept`, { token: guest.token });
    const list = await t.call('GET', `/v1/circles/${circle.id}/invites`, { token: owner.token });
    expect(list.body.items[0].uses).toBe(1);
  });

  it('enforces use limits, expiry and revocation, and only moderators manage links', async () => {
    const t = setup();
    const { owner, circle } = await privateCircle(t);
    const [a, b, c] = [await t.user('alpha'), await t.user('bravo'), await t.user('charlie')];
    expect((await t.call('POST', `/v1/circles/${circle.id}/invites`, { token: a.token, body: { maxUses: 5, expiresInDays: 7 } })).status).toBe(403);
    const one = (await t.call('POST', `/v1/circles/${circle.id}/invites`, { token: owner.token, body: { maxUses: 1, expiresInDays: 1 } })).body.invite.code;
    const results = await Promise.all([a, b].map((u) => t.call('POST', `/v1/circle-invites/${one}/accept`, { token: u.token })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);

    const expiring = (await t.call('POST', `/v1/circles/${circle.id}/invites`, { token: owner.token, body: { maxUses: 5, expiresInDays: 1 } })).body.invite.code;
    t.advance(DAY + 1000);
    const late = await t.call('POST', `/v1/circle-invites/${expiring}/accept`, { token: c.token });
    expect(late.body.error.code).toBe('invite_expired');
    expect((await t.call('GET', `/v1/circle-invites/${expiring}`)).body).toEqual({ valid: false, reason: 'expired', circle: null });

    const revoked = (await t.call('POST', `/v1/circles/${circle.id}/invites`, { token: owner.token, body: { maxUses: 5, expiresInDays: 7 } })).body.invite.code;
    expect((await t.call('DELETE', `/v1/circles/${circle.id}/invites/${revoked}`, { token: owner.token })).status).toBe(200);
    expect((await t.call('POST', `/v1/circle-invites/${revoked}/accept`, { token: c.token })).body.error.code).toBe('invite_revoked');
    expect((await t.call('GET', '/v1/circle-invites/nope')).body.valid).toBe(false);
  });

  it('does not let a blocked person in through a link', async () => {
    const t = setup();
    const { owner, circle } = await privateCircle(t);
    const pest = await t.user('pest');
    await t.call('POST', `/v1/users/${pest.id}/block`, { token: owner.token });
    const code = (await t.call('POST', `/v1/circles/${circle.id}/invites`, { token: owner.token, body: { maxUses: 5, expiresInDays: 7 } })).body.invite.code;
    expect((await t.call('GET', `/v1/circle-invites/${code}`, { token: pest.token })).body.valid).toBe(false);
    expect((await t.call('POST', `/v1/circle-invites/${code}/accept`, { token: pest.token })).status).toBe(404);
  });
});
