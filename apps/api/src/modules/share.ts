import { ACTIVITY_CATEGORIES, DEFAULT_TIME_ZONE } from '@fewblocksaway/shared';
import { Hono } from 'hono';
import type { AppEnv, Deps } from '../context';
import type { ActivityItem, CircleItem, UserItem } from '../domain/model';
import { rateLimit } from '../lib/guards';
import { clientIp } from '../http/middleware';
import { keys } from '../store/keys';

/**
 * Link previews for messaging apps (WhatsApp, iMessage, Slack...), which read Open Graph tags
 * from the HTML of a link and never run the single-page app's JavaScript.
 *
 *   /s/a/<activityId>[?ref=<username>]   an activity
 *   /s/c/<circleSlug>                     a circle
 *   /s/i/<circleInviteCode>               a circle invite
 *
 * Each returns a tiny HTML page with the tags, then sends the person on to the app page (which
 * keeps the activity through sign-in, see apps/web/src/main.tsx). Served by the API function
 * behind CloudFront's /s/* behavior, so shared links stay on the app's own domain.
 *
 * What a preview may show (docs/security/threat-model.md, "Public previews"):
 *  - only public, scheduled activities of active organizers, and only public, active circles;
 *  - title, date and time in the organizer's zone, the public area label (city level), the
 *    meeting point's name as the organizer typed it, and counts (going / spots);
 *  - never coordinates, cells, distances, attendee names, circle members, or anything about
 *    private circles and circle-only activities. Those, and anything missing or removed, get
 *    the same generic page, so a preview cannot be used to probe whether something exists.
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const REF = /^[a-z0-9._]{3,24}$/;
const ID = /^[0-9a-z]{10,40}$/;
const SLUG = /^[a-z0-9-]{3,60}$/;
const CODE = /^[a-z0-9]{8,40}$/;

interface Preview {
  title: string;
  description: string;
  /** Path inside the app to send the person to. */
  target: string;
}

const GENERIC: Omit<Preview, 'target'> = {
  title: 'You’re invited on FewBlocksAway',
  description: 'Find people and things to do a few blocks away. Sign in to see the details.',
};

function page(deps: Deps, p: Preview, ref: string | null): string {
  const base = deps.config.publicBaseUrl.replace(/\/$/, '');
  const url = new URL(p.target, `${base}/`);
  if (ref) url.searchParams.set('ref', ref);
  const href = url.toString();
  const image = `${base}/icons/og.png`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
<meta property="og:site_name" content="FewBlocksAway">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:url" content="${esc(href)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(p.title)}">
<meta name="twitter:description" content="${esc(p.description)}">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0;url=${esc(href)}">
<link rel="canonical" href="${esc(href)}">
</head>
<body>
<p><a href="${esc(href)}">Open ${esc(p.title)} on FewBlocksAway</a></p>
</body>
</html>`;
}

function when(a: ActivityItem): string {
  const tz = a.timeZone ?? DEFAULT_TIME_ZONE;
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(a.startsAt));
}

export async function activityPreview(deps: Deps, id: string): Promise<Preview> {
  const target = `/a/${id}`;
  if (!ID.test(id)) return { ...GENERIC, target: '/' };
  const a = (await deps.table.get(keys.activity(id))) as ActivityItem | undefined;
  if (!a || a.visibility !== 'public' || a.status !== 'scheduled' || a.startsAt <= deps.now().toISOString()) return { ...GENERIC, target };
  const organizer = (await deps.table.get(keys.user(a.organizerId))) as UserItem | undefined;
  if (!organizer || organizer.status !== 'active') return { ...GENERIC, target };
  const emoji = ACTIVITY_CATEGORIES.find((c) => c.id === a.category)?.emoji ?? '';
  const spots = a.maxParticipants - a.participantCount;
  const availability = spots > 0 ? `${a.participantCount} going · ${spots} spot${spots === 1 ? '' : 's'} left` : `Full · waitlist open`;
  return {
    title: `${emoji} ${a.title}`.trim(),
    description: `${when(a)} · ${a.venueName}, ${a.areaLabel.replace(/^Near /, '')} · ${availability}`,
    target,
  };
}

async function circlePreview(deps: Deps, slug: string): Promise<Preview> {
  if (!SLUG.test(slug)) return { ...GENERIC, target: '/' };
  const target = `/c/${slug}`;
  const mapping = await deps.table.get(keys.circleSlug(slug));
  const c = mapping?.circleId ? ((await deps.table.get(keys.circle(String(mapping.circleId)))) as CircleItem | undefined) : undefined;
  if (!c || c.visibility !== 'public' || c.status !== 'active') return { ...GENERIC, target };
  return {
    title: c.name,
    description: `${c.memberCount} member${c.memberCount === 1 ? '' : 's'}${c.areaLabel ? ` · ${c.areaLabel.replace(/^Near /, '')}` : ''} · ${c.description.slice(0, 140)}`,
    target,
  };
}

async function invitePreview(deps: Deps, code: string): Promise<Preview> {
  if (!CODE.test(code)) return { ...GENERIC, target: '/' };
  const target = `/join/${code}`;
  const inv = await deps.table.get(keys.circleInvite(code));
  const c = inv?.circleId ? ((await deps.table.get(keys.circle(String(inv.circleId)))) as CircleItem | undefined) : undefined;
  // Private circles are named only inside the app, after sign-in.
  if (!c || c.status !== 'active' || c.visibility !== 'public') return { title: 'You’re invited to a circle on FewBlocksAway', description: GENERIC.description, target };
  return { title: `Join ${c.name} on FewBlocksAway`, description: `${c.memberCount} member${c.memberCount === 1 ? '' : 's'} · ${c.description.slice(0, 140)}`, target };
}

function shareRoutesFor(deps: Deps, load: (param: string) => Promise<Preview>) {
  const r = new Hono<AppEnv>();
  r.get('/:param', async (c) => {
    await rateLimit(deps, 'invite', clientIp(c));
    const refRaw = c.req.query('ref');
    const ref = refRaw && REF.test(refRaw) ? refRaw : null;
    const p = await load(c.req.param('param'));
    c.header('Content-Type', 'text/html; charset=utf-8');
    c.header('Cache-Control', 'public, max-age=300');
    c.header('Content-Security-Policy', "default-src 'none'; img-src 'self'; frame-ancestors 'none'");
    return c.body(page(deps, p, ref));
  });
  return r;
}

/** Mounts /s/a, /s/c and /s/i. */
export function mountShare(app: Hono<AppEnv>, deps: Deps) {
  app.route('/s/a', shareRoutesFor(deps, (id) => activityPreview(deps, id)));
  app.route('/s/c', shareRoutesFor(deps, (slug) => circlePreview(deps, slug)));
  app.route('/s/i', shareRoutesFor(deps, (code) => invitePreview(deps, code)));
}
