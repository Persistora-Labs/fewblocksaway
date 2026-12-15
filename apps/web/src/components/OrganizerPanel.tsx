import { type ActivityView, type UserSummary } from '@fewblocksaway/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Copy, Megaphone, UserCheck, UserMinus, UserPlus } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { del, get, post, put } from '../lib/api';
import { timeAgo } from '../lib/format';
import { useToast } from '../ui/overlays';
import { Avatar, Button, ButtonLink, Card, Skeleton, TextArea } from '../ui/primitives';

type Announcement = { id: string; body: string; createdAt: string; author: UserSummary };
type RosterPerson = UserSummary & { role: 'organizer' | 'cohost' | 'participant'; attended: boolean; joinedAt: string };
type Roster = { going: RosterPerson[]; waitlist: Array<UserSummary & { joinedAt: string }>; attendedCount: number; capacity: number };

const ANNOUNCEMENT_MAX = 500; // announcementInputSchema
const DAY = 86400_000;

/** Messages from the organizers to everyone going. Only participants and organizers can read them. */
export function Announcements({ activity: a }: { activity: ActivityView }) {
  const manage = a.isOrganizer || a.isCohost;
  const q = useQuery({
    queryKey: ['announcements', a.id],
    queryFn: ({ signal }) => get<{ items: Announcement[]; restricted: boolean }>(`/activities/${a.id}/announcements`, signal),
    enabled: manage || a.joined,
  });
  const qc = useQueryClient();
  const toast = useToast();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  if (!manage && !a.joined) return null;
  const items = q.data?.items ?? [];
  if (!manage && items.length === 0) return null;
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      const r = await post<{ notified: number }>(`/activities/${a.id}/announcements`, { body: body.trim() });
      setBody('');
      toast(r.notified === 1 ? 'Sent to 1 person going' : `Sent to ${r.notified} people going`);
      void qc.invalidateQueries({ queryKey: ['announcements', a.id] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="mt-4 p-5">
      <h2 className="flex items-center gap-2 font-extrabold">
        <Megaphone className="size-5 text-brand" aria-hidden /> Announcements
      </h2>
      {manage && a.status === 'scheduled' && (
        <form onSubmit={send} className="mt-3 space-y-2">
          <label htmlFor="announce" className="sr-only">
            Message to everyone going
          </label>
          <TextArea id="announce" rows={2} maxLength={ANNOUNCEMENT_MAX} value={body} onChange={(e) => setBody(e.target.value)} placeholder="e.g. Court 3 tonight, bring a light and a dark shirt" />
          <div className="flex items-center justify-between gap-3">
            <p className="text-[12px] text-muted">Everyone going gets it in their notifications. Up to 10 a day.</p>
            <Button type="submit" size="sm" loading={busy} disabled={!body.trim()}>
              Send
            </Button>
          </div>
        </form>
      )}
      {q.isLoading ? (
        <Skeleton className="mt-3 h-12 w-full" />
      ) : items.length === 0 ? (
        <p className="mt-3 text-[14px] text-muted">No announcements yet.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((n) => (
            <li key={n.id} className="flex gap-3">
              <Avatar user={n.author} size={32} />
              <div className="min-w-0 text-[14px]">
                <p className="whitespace-pre-wrap">{n.body}</p>
                <p className="text-[12px] text-subtle">
                  {n.author.displayName} · {timeAgo(n.createdAt)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * "I went": a participant's own confirmation, open from the start until 7 days after. It's
 * how organizers learn who turns up without anyone filling in a roll about other people.
 */
export function AttendanceToggle({ activity: a }: { activity: ActivityView }) {
  const [went, setWent] = useState(a.attended);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const started = Date.parse(a.startsAt) <= Date.now();
  const open = started && Date.now() - Date.parse(a.startsAt) < 7 * DAY;
  if (!a.joined || a.status !== 'scheduled' || !open) return null;
  const toggle = async () => {
    setBusy(true);
    try {
      if (went) await del(`/activities/${a.id}/attendance`);
      else await put(`/activities/${a.id}/attendance`);
      setWent(!went);
      toast(went ? 'Removed your confirmation' : 'Thanks! The organizer can see you made it.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="mt-4 flex items-center gap-3 p-4">
      <CheckCircle2 className={went ? 'size-6 shrink-0 text-brand' : 'size-6 shrink-0 text-muted'} aria-hidden />
      <p className="flex-1 text-[14px]">{went ? 'You confirmed you went.' : 'Did you make it? Let the organizer know. Only they see it.'}</p>
      <Button size="sm" variant={went ? 'secondary' : 'primary'} loading={busy} onClick={toggle} aria-pressed={went}>
        {went ? 'Undo' : 'I went'}
      </Button>
    </Card>
  );
}

/** Who's going and waiting, co-organizers and confirmations: for the organizers only. */
export function OrganizerPanel({ activity: a }: { activity: ActivityView }) {
  const manage = a.isOrganizer || a.isCohost;
  const q = useQuery({ queryKey: ['roster', a.id], queryFn: ({ signal }) => get<Roster>(`/activities/${a.id}/roster`, signal), enabled: manage });
  const qc = useQueryClient();
  const toast = useToast();
  if (!manage) return null;
  const setCohost = async (p: RosterPerson, on: boolean) => {
    try {
      if (on) await put(`/activities/${a.id}/cohosts/${p.id}`);
      else await del(`/activities/${a.id}/cohosts/${p.id}`);
      toast(on ? `${p.displayName} can now help organize` : `${p.displayName} is no longer a co-organizer`);
      void qc.invalidateQueries({ queryKey: ['roster', a.id] });
      void qc.invalidateQueries({ queryKey: ['participants', a.id] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update', 'error');
    }
  };
  const started = Date.parse(a.startsAt) <= Date.now();
  return (
    <Card className="mt-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-extrabold">Organizer tools</h2>
        <ButtonLink to={`/create?type=activity&from=${a.id}`} size="sm" variant="secondary" icon={<Copy className="size-4" />}>
          Duplicate
        </ButtonLink>
      </div>
      <p className="mt-1 text-[13px] text-muted">
        Only organizers see this. Co-organizers can edit details and post announcements; only you can cancel{a.isCohost ? ' (the organizer)' : ''}.
      </p>
      {q.isLoading ? (
        <Skeleton className="mt-3 h-24 w-full" />
      ) : q.isError ? (
        <p className="mt-3 text-[14px] text-danger">Couldn’t load who’s going.</p>
      ) : (
        <>
          <h3 className="mt-4 text-[14px] font-bold">
            Going · {q.data!.going.length} of {q.data!.capacity}
            {started && <span className="font-normal text-muted"> · {q.data!.attendedCount} confirmed they went</span>}
          </h3>
          <ul className="mt-2 divide-y divide-line">
            {q.data!.going.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2">
                <Avatar user={p} size={32} />
                <Link to={`/u/${p.username}`} className="min-w-0 flex-1 truncate text-[14px] font-semibold hover:underline">
                  {p.displayName}
                  {p.role !== 'participant' && <span className="ml-1 font-normal text-brand">· {p.role === 'organizer' ? 'host' : 'co-organizer'}</span>}
                </Link>
                {p.attended && <UserCheck className="size-4 text-brand" aria-label="Confirmed they went" />}
                {a.isOrganizer && p.role === 'participant' && a.status === 'scheduled' && (
                  <Button size="sm" variant="ghost" onClick={() => void setCohost(p, true)} icon={<UserPlus className="size-4" />}>
                    Co-organizer
                  </Button>
                )}
                {a.isOrganizer && p.role === 'cohost' && (
                  <Button size="sm" variant="ghost" onClick={() => void setCohost(p, false)} icon={<UserMinus className="size-4" />}>
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {q.data!.waitlist.length > 0 && (
            <>
              <h3 className="mt-4 text-[14px] font-bold">Waitlist · first in line gets the next spot</h3>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-[14px]">
                {q.data!.waitlist.map((w) => (
                  <li key={w.id}>{w.displayName}</li>
                ))}
              </ol>
            </>
          )}
        </>
      )}
    </Card>
  );
}
