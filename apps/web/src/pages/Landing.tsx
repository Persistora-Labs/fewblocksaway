import { BETA_LAUNCH_AREAS, PLACES, TRIANGLE_NEXT_AREAS } from '@fewblocksaway/shared';
import { ArrowRight, Ban, CalendarDays, Camera, Download, EyeOff, Lock, MapPin, Radar, Smartphone, UsersRound } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { BetaJoin } from '../components/BetaJoin';
import { Logo } from '../ui/Logo';
import { Card } from '../ui/primitives';

const placeName = (id: string) => PLACES.find((p) => p.id === id)?.name ?? id;
const TITLE = 'FewBlocksAway: find your people nearby';

const NAV = [
  { href: '#ideas', label: 'What you can do' },
  { href: '#privacy', label: 'Privacy' },
  { href: '#where', label: 'Where we’re open' },
  { href: '#faq', label: 'Questions' },
];

function JoinLink({ className, children = 'Join the local beta' }: { className?: string; children?: ReactNode }) {
  return (
    <a href="#join" className={className ?? 'inline-flex h-12 items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-semibold text-on-brand shadow-sm transition hover:bg-brand-strong'}>
      {children}
      <ArrowRight className="size-4" aria-hidden />
    </a>
  );
}

function SectionTitle({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <div className="max-w-2xl">
      <p className="text-[13px] font-bold uppercase tracking-[0.14em] text-brand">{eyebrow}</p>
      <h2 id={id} className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
        {title}
      </h2>
      {children && <div className="mt-3 text-[17px] text-muted">{children}</div>}
    </div>
  );
}

// ---- Illustrative use cases -----------------------------------------------------------------

interface Example {
  feature: string;
  icon: typeof CalendarDays;
  kicker: string;
  title: string;
  meta: string[];
  badge: string;
  explain: string;
}

/** Made-up examples of what the app supports today. They are labeled as such on the page. */
const EXAMPLES: Example[] = [
  {
    feature: 'Activities',
    icon: CalendarDays,
    kicker: 'Sports · Saturday 9:00 AM',
    title: 'Doubles badminton, need one more player',
    meta: ['A Morrisville rec center', 'Within 3 mi'],
    badge: '1 spot left',
    explain: 'Post a game or event with a spot limit. People join with a tap and talk details in the thread.',
  },
  {
    feature: 'Activities',
    icon: CalendarDays,
    kicker: 'Outdoors · Sunday morning',
    title: 'Greenway walk, then coffee',
    meta: ['A Cary greenway trailhead', 'Within 5 mi'],
    badge: 'All paces',
    explain: 'Organize a weekend meetup in a couple of minutes and share one link in your group chat.',
  },
  {
    feature: 'Circles',
    icon: UsersRound,
    kicker: 'Private circle · approval needed',
    title: 'Morrisville parents’ coffee mornings',
    meta: ['Members only', 'Your rules'],
    badge: 'Private',
    explain: 'Start a public or private group for your street, hobby or community, with your own rules and moderators.',
  },
  {
    feature: 'People nearby',
    icon: Radar,
    kicker: 'Opt-in on both sides',
    title: 'Neighbors who also play cricket',
    meta: ['Shared interests', 'Within 5 mi'],
    badge: 'Mutual opt-in',
    explain: 'New in town? If you both turn it on, find people within 25 miles who share your interests.',
  },
];

function ExampleCard({ e }: { e: Example }) {
  return (
    <li className="flex flex-col gap-3">
      <Card className="relative overflow-hidden p-4">
        <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-lagoon-400 to-lagoon-600" />
        <div className="flex items-start justify-between gap-3 pl-2">
          <div>
            <p className="text-[12px] font-bold uppercase tracking-wide text-subtle">{e.kicker}</p>
            <p className="mt-1 text-[16px] font-bold leading-snug">{e.title}</p>
          </div>
          <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-1 text-[12px] font-bold text-marigold-700 dark:text-marigold-300">{e.badge}</span>
        </div>
        <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 pl-2 text-[13px] text-muted">
          {e.meta.map((m) => (
            <span key={m} className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" aria-hidden />
              {m}
            </span>
          ))}
        </p>
      </Card>
      <p className="px-1 text-[14px] text-muted">
        <strong className="inline-flex items-center gap-1 text-fg">
          <e.icon className="size-4 text-brand" aria-hidden />
          {e.feature}:
        </strong>{' '}
        {e.explain}
      </p>
    </li>
  );
}

// ---- Privacy --------------------------------------------------------------------------------

