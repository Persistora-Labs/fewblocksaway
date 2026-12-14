import { BETA_LAUNCH_AREAS, PLACES, TRIANGLE_NEXT_AREAS, type InviteCheck, type WaitlistArea } from '@fewblocksaway/shared';
import { CheckCircle2, KeyRound, Mail, PartyPopper, RotateCw } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { ApiError, get, post } from '../lib/api';
import { AUTH_MODE, COGNITO_PROVIDERS, setSession, signOutLocal, startCognitoSignIn } from '../lib/auth';
import { INVITE_REASONS, clearInvite, getInvite, joinWaitlist, normalizeInvite, setInvite, useInviteCheck, useSignupStatus } from '../lib/beta';
import { useSession } from '../lib/session';
import { isSignInRequest, safeNext } from '../lib/navigation';
import { Button, Field, Input, Select, Skeleton, cx } from '../ui/primitives';

const placeName = (id: string) => PLACES.find((p) => p.id === id)?.name ?? id;

/** Turns an API failure into a sentence that says plainly that nothing was saved, and why. */
function failureMessage(err: unknown, what: string): string {
  if (err instanceof ApiError) {
    if (err.status === 0) return `${what} You seem to be offline. Check your connection and try again.`;
    if (err.status === 429) return `${what} There have been too many attempts from your network. Please try again in an hour.`;
    if (err.status >= 500) return `${what} Something went wrong on our side. Please try again in a few minutes.`;
    return `${what} ${err.message}`;
  }
  return `${what} Please try again.`;
}

function Alert({ children, tone = 'danger' }: { children: ReactNode; tone?: 'danger' | 'info' }) {
  return (
    <p role={tone === 'danger' ? 'alert' : 'status'} className={cx('rounded-2xl px-3.5 py-2.5 text-[14px]', tone === 'danger' ? 'bg-danger/10 text-danger' : 'bg-brand-soft text-brand-strong')}>
      {children}
    </p>
  );
}

// ---- Sign-in (open signup, or with an invite) ------------------------------------------------

function SignIn() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));

  const devLogin = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { token } = await post<{ token: string }>('/auth/dev/login', { email });
      // This card is on `/?next=…`: the member gate takes over once the account loads and sends a
      // new account through onboarding before `next`.
      setSession({ accessToken: token, expiresAt: Date.now() + 6.5 * 24 * 3600_000 });
    } catch (err) {
      setError(failureMessage(err, 'Sign-in failed.'));
    } finally {
      setBusy(false);
    }
  };

  const cognito = async (provider?: 'Google' | 'SignInWithApple') => {
    setBusy(true);
    setError(null);
    try {
      if (next) sessionStorage.setItem('nc.next', next);
      else sessionStorage.removeItem('nc.next');
      await startCognitoSignIn(provider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in is not available right now');
      setBusy(false);
    }
  };

  if (AUTH_MODE === 'cognito') {
    return (
      <div className="space-y-3">
        {COGNITO_PROVIDERS.has('Google') && (
          <Button
            block
            size="lg"
            loading={busy}
            onClick={() => cognito('Google')}
            icon={
              <span aria-hidden className="flex size-6 items-center justify-center rounded-full bg-white text-[15px] font-black text-[#4285F4]">
                G
              </span>
            }
          >
            Continue with Google
          </Button>
        )}
        {COGNITO_PROVIDERS.has('SignInWithApple') && (
          <Button block size="lg" variant="secondary" loading={busy} onClick={() => cognito('SignInWithApple')}>
            Continue with Apple
          </Button>
        )}
        <Button block size="lg" variant={COGNITO_PROVIDERS.has('Google') ? 'secondary' : 'primary'} loading={busy} onClick={() => cognito()} icon={<Mail className="size-5" />}>
          Continue with email
        </Button>
        {error && <Alert>{error}</Alert>}
      </div>
    );
  }

  return (
    <form onSubmit={devLogin} className="space-y-3">
      <div className="rounded-2xl border border-dashed border-accent bg-accent/10 px-3.5 py-2.5 text-[13px]">
        <strong>Local development sign-in.</strong> Any email works; no message is sent. Deployed environments use Google, Apple and email via Amazon Cognito.
      </div>
      <Field label="Email" error={error ?? undefined}>
        {(p) => <Input {...p} type="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />}
      </Field>
      <Button block size="lg" type="submit" loading={busy} icon={<Mail className="size-5" />}>
        Continue with email
      </Button>
    </form>
  );
}

// ---- Waitlist -------------------------------------------------------------------------------

function AreaSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Select {...props}>
      <option value="" disabled>
        Choose your area
      </option>
      <optgroup label="Beta: opening first">
        {BETA_LAUNCH_AREAS.map((id) => (
          <option key={id} value={id}>
            {placeName(id)}, NC
          </option>
        ))}
      </optgroup>
      <optgroup label="Research Triangle: opening next">
        {TRIANGLE_NEXT_AREAS.map((id) => (
          <option key={id} value={id}>
            {placeName(id)}, NC
          </option>
        ))}
      </optgroup>
      <option value="other">Somewhere else</option>
    </Select>
  );
}

