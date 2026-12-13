import { PLACES, type InviteView, type Page, type WaitlistEntryView } from '@fewblocksaway/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { del, get, post } from '../lib/api';
import { AdminMetrics } from './AdminMetrics';
import { timeAgo } from '../lib/format';
import { useToast } from '../ui/overlays';
import { Button, Card, EmptyState, ErrorState, Field, Input, Skeleton } from '../ui/primitives';

const areaName = (id: string) => (id === 'other' ? 'Somewhere else' : (PLACES.find((p) => p.id === id)?.name ?? id));
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

const useInvites = () => useQuery({ queryKey: ['admin-invites'], queryFn: ({ signal }) => get<Page<InviteView>>('/admin/invites', signal) });

/** Shows a freshly issued invite link. Nothing is sent from here: the admin shares it personally. */
function IssuedLink({ invite }: { invite: InviteView }) {
  const toast = useToast();
  // Hide the link once it is revoked, so nobody copies a dead link from here.
  const revoked = useInvites().data?.items.some((i) => i.code === invite.code && i.status === 'revoked');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite.url);
      toast('Invite link copied');
    } catch {
      toast('Copy failed: select the link and copy it by hand', 'error');
    }
  };
  if (revoked) return null;
  return (
    <div role="status" className="mt-3 rounded-2xl bg-brand-soft p-3 text-[13px]">
      <p className="font-semibold text-brand-strong">
        Invite ready: {invite.maxUses} use{invite.maxUses === 1 ? '' : 's'}, expires {day(invite.expiresAt)}. Share it yourself; FewBlocksAway sends nothing.
      </p>
      <div className="mt-2 flex gap-2">
        <Input readOnly aria-label="Invite link" value={invite.url} onFocus={(e) => e.currentTarget.select()} className="font-mono text-[13px]" />
        <Button type="button" variant="secondary" onClick={copy} icon={<Copy className="size-4" />}>
          Copy
        </Button>
      </div>
    </div>
  );
}

