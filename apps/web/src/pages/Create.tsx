import { ACTIVITY_CATEGORIES, ACTIVITY_TEMPLATES, type ActivityTemplate, type ActivityView, type CircleView, LIMITS, type PostView, REPEAT_MAX_OCCURRENCES, REPEAT_OPTIONS, type RepeatEvery, interestById } from '@fewblocksaway/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, ImagePlus, Lock, Globe2, MapPin, PenSquare, Plus, Trash2, UsersRound, X } from 'lucide-react';
import { type FormEvent, type ReactNode, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { AreaPicker, InterestPicker } from '../components/Pickers';
import { Page, PageTitle } from '../layout/AppShell';
import { ApiError, get, post } from '../lib/api';
import type { AreaChoice } from '../lib/location';
import { uploadImage } from '../lib/media';
import { useSession } from '../lib/session';
import { useToast } from '../ui/overlays';
import { Button, Card, Chip, Field, IconButton, Input, Segmented, Select, Skeleton, Switch, TextArea, cx } from '../ui/primitives';
import { browserTimeZone } from '../lib/i18n';

type Kind = 'activity' | 'post' | 'circle';

function useMyCircles() {
  return useQuery({ queryKey: ['my-circles'], queryFn: ({ signal }) => get<{ items: CircleView[] }>('/me/circles', signal) });
}

function FormError({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-[14px] font-medium text-danger">
      {error}
    </p>
  ) : null;
}

function InterestChips({ value, onChange, max = 3 }: { value: string[]; onChange: (v: string[]) => void; max?: number }) {
  const { me } = useSession();
  // A quick-start template may pick a topic outside the member's own interests: show it too.
  const options = [...new Set([...value, ...(me?.interests ?? [])])];
  if (options.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <p className="text-[13px] font-semibold">Topics (up to {max})</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((i) => (
          <Chip key={i} selected={value.includes(i)} onClick={() => onChange(value.includes(i) ? value.filter((x) => x !== i) : value.length < max ? [...value, i] : value)}>
            <span aria-hidden>{interestById.get(i)?.emoji}</span> {interestById.get(i)?.label}
          </Chip>
        ))}
      </div>
    </div>
  );
}

