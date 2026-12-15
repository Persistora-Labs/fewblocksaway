import { describe, expect, it } from 'vitest';
import { DAY, HOUR, setup } from './helpers';

/**
 * Regression tests for the defects found in the December 2026 private-beta security review
 * (docs/security/beta-security-review.md). Each fails without its fix.
 */
describe('coordinated false reporting', () => {
  it('does not let brand-new accounts auto-hide a post, but still queues their reports', async () => {
    const t = setup();
    const author = await t.user('organizer_ann');
    const admin = await t.user('mod_beta');
    await t.makeAdmin(admin.id);
    t.advance(3 * DAY);
    const post = await t.call('POST', '/v1/posts', { token: author.token, body: { body: 'Pickleball Saturday, all welcome' } });
    const target = { targetType: 'post', targetId: post.body.post.id, reason: 'spam' };

    // Five throwaway accounts made minutes ago report it together.
    const socks = [];
    for (let i = 0; i < 5; i++) socks.push(await t.user(`sock_${i}`));
    for (const s of socks) expect((await t.call('POST', '/v1/reports', { token: s.token, body: target })).status).toBe(201);
    expect((await t.call('GET', `/v1/posts/${post.body.post.id}`, { token: admin.token })).body.post.status).toBe('published');
    const queue = await t.call('GET', '/v1/admin/reports', { token: admin.token });
    expect(queue.body.items).toHaveLength(5);

    // Established members still trigger the safety valve.
    t.advance(DAY + HOUR);
    const real = [await t.user('member_a'), await t.user('member_b'), await t.user('member_c')];
    t.advance(DAY + HOUR);
    for (const m of real.slice(0, 2)) await t.call('POST', '/v1/reports', { token: m.token, body: target });
    expect((await t.call('GET', `/v1/posts/${post.body.post.id}`, { token: admin.token })).body.post.status).toBe('published');
    await t.call('POST', '/v1/reports', { token: real[2]!.token, body: target });
    expect((await t.call('GET', `/v1/posts/${post.body.post.id}`, { token: admin.token })).body.post.status).toBe('hidden');
  });

  it('never auto-hides content again after a moderator kept it up', async () => {
    const t = setup();
    const author = await t.user('host_ben');
    const admin = await t.user('mod_gamma');
    await t.makeAdmin(admin.id);
    const reporters = [];
    for (let i = 0; i < 6; i++) reporters.push(await t.user(`neighbor_${i}`));
    t.advance(2 * DAY);
    const post = await t.call('POST', '/v1/posts', { token: author.token, body: { body: 'Board game night at the library' } });
    const target = { targetType: 'post', targetId: post.body.post.id, reason: 'harassment' };

    // First report: the moderator dismisses it while the post is visible.
    await t.call('POST', '/v1/reports', { token: reporters[0]!.token, body: target });
    const first = await t.call('GET', '/v1/admin/reports', { token: admin.token });
    await t.call('POST', `/v1/admin/reports/${first.body.items[0].id}/resolve`, { token: admin.token, body: { action: 'dismiss' } });

    // A later wave of established accounts only queues it.
    for (const r of reporters.slice(1, 5)) await t.call('POST', '/v1/reports', { token: r.token, body: target });
    expect((await t.call('GET', `/v1/posts/${post.body.post.id}`, { token: reporters[5]!.token })).status).toBe(200);
    expect((await t.call('GET', '/v1/admin/reports', { token: admin.token })).body.items).toHaveLength(4);
  });
});

describe('circle moderation', () => {
  it('lets only the owner remove a moderator', async () => {
    const t = setup();
    const owner = await t.user('circle_owner');
    const modA = await t.user('mod_a');
    const modB = await t.user('mod_b');
    const member = await t.user('plain_member');
    const circle = await t.call('POST', '/v1/circles', {
      token: owner.token,
      body: { name: 'Morrisville Runners', description: 'Weekly runs', visibility: 'public', interests: ['running'], location: 'area' },
    });
    const id = circle.body.circle.id;
    for (const u of [modA, modB, member]) await t.call('POST', `/v1/circles/${id}/join`, { token: u.token });
    for (const u of [modA, modB]) {
      expect((await t.call('PUT', `/v1/circles/${id}/members/${u.id}/role`, { token: owner.token, body: { role: 'moderator' } })).status).toBe(200);
    }

    const coup = await t.call('DELETE', `/v1/circles/${id}/members/${modB.id}`, { token: modA.token });
    expect(coup.status).toBe(403);
    expect((await t.call('DELETE', `/v1/circles/${id}/members/${member.id}`, { token: modA.token })).status).toBe(200);
    expect((await t.call('DELETE', `/v1/circles/${id}/members/${modB.id}`, { token: owner.token })).status).toBe(200);
  });
});
