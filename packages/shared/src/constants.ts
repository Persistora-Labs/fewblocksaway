export interface Interest {
  id: string;
  label: string;
  emoji: string;
  group: InterestGroup;
}

export type InterestGroup = 'sports' | 'outdoors' | 'social' | 'tech' | 'creative' | 'community' | 'wellness';

export const INTEREST_GROUPS: Record<InterestGroup, string> = {
  sports: 'Sports',
  outdoors: 'Outdoors',
  social: 'Social',
  tech: 'Tech & careers',
  creative: 'Creative',
  community: 'Community',
  wellness: 'Wellness',
};

export const INTERESTS: readonly Interest[] = [
  { id: 'badminton', label: 'Badminton', emoji: '🏸', group: 'sports' },
  { id: 'cricket', label: 'Cricket', emoji: '🏏', group: 'sports' },
  { id: 'tennis', label: 'Tennis', emoji: '🎾', group: 'sports' },
  { id: 'pickleball', label: 'Pickleball', emoji: '🏓', group: 'sports' },
  { id: 'basketball', label: 'Basketball', emoji: '🏀', group: 'sports' },
  { id: 'soccer', label: 'Soccer', emoji: '⚽', group: 'sports' },
  { id: 'volleyball', label: 'Volleyball', emoji: '🏐', group: 'sports' },
  { id: 'running', label: 'Running', emoji: '🏃', group: 'sports' },
  { id: 'cycling', label: 'Cycling', emoji: '🚴', group: 'sports' },
  { id: 'hiking', label: 'Hiking', emoji: '🥾', group: 'outdoors' },
  { id: 'camping', label: 'Camping', emoji: '🏕️', group: 'outdoors' },
  { id: 'climbing', label: 'Climbing', emoji: '🧗', group: 'outdoors' },
  { id: 'kayaking', label: 'Paddling', emoji: '🛶', group: 'outdoors' },
  { id: 'coffee', label: 'Coffee meetups', emoji: '☕', group: 'social' },
  { id: 'board-games', label: 'Board games', emoji: '🎲', group: 'social' },
  { id: 'food', label: 'Food & dining', emoji: '🍜', group: 'social' },
  { id: 'travel', label: 'Travel', emoji: '🧳', group: 'social' },
  { id: 'new-in-town', label: 'New in town', emoji: '📍', group: 'social' },
  { id: 'language-exchange', label: 'Language exchange', emoji: '🗣️', group: 'social' },
  { id: 'tech', label: 'Software & tech', emoji: '💻', group: 'tech' },
  { id: 'coding', label: 'Coding nights', emoji: '⌨️', group: 'tech' },
  { id: 'startups', label: 'Startups', emoji: '🚀', group: 'tech' },
  { id: 'ai', label: 'AI & data', emoji: '🧠', group: 'tech' },
  { id: 'networking', label: 'Professional networking', emoji: '🤝', group: 'tech' },
  { id: 'design', label: 'Design', emoji: '🎨', group: 'creative' },
  { id: 'photography', label: 'Photography', emoji: '📷', group: 'creative' },
  { id: 'music', label: 'Music', emoji: '🎸', group: 'creative' },
  { id: 'books', label: 'Books', emoji: '📚', group: 'creative' },
  { id: 'culture', label: 'Culture & festivals', emoji: '🪔', group: 'community' },
  { id: 'community-events', label: 'Community events', emoji: '🎪', group: 'community' },
  { id: 'volunteering', label: 'Volunteering', emoji: '🌱', group: 'community' },
  { id: 'parents', label: 'Parents', emoji: '🧸', group: 'community' },
  { id: 'pets', label: 'Pets', emoji: '🐕', group: 'community' },
  { id: 'fitness', label: 'Fitness', emoji: '💪', group: 'wellness' },
  { id: 'yoga', label: 'Yoga', emoji: '🧘', group: 'wellness' },
] as const;

export const INTEREST_IDS = INTERESTS.map((i) => i.id);
export const interestById = new Map(INTERESTS.map((i) => [i.id, i]));

