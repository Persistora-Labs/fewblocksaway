import { z } from 'zod';
import {
  ACTIVITY_CATEGORY_IDS,
  INTEREST_IDS,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  LIMITS,
  NOTIFICATION_CATEGORY_IDS,
  REACTION_IDS,
  REPEAT_MAX_OCCURRENCES,
  REPEAT_OPTIONS,
  REPORT_REASON_IDS,
  type RepeatEvery,
  WAITLIST_AREAS,
} from './constants';
import { CONTENT_CELL_PRECISION, isGeohash } from './geo';
import { cleanText, usernameProblem } from './text';
import { isValidTimeZone } from './time';

const singleLine = (max: number, min = 1) =>
  z
    .string()
    .transform((s) => cleanText(s))
    .pipe(z.string().min(min).max(max));

const multiLine = (max: number, min = 0) =>
  z
    .string()
    .transform((s) => cleanText(s, { multiline: true }))
    .pipe(z.string().min(min).max(max));

/** A content cell is the only location input the API accepts: clients snap before sending. */
export const cellSchema = z
  .string()
  .refine((v) => isGeohash(v, CONTENT_CELL_PRECISION), 'Expected a geohash cell of precision 6');

export const timeZoneSchema = z.string().refine((v) => isValidTimeZone(v), 'Unknown time zone');

export const usernameSchema = z
  .string()
  .transform((s) => s.trim().toLowerCase())
  .superRefine((v, ctx) => {
    const problem = usernameProblem(v);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });

export const interestsSchema = z
  .array(z.enum(INTEREST_IDS as [string, ...string[]]))
  .min(LIMITS.interestsMin)
  .max(LIMITS.interestsMax)
  .transform((a) => [...new Set(a)]);

export const distanceUnitSchema = z.enum(['mi', 'km']);
export const profileVisibilitySchema = z.enum(['public', 'members', 'private']);

export const settingsSchema = z.object({
  discoverable: z.boolean(),
  profileVisibility: profileVisibilitySchema,
  distanceUnit: distanceUnitSchema,
  showArea: z.boolean(),
  allowFollows: z.boolean(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  discoverable: false,
  profileVisibility: 'members',
  distanceUnit: 'mi',
  showArea: true,
  allowFollows: true,
};

export const locationInputSchema = z.object({
  cell: cellSchema,
  areaLabel: singleLine(60),
});
export type LocationInput = z.infer<typeof locationInputSchema>;

/** Oldest age the sign-up form accepts; anything older is a typing slip, not a birth date. */
export const MAX_AGE = 120;

/** Whole years from an ISO `YYYY-MM-DD` birth date to `now`, by UTC calendar date. */
export function ageOn(birthDate: string, now: Date): number {
  const [y, m, d] = birthDate.split('-').map(Number) as [number, number, number];
  let age = now.getUTCFullYear() - y;
  if ((now.getUTCMonth() + 1) * 100 + now.getUTCDate() < m * 100 + d) age--;
  return age;
}

/**
 * Why a birth date cannot be anyone's real one, or null. A date input turns a year typed one
 * digit short into 0199, and that must be corrected, not taken as an age. Nothing here
 * says whether the person is 18 or older.
 */
export function birthDateProblem(birthDate: string, now: Date): string | null {
  const age = ageOn(birthDate, now);
  if (age < 0) return 'That date is in the future';
  if (age > MAX_AGE) return 'Check the year: it needs all four digits';
  return null;
}

export const onboardingSchema = z.object({
  username: usernameSchema,
  displayName: singleLine(LIMITS.displayNameMax),
  birthDate: z.iso.date(),
  bio: multiLine(LIMITS.bioMax).optional(),
  interests: interestsSchema,
  location: locationInputSchema,
  settings: settingsSchema.partial().optional(),
  acceptTerms: z.literal(true),
});
export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const profileUpdateSchema = z.object({
  displayName: singleLine(LIMITS.displayNameMax).optional(),
  bio: multiLine(LIMITS.bioMax).optional(),
  interests: interestsSchema.optional(),
  avatarKey: z.string().max(200).nullable().optional(),
});

export const activityInputSchema = z
  .object({
    title: singleLine(LIMITS.titleMax, 3),
    description: multiLine(LIMITS.descriptionMax),
    category: z.enum(ACTIVITY_CATEGORY_IDS),
    interests: z.array(z.enum(INTEREST_IDS as [string, ...string[]])).max(3).default([]),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }).optional(),
    venueName: singleLine(120),
    /** Omit to place the activity at the center of the organizer's own area (shown with a distance floor). */
    location: locationInputSchema.optional(),
    maxParticipants: z.number().int().min(2).max(LIMITS.participantsMax),
    circleId: z.string().max(40).optional(),
    /**
     * The organizer's IANA time zone (from the browser). Repeats keep this zone's local time across
     * daylight-saving changes, and reminders and previews show times in it.
     */
    timeZone: timeZoneSchema.optional(),
    /** Creates `count` occurrences (the first included), each joinable on its own. */
    repeat: z
      .object({
        every: z.enum(REPEAT_OPTIONS.map((o) => o.id) as [RepeatEvery, ...RepeatEvery[]]),
        count: z.number().int().min(2).max(REPEAT_MAX_OCCURRENCES),
      })
      .optional(),
  })
  .superRefine((v, ctx) => {
    const start = Date.parse(v.startsAt);
    if (v.endsAt && Date.parse(v.endsAt) <= start) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'End must be after start' });
    }
    if (v.endsAt && Date.parse(v.endsAt) - start > 1000 * 60 * 60 * 24 * 14) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Activities can last up to 14 days' });
    }
  });
