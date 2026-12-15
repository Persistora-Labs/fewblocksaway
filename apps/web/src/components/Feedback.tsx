import { type FormEvent, useState } from 'react';
import { useLocation } from 'react-router';
import { post } from '../lib/api';
import { Sheet, useToast } from '../ui/overlays';
import { Button, Segmented, Switch, TextArea } from '../ui/primitives';

type Kind = 'idea' | 'problem' | 'praise';

/**
 * Beta feedback. Anonymous by default: the team sees who sent it only if the member allows a
 * reply, and the page path is the route only (no ids from the query string).
 */
export function FeedbackSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const loc = useLocation();
  const toast = useToast();
  const [kind, setKind] = useState<Kind>('idea');
  const [body, setBody] = useState('');
  const [mayContact, setMayContact] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const page = /^\/[A-Za-z0-9/_-]*$/.test(loc.pathname) ? loc.pathname.slice(0, 120) : undefined;
      await post('/feedback', { kind, body: body.trim(), mayContact, ...(page ? { page } : {}) });
      toast('Thank you! The team reads every message.');
      setBody('');
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Send feedback">
      <form onSubmit={submit} className="space-y-4">
        <Segmented<Kind>
          label="Kind of feedback"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'idea', label: '💡 Idea' },
            { value: 'problem', label: '🐞 Problem' },
            { value: 'praise', label: '💚 Praise' },
          ]}
        />
        <div>
          <label htmlFor="feedback-body" className="mb-1 block text-[14px] font-semibold">
            {kind === 'problem' ? 'What went wrong?' : kind === 'praise' ? 'What worked well?' : 'What would make FewBlocksAway better?'}
          </label>
          <TextArea id="feedback-body" rows={4} minLength={3} maxLength={1000} required value={body} onChange={(e) => setBody(e.target.value)} />
          <p className="mt-1 text-[12px] text-muted">Please don’t include anyone’s phone number, address or other private details.</p>
        </div>
        <Switch checked={mayContact} onChange={setMayContact} label="The team may reply to me in the app" description="Off: your feedback is anonymous." />
        <Button type="submit" block loading={busy} disabled={body.trim().length < 3}>
          Send
        </Button>
      </form>
    </Sheet>
  );
}