/** A small map grid: the exact spot stays on the phone; only the shaded cell is shared. */
function CellDiagram() {
  const cols = 6;
  const rows = 4;
  return (
    <figure className="rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
      {/* Cells drawn at their real proportions in the Triangle: about 1 km wide by 0.6 km tall. */}
      <svg viewBox="0 0 360 160" className="h-auto w-full" aria-hidden>
        {Array.from({ length: rows }).map((_, r) =>
          Array.from({ length: cols }).map((__, c) => (
            <rect key={`${r}-${c}`} x={c * 60 + 1} y={r * 40 + 1} width="58" height="38" rx="5" className={r === 1 && c === 2 ? 'fill-lagoon-400/40 stroke-lagoon-300' : 'fill-white/[0.03] stroke-white/15'} strokeWidth="1.5" />
          )),
        )}
        <circle cx="143" cy="63" r="12" className="fill-none stroke-marigold-400" strokeWidth="2" strokeDasharray="4 4" />
        <circle cx="143" cy="63" r="4.5" className="fill-marigold-400" />
      </svg>
      <figcaption className="mt-4 grid gap-2 text-[14px] text-lagoon-100">
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-3 rounded-full bg-marigold-400" /> Your exact spot: stays on your phone
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-3 rounded-sm bg-lagoon-400/60 ring-1 ring-lagoon-300" /> All FewBlocksAway receives: which cell you’re in, about 1 × 0.6 km
        </span>
      </figcaption>
    </figure>
  );
}

const PRIVACY: Array<{ icon: typeof Lock; title: string; body: string }> = [
  {
    icon: Lock,
    title: 'Your exact location never leaves your phone',
    body: 'When you share your location, your phone rounds it to a grid cell before anything is sent. Around the Triangle a cell is about 1 km wide and 0.6 km tall (⅝ × ⅜ mile). Exact coordinates are never sent or stored. You can also just pick your town.',
  },
  {
    icon: EyeOff,
    title: 'Others see a range, not a distance',
    body: 'Distances show as ranges like “Within 3 mi”. Posts, circles and activities with an approximate place never read closer than “Within 5 mi”.',
  },
  {
    icon: Radar,
    title: 'People nearby is off until you turn it on',
    body: 'You only see people who turned it on too, and only they can see you. It uses an even rougher area, about 4 × 5 km (2½ × 3 mi). Others always read as at least “Within 5 mi”, and it never reaches past 25 miles.',
  },
  {
    icon: Ban,
    title: 'Blocking works both ways',
    body: 'Once either of you blocks the other, you stop seeing each other’s profiles, posts and activities.',
  },
  {
    icon: Camera,
    title: 'Photos lose their hidden location data',
    body: 'Photos are re-encoded on your phone, and the server strips metadata again, including GPS tags.',
  },
  {
    icon: Download,
    title: 'Your data, your call',
    body: 'Export your data or delete your account at any time from Settings.',
  },
];

// ---- FAQ ------------------------------------------------------------------------------------

const FAQ: Array<{ q: string; a: ReactNode }> = [
  {
    q: 'Why is it invite-only?',
    a: 'We’re starting small in Morrisville and Cary so that the first people who join find real activity close by, and so we can fix problems quickly. We open more spots as local groups join.',
  },
  {
    q: 'Who can join?',
    a: 'Adults 18 and older. The beta is focused on Morrisville and Cary. If you live elsewhere in the Triangle, join the waitlist and choose your area; that tells us where to open next.',
  },
  {
    q: 'What do you do with my email?',
    a: 'We use it to send your invite and occasional beta updates, and nothing else. We don’t sell it or share it. Every email lets you leave the list, and waitlist requests are deleted automatically after a year.',
  },
  {
    q: 'Is there an app to download?',
    a: 'No download needed. FewBlocksAway runs in your phone’s browser, and you can add it to your home screen so it opens like an app.',
  },
  {
    q: 'Does it cost anything?',
    a: 'No. FewBlocksAway is free to join and use.',
  },
];