type WaitlistState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; email: string } | { kind: 'error'; message: string; fields?: Record<string, string> };

function WaitlistForm() {
  const [email, setEmail] = useState('');
  const [area, setArea] = useState('');
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<WaitlistState>({ kind: 'idle' });
  const consentId = useId();
  const savedHeading = useRef<HTMLHeadingElement>(null);
  // The form is replaced by the confirmation: move focus there so keyboard users keep their place.
  useEffect(() => {
    if (state.kind === 'saved') savedHeading.current?.focus();
  }, [state.kind]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState({ kind: 'saving' });
    try {
      await joinWaitlist({ email, area: area as WaitlistArea, consent: true });
      setState({ kind: 'saved', email: email.trim().toLowerCase() });
    } catch (err) {
      setState({ kind: 'error', message: failureMessage(err, 'You’re not on the list yet.'), ...(err instanceof ApiError && err.fields ? { fields: err.fields } : {}) });
    }
  };

  if (state.kind === 'saved') {
    // The API answers a repeat request exactly like a new one (so it can't reveal who signed up),
    // and keeps the original request. Say only what is true either way.
    return (
      <div role="status" className="space-y-3 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-3xl bg-brand-soft text-brand">
          <CheckCircle2 className="size-7" aria-hidden />
        </span>
        <h3 ref={savedHeading} tabIndex={-1} className="text-xl font-extrabold outline-none">
          You’re on the list
        </h3>
        <p className="text-[15px] text-muted">
          We’ll email <strong className="text-fg">{state.email}</strong> when there’s a spot for you.
        </p>
        <p className="text-[13px] text-subtle">If this email was already on the list, your original request and place in line stay as they were.</p>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setEmail('');
            setConsent(false);
            setState({ kind: 'idle' });
          }}
        >
          Add a different email
        </Button>
      </div>
    );
  }

  const fields = state.kind === 'error' ? state.fields : undefined;
  return (
    <form onSubmit={submit} className="space-y-3.5">
      <Field label="Email" error={fields?.email}>
        {(p) => <Input {...p} type="email" required autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />}
      </Field>
      <Field label="Where would you use FewBlocksAway?" error={fields?.area}>
        {(p) => <AreaSelect {...p} required value={area} onChange={(e) => setArea(e.target.value)} />}
      </Field>
      <div className="flex gap-2.5">
        <input
          id={consentId}
          type="checkbox"
          required
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          aria-invalid={fields?.consent ? true : undefined}
          className="mt-0.5 size-5 shrink-0 accent-[var(--color-brand)]"
        />
        <label htmlFor={consentId} className="text-[13px] leading-snug text-muted">
          Email me my invite and occasional beta updates. Every email lets you leave the list.
        </label>
      </div>
      {fields?.consent && <p className="text-[13px] text-danger">{fields.consent}</p>}
      {state.kind === 'error' && <Alert>{state.message}</Alert>}
      <Button block size="lg" type="submit" loading={state.kind === 'saving'}>
        {state.kind === 'saving' ? 'Saving…' : 'Join the local beta'}
      </Button>
    </form>
  );
}

// ---- Invite code ----------------------------------------------------------------------------

