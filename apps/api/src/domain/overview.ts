import { ACTIVITY_CATEGORIES } from '@fewblocksaway/shared';
import type { Deps } from '../context';
import { OPEN_REPORTS_PK, keys } from '../store/keys';
import type { DayCounter } from './counters';

const DAY_FIELDS: DayCounter[] = ['active', 'returning', 'signups', 'onboarded', 'activities', 'joins', 'reachedTwo', 'referredSignups', 'inviteSignups', 'apiErrors'];

export interface AdminOverview {
  generatedAt: string;
  note: string;
  totals: { members: number; suspended: number; pendingReports: number; pendingReportsCapped: boolean };
  window: Record<DayCounter, number> & { days: number; onboardingRate: number | null; reachedTwoRate: number | null; invitationConversion: number | null };
  days: Array<{ date: string } & Record<DayCounter, number>>;
  months: Array<{ month: string; active: number; signups: number }>;
  cities: Array<{ label: string; activities: number }>;
  categories: Array<{ id: string; activities: number }>;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const ratio = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 1000 : null);

/** Everything the admin overview shows, from about 40 point reads and two small queries. */
export async function adminOverview(deps: Deps, dayCount: number): Promise<AdminOverview> {
  const now = deps.now();
  const dates = Array.from({ length: dayCount }, (_, i) => new Date(now.getTime() - i * 86400_000).toISOString().slice(0, 10));
  const months = [...new Set([0, 1, 2].map((i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 7)))];
  const [dayItems, monthItems, total, cityPage, reports] = await Promise.all([
    deps.table.batchGet(dates.map((d) => keys.statsDay(d))),
    deps.table.batchGet(months.map((m) => keys.statsMonth(m))),
    deps.table.get(keys.statsTotal()),
    deps.table.query({ pk: `STATS#${months[0]}`, sk: { beginsWith: 'CITY#' }, limit: 200 }),
    deps.table.query({ index: 'gsi4', pk: OPEN_REPORTS_PK, limit: 500 }),
  ]);
  const byDate = new Map(dayItems.map((i) => [String(i.pk).slice('STATS#'.length), i]));
  const daysOut = dates.map((date) => {
    const it = byDate.get(date) ?? {};
    return { date, ...(Object.fromEntries(DAY_FIELDS.map((f) => [f, num((it as Record<string, unknown>)[f])])) as Record<DayCounter, number>) };
  });
  const sum = Object.fromEntries(DAY_FIELDS.map((f) => [f, daysOut.reduce((s, d) => s + d[f], 0)])) as Record<DayCounter, number>;
  const categories = ACTIVITY_CATEGORIES.map((cat) => ({
    id: cat.id,
    activities: dayItems.reduce((s, i) => s + num(i[`cat_${cat.id}`]), 0),
  }))
    .filter((c) => c.activities > 0)
    .sort((a, b) => b.activities - a.activities);
  const byMonth = new Map(monthItems.map((i) => [String(i.pk).slice('STATS#'.length), i]));
  return {
    generatedAt: now.toISOString(),
    note: 'Counts start when counters were deployed; earlier activity is not included. "Active" counts distinct members per UTC day and month, team accounts excluded.',
    totals: {
      members: num(total?.members),
      suspended: num(total?.suspended),
      pendingReports: reports.items.length,
      pendingReportsCapped: Boolean(reports.lastKey),
    },
    window: {
      days: dayCount,
      ...sum,
      onboardingRate: ratio(sum.onboarded, sum.signups),
      reachedTwoRate: ratio(sum.reachedTwo, sum.activities),
      invitationConversion: ratio(sum.referredSignups + sum.inviteSignups, sum.signups),
    },
    days: daysOut,
    months: months.map((m) => ({ month: m, active: num(byMonth.get(m)?.active), signups: num(byMonth.get(m)?.signups) })),
    cities: cityPage.items
      .map((i) => ({ label: String(i.label ?? String(i.sk).slice(5)), activities: num(i.activities) }))
      .sort((a, b) => b.activities - a.activities)
      .slice(0, 20),
    categories,
  };
}
