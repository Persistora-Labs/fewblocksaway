import { ACTIVITY_CATEGORIES, type UserSummary } from '@fewblocksaway/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { get } from '../lib/api';
import { timeAgo } from '../lib/format';
import { Card, ErrorState, Segmented, Skeleton, UserLink } from '../ui/primitives';

type DayRow = { date: string; active: number; returning: number; signups: number; onboarded: number; activities: number; joins: number; reachedTwo: number; referredSignups: number; inviteSignups: number; apiErrors: number };
type Overview = {
  generatedAt: string;
  note: string;
  totals: { members: number; suspended: number; pendingReports: number; pendingReportsCapped: boolean };
  window: Omit<DayRow, 'date'> & { days: number; onboardingRate: number | null; reachedTwoRate: number | null; invitationConversion: number | null };
  days: DayRow[];
  months: Array<{ month: string; active: number; signups: number }>;
  cities: Array<{ label: string; activities: number }>;
  categories: Array<{ id: string; activities: number }>;
};

const pct = (r: number | null) => (r === null ? '–' : `${Math.round(r * 100)}%`);

function Stat({ label, value, detail }: { label: string; value: string | number; detail?: string }) {
  return (
    <div className="rounded-2xl border border-line p-3">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
      {detail && <dd className="mt-0.5 text-[12px] text-muted">{detail}</dd>}
    </div>
  );
}

/** A bar per day for one counter: plain divs, labelled for screen readers by the table below. */
function Bars({ days, field }: { days: DayRow[]; field: keyof Omit<DayRow, 'date'> }) {
  const series = [...days].reverse();
  const max = Math.max(1, ...series.map((d) => d[field]));
  return (
    <div className="flex h-16 items-end gap-[2px]" aria-hidden>
      {series.map((d) => (
        <div key={d.date} title={`${d.date}: ${d[field]}`} className="flex-1 rounded-t bg-brand/70" style={{ height: `${Math.max(2, (d[field] / max) * 100)}%` }} />
      ))}
    </div>
  );
}

/**
 * GET /v1/admin/overview: aggregate counters only (no scans, nobody named). The API reads about
 * 40 items to build it; see docs/architecture/analytics.md for definitions.
 */
export function AdminOverview() {
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const q = useQuery({
    queryKey: ['admin-overview', days],
    queryFn: ({ signal }) => get<{ overview: Overview }>(`/admin/overview?days=${days}`, signal),
    placeholderData: keepPreviousData,
  });
  const o = q.data?.overview;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-extrabold">Overview</h2>
        <Segmented
          label="Window"
          value={days}
          onChange={setDays}
          options={[
            { value: '7', label: '7 days' },
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
          ]}
        />
      </div>
      {q.isLoading ? (
        <Skeleton className="mt-4 h-40 w-full" />
      ) : q.isError || !o ? (
        <ErrorState error={q.error} retry={() => q.refetch()} />
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat label="Members" value={o.totals.members} detail={`${o.totals.suspended} suspended`} />
            <Stat label="Active this month" value={o.months[0]?.active ?? 0} detail={`${o.months[1]?.active ?? 0} last month`} />
            <Stat label="Active today" value={o.days[0]?.active ?? 0} detail={`${o.days[0]?.returning ?? 0} returning`} />
            <Stat label="Sign-ups" value={o.window.signups} detail={`${pct(o.window.onboardingRate)} finished onboarding`} />
            <Stat label="Activities created" value={o.window.activities} detail={`${pct(o.window.reachedTwoRate)} reached 2+ people`} />
            <Stat label="Joins" value={o.window.joins} />
            <Stat label="Invited sign-ups" value={o.window.referredSignups + o.window.inviteSignups} detail={`${pct(o.window.invitationConversion)} of sign-ups`} />
            <Stat label="Open reports" value={`${o.totals.pendingReports}${o.totals.pendingReportsCapped ? '+' : ''}`} />
            <Stat label="API errors" value={o.window.apiErrors} detail="5xx responses counted by the API" />
          </dl>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-[13px] font-semibold">Daily active members</p>
              <Bars days={o.days} field="active" />
            </div>
            <div>
              <p className="mb-1 text-[13px] font-semibold">Joins per day</p>
              <Bars days={o.days} field="joins" />
            </div>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <h3 className="text-[13px] font-semibold">Cities this month (by activities)</h3>
              {o.cities.length === 0 ? (
                <p className="text-[13px] text-muted">None yet.</p>
              ) : (
                <ul className="mt-1 text-[14px]">
                  {o.cities.slice(0, 8).map((c) => (
                    <li key={c.label} className="flex justify-between">
                      <span>{c.label}</span>
                      <span className="tabular-nums text-muted">{c.activities}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h3 className="text-[13px] font-semibold">Categories in this window</h3>
              {o.categories.length === 0 ? (
                <p className="text-[13px] text-muted">None yet.</p>
              ) : (
                <ul className="mt-1 text-[14px]">
                  {o.categories.map((c) => (
                    <li key={c.id} className="flex justify-between">
                      <span>{ACTIVITY_CATEGORIES.find((x) => x.id === c.id)?.label ?? c.id}</span>
                      <span className="tabular-nums text-muted">{c.activities}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <p className="mt-4 text-[12px] text-subtle">{o.note}</p>
        </>
      )}
    </Card>
  );
}

type FeedbackRow = { id: string; kind: 'idea' | 'problem' | 'praise'; body: string; page?: string; createdAt: string; from: UserSummary | null };
const KIND: Record<FeedbackRow['kind'], string> = { idea: '💡 Idea', problem: '🐞 Problem', praise: '💚 Praise' };

/** Beta feedback, newest first. Anonymous unless the member allowed a reply. */
export function AdminFeedback() {
  const q = useQuery({ queryKey: ['admin-feedback'], queryFn: ({ signal }) => get<{ items: FeedbackRow[] }>('/admin/feedback', signal) });
  return (
    <Card className="p-5">
      <h2 className="font-extrabold">Feedback</h2>
      {q.isLoading ? (
        <Skeleton className="mt-3 h-20 w-full" />
      ) : q.isError ? (
        <ErrorState error={q.error} retry={() => q.refetch()} />
      ) : (q.data?.items.length ?? 0) === 0 ? (
        <p className="mt-2 text-[14px] text-muted">No feedback yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {q.data!.items.map((f) => (
            <li key={f.id} className="py-3 text-[14px]">
              <p className="text-[12px] text-muted">
                {KIND[f.kind]} · {timeAgo(f.createdAt)}
                {f.page ? ` · ${f.page}` : ''} · {f.from ? <UserLink user={f.from} /> : 'anonymous'}
              </p>
              <p className="mt-1 whitespace-pre-wrap">{f.body}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
