import { BETA_METRICS_MIN_COHORT, type BetaMetrics, type MeaningfulAction } from '@fewblocksaway/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ClipboardCopy } from 'lucide-react';
import { useState } from 'react';
import { get } from '../lib/api';
import { useToast } from '../ui/overlays';
import { Button, Card, ErrorState, Input, Skeleton } from '../ui/primitives';

const ACTION_LABELS: Record<MeaningfulAction, string> = {
  activity_created: 'Activities created',
  activity_joined: 'Activities joined',
  post_created: 'Posts',
  comment_created: 'Comments on others’ posts or activities',
  circle_created: 'Circles created',
  circle_joined: 'Circles joined',
};

const pct = (share: number | null) => (share === null ? '–' : `${Math.round(share * 100)}%`);
const weekStartDate = (m: BetaMetrics) => m.week.label.replace('Week of ', '');
const shiftDate = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const cohortCell = (n: number | null) => (n === null ? `<${BETA_METRICS_MIN_COHORT}` : String(n));

/** One row for docs/launch/metrics-log.md, in the same column order as that table. */
export function metricsLogRow(m: BetaMetrics): string {
  const actions = Object.values(m.thisWeek.actions).reduce((a, b) => a + b, 0);
  const cells = [
    weekStartDate(m),
    m.members.total,
    m.members.invitedOnboarded,
    m.members.activated,
    m.thisWeek.activeMembers,
    actions,
    m.responses.eligible ? `${m.responses.respondedWithin48h}/${m.responses.eligible} (${pct(m.responses.share)})` : '–',
    m.retention.activatedBeforeWeek ? `${m.retention.activeThisWeek}/${m.retention.activatedBeforeWeek}` : '–',
    '', // notes, filled in by hand
  ];
  return `| ${cells.join(' | ')} |`;
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-line p-3">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
      <dd className="mt-0.5 text-[12px] text-muted">{detail}</dd>
    </div>
  );
}

/**
 * Weekly beta numbers from GET /v1/admin/metrics: counts only, nobody named. Definitions live
 * in docs/launch/launch-plan-v1.md. The owner copies a row into docs/launch/metrics-log.md.
 */
