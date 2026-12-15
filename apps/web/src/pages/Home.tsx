import { ACTIVITY_TEMPLATES, type ActivityView, type CircleView, type Page as PageOf, interestById } from '@fewblocksaway/shared';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, CalendarPlus, ChevronRight, MapPin, PenSquare, Sparkles, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { ActivityCard, ActivityCardSkeleton } from '../components/ActivityCard';
import { CircleCard, CircleCardSkeleton } from '../components/Circles';
import { PostFeed, RadiusPicker, type Radius } from '../components/Feed';
import { LocationSheet } from '../components/LocationSheet';
import { Page } from '../layout/AppShell';
import { get, qs } from '../lib/api';
import { type FeedTab, emptyFeed, radiusLabel } from '../lib/feedScope';
import { greeting, whenLabel } from '../lib/format';
import { useLocalState } from '../lib/hooks';
import { browserTimeZone } from '../lib/i18n';
import { useSession } from '../lib/session';
import { Button, ButtonLink, Card, EmptyState, ErrorState, Segmented, SectionHeader } from '../ui/primitives';

function radiusParams(radius: Radius, unit: 'mi' | 'km') {
  return radius === 'global' ? { radius: 'global' } : { radius, unit };
}

/** Matches the member's interests first, then everything else; each group soonest first. */
export function interestsFirst(items: ActivityView[], interests: string[]): ActivityView[] {
  const mine = new Set(interests);
  const matches = (a: ActivityView) => a.interests.some((i) => mine.has(i));
  return [...items.filter(matches), ...items.filter((a) => !matches(a))];
}