export type ActivityInput = z.infer<typeof activityInputSchema>;

/**
 * What an organizer can change after publishing. Time and place stay fixed: people joined for
 * them, and moving them is a cancel-and-repost, so nobody is silently moved to a new time.
 */
export const activityUpdateSchema = z
  .object({
    title: singleLine(LIMITS.titleMax, 3).optional(),
    description: multiLine(LIMITS.descriptionMax).optional(),
    venueName: singleLine(120).optional(),
    maxParticipants: z.number().int().min(2).max(LIMITS.participantsMax).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: 'Nothing to update' });
export type ActivityUpdate = z.infer<typeof activityUpdateSchema>;

/**
 * In-app beta feedback. `page` is the app path the member was on (no query string), so reports
 * can be reproduced without collecting device details.
 */
export const feedbackInputSchema = z.object({
  kind: z.enum(['idea', 'problem', 'praise']),
  body: multiLine(1000, 3),
  page: z.string().max(120).regex(/^\/[A-Za-z0-9/_-]*$/).optional(),
  /** Allow the team to reply through the app (never by email unless the member writes in). */
  mayContact: z.boolean().default(false),
});
export type FeedbackInput = z.infer<typeof feedbackInputSchema>;

/** An organizer's message to everyone going (also sent as a notification). */
export const announcementInputSchema = z.object({ body: multiLine(500, 1) });

export const postInputSchema = z
  .object({
    body: multiLine(LIMITS.postMax),
    imageKeys: z.array(z.string().max(200)).max(LIMITS.imagesPerPost).default([]),
    interests: z.array(z.enum(INTEREST_IDS as [string, ...string[]])).max(3).default([]),
    circleId: z.string().max(40).optional(),
    shareLocation: z.boolean().default(true),
  })
  .refine((v) => v.body.length > 0 || v.imageKeys.length > 0, { message: 'Write something or add a photo' });
export type PostInput = z.infer<typeof postInputSchema>;

export const commentInputSchema = z.object({
  body: multiLine(LIMITS.commentMax, 1),
  parentId: z.string().max(40).optional(),
});

export const circleInputSchema = z.object({
  name: singleLine(LIMITS.circleNameMax, 3),
  description: multiLine(LIMITS.descriptionMax),
  visibility: z.enum(['public', 'private']),
  interests: z.array(z.enum(INTEREST_IDS as [string, ...string[]])).min(1).max(5),
  rules: z.array(singleLine(200)).max(LIMITS.circleRulesMax).default([]),
  /** Omit for a global circle; 'area' places it in the creator's own area. */
  location: z.union([locationInputSchema, z.literal('area')]).optional(),
});
export type CircleInput = z.infer<typeof circleInputSchema>;