export function AdminMetrics() {
  const toast = useToast();
  const [week, setWeek] = useState<string | undefined>(undefined);
  const q = useQuery({
    queryKey: ['admin-metrics', week ?? 'current'],
    queryFn: ({ signal }) => get<{ metrics: BetaMetrics }>(`/admin/metrics${week ? `?week=${week}` : ''}`, signal),
    // Keep showing the last week while the next one loads, so the week buttons stay enabled and
    // keep keyboard focus (a button that turns disabled drops focus to the page).
    placeholderData: keepPreviousData,
  });
  const m = q.data?.metrics;
  const isCurrent = m ? Date.parse(m.week.end) > Date.now() : true;

  const copyRow = async () => {
    if (!m) return;
    try {
      await navigator.clipboard.writeText(metricsLogRow(m));
      toast('Row copied for the metrics log');
    } catch {
      toast('Copy failed: select the row and copy it by hand', 'error');
    }
  };

  return (
    <Card className="p-5" aria-labelledby="beta-metrics-title">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="beta-metrics-title" className="font-extrabold">
            Beta metrics
          </h2>
          <p className="text-[13px] text-muted">
            {m ? `${m.week.label} (Monday to Sunday, Eastern time)` : 'Loading…'}. Counts only. Team accounts are left out.
          </p>
        </div>
        <div className="flex gap-1.5">
          <Button id="metrics-previous-week" type="button" variant="secondary" disabled={!m} onClick={() => m && setWeek(shiftDate(weekStartDate(m), -7))} icon={<ChevronLeft className="size-4" />}>
            Previous week
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={!m || isCurrent}
            onClick={() => {
              if (!m) return;
              const toCurrent = Date.parse(m.week.end) + 7 * 86_400_000 > Date.now();
              setWeek(toCurrent ? undefined : shiftDate(weekStartDate(m), 7));
              // "Next week" is disabled on the current week; move focus before it is lost.
              if (toCurrent) document.getElementById('metrics-previous-week')?.focus();
            }}
            icon={<ChevronRight className="size-4" />}
          >
            Next week
          </Button>
        </div>
      </div>

      <div className="mt-4" aria-live="polite" aria-busy={q.isFetching}>
        {q.isLoading ? (
          <Skeleton className="h-40 w-full rounded-2xl" />
        ) : q.isError || !m ? (
          <ErrorState error={q.error} retry={() => q.refetch()} />
        ) : (
          <>
            {m.members.truncated && (
              <p role="alert" className="mb-3 text-[13px] text-danger">
                Only the first 2,000 accounts were counted. These numbers are incomplete.
              </p>
            )}
            <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Stat label="Activated" value={String(m.members.activated)} detail={`of ${m.members.invitedOnboarded} invited and onboarded`} />
              <Stat label="Active members this week" value={String(m.thisWeek.activeMembers)} detail={`of ${m.members.total} accounts`} />
              <Stat
                label="First response within 48 h"
                value={pct(m.responses.share)}
                detail={
                  m.responses.eligible
                    ? `${m.responses.respondedWithin48h} of ${m.responses.eligible} posts and activities${m.responses.awaitingWindow ? `, ${m.responses.awaitingWindow} still inside 48 h` : ''}`
                    : m.responses.awaitingWindow
                      ? `${m.responses.awaitingWindow} still inside their 48 hours`
                      : 'Nothing posted this week'
                }
              />
              <Stat
                label="Returning activated members"
                value={m.retention.activatedBeforeWeek ? `${m.retention.activeThisWeek}/${m.retention.activatedBeforeWeek}` : '–'}
                detail="activated before this week, active in it"
              />
            </dl>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <table className="w-full self-start text-[13px]">
                <caption className="mb-1 text-left font-bold">Meaningful actions this week</caption>
                <tbody>
                  {(Object.keys(ACTION_LABELS) as MeaningfulAction[]).map((a) => (
                    <tr key={a} className="border-t border-line">
                      <th scope="row" className="py-1.5 text-left font-normal text-muted">
                        {ACTION_LABELS[a]}
                      </th>
                      <td className="py-1.5 text-right font-semibold tabular-nums">{m.thisWeek.actions[a]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <table className="w-full self-start text-[13px]">
                <caption className="mb-1 text-left font-bold">Invite groups, all time</caption>
                <thead>
                  <tr className="text-muted">
                    <th scope="col" className="py-1 text-left font-normal">
                      Invite
                    </th>
                    <th scope="col" className="py-1 text-right font-normal">
                      Accounts
                    </th>
                    <th scope="col" className="py-1 text-right font-normal">
                      Onboarded
                    </th>
                    <th scope="col" className="py-1 text-right font-normal">
                      Activated
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {m.cohorts.length === 0 ? (
                    <tr className="border-t border-line">
                      <td colSpan={4} className="py-1.5 text-muted">
                        No accounts yet
                      </td>
                    </tr>
                  ) : (
                    m.cohorts.map((c) => (
                      <tr key={c.label} className="border-t border-line">
                        <th scope="row" className="max-w-[12rem] truncate py-1.5 text-left font-normal" title={c.label}>
                          {c.label}
                        </th>
                        <td className="py-1.5 text-right tabular-nums">{cohortCell(c.accounts)}</td>
                        <td className="py-1.5 text-right tabular-nums">{cohortCell(c.onboarded)}</td>
                        <td className="py-1.5 text-right tabular-nums">{cohortCell(c.activated)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {m.retention.byActivationWeek.length > 0 && (
              <table className="mt-4 w-full text-[13px] md:w-1/2">
                <caption className="mb-1 text-left font-bold">Active this week, by the week they activated</caption>
                <thead>
                  <tr className="text-muted">
                    <th scope="col" className="py-1 text-left font-normal">
                      Activated
                    </th>
                    <th scope="col" className="py-1 text-right font-normal">
                      People
                    </th>
                    <th scope="col" className="py-1 text-right font-normal">
                      Active now
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {m.retention.byActivationWeek.map((r) => (
                    <tr key={r.week} className="border-t border-line">
                      <th scope="row" className="py-1.5 text-left font-normal">
                        Week of {r.week} ({r.weeksAgo} week{r.weeksAgo === 1 ? '' : 's'} ago)
                      </th>
                      <td className="py-1.5 text-right tabular-nums">{cohortCell(r.activated)}</td>
                      <td className="py-1.5 text-right tabular-nums">{cohortCell(r.activeThisWeek)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="mt-2 text-[12px] text-muted">
              Groups under {BETA_METRICS_MIN_COHORT} people show “&lt;{BETA_METRICS_MIN_COHORT}” so nobody can be singled out. Definitions: docs/launch/launch-plan-v1.md.
            </p>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <Input readOnly aria-label="Row for the metrics log" value={metricsLogRow(m)} onFocus={(e) => e.currentTarget.select()} className="font-mono text-[12px]" />
              <Button type="button" variant="secondary" onClick={copyRow} icon={<ClipboardCopy className="size-4" />} className="shrink-0">
                Copy row for metrics log
              </Button>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
