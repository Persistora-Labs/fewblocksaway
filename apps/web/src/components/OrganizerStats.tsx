import { useQuery } from '@tanstack/react-query';
import { get } from '../lib/api';
import { Card } from '../ui/primitives';

type Stats = {
  windowDays: number;
  upcoming: number;
  held: number;
  cancelled: number;
  reachedTwo: number;
  totalJoins: number;
  averageFillRate: number | null;
  attendanceConfirmations: number;
  uniqueParticipants: number;
  regulars: number;
  series: number;
};

/** The organizer's own last 90 days, counts only. Hidden until they've hosted something. */
export function OrganizerStats() {
  const q = useQuery({ queryKey: ['organizer-stats'], queryFn: ({ signal }) => get<Stats>('/me/organizer-stats', signal) });
  const s = q.data;
  if (!s || s.held + s.upcoming === 0) return null;
  const cells: Array<[string, string | number]> = [
    ['Hosted', s.held],
    ['Coming up', s.upcoming],
    ['People joined', s.totalJoins],
    ['Regulars', s.regulars],
    ['Average full', s.averageFillRate === null ? '–' : `${Math.round(s.averageFillRate * 100)}%`],
    ['Confirmed they went', s.attendanceConfirmations],
  ];
  return (
    <Card className="mb-5 p-5">
      <h2 className="font-extrabold">Your hosting · last {s.windowDays} days</h2>
      <dl className="mt-3 grid grid-cols-3 gap-2">
        {cells.map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-sunken p-3">
            <dt className="text-[12px] text-muted">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[12px] text-muted">Regulars joined two or more of your activities. Only you see these numbers.</p>
    </Card>
  );
}
