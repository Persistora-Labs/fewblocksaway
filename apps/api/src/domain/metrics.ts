import { BETA_METRICS_MIN_COHORT, type BetaMetrics, type MeaningfulAction } from '@fewblocksaway/shared';
import type { Deps } from '../context';
import { keys, listPk, MEMBERS_PK } from '../store/keys';
import type { Item, Key, QuerySpec } from '../store/table';
import type { ActivityItem, CommentItem, InviteItem, MemberItem, PostItem, PrivateItem, UserItem } from './model';

/**
 * Beta metrics for the launch plan (docs/launch/launch-plan-v1.md), computed on demand from
 * items the app already keeps for its features. Output is aggregate counts only.
 *
 * Definitions (keep in step with the launch plan):
 * - Meaningful action: create an activity; join someone else's activity; create a post; comment
 *   on someone else's post or activity; create a circle or join someone else's. Removed content
 *   does not count.
 * - Activated: created with an invite, onboarded, and a meaningful action within 14 days.
 * - Member counts and cohorts are as of the end of the requested week. Accounts deleted since
 *   then are no longer counted, so a closed week can only go down, never up.
 * - Eligible post: a published post or a scheduled public activity created in the week. First
 *   response: the first comment (or, for activities, join) by another non-team account.
 * - Team accounts (role admin) are left out everywhere, as actors and as responders.
 * - Groups of fewer than BETA_METRICS_MIN_COHORT people (invite cohorts, activation weeks) show
 *   null instead of counts.
 *
 * Built for beta scale: it reads every member's own lists (five queries per member, ten members
 * at a time) inside one API request, which the Lambda timeout (10 s by default) bounds. Past
 * MAX_MEMBERS it reports `truncated` instead of risking a timeout. Replace it with incremental
 * aggregates before the beta gets near that.
 */

export const METRICS_TIMEZONE = 'America/New_York';
const DAY_MS = 86_400_000;
const ACTIVATION_DAYS = 14;
const RESPONSE_WINDOW_MS = 48 * 3_600_000;
const MAX_MEMBERS = 500;
const CONCURRENCY = 10;

const ACTIONS: MeaningfulAction[] = ['activity_created', 'activity_joined', 'post_created', 'comment_created', 'circle_created', 'circle_joined'];

// ---- Calendar weeks in the launch time zone ----

const partsFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: METRICS_TIMEZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function zonedParts(ts: number) {
  const p = Object.fromEntries(partsFormat.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour), mi: Number(p.minute), s: Number(p.second) };
}

/** Local time minus UTC, in ms, at the instant ts. */
function offsetMs(ts: number): number {
  const p = zonedParts(ts);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ts / 1000) * 1000;
}

/** The UTC instant of local midnight on y-m-d (handles the DST change days). */
function localMidnight(y: number, m: number, d: number): number {
  const wall = Date.UTC(y, m - 1, d);
  let t = wall - offsetMs(wall);
  const second = offsetMs(t);
  if (wall - t !== second) t = wall - second;
  return t;
}

const isoDate = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);

/** Monday 00:00 to the next Monday 00:00, local time, for the week containing `day` (or now). */
export function weekBounds(now: Date, day?: string): { start: Date; end: Date; label: string } {
  let y: number, m: number, d: number;
  if (day) [y, m, d] = day.split('-').map(Number) as [number, number, number];
  else ({ y, m, d } = zonedParts(now.getTime()));
  const back = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // days since Monday
  const monday = new Date(Date.UTC(y, m - 1, d - back));
  const next = new Date(Date.UTC(y, m - 1, d - back + 7));
  const mY = monday.getUTCFullYear(), mM = monday.getUTCMonth() + 1, mD = monday.getUTCDate();
  return {
    start: new Date(localMidnight(mY, mM, mD)),
    end: new Date(localMidnight(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate())),
    label: `Week of ${isoDate(mY, mM, mD)}`,
  };
}

// ---- Reading ----

async function queryAll(deps: Deps, spec: QuerySpec, cap = 5000): Promise<Item[]> {
  const items: Item[] = [];
  let startAfter: Record<string, string> | undefined;
  do {
    const page = await deps.table.query({ ...spec, ...(startAfter ? { startAfter } : {}) });
    items.push(...page.items);
    startAfter = page.lastKey;
  } while (startAfter && items.length < cap);
  return items;
}

async function inBatches<T, R>(list: T[], fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < list.length; i += CONCURRENCY) out.push(...(await Promise.all(list.slice(i, i + CONCURRENCY).map(fn))));
  return out;
}

const userList = (deps: Deps, uid: string, list: string) => queryAll(deps, { index: 'gsi3', pk: listPk(uid, list) });

interface Action {
  type: MeaningfulAction;
  at: number;
}