export const reactionInputSchema = z.object({ type: z.enum(REACTION_IDS) });

export const reportTargetTypeSchema = z.enum(['user', 'post', 'comment', 'activity', 'circle']);
export type ReportTargetType = z.infer<typeof reportTargetTypeSchema>;

export const reportInputSchema = z.object({
  targetType: reportTargetTypeSchema,
  targetId: z.string().min(1).max(80),
  reason: z.enum(REPORT_REASON_IDS),
  details: multiLine(1000).optional(),
});

export const resolveReportSchema = z.object({
  action: z.enum(['dismiss', 'remove_content', 'suspend_user', 'restore_content']),
  note: multiLine(1000).optional(),
});

export const feedTypeSchema = z.enum(['nearby', 'following', 'trending', 'global', 'interest']);
export type FeedType = z.infer<typeof feedTypeSchema>;

// ---- Beta access -------------------------------------------------------------------------------

/** Joining the beta waitlist: an email to send the invite to, an area, and consent to be emailed. */
export const waitlistJoinSchema = z.object({
  email: z
    .string()
    .transform((s) => s.trim().toLowerCase())
    .pipe(z.email('Enter a valid email address').max(254)),
  area: z.enum(WAITLIST_AREAS, 'Choose your area'),
  consent: z.literal(true, 'Please agree so we can email your invite'),
});
export type WaitlistJoinInput = z.infer<typeof waitlistJoinSchema>;

/** Waitlist request ids: 24 base64url characters (a salted hash of the email). */
export const waitlistIdSchema = z.string().regex(/^[A-Za-z0-9_-]{24}$/);

/** Invite codes are case-insensitive; people may paste them with spaces or dashes. */
export const inviteCodeSchema = z
  .string()
  .max(64)
  .transform((s) => s.toLowerCase().replace(/[\s-]/g, ''))
  .pipe(z.string().regex(new RegExp(`^[${INVITE_CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`), 'That does not look like an invite code'));

export const inviteCreateSchema = z.object({
  /** Who the invite is for, e.g. "Morrisville badminton group". Visible to admins only. */
  label: singleLine(80),
  maxUses: z.number().int().min(1).max(500),
  expiresInDays: z.number().int().min(1).max(90),
});
export type InviteCreateInput = z.infer<typeof inviteCreateSchema>;

/** GET /v1/admin/metrics: any date inside the week to report (America/New_York); default this week. */
export const metricsQuerySchema = z.object({ week: z.iso.date().optional() });

// ---- Notifications -------------------------------------------------------------------------------

const channelPrefs = z.object({ inApp: z.boolean(), email: z.boolean(), push: z.boolean() });

/** Per-category channel choices. Missing categories fall back to DEFAULT_NOTIFICATION_PREFS. */
export const notificationPrefsSchema = z.object({
  categories: z.partialRecord(z.enum(NOTIFICATION_CATEGORY_IDS), channelPrefs),
  /** Quiet hours in the member's time zone: nothing is pushed or emailed then (in-app still lists it). */
  quietHours: z
    .object({ start: z.number().int().min(0).max(23), end: z.number().int().min(0).max(23), timeZone: z.string().max(64) })
    .nullable()
    .optional(),
});
export type NotificationPrefs = z.infer<typeof notificationPrefsSchema>;

export const DEFAULT_NOTIFICATION_PREFS: { categories: Record<(typeof NOTIFICATION_CATEGORY_IDS)[number], z.infer<typeof channelPrefs>> } = {
  categories: Object.fromEntries(
    NOTIFICATION_CATEGORY_IDS.map((id) => [id, { inApp: true, email: false, push: false }]),
  ) as Record<(typeof NOTIFICATION_CATEGORY_IDS)[number], z.infer<typeof channelPrefs>>,
};
