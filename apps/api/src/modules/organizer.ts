import { announcementInputSchema } from '@fewblocksaway/shared';
import { Hono } from 'hono';
import { type AppEnv, type Deps, parse } from '../context';
import { viewableActivity } from '../domain/access';
import type { ActivityItem } from '../domain/model';
import { deliverMany } from '../domain/notifications';
import { activityViews, loadBlockSet, loadUsers, userSummary } from '../domain/views';
import { viewerOf } from '../http/middleware';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { audit, rateLimit } from '../lib/guards';
import { newId } from '../lib/ids';
import { keys, listPk } from '../store/keys';
import { isConditionFailed } from '../store/table';

/**
 * Tools for people who run a regular group (docs/product/organizer-tools.md).
 *
 * Roles: the organizer owns the activity. Co-organizers (up to MAX_COHOSTS, chosen from people
 * going) may edit details, post announcements and see attendance, but cannot cancel, change
 * co-organizers, or see anything the organizer cannot.
 *
 * Attendance is the participant's own choice: each person can confirm "I went" after the start.
 * Organizers see who confirmed, never a roll they filled in about others.
 */

export const MAX_COHOSTS = 3;
const DAY = 86400_000;

export const canManage = (a: Pick<ActivityItem, 'organizerId' | 'cohostIds'>, uid: string) => a.organizerId === uid || Boolean(a.cohostIds?.includes(uid));