export const ACTIVITY_CATEGORIES = [
  { id: 'sports', label: 'Sports', emoji: '🏸' },
  { id: 'outdoors', label: 'Outdoors', emoji: '🥾' },
  { id: 'social', label: 'Social', emoji: '☕' },
  { id: 'games', label: 'Games', emoji: '🎲' },
  { id: 'tech', label: 'Tech', emoji: '💻' },
  { id: 'startups', label: 'Startups', emoji: '🚀' },
  { id: 'fitness', label: 'Fitness', emoji: '💪' },
  { id: 'culture', label: 'Culture', emoji: '🪔' },
  { id: 'professional', label: 'Professional', emoji: '🤝' },
  { id: 'volunteering', label: 'Volunteering', emoji: '🌱' },
  { id: 'travel', label: 'Travel', emoji: '🧳' },
  { id: 'other', label: 'Other', emoji: '✨' },
] as const;

export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number]['id'];
export const ACTIVITY_CATEGORY_IDS = ACTIVITY_CATEGORIES.map((c) => c.id) as [ActivityCategory, ...ActivityCategory[]];

/**
 * The activity types the Triangle beta leads with, in the order people see them. Each is an
 * interest id (so it filters `/activities/nearby?interest=`) plus a ready-made starting point for
 * the create form, so hosting a first activity takes a few taps, not a blank page.
 */
export interface ActivityTemplate {
  interest: string;
  category: ActivityCategory;
  title: string;
  hours: number;
  spots: number;
  venueHint: string;
}

export const ACTIVITY_TEMPLATES: readonly ActivityTemplate[] = [
  { interest: 'badminton', category: 'sports', title: 'Badminton doubles', hours: 2, spots: 8, venueHint: 'Community center courts' },
  { interest: 'tennis', category: 'sports', title: 'Tennis hit-around', hours: 2, spots: 4, venueHint: 'Public tennis courts' },
  { interest: 'pickleball', category: 'sports', title: 'Pickleball open play', hours: 2, spots: 8, venueHint: 'Park pickleball courts' },
  { interest: 'cricket', category: 'sports', title: 'Weekend cricket', hours: 3, spots: 22, venueHint: 'Park cricket ground' },
  { interest: 'hiking', category: 'outdoors', title: 'Morning hike', hours: 3, spots: 12, venueHint: 'Trailhead parking lot' },
  { interest: 'fitness', category: 'fitness', title: 'Park workout', hours: 1, spots: 10, venueHint: 'Park lawn by the playground' },
  { interest: 'board-games', category: 'games', title: 'Board game night', hours: 3, spots: 8, venueHint: 'Café or library meeting room' },
  { interest: 'coding', category: 'tech', title: 'Coding night', hours: 2, spots: 12, venueHint: 'Library or coworking space' },
  { interest: 'coffee', category: 'social', title: 'Coffee meetup', hours: 1, spots: 6, venueHint: 'A café you like' },
  { interest: 'networking', category: 'professional', title: 'Professional networking', hours: 2, spots: 20, venueHint: 'Café or brewery' },
  { interest: 'community-events', category: 'culture', title: 'Community event', hours: 2, spots: 30, venueHint: 'Park, library or community center' },
] as const;

/** Recurring activities: a series is created as independent occurrences, each joinable on its own. */
export const REPEAT_OPTIONS = [
  { id: 'week', label: 'Every week', days: 7 },
  { id: '2weeks', label: 'Every 2 weeks', days: 14 },
] as const;
export type RepeatEvery = (typeof REPEAT_OPTIONS)[number]['id'];
export const REPEAT_MAX_OCCURRENCES = 8;

/** A full activity keeps a short, first-come waitlist; a freed spot goes to the first person on it. */
export const ACTIVITY_WAITLIST_MAX = 50;

export const REACTIONS = [
  { id: 'like', emoji: '👍', label: 'Like' },
  { id: 'love', emoji: '❤️', label: 'Love' },
  { id: 'haha', emoji: '😄', label: 'Haha' },
  { id: 'wow', emoji: '😮', label: 'Wow' },
  { id: 'cheer', emoji: '🙌', label: 'Cheer' },
] as const;
export type ReactionType = (typeof REACTIONS)[number]['id'];
export const REACTION_IDS = REACTIONS.map((r) => r.id) as [ReactionType, ...ReactionType[]];

