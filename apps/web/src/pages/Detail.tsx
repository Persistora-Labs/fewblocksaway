import { ACTIVITY_CATEGORIES, type ActivityView, type PostView, type UserSummary } from '@fewblocksaway/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bookmark, BookmarkCheck, CalendarClock, CalendarPlus, Check, Flag, Hash, MapPin, MoreHorizontal, Pencil, Repeat, Share2, ShieldCheck, Users, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { repeatLabel, useJoin } from '../components/ActivityCard';
import { EditActivitySheet, ShareSheet } from '../components/ActivitySheets';
import { Announcements, AttendanceToggle, OrganizerPanel } from '../components/OrganizerPanel';
import { zoneNote } from '../lib/i18n';
import { Comments, PostFeed } from '../components/Feed';
import { PostCard, PostCardSkeleton } from '../components/PostCard';
import { ReportSheet } from '../components/ReportSheet';
import { Page } from '../layout/AppShell';
import { ApiError, del, get, post, put } from '../lib/api';
import { downloadCalendarFile } from '../lib/share';
import { useSession } from '../lib/session';
import { signInPath } from '../lib/navigation';
import { Menu, MenuItem, useToast } from '../ui/overlays';
import { Avatar, Button, ButtonLink, Card, EmptyState, ErrorState, IconButton, Skeleton, UserLink, cx } from '../ui/primitives';

function BackBar({ label }: { label: string }) {
  const nav = useNavigate();
  return (
    <div className="mb-3 flex items-center gap-1">
      <IconButton label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))}>
        <ArrowLeft className="size-5" />
      </IconButton>
      <span className="font-bold">{label}</span>
    </div>
  );
}

function NotFoundOr({ error, retry, what }: { error: unknown; retry: () => void; what: string }) {
  if (error instanceof ApiError && (error.status === 404 || error.status === 403))
    return <EmptyState icon="🔎" title={`${what} not available`} body="It may have been removed, or it’s only visible to members of a private circle." />;
  return <ErrorState error={error} retry={retry} />;
}

function fullWhen(a: ActivityView) {
  const start = new Date(a.startsAt);
  const date = start.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const t = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (!a.endsAt) return `${date} · ${t(start)}`;
  const end = new Date(a.endsAt);
  return end.toDateString() === start.toDateString() ? `${date} · ${t(start)} – ${t(end)}` : `${date} ${t(start)} – ${end.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${t(end)}`;
}