function CircleSelect({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const circles = useMyCircles();
  const items = circles.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <Field label={label} hint="Private-circle content is only visible to members.">
      {(p) => (
        <Select {...p} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Everyone nearby</option>
          {items.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.visibility === 'private' ? ' (private)' : ''}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

function errorText(e: unknown): { message: string; fields: Record<string, string> } {
  if (e instanceof ApiError) return { message: e.message, fields: e.fields ?? {} };
  return { message: e instanceof Error ? e.message : 'Something went wrong', fields: {} };
}

function localDate(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** One tap fills a sensible starting point; everything stays editable. */
function TemplatePicker({ value, onPick }: { value: string | null; onPick: (t: ActivityTemplate) => void }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[13px] font-semibold">Quick start</p>
      <div className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1 py-0.5 sm:flex-wrap" role="group" aria-label="Quick start templates">
        {ACTIVITY_TEMPLATES.map((t) => (
          <Chip key={t.interest} selected={value === t.interest} onClick={() => onPick(t)}>
            <span aria-hidden>{interestById.get(t.interest)?.emoji}</span> {interestById.get(t.interest)?.label ?? t.title}
          </Chip>
        ))}
      </div>
    </div>
  );
}

function ActivityForm({ initialCircle, initialTemplate, copyOf }: { initialCircle: string; initialTemplate: string | null; copyOf?: ActivityView }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { me } = useSession();
  const tomorrow = new Date(Date.now() + 86400000);
  const start = ACTIVITY_TEMPLATES.find((t) => t.interest === initialTemplate) ?? null;
  // "Duplicate": same details, next matching weekday at the same local time.
  const next = copyOf ? nextOccurrence(copyOf.startsAt) : null;
  const [template, setTemplate] = useState<string | null>(copyOf ? null : (start?.interest ?? null));
  const [title, setTitle] = useState(copyOf?.title ?? start?.title ?? '');
  const [category, setCategory] = useState<string>(copyOf?.category ?? start?.category ?? 'social');
  const [date, setDate] = useState(localDate(next ?? tomorrow));
  const [time, setTime] = useState(next ? `${String(next.getHours()).padStart(2, '0')}:${String(next.getMinutes()).padStart(2, '0')}` : '18:00');
  const [hours, setHours] = useState(String(copyOf ? copyHours(copyOf) : (start?.hours ?? 2)));
  const [venue, setVenue] = useState(copyOf?.venueName ?? '');
  const [venueHint, setVenueHint] = useState(start?.venueHint ?? 'Bond Park boathouse');
  const [where, setWhere] = useState<'area' | 'pick'>('area');
  const [area, setArea] = useState<AreaChoice | null>(null);
  const [max, setMax] = useState(copyOf?.maxParticipants ?? start?.spots ?? 10);
  const [description, setDescription] = useState(copyOf?.description ?? '');
  const [interests, setInterests] = useState<string[]>(copyOf ? copyOf.interests : start ? [start.interest] : []);
  const [repeatEvery, setRepeatEvery] = useState<'' | RepeatEvery>('');
  const [repeatCount, setRepeatCount] = useState(4);
  const [circleId, setCircleId] = useState(copyOf?.circle?.id ?? initialCircle);
  const pick = (t: ActivityTemplate) => {
    const previous = ACTIVITY_TEMPLATES.find((x) => x.interest === template);
    setTemplate(t.interest);
    if (!title || title === previous?.title) setTitle(t.title);
    setCategory(t.category);
    setHours(String(t.hours));
    setMax(t.spots);
    setVenueHint(t.venueHint);
    setInterests([t.interest]);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const start = new Date(`${date}T${time}`);
    if (Number.isNaN(start.getTime())) return setError('Pick a valid date and time');
    const end = hours === '0' ? undefined : new Date(start.getTime() + Number(hours) * 3600_000);
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const r = await post<{ activity: ActivityView }>(
        '/activities',
        {
          title,
          category,
          startsAt: start.toISOString(),
          ...(end ? { endsAt: end.toISOString() } : {}),
          venueName: venue,
          ...(where === 'pick' && area ? { location: area } : {}),
          maxParticipants: max,
          description,
          interests,
          ...(circleId ? { circleId } : {}),
          ...(repeatEvery ? { repeat: { every: repeatEvery, count: repeatCount } } : {}),
          // Repeats keep this local time across daylight-saving changes (server: shared/time.ts).
          timeZone: browserTimeZone(),
        },
        true,
      );
      void qc.invalidateQueries({ queryKey: ['activities'] });
      void qc.invalidateQueries({ queryKey: ['my-activities'] });
      toast(repeatEvery ? `Published ${repeatCount} dates. Now invite a few people.` : 'Published. Now invite a few people.');
      nav(`/a/${r.activity.id}`, { replace: true });
    } catch (err) {
      const { message, fields } = errorText(err);
      setError(message);
      setFields(fields);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <TemplatePicker value={template} onPick={pick} />
      <Field label="What’s happening?" error={fields.title}>
        {(p) => <Input {...p} required minLength={3} maxLength={LIMITS.titleMax} placeholder="Saturday morning pickleball" value={title} onChange={(e) => setTitle(e.target.value)} />}
      </Field>
      <div className="space-y-1.5">
        <p className="text-[13px] font-semibold">Category</p>
        <div className="flex flex-wrap gap-1.5">
          {ACTIVITY_CATEGORIES.map((c) => (
            <Chip key={c.id} selected={category === c.id} onClick={() => setCategory(c.id)}>
              <span aria-hidden>{c.emoji}</span> {c.label}
            </Chip>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Date" error={fields.startsAt}>
          {(p) => <Input {...p} type="date" required min={localDate(new Date())} value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <Field label="Start time">{(p) => <Input {...p} type="time" required value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
        <Field label="Length" error={fields.endsAt}>
          {(p) => (
            <Select {...p} value={hours} onChange={(e) => setHours(e.target.value)}>
              <option value="1">1 hour</option>
              <option value="2">2 hours</option>
              <option value="3">3 hours</option>
              <option value="5">Half day</option>
              <option value="10">All day</option>
              <option value="0">Not sure</option>
            </Select>
          )}
        </Field>
      </div>
      <Field label="Meeting point" hint="A public place: park, café, trailhead. Never a home address." error={fields.venueName}>
        {(p) => <Input {...p} required maxLength={120} placeholder={venueHint} value={venue} onChange={(e) => setVenue(e.target.value)} />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Repeat" hint={repeatEvery ? 'Each date is joined separately.' : undefined} error={fields.repeat}>
          {(p) => (
            <Select {...p} value={repeatEvery} onChange={(e) => setRepeatEvery(e.target.value as '' | RepeatEvery)}>
              <option value="">Does not repeat</option>
              {REPEAT_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {repeatEvery && (
          <Field label="How many dates">
            {(p) => (
              <Select {...p} value={repeatCount} onChange={(e) => setRepeatCount(Number(e.target.value))}>
                {Array.from({ length: REPEAT_MAX_OCCURRENCES - 1 }, (_, i) => i + 2).map((n) => (
                  <option key={n} value={n}>
                    {n} dates
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </div>
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-[13px] font-semibold">Area</legend>
        <Segmented<'area' | 'pick'>
          label="Area"
          value={where}
          onChange={setWhere}
          options={[
            { value: 'area', label: `My area${me?.areaLabel ? ` (${me.areaLabel.replace(/^Near /, '')})` : ''}` },
            { value: 'pick', label: 'Somewhere else' },
          ]}
        />
        {where === 'pick' && (
          <div className="pt-2">
            <AreaPicker value={area} onChange={setArea} />
          </div>
        )}
        {fields.location && <p className="text-[13px] text-danger">{fields.location}</p>}
      </fieldset>
      <Field label="Spots (including you)" error={fields.maxParticipants}>
        {(p) => <Input {...p} type="number" min={2} max={LIMITS.participantsMax} required value={max} onChange={(e) => setMax(Number(e.target.value))} />}
      </Field>
      <Field label="Details" hint="Skill level, what to bring, how to find the group." error={fields.description}>
        {(p) => <TextArea {...p} maxLength={LIMITS.descriptionMax} value={description} onChange={(e) => setDescription(e.target.value)} />}
      </Field>
      <InterestChips value={interests} onChange={setInterests} />
      <CircleSelect label="Host in a circle (optional)" value={circleId} onChange={setCircleId} />
      <FormError error={error} />
      <Button type="submit" size="lg" block variant="accent" loading={busy} disabled={where === 'pick' && !area} icon={<CalendarPlus className="size-5" />}>
        Publish activity
      </Button>
    </form>
  );
}

function PostForm({ initialCircle }: { initialCircle: string }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [body, setBody] = useState('');
  const [images, setImages] = useState<Array<{ key: string; url: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [interests, setInterests] = useState<string[]>([]);
  const [circleId, setCircleId] = useState(initialCircle);
  const [shareLocation, setShareLocation] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const addImages = async (files: FileList | null) => {
    if (!files) return;
    setUploading(true);
    try {
      for (const f of [...files].slice(0, LIMITS.imagesPerPost - images.length)) {
        const img = await uploadImage(f, 'post');
        setImages((x) => [...x, img]);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ post: PostView }>(
        '/posts',
        { body, imageKeys: images.map((i) => i.key), interests, shareLocation, ...(circleId ? { circleId } : {}) },
        true,
      );
      void qc.invalidateQueries({ queryKey: ['feed'] });
      toast('Posted');
      nav(`/p/${r.post.id}`, { replace: true });
    } catch (err) {
      setError(errorText(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <label htmlFor="post-body" className="sr-only">
          Post
        </label>
        <TextArea
          id="post-body"
          className="min-h-40 text-[16px]"
          maxLength={LIMITS.postMax}
          placeholder="Ask for a recommendation, share a find, or say hi to the neighborhood. Use #hashtags to help people find it."
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <p className="mt-1 text-right text-[12px] text-subtle">
          {body.length}/{LIMITS.postMax}
        </p>
      </div>
      {images.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {images.map((img) => (
            <div key={img.key} className="relative aspect-square overflow-hidden rounded-2xl bg-sunken">
              <img src={img.url} alt="" className="size-full object-cover" />
              <IconButton label="Remove photo" onClick={() => setImages((x) => x.filter((i) => i.key !== img.key))} className="absolute right-1.5 top-1.5 size-8 bg-black/60 text-white hover:bg-black/80 hover:text-white">
                <X className="size-4" />
              </IconButton>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center gap-3">
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => void addImages(e.target.files)} />
        <Button type="button" variant="secondary" loading={uploading} disabled={images.length >= LIMITS.imagesPerPost} onClick={() => fileRef.current?.click()} icon={<ImagePlus className="size-4" />}>
          Add photos
        </Button>
        <p className="text-[12px] text-subtle">Location data is removed from photos.</p>
      </div>
      <InterestChips value={interests} onChange={setInterests} />
      <CircleSelect label="Post to a circle (optional)" value={circleId} onChange={setCircleId} />
      <Switch checked={shareLocation} onChange={setShareLocation} label="Show in Nearby" description="Shows your area name and a rough distance. Turn off to share only with followers and on your profile." />
      <FormError error={error} />
      <Button type="submit" size="lg" block loading={busy} disabled={uploading || (!body.trim() && images.length === 0)} icon={<PenSquare className="size-5" />}>
        Post
      </Button>
    </form>
  );
}

function CircleForm() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [interests, setInterests] = useState<string[]>([]);
  const [rules, setRules] = useState<string[]>(['Be kind and respectful.', 'Meet in public places.']);
  const [scope, setScope] = useState<'area' | 'pick' | 'global'>('area');
  const [area, setArea] = useState<AreaChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ circle: CircleView }>(
        '/circles',
        {
          name,
          description,
          visibility,
          interests,
          rules: rules.map((x) => x.trim()).filter(Boolean),
          ...(scope === 'area' ? { location: 'area' } : scope === 'pick' && area ? { location: area } : {}),
        },
        true,
      );
      void qc.invalidateQueries({ queryKey: ['my-circles'] });
      nav(`/c/${r.circle.slug}`, { replace: true });
    } catch (err) {
      const { message, fields } = errorText(err);
      setError(message);
      setFields(fields);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label="Circle name" error={fields.name}>
        {(p) => <Input {...p} required minLength={3} maxLength={LIMITS.circleNameMax} placeholder="Cary Pickleball Crew" value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="What’s it about?" error={fields.description}>
        {(p) => <TextArea {...p} maxLength={LIMITS.descriptionMax} placeholder="Weekly games for all levels…" value={description} onChange={(e) => setDescription(e.target.value)} />}
      </Field>
      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            { v: 'public', icon: <Globe2 className="size-5" />, t: 'Public', d: 'Anyone can find it, join and read posts.' },
            { v: 'private', icon: <Lock className="size-5" />, t: 'Private', d: 'Moderators approve members. Posts are members-only.' },
          ] as const
        ).map((o) => (
          <button
            key={o.v}
            type="button"
            aria-pressed={visibility === o.v}
            onClick={() => setVisibility(o.v)}
            className={cx('flex gap-3 rounded-2xl border p-4 text-left transition', visibility === o.v ? 'border-brand bg-brand-soft' : 'border-line hover:border-ink-300')}
          >
            <span className={visibility === o.v ? 'text-brand' : 'text-muted'}>{o.icon}</span>
            <span>
              <span className="block font-bold">{o.t}</span>
              <span className="text-[13px] text-muted">{o.d}</span>
            </span>
          </button>
        ))}
      </div>
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-[13px] font-semibold">Where</legend>
        <Segmented<'area' | 'pick' | 'global'>
          label="Where"
          value={scope}
          onChange={setScope}
          options={[
            { value: 'area', label: 'My area' },
            { value: 'pick', label: 'Another area' },
            { value: 'global', label: '🌍 Online / global' },
          ]}
        />
        {scope === 'pick' && (
          <div className="pt-2">
            <AreaPicker value={area} onChange={setArea} />
          </div>
        )}
      </fieldset>
      <div className="space-y-1.5">
        <p className="text-[13px] font-semibold">Interests (1–5)</p>
        <InterestPicker value={interests} onChange={setInterests} max={5} />
        {fields.interests && <p className="text-[13px] text-danger">{fields.interests}</p>}
      </div>
      <div className="space-y-2">
        <p className="text-[13px] font-semibold">Rules</p>
        {rules.map((rule, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-5 text-center text-[13px] font-bold text-subtle">{i + 1}</span>
            <Input aria-label={`Rule ${i + 1}`} maxLength={200} value={rule} onChange={(e) => setRules(rules.map((r, j) => (j === i ? e.target.value : r)))} />
            <IconButton type="button" label={`Remove rule ${i + 1}`} onClick={() => setRules(rules.filter((_, j) => j !== i))}>
              <Trash2 className="size-4" />
            </IconButton>
          </div>
        ))}
        {rules.length < LIMITS.circleRulesMax && (
          <Button type="button" size="sm" variant="ghost" onClick={() => setRules([...rules, ''])} icon={<Plus className="size-4" />}>
            Add a rule
          </Button>
        )}
      </div>
      <FormError error={error} />
      <Button type="submit" size="lg" block loading={busy} disabled={interests.length === 0 || (scope === 'pick' && !area)} icon={<UsersRound className="size-5" />}>
        Create circle
      </Button>
    </form>
  );
}

/**
 * Same weekday and local time as `iso`, a week or more after it and at least an hour from now
 * (setDate keeps the wall-clock time across daylight-saving changes).
 */
function nextOccurrence(iso: string): Date {
  const d = new Date(iso);
  do d.setDate(d.getDate() + 7);
  while (d.getTime() < Date.now() + 3600_000);
  return d;
}

function copyHours(a: ActivityView): number {
  if (!a.endsAt) return 0;
  const h = Math.round((Date.parse(a.endsAt) - Date.parse(a.startsAt)) / 3600_000);
  // Snap to the form's own choices (1, 2, 3 hours, half day, all day).
  return [1, 2, 3, 5, 10].reduce((best, o) => (Math.abs(o - h) < Math.abs(best - h) ? o : best), 2);
}

function ActivityFormOrCopy({ from, initialCircle, initialTemplate }: { from: string | null; initialCircle: string; initialTemplate: string | null }) {
  const q = useQuery({
    queryKey: ['activity', from],
    queryFn: ({ signal }) => get<{ activity: ActivityView }>(`/activities/${encodeURIComponent(from!)}`, signal),
    enabled: Boolean(from),
  });
  if (!from) return <ActivityForm initialCircle={initialCircle} initialTemplate={initialTemplate} />;
  if (q.isLoading) return <Skeleton className="h-96 w-full rounded-2xl" />;
  if (q.isError || !q.data) return <ActivityForm initialCircle={initialCircle} initialTemplate={initialTemplate} />;
  return (
    <>
      <p className="mb-4 rounded-xl bg-brand-soft px-3 py-2 text-[14px] text-brand">Copied from “{q.data.activity.title}”. Check the date and where it happens, then publish.</p>
      <ActivityForm key={from} initialCircle={initialCircle} initialTemplate={null} copyOf={q.data.activity} />
    </>
  );
}

export default function Create() {
  const [params, setParams] = useSearchParams();
  const circle = params.get('circle') ?? '';
  const kind = (['activity', 'post', 'circle'].includes(params.get('type') ?? '') ? params.get('type') : 'activity') as Kind;
  const titles: Record<Kind, { t: string; s: ReactNode }> = {
    activity: { t: 'Host an activity', s: 'Invite people nearby to do something together.' },
    post: { t: 'Create a post', s: 'Share with your neighborhood or a circle.' },
    circle: { t: 'Start a circle', s: 'A home for a hobby, neighborhood or community.' },
  };
  return (
    <Page narrow>
      <PageTitle title={titles[kind].t} subtitle={titles[kind].s} />
      <Segmented<Kind>
        label="Create"
        className="mb-4"
        value={kind}
        onChange={(k) => setParams(circle ? { type: k, circle } : { type: k }, { replace: true })}
        options={[
          { value: 'activity', label: 'Activity' },
          { value: 'post', label: 'Post' },
          { value: 'circle', label: 'Circle' },
        ]}
      />
      <Card className="p-5 sm:p-6">
        {kind === 'activity' && <ActivityFormOrCopy from={params.get('from')} initialCircle={circle} initialTemplate={params.get('template')} />}
        {kind === 'post' && <PostForm initialCircle={circle} />}
        {kind === 'circle' && <CircleForm />}
      </Card>
      <p className="mt-4 flex items-center justify-center gap-1.5 text-[12px] text-subtle">
        <MapPin className="size-3.5" aria-hidden /> Exact locations are never shown. Follow the community guidelines.
      </p>
    </Page>
  );
}