interface Member {
  uid: string;
  createdAt: number;
  /** When onboarding finished: termsAcceptedAt is written only by the onboarding transaction. */
  onboardedAt: number | null;
  inviteCode?: string;
  actions: Action[];
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

export async function betaMetrics(deps: Deps, now: Date, day?: string): Promise<BetaMetrics> {
  const week = weekBounds(now, day);
  const ws = week.start.getTime();
  const we = week.end.getTime();
  const nowMs = now.getTime();

  // 1. Accounts, newest last. Deleted accounts lose their PRIVATE item, so they drop out here.
  const privs = (await queryAll(deps, { index: 'gsi4', pk: MEMBERS_PK }, MAX_MEMBERS + 1)) as PrivateItem[];
  const truncated = privs.length > MAX_MEMBERS;
  const listed = privs.slice(0, MAX_MEMBERS);
  const profiles = new Map(((await deps.table.batchGet(listed.map((p) => keys.user(p.uid)))) as UserItem[]).map((u) => [u.id, u]));
  const team = new Set([...profiles.values()].filter((u) => u.role === 'admin').map((u) => u.id));
  const people = listed.filter((p) => {
    const u = profiles.get(p.uid);
    return u && u.status !== 'deleted' && u.role !== 'admin';
  });

  // 2. Each member's own lists. Comments need their parent's author ("someone else's").
  const loaded = await inBatches(people, async (p) => {
    const [posts, organized, joined, comments, circles] = await Promise.all([
      userList(deps, p.uid, 'POSTS'),
      userList(deps, p.uid, 'ORGANIZED'),
      userList(deps, p.uid, 'JOINED'),
      userList(deps, p.uid, 'COMMENTS'),
      userList(deps, p.uid, 'CIRCLES'),
    ]);
    return { p, posts: posts as PostItem[], organized: organized as ActivityItem[], joined, comments: comments as CommentItem[], circles: circles as MemberItem[] };
  });

  const parentKeys: Key[] = loaded.flatMap((l) => l.comments.map((c) => (c.parentType === 'post' ? keys.post(c.parentId) : keys.activity(c.parentId))));
  const parents = await deps.table.batchGet(parentKeys);
  const parentAuthor = new Map<string, string>();
  for (const x of parents) {
    if (x.type === 'post') parentAuthor.set(`post:${String(x.id)}`, String(x.authorId));
    if (x.type === 'activity') parentAuthor.set(`activity:${String(x.id)}`, String(x.organizerId));
  }

  const members: Member[] = loaded.map(({ p, posts, organized, joined, comments, circles }) => {
    const u = profiles.get(p.uid)!;
    const actions: Action[] = [];
    for (const x of posts) if (x.status !== 'removed') actions.push({ type: 'post_created', at: Date.parse(x.createdAt) });
    for (const x of organized) if (x.status !== 'removed') actions.push({ type: 'activity_created', at: Date.parse(x.createdAt) });
    for (const x of joined) if (x.role === 'participant') actions.push({ type: 'activity_joined', at: Date.parse(String(x.joinedAt)) });
    for (const x of comments) {
      const author = parentAuthor.get(`${x.parentType}:${x.parentId}`);
      if (x.status !== 'removed' && author && author !== p.uid) actions.push({ type: 'comment_created', at: Date.parse(x.createdAt) });
    }
    for (const x of circles) actions.push({ type: x.role === 'owner' ? 'circle_created' : 'circle_joined', at: Date.parse(x.joinedAt) });
    const onboardedAt = u.onboarded ? Date.parse(p.termsAcceptedAt ?? u.createdAt) : null;
    return { uid: p.uid, createdAt: Date.parse(u.createdAt), onboardedAt, ...(p.inviteCode ? { inviteCode: p.inviteCode } : {}), actions };
  });

  // 3. Member counts as of the end of the week, so a closed week always reads the same.
  const activationAt = (m: Member) => {
    if (!m.inviteCode || m.onboardedAt === null) return null;
    const limit = m.createdAt + ACTIVATION_DAYS * DAY_MS;
    const first = Math.min(...m.actions.filter((a) => a.at <= limit).map((a) => a.at));
    return Number.isFinite(first) ? Math.max(first, m.onboardedAt) : null;
  };
  const before = (t: number | null) => t !== null && t < we;
  const accounts = members.filter((m) => m.createdAt < we);
  const onboarded = (m: Member) => before(m.onboardedAt);
  const isActivated = (m: Member) => before(activationAt(m));
  const activated = accounts.filter(isActivated);
  const weekly = Object.fromEntries(ACTIONS.map((a) => [a, 0])) as Record<MeaningfulAction, number>;
  const activeThisWeek = new Set<string>();
  for (const m of members) {
    for (const a of m.actions) {
      if (a.at >= ws && a.at < we) {
        weekly[a.type] += 1;
        activeThisWeek.add(m.uid);
      }
    }
  }
  const activatedBeforeWeek = activated.filter((m) => activationAt(m)! < ws);
  const byWeek = new Map<string, { start: number; ms: Member[] }>();
  for (const m of activatedBeforeWeek) {
    const w = weekBounds(new Date(activationAt(m)!));
    const date = w.label.replace('Week of ', '');
    byWeek.set(date, { start: w.start.getTime(), ms: [...(byWeek.get(date)?.ms ?? []), m] });
  }
  const byActivationWeek = [...byWeek.entries()]
    .sort((a, b) => b[1].start - a[1].start)
    .map(([date, { start, ms }]) => {
      const active = ms.filter((m) => activeThisWeek.has(m.uid)).length;
      const small = ms.length < BETA_METRICS_MIN_COHORT;
      return { week: date, weeksAgo: Math.round((ws - start) / (7 * DAY_MS)), activated: small ? null : ms.length, activeThisWeek: small ? null : active };
    });

  // 4. First responses to this week's posts and public activities.
  const eligible: Array<{ pk: string; author: string; at: number; activity: boolean }> = [];
  for (const l of loaded) {
    for (const x of l.posts) if (x.status === 'published') eligible.push({ pk: keys.post(x.id).pk, author: x.authorId, at: Date.parse(x.createdAt), activity: false });
    for (const x of l.organized) if (x.status === 'scheduled' && x.visibility === 'public') eligible.push({ pk: keys.activity(x.id).pk, author: x.organizerId, at: Date.parse(x.createdAt), activity: true });
  }
  const thisWeeks = eligible.filter((e) => e.at >= ws && e.at < we);
  const closed = thisWeeks.filter((e) => e.at + RESPONSE_WINDOW_MS <= nowMs);
  const responseHours: number[] = [];
  let within = 0;
  await inBatches(closed, async (e) => {
    const [commentItems, joins] = await Promise.all([
      queryAll(deps, { pk: e.pk, sk: { beginsWith: 'COMMENT#' } }),
      e.activity ? queryAll(deps, { pk: e.pk, sk: { beginsWith: 'MEMBER#' } }) : Promise.resolve([] as Item[]),
    ]);
    const times = [
      ...commentItems.filter((c) => c.status !== 'removed' && c.authorId !== e.author && !team.has(String(c.authorId))).map((c) => Date.parse(String(c.createdAt))),
      ...joins.filter((j) => j.role === 'participant' && j.uid !== e.author && !team.has(String(j.uid))).map((j) => Date.parse(String(j.joinedAt))),
    ];
    if (!times.length) return;
    const first = Math.min(...times) - e.at;
    responseHours.push(first / 3_600_000);
    if (first <= RESPONSE_WINDOW_MS) within += 1;
  });
  const med = median(responseHours);

  // 5. Invite cohorts, with small groups hidden.
  const codes = [...new Set(accounts.map((m) => m.inviteCode).filter((c): c is string => Boolean(c)))];
  const invites = new Map(((await deps.table.batchGet(codes.map((c) => keys.invite(c)))) as InviteItem[]).map((i) => [i.code, i]));
  const groups = new Map<string, Member[]>();
  for (const m of accounts) {
    const label = m.inviteCode ? (invites.get(m.inviteCode)?.label ?? 'Unknown invite') : 'No invite (open signup)';
    groups.set(label, [...(groups.get(label) ?? []), m]);
  }
  const cohorts = [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([label, ms]) =>
      ms.length < BETA_METRICS_MIN_COHORT
        ? { label, accounts: null, onboarded: null, activated: null }
        : { label, accounts: ms.length, onboarded: ms.filter(onboarded).length, activated: ms.filter(isActivated).length },
    );

  const invited = accounts.filter((m) => m.inviteCode);
  const invitedOnboarded = invited.filter(onboarded);
  return {
    generatedAt: now.toISOString(),
    timezone: METRICS_TIMEZONE,
    week: { start: week.start.toISOString(), end: week.end.toISOString(), label: week.label },
    members: {
      total: accounts.length,
      invited: invited.length,
      onboarded: accounts.filter(onboarded).length,
      invitedOnboarded: invitedOnboarded.length,
      invitedOnboardedWithAction: invitedOnboarded.filter((m) => m.actions.some((a) => a.at < we)).length,
      activated: activated.length,
      teamExcluded: team.size,
      truncated,
    },
    thisWeek: { activeMembers: activeThisWeek.size, actions: weekly },
    responses: {
      eligible: closed.length,
      respondedWithin48h: within,
      share: closed.length ? within / closed.length : null,
      awaitingWindow: thisWeeks.length - closed.length,
      medianHoursToFirstResponse: med === null ? null : Math.round(med * 10) / 10,
    },
    retention: {
      activatedBeforeWeek: activatedBeforeWeek.length,
      activeThisWeek: activatedBeforeWeek.filter((m) => activeThisWeek.has(m.uid)).length,
      byActivationWeek,
    },
    cohorts,
  };
}