function Participants({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['participants', id], queryFn: ({ signal }) => get<{ items: Array<UserSummary & { role: string }> }>(`/activities/${id}/participants`, signal) });
  if (q.isLoading) return <Skeleton className="h-10 w-48" />;
  const items = q.data?.items ?? [];
  return (
    <ul className="flex flex-wrap gap-3">
      {items.map((u) => (
        <li key={u.id}>
          <Link to={`/u/${u.username}`} className="flex items-center gap-2 rounded-full bg-sunken py-1 pl-1 pr-3 text-[13px] font-semibold hover:bg-line">
            <Avatar user={u} size={26} />
            {u.displayName}
            {u.role === 'organizer' && <span className="text-brand">· host</span>}
            {u.role === 'cohost' && <span className="text-brand">· co-organizer</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ActivityBody({ activity: a }: { activity: ActivityView }) {
  const { me } = useSession();
  const { joined, waitlisted, count, full, busy, toggle } = useJoin(a);
  const toast = useToast();
  const qc = useQueryClient();
  const [reporting, setReporting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(a.saved);
  const cat = ACTIVITY_CATEGORIES.find((c) => c.id === a.category);
  const repeats = repeatLabel(a);
  const past = Date.parse(a.endsAt ?? a.startsAt) < Date.now();
  const open = a.status === 'scheduled' && !past;
  const cancel = async (scope: 'one' | 'series') => {
    const question =
      scope === 'series' ? 'Cancel this date and every later date in the series? Everyone going will be told.' : 'Cancel this activity? Everyone going will be told.';
    if (!confirm(question)) return;
    try {
      const r = await post<{ count: number }>(`/activities/${a.id}/cancel`, { scope });
      toast(r.count > 1 ? `${r.count} dates cancelled` : 'Activity cancelled');
      await qc.invalidateQueries({ queryKey: ['activity', a.id] });
      void qc.invalidateQueries({ queryKey: ['activities'] });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not cancel', 'error');
    }
  };
  const toggleSave = async () => {
    const next = !saved;
    setSaved(next);
    try {
      if (next) await put(`/activities/${a.id}/save`);
      else await del(`/activities/${a.id}/save`);
      toast(next ? 'Saved. Find it under Me → Saved.' : 'Removed from saved');
      void qc.invalidateQueries({ queryKey: ['saved-activities'] });
    } catch (e) {
      setSaved(!next);
      toast(e instanceof Error ? e.message : 'Could not save', 'error');
    }
  };
  return (
    <>
      <Card className="overflow-hidden">
        <div className="bg-gradient-to-br from-lagoon-500 to-lagoon-700 px-5 pb-6 pt-5 text-white">
          <p className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-wider text-white/80">
            <span aria-hidden>{cat?.emoji}</span> {cat?.label}
            {a.circle && (
              <>
                · <Link to={`/c/${a.circle.slug}`} className="normal-case tracking-normal underline">{a.circle.name}</Link>
              </>
            )}
          </p>
          <h1 className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight">{a.title}</h1>
          {a.status === 'cancelled' && (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[13px] font-bold">
              <XCircle className="size-4" /> Cancelled by the organizer
            </p>
          )}
        </div>
        <div className="space-y-4 p-5">
          <div className="flex items-start gap-3">
            <CalendarClock className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
            <div>
              <p className="font-semibold">{fullWhen(a)}</p>
              {zoneNote(a.timeZone, a.startsAt) && <p className="text-[13px] text-muted">{zoneNote(a.timeZone, a.startsAt)}</p>}
              {repeats && (
                <p className="flex items-center gap-1 text-[14px] text-muted">
                  <Repeat className="size-3.5" aria-hidden /> {repeats} · each date is joined separately
                </p>
              )}
            </div>
          </div>
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
            <div>
              <p className="font-semibold">{a.venueName}</p>
              <p className="text-[14px] text-muted">
                {a.areaLabel}
                {a.distance ? ` · ${a.distance}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Users className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
            <p>
              <strong>{count}</strong> of {a.maxParticipants} going
              {full ? ' · full' : ` · ${a.maxParticipants - count} ${a.maxParticipants - count === 1 ? 'spot' : 'spots'} left`}
              {a.waitlistCount > 0 && <span className="text-muted"> · {a.waitlistCount} on the waitlist</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {a.isOrganizer || a.isCohost ? (
              open && (
                <>
                  <Button variant="secondary" onClick={() => setEditing(true)} icon={<Pencil className="size-4" />}>
                    Edit
                  </Button>
                  {!a.isOrganizer ? null : a.series ? (
                    <Menu label="Cancel" trigger={(p) => <Button variant="secondary" icon={<XCircle className="size-4" />} {...p}>Cancel…</Button>}>
                      {(close) => (
                        <>
                          <MenuItem danger onClick={() => { close(); void cancel('one'); }}>
                            Cancel this date
                          </MenuItem>
                          <MenuItem danger onClick={() => { close(); void cancel('series'); }}>
                            Cancel this and later dates
                          </MenuItem>
                        </>
                      )}
                    </Menu>
                  ) : (
                    <Button variant="secondary" onClick={() => void cancel('one')} icon={<XCircle className="size-4" />}>
                      Cancel activity
                    </Button>
                  )}
                </>
              )
            ) : open ? (
              <Button size="lg" variant={joined || waitlisted ? 'secondary' : 'accent'} loading={busy} onClick={toggle} icon={joined || waitlisted ? <Check className="size-5" /> : undefined}>
                {joined ? 'You’re going · Leave' : waitlisted ? 'On the waitlist · Leave' : full ? 'Join the waitlist' : 'Join activity'}
              </Button>
            ) : null}
            {a.status === 'scheduled' && !past && (
              <IconButton label="Add to calendar" onClick={() => { downloadCalendarFile(a); toast('Calendar file downloaded. Open it to add the event with a reminder.'); }}>
                <CalendarPlus className="size-5" />
              </IconButton>
            )}
            {me && !a.isOrganizer && (
              <IconButton label={saved ? 'Remove from saved' : 'Save for later'} aria-pressed={saved} onClick={toggleSave}>
                {saved ? <BookmarkCheck className="size-5 text-brand" /> : <Bookmark className="size-5" />}
              </IconButton>
            )}
            <IconButton label="Invite people" onClick={() => setSharing(true)}>
              <Share2 className="size-5" />
            </IconButton>
            {me && !a.isOrganizer && (
              <Menu label="More" trigger={(p) => <IconButton label="More options" {...p}><MoreHorizontal className="size-5" /></IconButton>}>
                {(close) => (
                  <MenuItem
                    danger
                    onClick={() => {
                      close();
                      setReporting(true);
                    }}
                  >
                    <Flag className="size-4" /> Report activity
                  </MenuItem>
                )}
              </Menu>
            )}
          </div>
          {open && (joined || a.isOrganizer) && (
            <p className="text-[13px] text-muted">
              Tip: add it to your calendar for a reminder two hours before. {a.isOrganizer ? 'Invite a few people directly: activities with friends of friends fill fastest.' : ''}
            </p>
          )}
      {a.description && <p className="whitespace-pre-wrap border-t border-line pt-4 text-[15px] leading-relaxed">{a.description}</p>}
          <div className="flex items-center gap-3 border-t border-line pt-4">
            <Avatar user={a.organizer} size={40} />
            <div>
              <p className="text-[12px] text-muted">Hosted by</p>
              <UserLink user={a.organizer} className="font-bold" />
            </div>
          </div>
        </div>
      </Card>

      <div className="mt-4 flex items-start gap-3 rounded-2xl bg-sunken p-4 text-[13px] text-muted">
        <ShieldCheck className="size-5 shrink-0 text-brand" aria-hidden />
        <p>Meet in public, tell a friend where you’re going, and trust your instincts. Report anything that feels off — our team reviews every report.</p>
      </div>

      <AttendanceToggle activity={a} />
      <Announcements activity={a} />
      <OrganizerPanel activity={a} />

      {me && (joined || a.isOrganizer) && (
        <section className="mt-6">
          <h2 className="mb-3 px-1 font-extrabold">Who’s going</h2>
          <Participants id={a.id} />
        </section>
      )}

      <section className="mt-6">
        <h2 className="mb-3 px-1 font-extrabold">
          Discussion <span className="font-semibold text-subtle">{a.commentCount > 0 ? `· ${a.commentCount}` : ''}</span>
        </h2>
        {me ? <Comments kind="activities" id={a.id} open={a.status === 'scheduled'} /> : <SignInPrompt what="join the discussion" next={`/a/${a.id}`} />}
      </section>
      <ReportSheet open={reporting} onClose={() => setReporting(false)} target={{ targetType: 'activity', targetId: a.id }} />
      <ShareSheet activity={a} open={sharing} onClose={() => setSharing(false)} />
      {(a.isOrganizer || a.isCohost) && editing && <EditActivitySheet activity={a} open={editing} onClose={() => setEditing(false)} />}
    </>
  );
}

function SignInPrompt({ what, next }: { what: string; next: string }) {
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <p className="text-muted">Join FewBlocksAway to {what}.</p>
      <ButtonLink to={signInPath(next)} size="sm">
        Join free
      </ButtonLink>
    </Card>
  );
}

export function ActivityPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['activity', id], queryFn: ({ signal }) => get<{ activity: ActivityView }>(`/activities/${encodeURIComponent(id)}`, signal) });
  return (
    <Page narrow>
      <BackBar label="Activity" />
      {q.isLoading ? <Skeleton className="h-96 w-full rounded-3xl" /> : q.isError ? <NotFoundOr error={q.error} retry={() => q.refetch()} what="Activity" /> : <ActivityBody key={q.data!.activity.id + q.data!.activity.status} activity={q.data!.activity} />}
    </Page>
  );
}

export function PostPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const { me } = useSession();
  const q = useQuery({ queryKey: ['post', id], queryFn: ({ signal }) => get<{ post: PostView }>(`/posts/${encodeURIComponent(id)}`, signal) });
  return (
    <Page narrow>
      <BackBar label="Post" />
      {q.isLoading ? (
        <PostCardSkeleton />
      ) : q.isError ? (
        <NotFoundOr error={q.error} retry={() => q.refetch()} what="Post" />
      ) : (
        <>
          <PostCard post={q.data!.post} onRemoved={() => nav('/', { replace: true })} />
          <section className="mt-6">
            <h2 className="mb-3 px-1 font-extrabold">Comments</h2>
            {me ? <Comments kind="posts" id={id} /> : <SignInPrompt what="comment" next={`/p/${id}`} />}
          </section>
        </>
      )}
    </Page>
  );
}

export function TagPage() {
  const { tag = '' } = useParams();
  const t = tag.toLowerCase();
  return (
    <Page>
      <BackBar label="Hashtag" />
      <div className="mb-5 flex items-center gap-3 px-1">
        <span className={cx('flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand')}>
          <Hash className="size-6" aria-hidden />
        </span>
        <h1 className="text-2xl font-extrabold tracking-tight">#{t}</h1>
      </div>
      <PostFeed queryKey={['tag', t]} path={`/tags/${encodeURIComponent(t)}`} empty={<EmptyState icon="#" title={`No posts with #${t} yet`} body="Use it in a post to start the trend." />} />
    </Page>
  );
}
