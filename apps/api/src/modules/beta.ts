import { PLACES, feedbackInputSchema, inviteCodeSchema, inviteCreateSchema, metricsQuerySchema, waitlistIdSchema, waitlistJoinSchema } from '@fewblocksaway/shared';
import { Hono } from 'hono';
import { type AppEnv, type Deps, parse } from '../context';
import { inviteItem, inviteProblem, newInviteCode, waitlistId } from '../domain/beta';
import { betaMetrics } from '../domain/metrics';
import { adminOverview } from '../domain/overview';
import type { InviteItem, WaitlistItem } from '../domain/model';
import { inviteView, loadUsers, metricsView, userSummary, waitlistView } from '../domain/views';
import { clientIp, requireAdmin, viewerOf } from '../http/middleware';
import { conflict, notFound } from '../lib/errors';
import { audit, rateLimit } from '../lib/guards';
import { newId } from '../lib/ids';
import { ALL_INVITES_PK, FEEDBACK_PK, WAITLIST_PK, keys } from '../store/keys';
import { isConditionFailed } from '../store/table';

const DAY_MS = 24 * 3600 * 1000;

const waitlistParam = (raw: string) => {
  const parsed = waitlistIdSchema.safeParse(raw);
  if (!parsed.success) throw notFound('Waitlist request not found');
  return parsed.data;
};
/** Waitlist requests are deleted automatically a year after they were made. */
const WAITLIST_TTL_DAYS = 365;
/** An invite issued for one waitlist request: single use, two weeks. */
const WAITLIST_INVITE_DAYS = 14;

/**
 * Invite-only beta: signup status, invite checks, the public waitlist, and the admin tools that
 * issue invites. Account creation itself (POST /session) enforces invites; see users.ts.
 */