export default function Landing() {
  useEffect(() => {
    document.title = TITLE;
  }, []);

  return (
    <div className="min-h-dvh bg-bg">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-fg focus:px-4 focus:py-2 focus:font-semibold focus:text-bg">
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b border-line/60 bg-bg/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-5">
          <Link to="/" aria-label="FewBlocksAway home" className="shrink-0 rounded-xl">
            <Logo />
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1 whitespace-nowrap">
            <ul className="hidden items-center gap-1 md:flex">
              {NAV.map((n) => (
                <li key={n.href}>
                  <a href={n.href} className="rounded-full px-3 py-2 text-[14px] font-semibold text-muted hover:bg-sunken hover:text-fg">
                    {n.label}
                  </a>
                </li>
              ))}
            </ul>
            <Link to="/?signin=1" className="rounded-full px-2.5 py-2 text-[14px] font-semibold text-muted hover:bg-sunken hover:text-fg sm:px-3">
              Sign in
            </Link>
            <a href="#join" className="ml-1 rounded-full bg-fg px-4 py-2 text-[14px] font-semibold text-bg hover:opacity-90">
              <span className="sm:hidden">Join beta</span>
              <span className="hidden sm:inline">Join the beta</span>
            </a>
          </nav>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="outline-none">
        {/* Hero + call to action */}
        <section aria-labelledby="hero-title" className="relative overflow-hidden">
          <div aria-hidden className="pointer-events-none absolute -right-40 -top-40 size-[34rem] rounded-full bg-lagoon-200/40 blur-3xl dark:bg-lagoon-800/30" />
          <div aria-hidden className="pointer-events-none absolute -left-32 top-64 size-72 rounded-full bg-marigold-300/30 blur-3xl dark:bg-marigold-700/20" />
          <div className="relative mx-auto grid max-w-6xl gap-10 px-5 pb-16 pt-10 lg:grid-cols-[1.15fr_0.85fr] lg:items-start lg:pt-20">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1.5 text-[13px] font-bold text-brand-strong dark:text-lagoon-300">
                <MapPin className="size-4" aria-hidden /> Invite-only beta · Morrisville &amp; Cary, NC
              </p>
              <h1 id="hero-title" className="mt-5 text-[44px] font-black leading-[1.02] tracking-tight sm:text-[64px]">
                Find your people{' '}
                <span className="relative whitespace-nowrap text-brand">
                  nearby.
                  <svg aria-hidden viewBox="0 0 200 12" preserveAspectRatio="none" className="absolute -bottom-1 left-0 h-3 w-full text-accent">
                    <path d="M2 9 C 50 2, 150 2, 198 8" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
                  </svg>
                </span>
              </h1>
              <p className="mt-6 max-w-xl text-lg text-muted sm:text-xl">
                FewBlocksAway is a local, privacy-first way to meet people near you for the things you already love doing, from a Saturday badminton game to a weekend walk, without sharing your exact location.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <JoinLink />
                <a href="#privacy" className="inline-flex h-12 items-center rounded-full px-5 text-[15px] font-semibold text-fg ring-1 ring-line hover:bg-sunken">
                  How we protect your location
                </a>
              </div>
              <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-[14px] font-semibold text-muted">
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="size-1.5 rounded-full bg-brand" /> Free
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="size-1.5 rounded-full bg-brand" /> Adults 18+
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="size-1.5 rounded-full bg-brand" /> Works in your phone’s browser
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="size-1.5 rounded-full bg-brand" /> 2-minute setup
                </li>
              </ul>
            </div>

            <Card id="join" tabIndex={-1} aria-labelledby="join-title" className="scroll-mt-24 p-6 outline-none sm:p-8">
              <BetaJoin />
            </Card>
          </div>
        </section>

        {/* What you can do (illustrative) */}
        <section id="ideas" aria-labelledby="ideas-title" className="scroll-mt-20 border-t border-line bg-surface/60">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <SectionTitle id="ideas-title" eyebrow="What you can do" title="Real plans with people who live close by">
              Everything here works in the app today.
            </SectionTitle>
            <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-dashed border-line px-3 py-1 text-[13px] font-semibold text-subtle">
              Illustrative examples, not real posts, people or events
            </p>
            <ul className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {EXAMPLES.map((e) => (
                <ExampleCard key={e.title} e={e} />
              ))}
            </ul>
          </div>
        </section>

        {/* How it works */}
        <section aria-labelledby="how-title" className="border-t border-line">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <SectionTitle id="how-title" eyebrow="How it works" title="From invite to first game in minutes" />
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {[
                { t: 'Get an invite', b: 'Use the link from your group’s organizer, or join the waitlist and we’ll email you when there’s a spot.' },
                { t: 'Set up in about two minutes', b: 'A name, a few interests and your general area. We ask your birth date only to confirm you’re 18+, and we don’t store it.' },
                { t: 'Join or host', b: 'Join an activity, start a circle, or post a plan. Share its link with your existing group chat to bring friends along.' },
              ].map((s, i) => (
                <li key={s.t} className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
                  <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-fg text-[15px] font-black text-bg">
                    {i + 1}
                  </span>
                  <h3 className="mt-4 text-[17px] font-bold">{s.t}</h3>
                  <p className="mt-1.5 text-[15px] text-muted">{s.b}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Privacy in plain language */}
        <section id="privacy" aria-labelledby="privacy-title" className="scroll-mt-20 bg-lagoon-900 text-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <p className="text-[13px] font-bold uppercase tracking-[0.14em] text-marigold-300">Location privacy</p>
              <h2 id="privacy-title" className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
                Local, without being tracked
              </h2>
              <p className="mt-3 text-[17px] text-lagoon-100">This is how the app behaves today, in plain language.</p>
              <div className="mt-8">
                <CellDiagram />
              </div>
            </div>
            <ul className="grid gap-5 sm:grid-cols-2">
              {PRIVACY.map((p) => (
                <li key={p.title} className="rounded-3xl bg-white/[0.06] p-5 ring-1 ring-white/10">
                  <p.icon className="size-6 text-marigold-300" aria-hidden />
                  <h3 className="mt-3 text-[16px] font-bold">{p.title}</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-lagoon-100">{p.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Launch area and availability */}
        <section id="where" aria-labelledby="where-title" className="scroll-mt-20 border-b border-line">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <SectionTitle id="where-title" eyebrow="Where we’re open" title="Starting in Morrisville and Cary">
              We open one community at a time so there’s always something happening near you.
            </SectionTitle>
            <div className="mt-8 grid gap-4 lg:grid-cols-3">
              <Card className="p-6">
                <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-[12px] font-bold text-brand-strong dark:text-lagoon-300">
                  <span aria-hidden className="size-1.5 rounded-full bg-brand" /> Beta: invite-only
                </p>
                <h3 className="mt-3 text-xl font-extrabold">{BETA_LAUNCH_AREAS.map(placeName).join(' and ')}, NC</h3>
                <p className="mt-1.5 text-[15px] text-muted">See what members have posted so far. These pages show only real activity, so they may be quiet at first.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {BETA_LAUNCH_AREAS.map((id) => (
                    <Link key={id} to={`/city/${id}`} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-4 py-2 text-[14px] font-semibold hover:border-brand hover:text-brand">
                      {placeName(id)} <ArrowRight className="size-3.5" aria-hidden />
                    </Link>
                  ))}
                </div>
              </Card>
              <Card className="p-6">
                <p className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-2.5 py-1 text-[12px] font-bold text-muted">Next, as local activity grows</p>
                <h3 className="mt-3 text-xl font-extrabold">The rest of the Research Triangle</h3>
                <p className="mt-1.5 text-[15px] text-muted">{TRIANGLE_NEXT_AREAS.map(placeName).join(', ')}.</p>
                <p className="mt-3 text-[14px] text-subtle">Join the waitlist and pick your area; it helps decide where we open next.</p>
              </Card>
              <Card className="p-6">
                <p className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-2.5 py-1 text-[12px] font-bold text-muted">
                  <Smartphone className="size-3.5" aria-hidden /> Availability
                </p>
                <h3 className="mt-3 text-xl font-extrabold">On any phone or computer</h3>
                <p className="mt-1.5 text-[15px] text-muted">FewBlocksAway is a web app: open it in your browser and add it to your home screen. No app store, no download. Free for adults 18+.</p>
              </Card>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 lg:grid-cols-[0.8fr_1.2fr]">
            <SectionTitle id="faq-title" eyebrow="Questions" title="Good to know" />
            <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-surface">
              {FAQ.map((f) => (
                <details key={f.q} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg text-[16px] font-bold">
                    {f.q}
                    <span aria-hidden className="text-xl text-subtle transition group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="mt-2 text-[15px] text-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="final-title" className="px-5 pb-16">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 rounded-[2rem] bg-fg px-6 py-10 text-bg sm:flex-row sm:items-center sm:px-10">
            <div>
              <h2 id="final-title" className="text-2xl font-black tracking-tight sm:text-3xl">
                Your people are closer than you think.
              </h2>
              <p className="mt-1 opacity-75">Join the beta in Morrisville and Cary.</p>
            </div>
            <JoinLink className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-accent px-6 text-[15px] font-bold text-ink-900 hover:brightness-105" />
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-[13px] text-subtle">
          <span>© {new Date().getFullYear()} Persistora Labs · FewBlocksAway</span>
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-4">
              <li>
                <Link to="/guidelines" className="hover:text-fg">
                  Community guidelines
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="hover:text-fg">
                  Privacy
                </Link>
              </li>
              <li>
                <Link to="/terms" className="hover:text-fg">
                  Terms
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}