/** The next few things the member is going to: the reason to open the app on the day. */
function YourPlans() {
  const q = useQuery({
    queryKey: ['my-activities', 'upcoming'],
    queryFn: ({ signal }) => get<{ items: ActivityView[] }>('/me/activities?when=upcoming', signal),
  });
  const soon = (q.data?.items ?? []).filter((a) => a.status === 'scheduled' && Date.parse(a.startsAt) - Date.now() < 7 * 86400_000).slice(0, 3);
  if (soon.length === 0) return null;
  return (
    <section className="mb-8" aria-label="Your plans">
      <SectionHeader title="Your plans" subtitle="Coming up in the next 7 days" action={<Link to="/me" className="text-[13px] font-semibold text-brand hover:underline">All</Link>} />
      <ul className="space-y-2">
        {soon.map((a) => (
          <li key={a.id}>
            <Link to={`/a/${a.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 hover:border-brand">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand" aria-hidden>
                <CalendarCheck className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{a.title}</span>
                <span className="block truncate text-[13px] text-muted">
                  {whenLabel(a.startsAt)} · {a.venueName}
                </span>
              </span>
              <span className="shrink-0 rounded-full bg-sunken px-2.5 py-1 text-[12px] font-semibold text-muted">{a.isOrganizer ? 'Hosting' : 'Going'}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function HostSuggestions({ interests }: { interests: string[] }) {
  const mine = ACTIVITY_TEMPLATES.filter((t) => interests.includes(t.interest));
  const picks = [...mine, ...ACTIVITY_TEMPLATES.filter((t) => !mine.includes(t))].slice(0, 4);
  return (
    <div className="flex flex-wrap gap-1.5 pt-3">
      {picks.map((t) => (
        <Link key={t.interest} to={`/create?type=activity&template=${t.interest}`} className="rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-semibold hover:border-brand hover:text-brand">
          <span aria-hidden>{interestById.get(t.interest)?.emoji}</span> {t.title}
        </Link>
      ))}
    </div>
  );
}

function NearbyActivities({ radius, unit, interests }: { radius: Radius; unit: 'mi' | 'km'; interests: string[] }) {
  const q = useQuery({
    queryKey: ['activities', 'nearby', radius, unit, 'rail'],
    queryFn: ({ signal }) => get<PageOf<ActivityView>>(`/activities/nearby${qs({ ...radiusParams(radius, unit), limit: 12 })}`, signal),
  });
  if (q.isLoading)
    return (
      <div className="scrollbar-none -mx-3 flex gap-3 overflow-x-auto px-3 pb-2 sm:-mx-5 sm:px-5">
        <ActivityCardSkeleton compact />
        <ActivityCardSkeleton compact />
        <ActivityCardSkeleton compact />
      </div>
    );
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const items = interestsFirst(q.data?.items ?? [], interests);
  if (items.length === 0)
    return (
      <Card className="p-5">
        <div className="flex items-center gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-2xl" aria-hidden>
            🗓️
          </span>
          <div className="flex-1">
            <p className="font-bold">{radius === 'global' ? 'Nothing scheduled yet' : 'Nothing scheduled nearby yet'}</p>
            <p className="text-[14px] text-muted">New neighborhoods start with one person going first. Pick one and it’s ready in about a minute:</p>
          </div>
        </div>
        <HostSuggestions interests={interests} />
      </Card>
    );
  return (
    <div className="scrollbar-none -mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-2 sm:-mx-5 sm:px-5" role="list" aria-label={radius === 'global' ? 'Upcoming activities' : 'Activities near you'}>
      {items.map((a) => (
        <div role="listitem" key={a.id} className="flex">
          <ActivityCard activity={a} compact />
        </div>
      ))}
      <Link to="/explore" className="flex w-40 shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-dashed border-line text-[14px] font-semibold text-muted hover:border-brand hover:text-brand">
        <ChevronRight className="size-6" aria-hidden /> See all
      </Link>
    </div>
  );
}

type DiscoverActivity = ActivityView & { reasons?: string[] };
type DiscoverHome = {
  timeZone: string;
  empty: boolean;
  sections: Array<{ id: string; title: string; subtitle: string; items: DiscoverActivity[] }>;
  circles: CircleView[];
};

/** Why a card was recommended: the ranking is plain rules (api domain/recommend.ts), shown as-is. */
function Reasons({ reasons }: { reasons: string[] }) {
  return (
    <ul className="mt-1.5 space-y-0.5 px-1 text-[12px] text-muted" aria-label="Why you’re seeing this">
      {reasons.slice(0, 2).map((r) => (
        <li key={r} className="truncate">
          <Sparkles className="mr-1 inline size-3 text-brand" aria-hidden />
          {r}
        </li>
      ))}
    </ul>
  );
}

/**
 * Today, this weekend, recommended (with reasons), new and popular: one request, sections
 * already ranked and de-duplicated by the server. Sections with nothing in them are omitted.
 */
function DiscoverySections({ radius, unit }: { radius: Radius; unit: 'mi' | 'km' }) {
  const tz = browserTimeZone();
  const q = useQuery({
    queryKey: ['discover', 'home', radius, unit, tz],
    queryFn: ({ signal }) => get<DiscoverHome>(`/discover/home${qs({ ...radiusParams(radius, unit), tz })}`, signal),
    // The costliest read on Home (~100 read units); sections change slowly, so reuse for 5 minutes.
    staleTime: 5 * 60_000,
  });
  if (q.isLoading)
    return (
      <div className="mb-8 space-y-3" aria-busy="true">
        <div className="h-5 w-40 animate-pulse rounded bg-sunken" />
        <div className="scrollbar-none -mx-3 flex gap-3 overflow-x-auto px-3 pb-2 sm:-mx-5 sm:px-5">
          <ActivityCardSkeleton compact />
          <ActivityCardSkeleton compact />
        </div>
      </div>
    );
  // The nearby rail above already explains an empty or failed area; don't repeat it here.
  if (q.isError || !q.data || q.data.empty) return null;
  return (
    <>
      {q.data.sections.map((s) => (
        <section key={s.id} className="mb-8" aria-labelledby={`discover-${s.id}`}>
          <div id={`discover-${s.id}`}>
            <SectionHeader title={s.title} subtitle={s.subtitle} />
          </div>
          <div className="scrollbar-none -mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-2 sm:-mx-5 sm:px-5" role="list">
            {s.items.map((a) => (
              <div role="listitem" key={a.id} className="flex flex-col">
                <ActivityCard activity={a} compact />
                {a.reasons && a.reasons.length > 0 && <Reasons reasons={a.reasons} />}
              </div>
            ))}
          </div>
        </section>
      ))}
      {q.data.circles.length > 0 && (
        <section className="mb-8" aria-label="Your circles">
          <SectionHeader title="Your circles" subtitle="Communities you belong to" action={<Link to="/circles" className="text-[13px] font-semibold text-brand hover:underline">All</Link>} />
          <div className="grid gap-3 sm:grid-cols-2">
            {q.data.circles.map((c) => (
              <CircleCard key={c.id} circle={c} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function CirclesAside({ unit }: { unit: 'mi' | 'km' }) {
  const q = useQuery({
    queryKey: ['circles', 'nearby', 'aside', unit],
    queryFn: ({ signal }) => get<PageOf<CircleView>>(`/circles/nearby${qs({ radius: unit === 'mi' ? 25 : 40, unit, limit: 4 })}`, signal),
  });
  return (
    <div className="space-y-6">
      <Card className="p-5">
        <h2 className="font-extrabold">Start something</h2>
        <p className="mt-1 text-[14px] text-muted">The best communities start with one invite.</p>
        <div className="mt-4 grid gap-2">
          <ButtonLink to="/create?type=activity" block variant="accent" icon={<CalendarPlus className="size-4" />}>
            Host an activity
          </ButtonLink>
          <ButtonLink to="/create?type=circle" block variant="secondary" icon={<UsersRound className="size-4" />}>
            Start a circle
          </ButtonLink>
        </div>
      </Card>
      <section>
        <SectionHeader title="Circles near you" action={<Link to="/circles" className="text-[13px] font-semibold text-brand hover:underline">See all</Link>} />
        <div className="space-y-3">
          {q.isLoading ? (
            <CircleCardSkeleton />
          ) : (q.data?.items.length ?? 0) === 0 ? (
            <p className="px-1 text-[14px] text-muted">No circles nearby yet.</p>
          ) : (
            q.data!.items.map((c) => <CircleCard key={c.id} circle={c} />)
          )}
        </div>
      </section>
      <p className="px-1 text-[12px] text-subtle">
        <Link to="/guidelines" className="hover:underline">Guidelines</Link> · <Link to="/privacy" className="hover:underline">Privacy</Link> ·{' '}
        <Link to="/terms" className="hover:underline">Terms</Link>
      </p>
    </div>
  );
}

export default function Home() {
  const { me } = useSession();
  const unit = me?.settings.distanceUnit ?? 'mi';
  const [radius, setRadius] = useLocalState<Radius>('nc.radius', unit === 'mi' ? 10 : 15);
  const [tab, setTab] = useLocalState<FeedTab>('nc.feedTab', 'nearby');
  const [locOpen, setLocOpen] = useState(false);
  if (!me) return null;
  const firstName = me.displayName.split(' ')[0];
  const needsArea = !me.hasLocation && radius !== 'global';
  const feedParams =
    tab === 'nearby' ? radiusParams(radius, unit) : tab === 'trending' ? (me.hasLocation ? radiusParams(radius, unit) : { radius: 'global' }) : {};
  // Only offers a distance change on tabs the distance actually filters (lib/feedScope.ts).
  const empty = emptyFeed(tab, radius, unit, me.hasLocation);
  const widen = empty.widen;

  return (
    <Page aside={<CirclesAside unit={unit} />}>
      <header className="mb-5 px-1">
        <p className="text-[14px] font-semibold text-muted">{greeting()},</p>
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight">{firstName} 👋</h1>
        <button type="button" onClick={() => setLocOpen(true)} className="mt-1 inline-flex items-center gap-1 text-[14px] font-semibold text-brand hover:underline">
          <MapPin className="size-4" aria-hidden /> {me.areaLabel ?? 'Set your area'}
        </button>
      </header>

      <YourPlans />

      <div className="mb-5">
        <RadiusPicker value={radius} onChange={setRadius} unit={unit} />
      </div>

      {needsArea ? (
        <Card className="mb-6">
          <EmptyState
            icon={<MapPin className="size-7" />}
            title="Set your area to see what’s nearby"
            body="Pick a city or use an approximate location. Your exact position never leaves your device."
            action={<Button onClick={() => setLocOpen(true)}>Set my area</Button>}
          />
        </Card>
      ) : (
        <section className="mb-8">
          <SectionHeader title={radius === 'global' ? 'Happening anywhere' : 'Happening near you'} subtitle="Your interests first, then everything else coming up" />
          <NearbyActivities radius={radius} unit={unit} interests={me.interests} />
        </section>
      )}
      {!needsArea && <DiscoverySections radius={radius} unit={unit} />}

      <section aria-label="Posts">
        <div className="sticky top-14 z-20 -mx-3 mb-4 border-b border-line bg-bg/90 px-3 py-2 backdrop-blur-xl sm:-mx-5 sm:px-5 lg:top-0">
          <Segmented<FeedTab>
            label="Feed"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'nearby', label: 'Nearby' },
              { value: 'following', label: 'Following' },
              { value: 'interest', label: 'For you' },
              { value: 'trending', label: 'Trending' },
              { value: 'global', label: 'Global' },
            ]}
          />
        </div>
        <Link to="/create?type=post" className="mb-4 flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-3.5 text-muted shadow-[var(--shadow-card)] hover:border-brand">
          <PenSquare className="size-5 text-brand" aria-hidden />
          <span className="flex-1">Share something with people nearby…</span>
        </Link>
        {tab === 'nearby' && needsArea ? null : (
          <PostFeed
            queryKey={['feed', tab, feedParams]}
            path="/feed"
            params={{ type: tab, ...feedParams }}
            empty={
              <EmptyState
                icon={tab === 'following' ? '👋' : <Sparkles className="size-7" />}
                title={empty.title}
                body={empty.body}
                action={
                  empty.explore ? (
                    <ButtonLink to="/explore" variant="secondary">
                      Explore
                    </ButtonLink>
                  ) : empty.editInterests ? (
                    <ButtonLink to="/settings" variant="secondary">
                      Edit interests
                    </ButtonLink>
                  ) : widen !== undefined ? (
                    <Button variant="secondary" onClick={() => setRadius(widen)}>
                      {widen === 'global' ? 'Show any distance' : `Widen to ${radiusLabel(widen, unit)}`}
                    </Button>
                  ) : undefined
                }
              />
            }
          />
        )}
      </section>
      <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} />
    </Page>
  );
}