function InviteCodeForm({ onAccepted, autoFocus }: { onAccepted: (code: string) => void; autoFocus?: boolean }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeInvite(code);
    setBusy(true);
    setError(null);
    try {
      const res = await get<InviteCheck>(`/invites/${encodeURIComponent(normalized)}`);
      if (res.valid) onAccepted(normalized);
      else setError(INVITE_REASONS[res.reason ?? 'not_found']);
    } catch (err) {
      setError(failureMessage(err, 'We couldn’t check that code.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="Invite code" error={error ?? undefined} hint="It’s in the invite link you were sent, e.g. abcd-efgh-jkmn">
        {(p) => <Input {...p} required autoFocus={autoFocus} autoComplete="off" autoCapitalize="none" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} />}
      </Field>
      <Button block type="submit" variant="secondary" loading={busy} icon={<KeyRound className="size-4" />}>
        Use invite code
      </Button>
    </form>
  );
}

// ---- The card -------------------------------------------------------------------------------

function CardHeading({ title, subtitle, icon }: { title: string; subtitle: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-5">
      <h2 id="join-title" className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
        {icon}
        {title}
      </h2>
      <p className="mt-1 text-[14px] text-muted">{subtitle}</p>
    </div>
  );
}

const TERMS_NOTE = (
  <p className="mt-5 text-[12px] leading-relaxed text-subtle">
    By continuing you agree to the{' '}
    <Link to="/terms" className="underline">
      Terms
    </Link>{' '}
    and acknowledge the{' '}
    <Link to="/privacy" className="underline">
      Privacy Policy
    </Link>
    . Adults 18+ only. We never sell your location.
  </p>
);

/** Signed in with the identity provider, but no FewBlocksAway account could be opened. */
function NeedsInvite({ error }: { error: ApiError }) {
  const { refresh } = useSession();
  const [waitlist, setWaitlist] = useState(false);
  const inviteProblem = error.code === 'invite_required' || error.code === 'invite_invalid';
  if (!inviteProblem) {
    return (
      <>
        <CardHeading title="We couldn’t open your account" subtitle="You’re signed in, but something stopped us from finishing." />
        <Alert>{error.message}</Alert>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => void refresh()} icon={<RotateCw className="size-4" />}>
            Try again
          </Button>
          <Button variant="ghost" onClick={signOutLocal}>
            Sign out
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      <CardHeading title="One more step: your invite" subtitle="FewBlocksAway is invite-only during the beta. You’re signed in; add your invite code to finish." />
      <Alert tone={error.code === 'invite_invalid' ? 'danger' : 'info'}>{error.message}</Alert>
      <div className="mt-4">
        {waitlist ? (
          <WaitlistForm />
        ) : (
          <InviteCodeForm
            autoFocus
            onAccepted={(code) => {
              setInvite(code);
              void refresh();
            }}
          />
        )}
      </div>
      <div className="mt-4 flex flex-wrap justify-between gap-2 text-[14px]">
        <button type="button" className="font-semibold text-brand hover:underline" onClick={() => setWaitlist(!waitlist)}>
          {waitlist ? 'I have an invite code' : 'No invite yet? Join the waitlist'}
        </button>
        <button type="button" className="font-semibold text-muted hover:text-fg" onClick={signOutLocal}>
          Use a different account
        </button>
      </div>
    </>
  );
}

function Invited({ code, onDiscard }: { code: string; onDiscard: () => void }) {
  const check = useInviteCheck(code);
  if (check.isLoading) {
    return (
      <div aria-busy="true" className="space-y-3">
        <p className="text-muted">Checking your invite…</p>
        <Skeleton className="h-12 w-full rounded-xl" />
      </div>
    );
  }
  if (check.isError) {
    return (
      <>
        <CardHeading title="Join the local beta" subtitle="You have an invite link." />
        <Alert>{failureMessage(check.error, 'We couldn’t check your invite.')}</Alert>
        <Button className="mt-4" variant="secondary" onClick={() => void check.refetch()} icon={<RotateCw className="size-4" />}>
          Try again
        </Button>
      </>
    );
  }
  if (!check.data?.valid) {
    return (
      <>
        <CardHeading title="This invite can’t be used" subtitle="You can try another code or join the waitlist." />
        <Alert>{INVITE_REASONS[check.data?.reason ?? 'not_found']}</Alert>
        <button type="button" className="mt-4 font-semibold text-brand hover:underline" onClick={onDiscard}>
          Join the waitlist instead
        </button>
      </>
    );
  }
  return (
    <>
      <CardHeading icon={<PartyPopper className="size-5 text-accent" aria-hidden />} title="You’re invited" subtitle="Create your account to join the beta. Setup takes about two minutes." />
      <SignIn />
      {TERMS_NOTE}
    </>
  );
}

/**
 * The landing page's call to action. Shows, depending on signup mode and what the visitor has:
 * sign-in (open signup or a valid invite), the waitlist, or how to finish with an invite code.
 */
type View = 'waitlist' | 'code' | 'signin';

export function BetaJoin() {
  const { error: sessionError } = useSession();
  const status = useSignupStatus();
  const [params] = useSearchParams();
  const location = useLocation();
  const askedToSignIn = isSignInRequest(location.state);
  const [code, setCode] = useState<string | null>(() => getInvite());
  const [view, setView] = useState<View>(() => (params.has('signin') ? 'signin' : 'waitlist'));

  // The header's "Sign in" link (/?signin=1…) switches the card even when the page is already open.
  useEffect(() => {
    if (!params.has('signin')) return;
    setView('signin');
    document.getElementById('join')?.focus();
  }, [params]);
  // Clicked again after picking another view here, the URL is unchanged but the location is new.
  // (Other same-URL changes, such as the #join anchor, carry no marker and keep the chosen view.)
  useEffect(() => {
    if (!askedToSignIn) return;
    setView('signin');
    document.getElementById('join')?.focus();
  }, [askedToSignIn, location.key]);

  if (sessionError) return <NeedsInvite error={sessionError} />;

  if (status.isLoading) {
    return (
      <div aria-busy="true" aria-label="Loading" className="space-y-3">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-64" />
        <Skeleton className="mt-4 h-12 w-full rounded-xl" />
        <Skeleton className="h-12 w-full rounded-xl" />
      </div>
    );
  }
  if (status.isError) {
    return (
      <>
        <CardHeading title="Join the local beta" subtitle="We couldn’t reach FewBlocksAway just now." />
        <Alert>{failureMessage(status.error, 'Signup isn’t available at the moment.')}</Alert>
        <Button className="mt-4" variant="secondary" onClick={() => void status.refetch()} icon={<RotateCw className="size-4" />}>
          Try again
        </Button>
      </>
    );
  }

  if (status.data?.mode === 'open') {
    return (
      <>
        <CardHeading title="Join the local beta" subtitle="Free to join. Setup takes about two minutes." />
        <SignIn />
        {TERMS_NOTE}
      </>
    );
  }

  if (code) {
    return (
      <Invited
        code={code}
        onDiscard={() => {
          clearInvite();
          setCode(null);
        }}
      />
    );
  }

  const links: Array<{ to: View; label: string }> = [
    { to: 'waitlist' as const, label: 'No invite yet? Join the waitlist' },
    { to: 'code' as const, label: 'Have an invite code?' },
    { to: 'signin' as const, label: 'Already a member? Sign in' },
  ].filter((l) => l.to !== view);

  return (
    <>
      {view === 'signin' ? (
        <>
          <CardHeading title="Welcome back" subtitle="Sign in to your FewBlocksAway account. New here? You’ll need an invite first." />
          <SignIn />
        </>
      ) : view === 'code' ? (
        <>
          <CardHeading title="Join with an invite" subtitle="Enter the code from your invite link." />
          <InviteCodeForm
            autoFocus
            onAccepted={(c) => {
              setInvite(c);
              setCode(c);
            }}
          />
        </>
      ) : (
        <>
          <CardHeading title="Join the local beta" subtitle="Invite-only while we start in Morrisville and Cary. Add your email and we’ll send an invite when there’s a spot." />
          <WaitlistForm />
        </>
      )}
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[14px] font-semibold">
        {links.map((l) => (
          <li key={l.to}>
            <button type="button" className="text-brand hover:underline" onClick={() => setView(l.to)}>
              {l.label}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