export const REPORT_REASONS = [
  { id: 'spam', label: 'Spam or scam' },
  { id: 'harassment', label: 'Harassment or bullying' },
  { id: 'hate', label: 'Hate or discrimination' },
  { id: 'impersonation', label: 'Impersonation or fake account' },
  { id: 'safety', label: 'Threat to someone’s safety' },
  { id: 'sexual', label: 'Sexual content' },
  { id: 'minor', label: 'May be under 18' },
  { id: 'privacy', label: 'Shares private information' },
  { id: 'other', label: 'Something else' },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['id'];
export const REPORT_REASON_IDS = REPORT_REASONS.map((r) => r.id) as [ReportReason, ...ReportReason[]];

export const RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'root', 'fewblocksaway', 'few_blocks_away', 'fewblocks', 'persistora', 'support', 'help', 'api',
  'www', 'mail', 'staff', 'moderator', 'mod', 'security', 'official', 'about', 'settings', 'login',
  'logout', 'signup', 'register', 'explore', 'circles', 'create', 'profile', 'privacy', 'terms', 'me',
  'null', 'undefined', 'system', 'team', 'trust', 'safety',
]);

export const LIMITS = {
  usernameMin: 3,
  usernameMax: 24,
  displayNameMax: 50,
  bioMax: 280,
  postMax: 2000,
  commentMax: 1000,
  titleMax: 100,
  descriptionMax: 4000,
  circleNameMax: 60,
  circleRulesMax: 10,
  interestsMax: 15,
  interestsMin: 1,
  hashtagsMax: 10,
  imagesPerPost: 4,
  imageBytesMax: 1_500_000,
  imageDimensionMax: 1600,
  participantsMax: 500,
  pageSizeMax: 50,
} as const;

/** Launch markets. Coordinates are public city-center points (not user data). */
export interface Place {
  id: string;
  name: string;
  region: string;
  country: string;
  lat: number;
  lng: number;
}

export const PLACES: readonly Place[] = [
  { id: 'us-nc-cary', name: 'Cary', region: 'NC', country: 'US', lat: 35.7915, lng: -78.7811 },
  { id: 'us-nc-morrisville', name: 'Morrisville', region: 'NC', country: 'US', lat: 35.8235, lng: -78.8256 },
  { id: 'us-nc-raleigh', name: 'Raleigh', region: 'NC', country: 'US', lat: 35.7796, lng: -78.6382 },
  { id: 'us-nc-durham', name: 'Durham', region: 'NC', country: 'US', lat: 35.994, lng: -78.8986 },
  { id: 'us-nc-apex', name: 'Apex', region: 'NC', country: 'US', lat: 35.7327, lng: -78.8503 },
  { id: 'us-nc-rtp', name: 'Research Triangle Park', region: 'NC', country: 'US', lat: 35.8992, lng: -78.8636 },
  { id: 'us-nc-chapel-hill', name: 'Chapel Hill', region: 'NC', country: 'US', lat: 35.9132, lng: -79.0558 },
  { id: 'us-nc-wake-forest', name: 'Wake Forest', region: 'NC', country: 'US', lat: 35.9799, lng: -78.5097 },
  { id: 'us-nc-holly-springs', name: 'Holly Springs', region: 'NC', country: 'US', lat: 35.6513, lng: -78.8336 },
  { id: 'us-nc-charlotte', name: 'Charlotte', region: 'NC', country: 'US', lat: 35.2271, lng: -80.8431 },
  { id: 'us-ny-new-york', name: 'New York', region: 'NY', country: 'US', lat: 40.7128, lng: -74.006 },
  { id: 'us-ca-san-francisco', name: 'San Francisco', region: 'CA', country: 'US', lat: 37.7749, lng: -122.4194 },
  { id: 'us-wa-seattle', name: 'Seattle', region: 'WA', country: 'US', lat: 47.6062, lng: -122.3321 },
  { id: 'us-tx-austin', name: 'Austin', region: 'TX', country: 'US', lat: 30.2672, lng: -97.7431 },
  { id: 'us-il-chicago', name: 'Chicago', region: 'IL', country: 'US', lat: 41.8781, lng: -87.6298 },
  { id: 'ca-on-toronto', name: 'Toronto', region: 'ON', country: 'CA', lat: 43.6532, lng: -79.3832 },
  { id: 'gb-london', name: 'London', region: 'England', country: 'GB', lat: 51.5072, lng: -0.1276 },
  { id: 'in-ka-bengaluru', name: 'Bengaluru', region: 'Karnataka', country: 'IN', lat: 12.9716, lng: 77.5946 },
  { id: 'in-tg-hyderabad', name: 'Hyderabad', region: 'Telangana', country: 'IN', lat: 17.385, lng: 78.4867 },
  { id: 'sg-singapore', name: 'Singapore', region: '', country: 'SG', lat: 1.3521, lng: 103.8198 },
  { id: 'au-nsw-sydney', name: 'Sydney', region: 'NSW', country: 'AU', lat: -33.8688, lng: 151.2093 },
  { id: 'de-be-berlin', name: 'Berlin', region: 'Berlin', country: 'DE', lat: 52.52, lng: 13.405 },
] as const;

