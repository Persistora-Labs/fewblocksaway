import {
  DEFAULT_TIME_ZONE,
  isValidTimeZone,
  PEOPLE_CELL_PRECISION,
  type PersonSuggestion,
  coverCircle,
  cellCenter,
  distanceBucket,
  normalizeQuery,
} from '@fewblocksaway/shared';
import { Hono } from 'hono';
import { type AppEnv, type Deps } from '../context';
import type { ActivityItem, CircleItem, UserItem } from '../domain/model';
import { activityViews, circleViews, kmBetween, loadBlockSet, userSummary, withVisibleOwners } from '../domain/views';
import { ApiError, badRequest } from '../lib/errors';
import { rateLimit } from '../lib/guards';
import { viewerOf } from '../http/middleware';
import { radiusKm } from '../http/params';
import { geoPk, keys, listPk } from '../store/keys';
import { queryOrigin } from '../domain/access';
import { geoQuery } from '../domain/geoquery';
import { dayWindows, rankActivity, type Ranked } from '../domain/recommend';
import type { MemberItem } from '../domain/model';

const PEOPLE_MAX_RADIUS_KM = 41; // 25 miles
const PEOPLE_MIN_DISTANCE_KM = 8; // labels start at "Within 5 mi"

export function discoverRoutes(deps: Deps) {
  const r = new Hono<AppEnv>();

  /**
   * People with shared interests nearby. Safeguards (see docs/security/threat-model.md):
   *  - opt-in on both sides: only discoverable users appear, and only discoverable viewers can look;
   *  - ~5 km cells and coarse distance buckets, so repeated queries cannot triangulate anyone;
   *  - hard cap of 30 results, no pagination, rate limited per account.
   */
  r.get('/discover/people', async (c) => {
    const v = viewerOf(c);
    if (!v.settings.discoverable) {
      throw new ApiError(403, 'not_discoverable', 'Turn on “Let nearby people find me” to see people near you.');
    }
    if (!v.cell) throw badRequest('Set your area to find people nearby', { location: 'required' });
    await rateLimit(deps, 'people', v.uid);
    const radius = radiusKm(c, 10);
    const km = radius === 'global' ? PEOPLE_MAX_RADIUS_KM : Math.min(radius, PEOPLE_MAX_RADIUS_KM);
    const origin = v.cell.slice(0, PEOPLE_CELL_PRECISION);
    let partitions: string[];
    try {
      partitions = coverCircle(cellCenter(origin), km, 4, 32);
    } catch (e) {
      if (e instanceof RangeError) throw badRequest('People nearby is not available in this area yet');
      throw e;
    }
    const pages = await Promise.all(
      partitions.map((p) => deps.table.query({ index: 'gsi1', pk: geoPk.fine('PERSON', p), limit: 200 })),
    );
    const blocks = await loadBlockSet(deps, v.uid);
    const candidates = (await deps.table.batchGet(
      pages
        .flatMap((p) => p.items)
        .map((i) => String(i.gsi1sk).split('#')[1]!)
        .filter((uid) => uid !== v.uid && !blocks.has(uid))
        .map((uid) => keys.user(uid)),
    )) as UserItem[];
    const mine = new Set(v.interests);
    const scored = candidates
      .filter((u) => u.status === 'active' && u.settings.discoverable && u.cell)
      .map((u) => {
        const area = u.cell!.slice(0, PEOPLE_CELL_PRECISION);
        const d = kmBetween(origin, area);
        const shared = u.interests.filter((i) => mine.has(i));
        return { u, d, shared };
      })
      .filter((x) => x.d <= km && x.shared.length > 0)
      .sort((a, b) => b.shared.length - a.shared.length || a.d - b.d);
    const items: PersonSuggestion[] = scored.slice(0, 30).map(({ u, d, shared }) => ({
      ...userSummary(deps, u),
      bio: u.settings.profileVisibility === 'private' ? '' : u.bio,
      sharedInterests: shared,
      distance: distanceBucket(Math.max(d, PEOPLE_MIN_DISTANCE_KM), v.settings.distanceUnit),
    }));
    return c.json({ items });
  });

  /**
   * Home discovery in one request: sections built from one bounded geo query (the soonest 60
   * public activities in range) plus the viewer's own joined history and circles. Ranking is
   * explained per card (domain/recommend.ts). Distances are buckets; nothing about other
   * members' locations is read.
   */
  r.get('/discover/home', async (c) => {
    const v = viewerOf(c);
    const origin = queryOrigin(v, c.req.query('place'));
    const radius = radiusKm(c, 10);
    const km = radius === 'global' ? 160 : radius;
    const tzParam = c.req.query('tz');
    const tz = tzParam && isValidTimeZone(tzParam) ? tzParam : DEFAULT_TIME_ZONE;
    const now = deps.now();
    const nowIso = now.toISOString();
    const horizon = new Date(now.getTime() + 21 * 86400_000).toISOString();
    const blocks = await loadBlockSet(deps, v.uid);

    const [found, joinedPage, circlePage] = await Promise.all([
      geoQuery(deps, {
        type: 'ACT',
        originCell: origin,
        radiusKm: km,
        forward: true,
        floor: nowIso,
        pageSize: 60,
        accept: (i) => {
          const a = i as ActivityItem;
          return a.status === 'scheduled' && a.startsAt > nowIso && a.startsAt < horizon && !blocks.has(a.organizerId);
        },
      }),
      deps.table.query({ index: 'gsi3', pk: listPk(v.uid, 'JOINED'), forward: false, limit: 40 }),
      deps.table.query({ index: 'gsi3', pk: listPk(v.uid, 'CIRCLES'), forward: false, limit: 50 }),
    ]);
    const visible = await withVisibleOwners(deps, v.uid, found.items as ActivityItem[], (a) => a.organizerId, blocks);
    const joinedIds = new Set(joinedPage.items.map((j) => String(j.activityId)));
    const pastActs = (await deps.table.batchGet(
      joinedPage.items.filter((j) => String(j.gsi3sk) < nowIso).slice(0, 25).map((j) => keys.activity(String(j.activityId))),
    )) as ActivityItem[];
    const pastCategories = new Map<string, number>();
    for (const a of pastActs) pastCategories.set(a.category, (pastCategories.get(a.category) ?? 0) + 1);
    const memberships = circlePage.items as MemberItem[];
    const myCircles = (await deps.table.batchGet(memberships.map((m) => keys.circle(m.circleId)))) as CircleItem[];
    const ctx = {
      interests: new Set(v.interests),
      pastCategories,
      circleIds: new Set(myCircles.map((ci) => ci.id)),
      circleNames: new Map(myCircles.map((ci) => [ci.id, ci.name])),
      km: (a: ActivityItem) => kmBetween(origin, a.cell),
      nowMs: now.getTime(),
    };
    const fresh = (a: ActivityItem) => a.organizerId !== v.uid && !joinedIds.has(a.id);
    const ranked = visible.map((a) => rankActivity(a, ctx));
    const windows = dayWindows(now.getTime(), tz);
    const localDay = (a: ActivityItem) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(a.startsAt));

    const pick = (list: Ranked[], n: number) => list.slice(0, n);
    const recommended = pick(ranked.filter((x) => fresh(x.item) && x.score > 0).sort((x, y) => y.score - x.score || x.item.startsAt.localeCompare(y.item.startsAt)), 8);
    const today = pick(ranked.filter((x) => localDay(x.item) === windows.today), 8);
    const weekend = pick(ranked.filter((x) => windows.weekend.has(localDay(x.item)) && localDay(x.item) !== windows.today), 8);
    const newest = pick(ranked.filter((x) => fresh(x.item) && now.getTime() - Date.parse(x.item.createdAt) < 7 * 86400_000).sort((x, y) => y.item.createdAt.localeCompare(x.item.createdAt)), 8);
    const popular = pick(ranked.filter((x) => x.item.participantCount >= 2).sort((x, y) => y.item.participantCount / y.item.maxParticipants - x.item.participantCount / x.item.maxParticipants || y.item.participantCount - x.item.participantCount), 8);

    const all = [...new Map([...recommended, ...today, ...weekend, ...newest, ...popular].map((x) => [x.item.id, x.item])).values()];
    const views = new Map((await activityViews(deps, v, all)).map((a) => [a.id, a]));
    const section = (id: string, title: string, subtitle: string, list: Ranked[], withReasons = false) => ({
      id,
      title,
      subtitle,
      items: list.map((x) => ({ ...views.get(x.item.id)!, ...(withReasons ? { reasons: x.reasons } : {}) })),
    });
    const recentCircles = myCircles.filter((ci) => ci.status === 'active').slice(0, 4);
    return c.json({
      timeZone: tz,
      empty: visible.length === 0,
      sections: [
        section('recommended', 'Recommended for you', 'Picked from your interests, circles and what you’ve joined. The reason is under each one.', recommended, true),
        section('today', 'Happening today', 'Still to come today', today),
        section('weekend', 'This weekend', 'Saturday and Sunday', weekend),
        section('new', 'New near you', 'Posted in the last 7 days', newest),
        section('popular', 'Popular nearby', 'Filling up fast', popular),
      ].filter((s) => s.items.length > 0),
      circles: await circleViews(deps, v, recentCircles),
    });
  });

  /** Search over the low-cost token index. Signed-in only (scraping friction). */
  r.get('/search', async (c) => {
    const v = viewerOf(c);
    await rateLimit(deps, 'search', v.uid);
    const q = c.req.query('q') ?? '';
    const type = c.req.query('type') ?? 'activities';
    if (q.trim().startsWith('#')) return c.json({ redirect: `/tags/${encodeURIComponent(q.trim().slice(1))}`, items: [] });
    const token = normalizeQuery(q);
    if (token.length < 2) return c.json({ items: [] });
    const tokType = type === 'activities' ? 'ACT' : type === 'circles' ? 'CIRCLE' : type === 'people' ? 'USER' : null;
    if (!tokType) throw badRequest('Unknown search type');
    const page = await deps.table.query({ pk: `TOK#${tokType}#${token.slice(0, 2)}`, sk: { beginsWith: token }, limit: 100 });
    const ids = [...new Set(page.items.map((i) => String(i.ref)))];
    const blocks = await loadBlockSet(deps, v.uid);
    const byDistance = <T extends { cell: string | null }>(a: T, b: T) =>
      v.cell && a.cell && b.cell ? kmBetween(v.cell, a.cell) - kmBetween(v.cell, b.cell) : 0;

    if (tokType === 'ACT') {
      const now = deps.now().toISOString();
      const upcoming = ((await deps.table.batchGet(ids.map((id) => keys.activity(id)))) as ActivityItem[]).filter(
        (a) => a.status === 'scheduled' && a.visibility === 'public' && a.startsAt > now,
      );
      const acts = (await withVisibleOwners(deps, v.uid, upcoming, (a) => a.organizerId, blocks)).sort(byDistance).slice(0, 30);
      return c.json({ items: await activityViews(deps, v, acts) });
    }
    if (tokType === 'CIRCLE') {
      const open = ((await deps.table.batchGet(ids.map((id) => keys.circle(id)))) as CircleItem[]).filter(
        (ci) => ci.status === 'active',
      );
      const circles = (await withVisibleOwners(deps, v.uid, open, (ci) => ci.ownerId, blocks)).sort(byDistance).slice(0, 30);
      return c.json({ items: await circleViews(deps, v, circles) });
    }
    const users = ((await deps.table.batchGet(ids.map((id) => keys.user(id)))) as UserItem[])
      .filter((u) => u.status === 'active' && u.onboarded && u.settings.profileVisibility !== 'private' && !blocks.has(u.id))
      .slice(0, 30);
    return c.json({ items: users.map((u) => ({ ...userSummary(deps, u), bio: u.bio })) });
  });

  return r;
}