export function organizerRoutes(deps: Deps) {
  const r = new Hono<AppEnv>();

  async function loadOwned(id: string, uid: string, opts: { organizerOnly?: boolean } = {}): Promise<ActivityItem> {
    const a = (await deps.table.get(keys.activity(id))) as ActivityItem | undefined;
    if (!a || a.status === 'removed' || a.status === 'hidden') throw notFound('Activity not found');
    if (opts.organizerOnly ? a.organizerId !== uid : !canManage(a, uid)) throw forbidden(opts.organizerOnly ? 'Only the organizer can do this' : 'Only the organizers can do this');
    return a;
  }

  // ---- Co-organizers ------------------------------------------------------------------------

  r.put('/activities/:id/cohosts/:uid', async (c) => {
    const v = viewerOf(c, { write: true });
    const a = await loadOwned(c.req.param('id'), v.uid, { organizerOnly: true });
    const target = c.req.param('uid');
    if (target === a.organizerId) throw badRequest('You already organize this activity');
    if (!(await deps.table.get(keys.participant(a.id, target)))) throw badRequest('Co-organizers are chosen from people going');
    const blocks = await loadBlockSet(deps, v.uid);
    if (blocks.has(target)) throw notFound('Member not found');
    const current = a.cohostIds ?? [];
    if (current.includes(target)) return c.json({ cohostIds: current });
    if (current.length >= MAX_COHOSTS) throw conflict(`An activity can have up to ${MAX_COHOSTS} co-organizers`, 'too_many_cohosts');
    const next = [...current, target];
    try {
      await deps.table.update(keys.activity(a.id), { set: { cohostIds: next } }, { attr: 'status', op: '=', value: 'scheduled' });
    } catch (e) {
      if (isConditionFailed(e)) throw conflict('This activity can no longer be changed', 'not_editable');
      throw e;
    }
    await deliverMany(deps, [target], { kind: 'activity_update', actorId: v.uid, text: `made you a co-organizer of “${a.title}”`, link: `/a/${a.id}` });
    await audit(deps, { actor: v.uid, action: 'activity.cohost.add', targetType: 'activity', targetId: a.id });
    return c.json({ cohostIds: next });
  });

  r.delete('/activities/:id/cohosts/:uid', async (c) => {
    const v = viewerOf(c, { write: true });
    const id = c.req.param('id');
    const target = c.req.param('uid');
    const a = (await deps.table.get(keys.activity(id))) as ActivityItem | undefined;
    if (!a) throw notFound('Activity not found');
    // The organizer removes anyone; a co-organizer may step down themselves.
    if (a.organizerId !== v.uid && target !== v.uid) throw forbidden('Only the organizer can do this');
    const next = (a.cohostIds ?? []).filter((x) => x !== target);
    await deps.table.update(keys.activity(a.id), { set: { cohostIds: next } });
    return c.json({ cohostIds: next });
  });

  // ---- Announcements ------------------------------------------------------------------------

  r.post('/activities/:id/announcements', async (c) => {
    const v = viewerOf(c, { write: true });
    const a = await loadOwned(c.req.param('id'), v.uid);
    if (a.status !== 'scheduled') throw conflict('This activity is no longer open');
    const input = parse(announcementInputSchema, await c.req.json());
    await rateLimit(deps, 'announcement', v.uid);
    const now = deps.now();
    const id = newId(now.getTime());
    await deps.table.put({
      ...keys.announcement(a.id, id),
      type: 'announcement',
      id,
      activityId: a.id,
      authorId: v.uid,
      body: input.body,
      createdAt: now.toISOString(),
    });
    const people = await deps.table.query({ pk: `ACT#${a.id}`, sk: { beginsWith: 'MEMBER#' }, limit: 500 });
    const sent = await deliverMany(deps, people.items.map((p) => String(p.uid)), {
      kind: 'announcement',
      actorId: v.uid,
      text: `“${a.title}”: ${input.body.length > 120 ? `${input.body.slice(0, 117)}…` : input.body}`,
      link: `/a/${a.id}`,
      dedupeKey: `ann:${id}`,
    });
    return c.json({ announcement: { id, body: input.body, createdAt: now.toISOString(), author: userSummary(deps, (await loadUsers(deps, [v.uid])).get(v.uid)) }, notified: sent }, 201);
  });

  /** Announcements are for the people going and the organizers, like the participant list. */
  r.get('/activities/:id/announcements', async (c) => {
    const v = viewerOf(c);
    const a = await viewableActivity(deps, v, c.req.param('id'));
    if (!canManage(a, v.uid) && v.role !== 'admin' && !(await deps.table.get(keys.participant(a.id, v.uid)))) {
      return c.json({ items: [], restricted: true });
    }
    const page = await deps.table.query({ pk: `ACT#${a.id}`, sk: { beginsWith: 'ANN#' }, forward: false, limit: 20 });
    const users = await loadUsers(deps, page.items.map((i) => String(i.authorId)));
    return c.json({
      items: page.items.map((i) => ({ id: String(i.id), body: String(i.body), createdAt: String(i.createdAt), author: userSummary(deps, users.get(String(i.authorId))) })),
      restricted: false,
    });
  });

  // ---- Attendance: each participant confirms for themselves ---------------------------------

  r.put('/activities/:id/attendance', async (c) => {
    const v = viewerOf(c, { write: true });
    const a = await viewableActivity(deps, v, c.req.param('id'));
    const now = deps.now();
    if (a.startsAt > now.toISOString()) throw conflict('You can confirm once it has started', 'not_started');
    if (now.getTime() - Date.parse(a.startsAt) > 7 * DAY) throw conflict('Attendance closes a week after the activity', 'attendance_closed');
    if (a.status !== 'scheduled') throw conflict('This activity was cancelled');
    if (!(await deps.table.get(keys.participant(a.id, v.uid)))) throw forbidden('Only people who joined can confirm');
    try {
      await deps.table.transact([
        { put: { ...keys.attendance(a.id, v.uid), type: 'attendance', activityId: a.id, uid: v.uid, at: now.toISOString(), gsi3pk: listPk(v.uid, 'ATTENDED'), gsi3sk: `${a.startsAt}#${a.id}` }, condition: { notExists: 'pk' } },
        { update: keys.activity(a.id), spec: { add: { attendedCount: 1 } }, condition: { exists: 'pk' } },
      ]);
    } catch (e) {
      if (!isConditionFailed(e)) throw e;
    }
    return c.json({ attended: true });
  });

  r.delete('/activities/:id/attendance', async (c) => {
    const v = viewerOf(c, { write: true });
    const id = c.req.param('id');
    try {
      await deps.table.transact([
        { delete: keys.attendance(id, v.uid), condition: { exists: 'pk' } },
        { update: keys.activity(id), spec: { add: { attendedCount: -1 } }, condition: { exists: 'pk' } },
      ]);
    } catch (e) {
      if (!isConditionFailed(e)) throw e;
    }
    return c.json({ attended: false });
  });

  /** For organizers: who is going, their role, and whether they confirmed attending. */
  r.get('/activities/:id/roster', async (c) => {
    const v = viewerOf(c);
    const a = await loadOwned(c.req.param('id'), v.uid);
    const [members, attended, waiting] = await Promise.all([
      deps.table.query({ pk: `ACT#${a.id}`, sk: { beginsWith: 'MEMBER#' }, limit: 500 }),
      deps.table.query({ pk: `ACT#${a.id}`, sk: { beginsWith: 'ATTEND#' }, limit: 500 }),
      deps.table.query({ pk: `ACT#${a.id}`, sk: { beginsWith: 'WAIT#' }, limit: 200 }),
    ]);
    const blocks = await loadBlockSet(deps, v.uid);
    const went = new Set(attended.items.map((i) => String(i.uid)));
    const users = await loadUsers(deps, [...members.items, ...waiting.items].map((m) => String(m.uid)));
    const row = (uid: string) => userSummary(deps, users.get(uid));
    return c.json({
      going: members.items
        .filter((m) => !blocks.has(String(m.uid)))
        .map((m) => ({ ...row(String(m.uid)), role: m.uid === a.organizerId ? 'organizer' : a.cohostIds?.includes(String(m.uid)) ? 'cohost' : 'participant', attended: went.has(String(m.uid)), joinedAt: m.joinedAt }))
        .filter((u) => u.id !== 'deleted'),
      waitlist: waiting.items
        .filter((w) => !blocks.has(String(w.uid)))
        .sort((x, y) => String(x.joinedAt).localeCompare(String(y.joinedAt)))
        .map((w) => ({ ...row(String(w.uid)), joinedAt: w.joinedAt }))
        .filter((u) => u.id !== 'deleted'),
      attendedCount: went.size,
      capacity: a.maxParticipants,
    });
  });

  // ---- History and statistics ---------------------------------------------------------------

  r.get('/me/organizing', async (c) => {
    const v = viewerOf(c);
    const when = c.req.query('when') === 'past' ? 'past' : 'upcoming';
    const nowIso = deps.now().toISOString();
    const page = await deps.table.query({
      index: 'gsi3',
      pk: listPk(v.uid, 'ORGANIZED'),
      sk: when === 'upcoming' ? { gte: nowIso } : { lt: nowIso },
      forward: when === 'upcoming',
      limit: 50,
    });
    const acts = (page.items as ActivityItem[]).filter((a) => a.status !== 'removed');
    return c.json({ items: await activityViews(deps, v, acts) });
  });

  /**
   * Last 90 days of hosting, from the organizer's own list (at most 100 activities read):
   * counts and rates only. "Regulars" are people who joined two or more of them.
   */
  r.get('/me/organizer-stats', async (c) => {
    const v = viewerOf(c);
    const now = deps.now();
    const since = new Date(now.getTime() - 90 * DAY).toISOString();
    const page = await deps.table.query({ index: 'gsi3', pk: listPk(v.uid, 'ORGANIZED'), sk: { gte: since }, limit: 100 });
    const acts = page.items as ActivityItem[];
    const past = acts.filter((a) => a.startsAt < now.toISOString());
    const held = past.filter((a) => a.status === 'scheduled');
    const counts = new Map<string, number>();
    for (const a of held.slice(-30)) {
      const members = await deps.table.query({ pk: `ACT#${a.id}`, sk: { beginsWith: 'MEMBER#' }, limit: 500 });
      for (const m of members.items) if (m.uid !== v.uid) counts.set(String(m.uid), (counts.get(String(m.uid)) ?? 0) + 1);
    }
    const others = held.map((a) => Math.max(0, a.participantCount - 1));
    const fill = held.filter((a) => a.maxParticipants > 1).map((a) => a.participantCount / a.maxParticipants);
    return c.json({
      windowDays: 90,
      upcoming: acts.filter((a) => a.startsAt >= now.toISOString() && a.status === 'scheduled').length,
      held: held.length,
      cancelled: past.filter((a) => a.status === 'cancelled').length,
      reachedTwo: held.filter((a) => a.participantCount >= 2).length,
      totalJoins: others.reduce((s, n) => s + n, 0),
      averageFillRate: fill.length ? Math.round((fill.reduce((s, n) => s + n, 0) / fill.length) * 100) / 100 : null,
      attendanceConfirmations: held.reduce((s, a) => s + Math.max(0, Number(a.attendedCount ?? 0)), 0),
      uniqueParticipants: counts.size,
      regulars: [...counts.values()].filter((n) => n >= 2).length,
      series: new Set(acts.filter((a) => a.seriesId).map((a) => a.seriesId)).size,
    });
  });

  return r;
}