export const placeById = new Map(PLACES.map((p) => [p.id, p]));

// ---- Beta launch -------------------------------------------------------------------------------

/** Where the invite-only beta opens first (see docs/launch/launch-plan.md). */
export const BETA_LAUNCH_AREAS = ['us-nc-morrisville', 'us-nc-cary'] as const;

/** Research Triangle areas that open next, one at a time, as local activity grows. */
export const TRIANGLE_NEXT_AREAS = [
  'us-nc-raleigh',
  'us-nc-durham',
  'us-nc-apex',
  'us-nc-rtp',
  'us-nc-chapel-hill',
  'us-nc-holly-springs',
  'us-nc-wake-forest',
] as const;

/** Areas a waitlist request can name. 'other' is for people outside the Triangle. */
export const WAITLIST_AREAS = [...BETA_LAUNCH_AREAS, ...TRIANGLE_NEXT_AREAS, 'other'] as const;
export type WaitlistArea = (typeof WAITLIST_AREAS)[number];

/** Beta metrics: smaller invite cohorts are reported as "fewer than 5", never as exact counts. */
export const BETA_METRICS_MIN_COHORT = 5;

/** Invite codes: lowercase letters and digits without look-alikes (no i, l, o, 0, 1). */
export const INVITE_CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const INVITE_CODE_LENGTH = 12;

// ---- Notifications -------------------------------------------------------------------------------

/**
 * What a member can switch on or off. `essential` categories always reach the in-app list
 * (they change plans someone already made); everything else follows the member's choice.
 * Email and browser push are opt-in per category and stay off until those channels are live.
 */
export const NOTIFICATION_CATEGORIES = [
  { id: 'plans', label: 'Changes to your plans', hint: 'Cancellations, new details, and spots opening up from a waitlist', essential: true },
  { id: 'reminders', label: 'Reminders', hint: 'The day before and two hours before something you’re going to', essential: false },
  { id: 'announcements', label: 'Organizer announcements', hint: 'Messages from the organizer of an activity you joined', essential: false },
  { id: 'organizer', label: 'Your activities', hint: 'When people join, leave or wait for something you host', essential: false },
  { id: 'comments', label: 'Comments and replies', hint: 'On your posts and activities, and replies to you', essential: false },
  { id: 'circles', label: 'Circles', hint: 'Join requests and approvals', essential: false },
  { id: 'social', label: 'Follows and reactions', hint: 'New followers and reactions to your posts', essential: false },
  { id: 'nearby', label: 'New near you', hint: 'At most once a week: new activities nearby that match your interests', essential: false },
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number]['id'] | 'safety';
export const NOTIFICATION_CATEGORY_IDS = NOTIFICATION_CATEGORIES.map((c) => c.id) as [
  (typeof NOTIFICATION_CATEGORIES)[number]['id'],
  ...(typeof NOTIFICATION_CATEGORIES)[number]['id'][],
];

/** Reminders go out this long before an activity starts. */
export const REMINDER_OFFSETS = [
  { id: 'day', hoursBefore: 24 },
  { id: 'soon', hoursBefore: 2 },
] as const;
export type ReminderKind = (typeof REMINDER_OFFSETS)[number]['id'];
