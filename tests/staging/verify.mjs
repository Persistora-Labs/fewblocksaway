#!/usr/bin/env node
/**
 * Write-path verification for a deployed environment (or the local API), with clean-up.
 *
 *   node tests/staging/verify.mjs --local                     # against `npm run dev` (dev sign-in)
 *   BASE=https://api.staging.fewblocksaway.persistoralab.com \
 *   MEDIA_HOST=https://staging.fewblocksaway.persistoralab.com \
 *   TOKENS=<orgToken>,<memberToken>,<thirdToken> \
 *     node tests/staging/verify.mjs --confirm-writes [--delete-third-account] [--out result.json]
 *
 * NEEDS THE OWNER'S APPROVAL before it is pointed at staging (AGENTS.md hard rule 1): it creates
 * and then cancels activities, uploads and deletes an image, and can delete an account. Use only
 * synthetic test accounts the owner created for this, already onboarded in the browser; pass their
 * Cognito access tokens (from the browser session) in TOKENS. Production hostnames are refused.
 *
 * What it checks (each step records pass/fail and timing; nothing is estimated):
 *   1. tokens work (GET /v1/me) and the API reports its stage
 *   2. DynamoDB transactional writes: create an activity (2 spots) with an Idempotency-Key, and a
 *      retry with the same key returns the same activity
 *   3. concurrent joins: two members join a 2-spot activity at once -> exactly one gets in
 *   4. waitlist + promotion: the loser joins the waitlist; the winner leaves; the loser is promoted
 *   5. recurring series with a time zone, then cancelling the whole series
 *   6. unauthorized organizer actions are refused (edit/cancel by a non-organizer)
 *   7. media: upload a PNG that carries a GPS text chunk; fetch it through CloudFront; the chunk
 *      is gone
 *   8. optional: delete the third account and confirm its token no longer resolves
 * Clean-up: every activity it created is cancelled and the test post is deleted.
 */
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const args = new Set(process.argv.slice(2));
const outIdx = process.argv.indexOf('--out');
const OUT = outIdx > 0 ? process.argv[outIdx + 1] : null;
const LOCAL = args.has('--local');
const BASE = (process.env.BASE ?? (LOCAL ? 'http://localhost:8787' : '')).replace(/\/$/, '');
const MEDIA_HOST = (process.env.MEDIA_HOST ?? '').replace(/\/$/, '');
const TAG = '[staging-verify]';

function refuse(msg) {
  console.error(`Refusing to run: ${msg}`);
  process.exit(2);
}
if (!BASE) refuse('set BASE (the API origin) or pass --local');
const host = new URL(BASE).hostname;
const isLocal = host === 'localhost' || host === '127.0.0.1';
if (!isLocal && !/(^|\.)staging\./.test(host)) refuse(`${host} is not a staging host. Production is never a target for this script.`);
if (!isLocal && !args.has('--confirm-writes')) refuse('pass --confirm-writes to acknowledge that this writes to staging (owner approval required).');

const results = [];
const created = { activities: [], posts: [] };