export function betaRoutes(deps: Deps) {
  const r = new Hono<AppEnv>();

  /** Lets the landing page show the waitlist (invite mode) or the sign-in (open mode). */
  r.get('/signup', (c) => c.json({ mode: deps.config.signupMode }));

  /** Checks a code without using it up, so the page can say "You're invited" before sign-in. */
  r.get('/invites/:code', async (c) => {
    await rateLimit(deps, 'invite', clientIp(c));
    const parsed = inviteCodeSchema.safeParse(c.req.param('code'));
    const invite = parsed.success ? ((await deps.table.get(keys.invite(parsed.data))) as InviteItem | undefined) : undefined;
    const reason = inviteProblem(invite, deps.now());
    return c.json({ valid: reason === null, reason });
  });

  /**
   * Join the waitlist. The response is the same whether or not the email was already on the
   * list, so the endpoint cannot be used to learn who signed up. A repeat request keeps the
   * original request (and its place in line) unchanged. A request past its expiry is replaced:
   * DynamoDB removes expired items lazily, sometimes days later, and the new request must not be
   * dropped with the old one.
   */
  r.post('/waitlist', async (c) => {
    await rateLimit(deps, 'waitlist', clientIp(c));
    const input = parse(waitlistJoinSchema, await c.req.json());
    const now = deps.now();
    const at = now.toISOString();
    const id = waitlistId(deps, input.email);
    const item: WaitlistItem = {
      ...keys.waitlist(id),
      type: 'waitlist',
      id,
      email: input.email,
      area: input.area,
      consentAt: at,
      createdAt: at,
      ttl: Math.floor(now.getTime() / 1000) + WAITLIST_TTL_DAYS * 86400,
      gsi4pk: WAITLIST_PK,
      gsi4sk: `${at}#${id}`,
    };
    try {
      await deps.table.put(item, { or: [{ notExists: 'pk' }, { attr: 'ttl', op: '<=', value: Math.floor(now.getTime() / 1000) }] });
    } catch (e) {
      if (!isConditionFailed(e)) throw e;
    }
    return c.json({ ok: true }, 202);
  });

  // ---- Admin ------------------------------------------------------------------------------

  /**
   * Weekly beta metrics for the launch plan: aggregate counts only, team accounts left out,
   * invite cohorts under five hidden. See domain/metrics.ts for the definitions.
   */
  r.get('/admin/metrics', async (c) => {
    requireAdmin(c);
    const q = parse(metricsQuerySchema, { week: c.req.query('week') });
    return c.json({ metrics: metricsView(await betaMetrics(deps, deps.now(), q.week)) });
  });

  /**
   * Running totals from the aggregate counters (domain/counters.ts): no scans, no member ids.
   * `days` covers the last N UTC days (default 30, at most 90).
   */
  r.get('/admin/overview', async (c) => {
    requireAdmin(c);
    const days = Math.min(90, Math.max(1, Number(c.req.query('days') ?? 30) || 30));
    return c.json({ overview: await adminOverview(deps, days) });
  });

  /** In-app beta feedback. Kept 400 days; the member's id is kept only if they agreed to be contacted. */
  r.post('/feedback', async (c) => {
    const v = viewerOf(c, { onboarded: false, write: true });
    const input = parse(feedbackInputSchema, await c.req.json());
    await rateLimit(deps, 'feedback', v.uid);
    const now = deps.now();
    const id = newId(now.getTime());
    await deps.table.put({
      pk: `FEEDBACK#${id}`,
      sk: 'FEEDBACK',
      type: 'feedback',
      id,
      kind: input.kind,
      body: input.body,
      page: input.page ?? null,
      // Anonymous unless the member opts in to a reply.
      uid: input.mayContact ? v.uid : null,
      // Listed under the member only when it names them, so account deletion can anonymize it.
      ...(input.mayContact ? { gsi3pk: `USER#${v.uid}#FEEDBACK`, gsi3sk: id } : {}),
      createdAt: now.toISOString(),
      gsi4pk: FEEDBACK_PK,
      gsi4sk: `${now.toISOString()}#${id}`,
      ttl: Math.floor(now.getTime() / 1000) + 400 * 86400,
    });
    return c.json({ received: true }, 201);
  });

  r.get('/admin/feedback', async (c) => {
    requireAdmin(c);
    const page = await deps.table.query({ index: 'gsi4', pk: FEEDBACK_PK, forward: false, limit: 100 });
    const users = await loadUsers(deps, page.items.flatMap((i) => (i.uid ? [String(i.uid)] : [])));
    return c.json({
      items: page.items.map((i) => ({
        id: String(i.id),
        kind: i.kind,
        body: i.body,
        page: i.page,
        createdAt: i.createdAt,
        from: i.uid ? userSummary(deps, users.get(String(i.uid))) : null,
      })),
    });
  });

  r.get('/admin/invites', async (c) => {
    requireAdmin(c);
    const before = deps.cursors.decode<string>('invites', c.req.query('cursor'));
    const page = await deps.table.query({ index: 'gsi4', pk: ALL_INVITES_PK, forward: false, limit: 50, ...(before ? { sk: { lt: before } } : {}) });
    const items = page.items as InviteItem[];
    const last = items[items.length - 1];
    return c.json({ items: items.map((i) => inviteView(deps, i)), cursor: page.lastKey && last ? deps.cursors.encode('invites', String(last.gsi4sk)) : null });
  });

  r.post('/admin/invites', async (c) => {
    const admin = requireAdmin(c);
    const input = parse(inviteCreateSchema, await c.req.json());
    const now = deps.now();
    const item = inviteItem({
      code: newInviteCode(),
      label: input.label,
      maxUses: input.maxUses,
      expiresAt: new Date(now.getTime() + input.expiresInDays * DAY_MS).toISOString(),
      createdBy: admin.uid,
      createdAt: now.toISOString(),
    });
    await deps.table.put(item, { notExists: 'pk' });
    await audit(deps, { actor: admin.uid, action: 'invite.create', targetType: 'invite', targetId: item.code, ip: clientIp(c), meta: { maxUses: item.maxUses } });
    return c.json({ invite: inviteView(deps, item) }, 201);
  });

  r.post('/admin/invites/:code/revoke', async (c) => {
    const admin = requireAdmin(c);
    const parsed = inviteCodeSchema.safeParse(c.req.param('code'));
    if (!parsed.success) throw notFound('Invite not found');
    let updated: InviteItem;
    try {
      updated = (await deps.table.update(keys.invite(parsed.data), { set: { status: 'revoked' } }, { exists: 'pk' })) as InviteItem;
    } catch (e) {
      if (isConditionFailed(e)) throw notFound('Invite not found');
      throw e;
    }
    await audit(deps, { actor: admin.uid, action: 'invite.revoke', targetType: 'invite', targetId: parsed.data, ip: clientIp(c) });
    return c.json({ invite: inviteView(deps, updated) });
  });

  /** Oldest first: the people who asked first are invited first. */
  r.get('/admin/waitlist', async (c) => {
    requireAdmin(c);
    const after = deps.cursors.decode<string>('waitlist', c.req.query('cursor'));
    const page = await deps.table.query({ index: 'gsi4', pk: WAITLIST_PK, limit: 100, ...(after ? { sk: { gt: after } } : {}) });
    const items = page.items as WaitlistItem[];
    const last = items[items.length - 1];
    return c.json({ items: items.map(waitlistView), cursor: page.lastKey && last ? deps.cursors.encode('waitlist', String(last.gsi4sk)) : null });
  });

  /**
   * Issues a single-use invite for one waitlist request and marks it invited. Nothing is sent:
   * the admin shares the returned link, so every message to a person is a deliberate act.
   * A new invite replaces an earlier one only if that one can no longer be used and never was.
   */
  r.post('/admin/waitlist/:id/invite', async (c) => {
    const admin = requireAdmin(c);
    const id = waitlistParam(c.req.param('id'));
    const entry = (await deps.table.get(keys.waitlist(id))) as WaitlistItem | undefined;
    if (!entry) throw notFound('Waitlist request not found');
    const now = deps.now();
    if (entry.invitedAt) {
      const earlier = entry.inviteCode ? ((await deps.table.get(keys.invite(entry.inviteCode))) as InviteItem | undefined) : undefined;
      if (earlier && earlier.uses > 0) throw conflict('This person already joined with their invite', 'already_joined');
      if (earlier && inviteProblem(earlier, now) === null) throw conflict('This person already has an invite that still works', 'already_invited');
    }
    const at = now.toISOString();
    const invite = inviteItem({
      code: newInviteCode(),
      label: `Waitlist · ${PLACES.find((p) => p.id === entry.area)?.name ?? 'other area'}`,
      maxUses: 1,
      expiresAt: new Date(now.getTime() + WAITLIST_INVITE_DAYS * DAY_MS).toISOString(),
      createdBy: admin.uid,
      createdAt: at,
      waitlistId: id,
    });
    try {
      await deps.table.transact([
        { put: invite, condition: { notExists: 'pk' } },
        {
          update: keys.waitlist(id),
          spec: { set: { invitedAt: at, inviteCode: invite.code } },
          // Unchanged since it was read: no other admin invited this person meanwhile.
          condition: { and: [{ exists: 'pk' }, entry.invitedAt ? { attr: 'invitedAt', op: '=', value: entry.invitedAt } : { notExists: 'invitedAt' }] },
        },
      ]);
    } catch (e) {
      if (isConditionFailed(e)) throw conflict('This request changed while you were inviting. Reload and try again.', 'retry');
      throw e;
    }
    await audit(deps, { actor: admin.uid, action: 'invite.create', targetType: 'invite', targetId: invite.code, ip: clientIp(c), meta: { maxUses: 1, fromWaitlist: true } });
    return c.json({ invite: inviteView(deps, invite) }, 201);
  });

  /** Removes a request for good (a person asked to be removed, or it is spam). */
  r.delete('/admin/waitlist/:id', async (c) => {
    const admin = requireAdmin(c);
    const removed = await deps.table.delete(keys.waitlist(waitlistParam(c.req.param('id'))));
    if (!removed) throw notFound('Waitlist request not found');
    await audit(deps, { actor: admin.uid, action: 'waitlist.remove', targetType: 'waitlist', ip: clientIp(c) });
    return c.json({ removed: true });
  });

  return r;
}
