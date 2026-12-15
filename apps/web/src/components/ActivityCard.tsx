import { ACTIVITY_CATEGORIES, type ActivityView } from '@fewblocksaway/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Check, MapPin, Repeat, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, del, post } from '../lib/api';
import { dayBadge, whenLabel } from '../lib/format';
import { useSession } from '../lib/session';
import { onboardingPath, signInPath } from '../lib/navigation';
import { useToast } from '../ui/overlays';
import { Avatar, Button, Card, Skeleton, cx } from '../ui/primitives';

const categoryOf = (id: string) => ACTIVITY_CATEGORIES.find((c) => c.id === id) ?? ACTIVITY_CATEGORIES[ACTIVITY_CATEGORIES.length - 1]!;

type JoinResult = { joined: boolean; waitlisted?: boolean };

/**
 * Join, leave, or wait for a spot, with optimistic updates and rollback. A full activity offers
 * its waitlist instead of a dead "Full" button; the first person waiting gets the next spot.
 */
export function useJoin(a: ActivityView) {
  const [joined, setJoined] = useState(a.joined);
  const [waitlisted, setWaitlisted] = useState(a.waitlisted);
  const [count, setCount] = useState(a.participantCount);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const qc = useQueryClient();
  const { signedIn, me } = useSession();
  const nav = useNavigate();
  const full = count >= a.maxParticipants;
  const toggle = async () => {
    if (!signedIn) {
      nav(signInPath(`/a/${a.id}`));
      return;
    }
    if (!me?.onboarded) {
      nav(onboardingPath(`/a/${a.id}`));
      return;
    }
    setBusy(true);
    try {
      if (joined) {
        setJoined(false);
        setCount((c) => c - 1);
        await del(`/activities/${a.id}/join`);
        toast('You left this activity. Your spot goes to the next person waiting.');
      } else if (waitlisted) {
        setWaitlisted(false);
        await del(`/activities/${a.id}/waitlist`);
        toast('You left the waitlist');
      } else if (full) {
        const r = await post<JoinResult>(`/activities/${a.id}/waitlist`);
        setJoined(r.joined);
        setWaitlisted(Boolean(r.waitlisted));
        if (r.joined) setCount((c) => c + 1);
        toast(r.joined ? 'A spot was free, so you’re in!' : 'You’re on the waitlist. We’ll let you know if a spot opens.');
      } else {
        setJoined(true);
        setCount((c) => c + 1);
        await post(`/activities/${a.id}/join`);
        toast('You’re in! The organizer has been notified.');
      }
      void qc.invalidateQueries({ queryKey: ['my-activities'] });
    } catch (e) {
      setJoined(a.joined);
      setWaitlisted(a.waitlisted);
      setCount(a.participantCount);
      if (e instanceof ApiError && e.code === 'activity_full') {
        setCount(a.maxParticipants);
        toast('It just filled up. You can join the waitlist instead.', 'error');
      } else {
        toast(e instanceof Error ? e.message : 'Could not update', 'error');
      }
    } finally {
      setBusy(false);
    }
  };
  return { joined, waitlisted, count, full, busy, toggle };
}

/** "Repeats weekly" / "Repeats every 2 weeks" for occurrences of a series. */
export function repeatLabel(a: ActivityView): string | null {
  if (!a.series) return null;
  return a.series.every === 'week' ? 'Repeats weekly' : 'Repeats every 2 weeks';
}

export function ActivityCard({ activity: a, compact }: { activity: ActivityView; compact?: boolean }) {
  const { joined, waitlisted, count, full, busy, toggle } = useJoin(a);
  const cat = categoryOf(a.category);
  const badge = dayBadge(a.startsAt);
  const repeats = repeatLabel(a);
  const pct = Math.min(100, Math.round((count / a.maxParticipants) * 100));
  return (
    <Card className={cx('group relative flex flex-col overflow-hidden transition hover:-translate-y-0.5', compact ? 'w-[17.5rem] shrink-0 snap-start' : '')}>
      <div className="flex gap-3.5 p-4">
        <div className="flex w-14 shrink-0 flex-col items-center rounded-2xl bg-accent-soft py-2 text-center">
          <span className="text-[10px] font-bold tracking-wider text-marigold-700 dark:text-marigold-300">{badge.weekday}</span>
          <span className="text-[22px] font-extrabold leading-tight">{badge.day}</span>
          <span className="text-[11px] font-semibold text-muted">{badge.month}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold text-brand">
            <span aria-hidden>{cat.emoji}</span>
            {cat.label}
            {a.status === 'cancelled' && <span className="ml-1 rounded-full bg-danger/10 px-2 py-0.5 text-danger">Cancelled</span>}
            {a.status === 'scheduled' && repeats && <span className="ml-1 flex items-center gap-1 font-medium text-muted"><Repeat className="size-3" aria-hidden />{repeats}</span>}
          </div>
          <h3 className="line-clamp-2 text-[16px] font-bold leading-snug">
            <Link to={`/a/${a.id}`} className="after:absolute after:inset-0 focus:outline-none">
              {a.title}
            </Link>
          </h3>
          <p className="mt-1 text-[13px] font-medium text-fg/80">{whenLabel(a.startsAt)}</p>
          <p className="mt-0.5 flex items-center gap-1 truncate text-[13px] text-muted">
            <MapPin className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{a.venueName}</span>
            {a.distance && <span className="shrink-0 text-subtle">· {a.distance}</span>}
          </p>
        </div>
      </div>
      <div className="mt-auto flex items-center gap-3 border-t border-line px-4 py-3">
        <Avatar user={a.organizer} size={26} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 text-[12px] text-muted">
            <Users className="size-3.5" aria-hidden />
            <span>
              <strong className="text-fg">{count}</strong>/{a.maxParticipants} going
              {full && a.waitlistCount > 0 ? ` · ${a.waitlistCount} waiting` : ''}
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken" aria-hidden>
            <div className={cx('h-full rounded-full transition-all', full ? 'bg-accent' : 'bg-brand')} style={{ width: `${pct}%` }} />
          </div>
        </div>
        {a.isOrganizer ? (
          <span className="relative z-10 rounded-full bg-brand-soft px-3 py-1.5 text-[12px] font-bold text-brand">Hosting</span>
        ) : a.status === 'scheduled' ? (
          <Button
            size="sm"
            variant={joined || waitlisted ? 'secondary' : 'primary'}
            className="relative z-10"
            loading={busy}
            onClick={toggle}
            icon={joined ? <Check className="size-4" /> : undefined}
            aria-label={joined ? `Leave ${a.title}` : waitlisted ? `Leave the waitlist for ${a.title}` : full ? `Join the waitlist for ${a.title}` : `Join ${a.title}`}
          >
            {joined ? 'Going' : waitlisted ? 'Waiting' : full ? 'Waitlist' : 'Join'}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

export function ActivityCardSkeleton({ compact }: { compact?: boolean }) {
  return (
    <Card className={cx('p-4', compact && 'w-[17.5rem] shrink-0')}>
      <div className="flex gap-3.5">
        <Skeleton className="h-[72px] w-14 rounded-2xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      </div>
      <Skeleton className="mt-4 h-6 w-full" />
    </Card>
  );
}