async function step(name, fn) {
  const t0 = performance.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true, ms: Math.round(performance.now() - t0), detail: detail ?? null });
    console.log(`PASS ${name}${detail ? ` - ${JSON.stringify(detail)}` : ''}`);
  } catch (e) {
    results.push({ name, ok: false, ms: Math.round(performance.now() - t0), detail: String(e?.message ?? e) });
    console.log(`FAIL ${name} - ${e?.message ?? e}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function api(token, method, path, body, headers = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined && !(body instanceof Uint8Array) ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, body: json };
}

async function localTokens() {
  const names = ['verify_org', 'verify_member', 'verify_third'];
  const out = [];
  for (const name of names) {
    const login = await api(null, 'POST', '/v1/auth/dev/login', { email: `${name}@example.test` });
    assert(login.status === 200, `dev login ${login.status}`);
    const token = login.body.token;
    await api(token, 'POST', '/v1/session', {});
    const me = await api(token, 'GET', '/v1/me');
    if (!me.body?.me?.onboarded) {
      const r = await api(token, 'POST', '/v1/me/onboarding', {
        username: name,
        displayName: `Verify ${name.split('_')[1]}`,
        birthDate: '1990-01-01',
        interests: ['badminton', 'hiking', 'tech'],
        location: { cell: 'dnrgx7', areaLabel: 'Cary, NC' },
        acceptTerms: true,
      });
      assert(r.status === 200, `onboarding ${r.status} ${JSON.stringify(r.body)}`);
    }
    out.push(token);
  }
  return out;
}

/** A 2x2 PNG with a tEXt chunk claiming GPS coordinates: the upload must strip it. */
function pngWithGpsText() {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor
  const raw = Buffer.from([0, 255, 0, 0, 0, 255, 0, 0, 0, 0, 0, 255, 255, 255, 255]);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', ihdr),
      chunk('tEXt', Buffer.from('Comment\0GPS 35.7915,-78.7811 verify-marker', 'latin1')),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

const inDays = (d, hour = 14) => {
  const t = new Date(Date.now() + d * 86400_000);
  t.setUTCHours(hour, 0, 0, 0);
  return t.toISOString();
};

const activity = (over = {}) => ({
  title: `${TAG} badminton check`,
  description: 'Automated verification. This activity is cancelled within a minute.',
  category: 'sports',
  interests: ['badminton'],
  startsAt: inDays(5),
  venueName: 'Verification court',
  location: { cell: 'dnrgx7', areaLabel: 'Cary, NC' },
  maxParticipants: 2,
  timeZone: 'America/New_York',
  ...over,
});

async function main() {
  const tokens = LOCAL ? await localTokens() : (process.env.TOKENS ?? '').split(',').filter(Boolean);
  if (tokens.length < 3) refuse('TOKENS needs three access tokens: organizer, member, third member');
  const [org, member, third] = tokens;
  const ids = {};

  await step('tokens resolve to onboarded accounts', async () => {
    for (const [name, t] of [['org', org], ['member', member], ['third', third]]) {
      const me = await api(t, 'GET', '/v1/me');
      assert(me.status === 200, `${name}: GET /v1/me ${me.status}`);
      assert(me.body.me.onboarded, `${name} is not onboarded`);
      ids[name] = me.body.me.id;
    }
    const health = await api(null, 'GET', '/health');
    return { stage: health.body?.stage ?? 'unknown' };
  });

  let act;
  await step('transactional create + idempotent retry', async () => {
    const key = `verify-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const a = await api(org, 'POST', '/v1/activities', activity(), { 'idempotency-key': key });
    assert(a.status === 201, `create ${a.status} ${JSON.stringify(a.body)}`);
    act = a.body.activity;
    created.activities.push(act.id);
    const again = await api(org, 'POST', '/v1/activities', activity(), { 'idempotency-key': key });
    assert(again.status === 201 && again.body.activity.id === act.id, `retry returned ${again.status} ${again.body?.activity?.id}`);
    return { id: act.id };
  });

  let winner;
  let loser;
  await step('concurrent joins never overfill', async () => {
    assert(act, 'no activity');
    const [x, y] = await Promise.all([api(member, 'POST', `/v1/activities/${act.id}/join`), api(third, 'POST', `/v1/activities/${act.id}/join`)]);
    const statuses = [x.status, y.status].sort();
    assert(statuses[0] === 200 && statuses[1] === 409, `expected one 200 and one 409, got ${statuses}`);
    [winner, loser] = x.status === 200 ? [member, third] : [third, member];
    const view = await api(org, 'GET', `/v1/activities/${act.id}`);
    assert(view.body.activity.participantCount === 2, `participantCount ${view.body.activity.participantCount}`);
    return { statuses };
  });

  await step('waitlist and automatic promotion', async () => {
    assert(winner && loser, 'join step failed');
    const w = await api(loser, 'POST', `/v1/activities/${act.id}/waitlist`);
    assert(w.status === 201 && w.body.waitlisted, `waitlist ${w.status} ${JSON.stringify(w.body)}`);
    const leave = await api(winner, 'DELETE', `/v1/activities/${act.id}/join`);
    assert(leave.status === 200, `leave ${leave.status}`);
    const view = await api(loser, 'GET', `/v1/activities/${act.id}`);
    assert(view.body.activity.joined && !view.body.activity.waitlisted, 'not promoted');
    assert(view.body.activity.waitlistCount === 0, `waitlistCount ${view.body.activity.waitlistCount}`);
    const notes = await api(loser, 'GET', '/v1/notifications?digest=0');
    assert(notes.body.items.some((n) => n.kind === 'waitlist_promoted'), 'no promotion notification');
  });

  await step('unauthorized organizer actions are refused', async () => {
    const edit = await api(member, 'PATCH', `/v1/activities/${act.id}`, { title: `${TAG} hijacked` });
    const cancel = await api(member, 'POST', `/v1/activities/${act.id}/cancel`, {});
    assert(edit.status === 403 && cancel.status === 403, `edit ${edit.status}, cancel ${cancel.status}`);
  });

  await step('recurring series across a time zone, then cancel the series', async () => {
    const s = await api(org, 'POST', '/v1/activities', activity({ title: `${TAG} weekly`, repeat: { every: 'week', count: 3 } }));
    assert(s.status === 201, `series ${s.status} ${JSON.stringify(s.body)}`);
    const id = s.body.activity.id;
    created.activities.push(id);
    const cancel = await api(org, 'POST', `/v1/activities/${id}/cancel`, { scope: 'series' });
    assert(cancel.status === 200 && cancel.body.count === 3, `cancel ${cancel.status} count ${cancel.body?.count}`);
    created.activities.pop();
    return { cancelled: cancel.body.count };
  });

  await step('media upload strips metadata and is served', async () => {
    const up = await api(org, 'POST', '/v1/media/post', pngWithGpsText(), { 'content-type': 'image/png' });
    assert(up.status === 201, `upload ${up.status} ${JSON.stringify(up.body)}`);
    // Locally the throwaway API serves media itself; in AWS the URL is CloudFront's.
    const url = isLocal ? `${BASE}${new URL(up.body.url).pathname}` : MEDIA_HOST && !up.body.url.startsWith('http') ? `${MEDIA_HOST}${up.body.url}` : up.body.url;
    const post = await api(org, 'POST', '/v1/posts', { body: `${TAG} image check`, imageKeys: [up.body.key], shareLocation: false });
    assert(post.status === 201, `post ${post.status}`);
    created.posts.push(post.body.post.id);
    const t0 = performance.now();
    const img = await fetch(url);
    const bytes = Buffer.from(await img.arrayBuffer());
    assert(img.status === 200, `GET image ${img.status}`);
    assert(!bytes.includes(Buffer.from('verify-marker')), 'metadata was not stripped');
    return { status: img.status, contentType: img.headers.get('content-type'), cache: img.headers.get('x-cache') ?? null, fetchMs: Math.round(performance.now() - t0) };
  });

  if (args.has('--delete-third-account')) {
    await step('account deletion', async () => {
      const me = await api(third, 'GET', '/v1/me');
      const del = await api(third, 'DELETE', '/v1/me', { confirm: me.body.me.username });
      assert(del.status === 200, `delete ${del.status} ${JSON.stringify(del.body)}`);
      const after = await api(third, 'GET', '/v1/me');
      assert(after.status === 401 || after.status === 404, `after deletion GET /v1/me ${after.status}`);
      return { after: after.status };
    });
  }

  // Clean-up, recorded like any other step.
  await step('clean-up', async () => {
    for (const id of created.activities) await api(org, 'POST', `/v1/activities/${id}/cancel`, {});
    for (const id of created.posts) await api(org, 'DELETE', `/v1/posts/${id}`);
    return { activitiesCancelled: created.activities.length, postsDeleted: created.posts.length };
  });

  const summary = { target: host, ranAt: new Date().toISOString(), passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
  if (OUT) writeFileSync(OUT, JSON.stringify(summary, null, 2));
  console.log(`\n${summary.passed} passed, ${summary.failed} failed against ${host}`);
  process.exit(summary.failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
