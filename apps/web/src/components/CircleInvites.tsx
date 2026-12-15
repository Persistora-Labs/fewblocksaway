import { type CircleView } from '@fewblocksaway/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, Lock, QrCode as QrIcon, Users } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Page } from '../layout/AppShell';
import { ApiError, del, get, post } from '../lib/api';
import { shareLink } from '../lib/hooks';
import { onboardingPath, signInPath } from '../lib/navigation';
import { useSession } from '../lib/session';
import { useToast } from '../ui/overlays';
import { Button, ButtonLink, Card, EmptyState, ErrorState, IconButton, Select, Skeleton } from '../ui/primitives';
import { QrCode } from './QrCode';

type Invite = { code: string; maxUses: number; uses: number; expiresAt: string; state: 'ok' | 'expired' | 'used_up' | 'revoked' | 'not_found'; url: string };

const STATE_LABEL: Record<Invite['state'], string> = { ok: 'Active', expired: 'Expired', used_up: 'Used up', revoked: 'Turned off', not_found: 'Gone' };

/**
 * Moderators make links that let people join without waiting for approval. Each link has a use
 * limit and an expiry, and can be turned off at any time. Nobody's contacts are ever uploaded:
 * the moderator shares the link wherever they already talk to people.
 */
export function InviteLinks({ circle }: { circle: CircleView }) {
  const key = ['circle-invites', circle.id];
  const q = useQuery({ queryKey: key, queryFn: ({ signal }) => get<{ items: Invite[] }>(`/circles/${circle.id}/invites`, signal) });
  const qc = useQueryClient();
  const toast = useToast();
  const [uses, setUses] = useState('10');
  const [days, setDays] = useState('7');
  const [busy, setBusy] = useState(false);
  const [qrFor, setQrFor] = useState<string | null>(null);
  const create = async () => {
    setBusy(true);
    let invite: Invite;
    try {
      invite = (await post<{ invite: Invite }>(`/circles/${circle.id}/invites`, { maxUses: Number(uses), expiresInDays: Number(days) })).invite;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not create a link', 'error');
      return;
    } finally {
      setBusy(false);
    }
    void qc.invalidateQueries({ queryKey: key });
    await copy(invite);
  };
  const revoke = async (code: string) => {
    try {
      await del(`/circles/${circle.id}/invites/${code}`);
      toast('Link turned off');
      void qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not turn it off', 'error');
    }
  };
  const copy = async (inv: Invite) => {
    try {
      const how = await shareLink(inv.url, `Join ${circle.name} on FewBlocksAway`);
      toast(how === 'copied' ? 'Invite link copied' : 'Invite link shared');
    } catch {
      // Clipboard blocked (permissions, insecure origin): the link is listed below to copy by hand.
      toast('Link ready. Copy it from the list below.');
    }
  };
  return (
    <Card className="mb-4 p-5">
      <h2 className="flex items-center gap-2 font-extrabold">
        <Link2 className="size-5 text-brand" aria-hidden /> Invite links
      </h2>
      <p className="mt-1 text-[13px] text-muted">
        Anyone with a link joins {circle.visibility === 'private' ? 'without waiting for approval' : 'straight away'}. Share it only with people you know.
        {circle.visibility === 'private' && ' The link preview shows no name or details of this private circle.'}
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-[13px] font-semibold">
          Uses
          <Select value={uses} onChange={(e) => setUses(e.target.value)} className="mt-1 w-28">
            {['1', '5', '10', '25', '50', '100'].map((n) => (
              <option key={n} value={n}>
                {n === '1' ? '1 person' : `${n} people`}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-[13px] font-semibold">
          Expires
          <Select value={days} onChange={(e) => setDays(e.target.value)} className="mt-1 w-32">
            {[
              ['1', 'in 1 day'],
              ['7', 'in 7 days'],
              ['30', 'in 30 days'],
            ].map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </label>
        <Button onClick={create} loading={busy} size="sm">
          Create and share
        </Button>
      </div>
      {q.isLoading ? (
        <Skeleton className="mt-3 h-10 w-full" />
      ) : (q.data?.items.length ?? 0) > 0 ? (
        <ul className="mt-3 divide-y divide-line">
          {q.data!.items.map((inv) => (
            <li key={inv.code} className="flex flex-wrap items-center gap-2 py-2 text-[14px]">
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{STATE_LABEL[inv.state]}</span>
                <span className="text-muted">
                  {' '}
                  · {inv.uses} of {inv.maxUses} used · {inv.state === 'ok' ? 'expires' : 'expired'} {new Date(inv.expiresAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                </span>
              </span>
              {inv.state === 'ok' && (
                <>
                  <input
                    readOnly
                    value={inv.url}
                    aria-label="Invite link"
                    onFocus={(e) => e.currentTarget.select()}
                    className="order-last w-full rounded-lg bg-sunken px-2 py-1 font-mono text-[12px] text-muted"
                  />
                  <Button size="sm" variant="ghost" onClick={() => void copy(inv)}>
                    Share
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void revoke(inv.code)}>
                    Turn off
                  </Button>
                  <IconButton label={qrFor === inv.code ? 'Hide QR code' : 'Show QR code'} aria-expanded={qrFor === inv.code} onClick={() => setQrFor(qrFor === inv.code ? null : inv.code)}>
                    <QrIcon className="size-5" />
                  </IconButton>
                  {qrFor === inv.code && (
                    <div className="order-last w-full pt-2">
                      <QrCode value={inv.url} label={`QR code to join ${circle.name}`} fileName={`fewblocksaway-circle-invite-${inv.code.slice(0, 6)}`} />
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

type InvitePreview = {
  valid: boolean;
  reason: string | null;
  circle: { name: string; slug: string; visibility: 'public' | 'private'; memberCount: number; description: string; areaLabel: string | null } | null;
};

const INVALID: Record<string, string> = {
  expired: 'This invite link has expired.',
  used_up: 'This invite link has been used as many times as it allows.',
  revoked: 'A moderator turned this invite link off.',
};

/** /join/:code — what the link shows before joining, then one tap to join (after sign-in). */
export function JoinCirclePage() {
  const { code = '' } = useParams();
  const { signedIn, me } = useSession();
  const nav = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ['circle-invite', code], queryFn: ({ signal }) => get<InvitePreview>(`/circle-invites/${encodeURIComponent(code)}`, signal), retry: false });
  const accept = async () => {
    setBusy(true);
    try {
      const r = await post<{ slug: string }>(`/circle-invites/${encodeURIComponent(code)}/accept`);
      toast('You’re in! Welcome.');
      nav(`/c/${r.slug}`, { replace: true });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not join', 'error');
      void q.refetch();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page narrow>
      {q.isLoading ? (
        <Skeleton className="h-64 w-full rounded-3xl" />
      ) : q.isError ? (
        <ErrorState error={q.error} retry={() => q.refetch()} />
      ) : !q.data?.valid || !q.data.circle ? (
        <Card>
          <EmptyState
            icon="🔗"
            title="This link doesn’t work anymore"
            body={`${INVALID[q.data?.reason ?? ''] ?? 'The link may be mistyped, or the circle was removed.'} Ask whoever sent it for a new one.`}
            action={<ButtonLink to="/circles" variant="secondary">Find circles near you</ButtonLink>}
          />
        </Card>
      ) : (
        <Card className="p-6 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand" aria-hidden>
            {q.data.circle.visibility === 'private' ? <Lock className="size-7" /> : <Users className="size-7" />}
          </span>
          <p className="mt-4 text-[14px] font-semibold text-muted">You’re invited to join</p>
          <h1 className="mt-1 text-[26px] font-extrabold leading-tight tracking-tight">{q.data.circle.name}</h1>
          <p className="mt-1 text-[14px] text-muted">
            {q.data.circle.visibility === 'private' ? 'Private circle' : 'Public circle'} · {q.data.circle.memberCount} {q.data.circle.memberCount === 1 ? 'member' : 'members'}
            {q.data.circle.areaLabel ? ` · ${q.data.circle.areaLabel}` : ''}
          </p>
          {q.data.circle.description && <p className="mx-auto mt-3 max-w-md text-[15px]">{q.data.circle.description}</p>}
          <div className="mt-6">
            {!signedIn ? (
              <ButtonLink to={signInPath(`/join/${code}`)} size="lg">
                Join FewBlocksAway to accept
              </ButtonLink>
            ) : !me?.onboarded ? (
              <ButtonLink to={onboardingPath(`/join/${code}`)} size="lg">
                Finish setting up to accept
              </ButtonLink>
            ) : (
              <Button size="lg" loading={busy} onClick={accept}>
                Join circle
              </Button>
            )}
          </div>
          <p className="mt-4 text-[12px] text-subtle">You can leave a circle at any time. Members see your name and profile photo.</p>
        </Card>
      )}
    </Page>
  );
}
