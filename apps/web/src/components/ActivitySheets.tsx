import { type ActivityView, LIMITS } from '@fewblocksaway/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Copy, Mail, MessageCircle, MessageSquareText, QrCode as QrIcon, Share2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ApiError, patch } from '../lib/api';
import { shareMessage, shareTargets, withRef } from '../lib/share';
import { useSession } from '../lib/session';
import { Sheet, useToast } from '../ui/overlays';
import { QrCode } from './QrCode';
import { Button, Field, Input, TextArea } from '../ui/primitives';

const ICONS = { whatsapp: MessageCircle, sms: MessageSquareText, email: Mail } as const;

/**
 * Invite people from the apps they already plan things in. The message carries the title, the
 * time and the public meeting point; the link credits the sharer by username only.
 */
export function ShareSheet({ activity: a, open, onClose }: { activity: ActivityView; open: boolean; onClose: () => void }) {
  const { me } = useSession();
  const toast = useToast();
  const link = withRef(a.shareUrl, me?.username);
  const [showQr, setShowQr] = useState(false);
  // An absolute date: a group chat is read hours or days later, when "Tomorrow" would be wrong.
  const when = new Date(a.startsAt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const details = { title: a.title, venueName: a.venueName, when };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast('Link copied');
      onClose();
    } catch {
      toast('Could not copy. Long-press the link to copy it.', 'error');
    }
  };
  const native = async () => {
    try {
      await navigator.share({ title: a.title, text: shareMessage(details, '').trim(), url: link });
      onClose();
    } catch {
      /* dismissed */
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Invite people">
      <p className="mb-4 text-[14px] text-muted">Send this to a group chat or a friend. They can see the details before signing up.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {shareTargets(details, link).map((t) => {
          const Icon = ICONS[t.id];
          return (
            <a
              key={t.id}
              href={t.href}
              target={t.id === 'whatsapp' ? '_blank' : undefined}
              rel="noopener noreferrer"
              onClick={() => setTimeout(onClose, 300)}
              className="flex flex-col items-center gap-2 rounded-2xl border border-line p-3 text-[13px] font-semibold hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
            >
              <Icon className="size-6" aria-hidden />
              {t.label}
            </a>
          );
        })}
        <button type="button" onClick={copy} className="flex flex-col items-center gap-2 rounded-2xl border border-line p-3 text-[13px] font-semibold hover:border-brand hover:text-brand">
          <Copy className="size-6" aria-hidden />
          Copy link
        </button>
      </div>
      {typeof navigator !== 'undefined' && 'share' in navigator && (
        <Button variant="secondary" block className="mt-3" icon={<Share2 className="size-4" />} onClick={native}>
          More apps…
        </Button>
      )}
      <Button variant="ghost" block className="mt-2" icon={<QrIcon className="size-4" />} aria-expanded={showQr} onClick={() => setShowQr((v) => !v)}>
        {showQr ? 'Hide QR code' : 'Show QR code'}
      </Button>
      {showQr && (
        <div className="mt-2">
          <QrCode value={link} label={`QR code for ${a.title}`} fileName={`fewblocksaway-${a.id}`} />
        </div>
      )}
      <p className="mt-4 break-all rounded-xl bg-sunken px-3 py-2 text-[12px] text-muted">{link}</p>
    </Sheet>
  );
}

/** Organizer edits: wording, meeting point and spots. Time and area are fixed once published. */
export function EditActivitySheet({ activity: a, open, onClose }: { activity: ActivityView; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [title, setTitle] = useState(a.title);
  const [venue, setVenue] = useState(a.venueName);
  const [max, setMax] = useState(a.maxParticipants);
  const [description, setDescription] = useState(a.description);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const changes = {
      ...(title !== a.title ? { title } : {}),
      ...(venue !== a.venueName ? { venueName: venue } : {}),
      ...(max !== a.maxParticipants ? { maxParticipants: max } : {}),
      ...(description !== a.description ? { description } : {}),
    };
    if (Object.keys(changes).length === 0) return onClose();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await patch(`/activities/${a.id}`, changes);
      await qc.invalidateQueries({ queryKey: ['activity', a.id] });
      toast('Saved. Everyone going has been told.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
      if (err instanceof ApiError) setFields(err.fields ?? {});
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Edit activity">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title" error={fields.title}>
          {(p) => <Input {...p} required minLength={3} maxLength={LIMITS.titleMax} value={title} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <Field label="Meeting point" hint="A public place. Never a home address." error={fields.venueName}>
          {(p) => <Input {...p} required maxLength={120} value={venue} onChange={(e) => setVenue(e.target.value)} />}
        </Field>
        <Field label="Spots (including you)" hint={`${a.participantCount} going now. Adding spots lets people on the waitlist in.`} error={fields.maxParticipants}>
          {(p) => <Input {...p} type="number" required min={Math.max(2, a.participantCount)} max={LIMITS.participantsMax} value={max} onChange={(e) => setMax(Number(e.target.value))} />}
        </Field>
        <Field label="Details" error={fields.description}>
          {(p) => <TextArea {...p} maxLength={LIMITS.descriptionMax} value={description} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
        <p className="text-[13px] text-muted">To change the date, time or area, cancel and post a new activity, so nobody is moved without noticing.</p>
        {error && (
          <p role="alert" className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-[14px] font-medium text-danger">
            {error}
          </p>
        )}
        <Button type="submit" block loading={busy}>
          Save changes
        </Button>
      </form>
    </Sheet>
  );
}