function Invites() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useInvites();
  const [label, setLabel] = useState('');
  const [maxUses, setMaxUses] = useState('20');
  const [days, setDays] = useState('14');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<InviteView | null>(null);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { invite } = await post<{ invite: InviteView }>('/admin/invites', { label, maxUses: Number(maxUses), expiresInDays: Number(days) });
      setIssued(invite);
      setLabel('');
      await qc.invalidateQueries({ queryKey: ['admin-invites'] });
    } catch (err) {
      setError(err instanceof Error ? `Not created. ${err.message}` : 'Not created.');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (i: InviteView) => {
    if (!confirm(`Revoke the invite “${i.label}”? People who already joined keep their accounts.`)) return;
    try {
      await post(`/admin/invites/${i.code}/revoke`);
      toast('Invite revoked');
      await qc.invalidateQueries({ queryKey: ['admin-invites'] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not revoke', 'error');
    }
  };

  return (
    <Card className="p-5">
      <h2 className="font-extrabold">Beta invites</h2>
      <p className="mb-4 text-[13px] text-muted">Signup is invite-only while the API runs with SIGNUP_MODE=invite. One link can admit a whole group (for example, a badminton club) up to its use limit.</p>
      <form onSubmit={create} className="grid gap-3 sm:grid-cols-[1fr_110px_110px]">
        <Field label="Who it’s for">{(p) => <Input {...p} required maxLength={80} placeholder="Morrisville badminton group" value={label} onChange={(e) => setLabel(e.target.value)} />}</Field>
        <Field label="Max uses">{(p) => <Input {...p} type="number" required min={1} max={500} value={maxUses} onChange={(e) => setMaxUses(e.target.value)} />}</Field>
        <Field label="Expires (days)">{(p) => <Input {...p} type="number" required min={1} max={90} value={days} onChange={(e) => setDays(e.target.value)} />}</Field>
        <Button type="submit" loading={busy} icon={<Link2 className="size-4" />} className="sm:col-span-3">
          Create invite link
        </Button>
      </form>
      {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
      {issued && <IssuedLink invite={issued} />}

      <div className="mt-5">
        {q.isLoading ? (
          <Skeleton className="h-24 w-full rounded-2xl" />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => q.refetch()} />
        ) : !q.data?.items.length ? (
          <p className="text-[13px] text-subtle">No invites yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {q.data.items.map((i) => {
              const expired = i.expiresAt <= new Date().toISOString();
              const state = i.status === 'revoked' ? 'Revoked' : expired ? 'Expired' : i.uses >= i.maxUses ? 'Used up' : 'Active';
              return (
                <li key={i.code} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-[13px]">
                  <span className="font-semibold">{i.label}</span>
                  <span className="font-mono text-subtle">{i.code}</span>
                  <span className="text-muted">
                    {i.uses}/{i.maxUses} used · expires {day(i.expiresAt)}
                  </span>
                  <span className={state === 'Active' ? 'font-bold text-brand' : 'font-bold text-subtle'}>{state}</span>
                  {state === 'Active' && (
                    <Button size="sm" variant="ghost" className="ml-auto" onClick={() => revoke(i)}>
                      Revoke
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

function Waitlist() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['admin-waitlist'], queryFn: ({ signal }) => get<Page<WaitlistEntryView>>('/admin/waitlist', signal) });
  const [issued, setIssued] = useState<InviteView | null>(null);

  const invite = async (w: WaitlistEntryView) => {
    try {
      const res = await post<{ invite: InviteView }>(`/admin/waitlist/${w.id}/invite`);
      setIssued(res.invite);
      await qc.invalidateQueries({ queryKey: ['admin-waitlist'] });
      await qc.invalidateQueries({ queryKey: ['admin-invites'] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create the invite', 'error');
    }
  };
  const remove = async (w: WaitlistEntryView) => {
    if (!confirm(`Delete the waitlist request from ${w.email}? This cannot be undone.`)) return;
    try {
      await del(`/admin/waitlist/${w.id}`);
      toast('Request deleted');
      await qc.invalidateQueries({ queryKey: ['admin-waitlist'] });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete', 'error');
    }
  };

  return (
    <Card className="p-5">
      <h2 className="font-extrabold">Waitlist</h2>
      <p className="mb-3 text-[13px] text-muted">Oldest first. “Create invite” makes a single-use link valid for 14 days and marks the request invited; email it yourself. “New invite” replaces one that expired unused. Delete requests when someone asks to be removed.</p>
      {issued && <IssuedLink invite={issued} />}
      <div className="mt-3">
        {q.isLoading ? (
          <Skeleton className="h-24 w-full rounded-2xl" />
        ) : q.isError ? (
          <ErrorState error={q.error} retry={() => q.refetch()} />
        ) : !q.data?.items.length ? (
          <EmptyState icon="📭" title="No waitlist requests yet" />
        ) : (
          <ul className="divide-y divide-line">
            {q.data.items.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-[13px]">
                <span className="font-semibold">{w.email}</span>
                <span className="text-muted">{areaName(w.area)}</span>
                <span className="text-subtle">asked {timeAgo(w.createdAt)}</span>
                {w.invitedAt ? <span className="font-bold text-brand">Invited {day(w.invitedAt)}</span> : null}
                <span className="ml-auto flex gap-1">
                  {/* An invited row gets a new invite only once the earlier one expired or was revoked unused; the API says why otherwise. */}
                  <Button size="sm" variant={w.invitedAt ? 'ghost' : 'secondary'} aria-label={`${w.invitedAt ? 'New invite' : 'Create invite'} for ${w.email}`} onClick={() => invite(w)}>
                    {w.invitedAt ? 'New invite' : 'Create invite'}
                  </Button>
                  <Button size="sm" variant="ghost" aria-label={`Delete request from ${w.email}`} onClick={() => remove(w)}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

export function AdminBeta() {
  return (
    <div className="space-y-3">
      <AdminMetrics />
      <Invites />
      <Waitlist />
    </div>
  );
}
