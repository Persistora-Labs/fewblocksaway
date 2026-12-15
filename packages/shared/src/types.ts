import type { ActivityCategory, NotificationCategory, ReactionType } from './constants';
import type { Settings } from './schemas';

/** Public views returned by the API. None of these carry cells, coordinates, emails or birth dates. */

export interface UserSummary {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface PublicProfile extends UserSummary {
  bio: string;
  interests: string[];
  areaLabel: string | null;
  joinedAt: string;
  followerCount: number;
  followingCount: number;
  isFollowing: boolean;
  isSelf: boolean;
  isBlocked: boolean;
  visibility: 'full' | 'limited';
}

export interface Me extends UserSummary {
  bio: string;
  interests: string[];
  areaLabel: string | null;
  hasLocation: boolean;
  onboarded: boolean;
  role: 'user' | 'admin';
  settings: Settings;
  followerCount: number;
  followingCount: number;
  createdAt: string;
}

export interface ActivityView {
  id: string;
  title: string;
  description: string;
  category: ActivityCategory;
  interests: string[];
  startsAt: string;
  endsAt: string | null;
  venueName: string;
  areaLabel: string;
  distance: string | null;
  maxParticipants: number;
  participantCount: number;
  commentCount: number;
  status: 'scheduled' | 'cancelled' | 'removed';
  organizer: UserSummary;
  circle: { id: string; name: string; slug: string } | null;
  joined: boolean;
  isOrganizer: boolean;
  /** The viewer is on this activity's waitlist (it was full when they asked). */
  waitlisted: boolean;
  waitlistCount: number;
  /** The viewer saved it ("Interested") to decide later. Saving tells nobody else. */
  saved: boolean;
  /** Set on every occurrence of a recurring activity; null for one-off activities. */
  series: { id: string; every: 'week' | '2weeks' } | null;
  createdAt: string;
  shareUrl: string;
  /** IANA zone the organizer planned in; times are shown in the viewer's own zone. */
  timeZone: string;
  /** The viewer co-organizes this activity (may edit, announce and take attendance). */
  isCohost: boolean;
  /** The viewer confirmed they went (their own, opt-in confirmation). */
  attended: boolean;
  /** Why discovery suggested it (Home "Recommended for you" only). */
  reasons?: string[];
}

export interface PostView {
  id: string;
  body: string;
  hashtags: string[];
  interests: string[];
  imageUrls: string[];
  author: UserSummary;
  areaLabel: string | null;
  distance: string | null;
  circle: { id: string; name: string; slug: string } | null;
  reactionCounts: Partial<Record<ReactionType, number>>;
  myReaction: ReactionType | null;
  commentCount: number;
  saved: boolean;
  createdAt: string;
  status: 'published' | 'removed' | 'hidden';
  shareUrl: string;
}

export interface CommentView {
  id: string;
  body: string;
  author: UserSummary;
  parentId: string | null;
  createdAt: string;
  removed: boolean;
}

export interface CircleView {
  id: string;
  slug: string;
  name: string;
  description: string;
  visibility: 'public' | 'private';
  interests: string[];
  rules: string[];
  areaLabel: string | null;
  distance: string | null;
  memberCount: number;
  membership: 'none' | 'pending' | 'member' | 'moderator' | 'owner';
  createdAt: string;
  shareUrl: string;
}

export interface PersonSuggestion extends UserSummary {
  bio: string;
  sharedInterests: string[];
  distance: string;
}

export type NotificationKind =
  | 'follow'
  | 'activity_join'
  | 'activity_leave'
  | 'activity_update'
  | 'activity_cancelled'
  | 'activity_reminder'
  | 'waitlist_joined'
  | 'waitlist_promoted'
  | 'announcement'
  | 'comment'
  | 'reply'
  | 'reaction'
  | 'circle_join'
  | 'nearby'
  | 'moderation';

export interface NotificationView {
  id: string;
  kind: NotificationKind;
  category: NotificationCategory;
  actor: UserSummary | null;
  text: string;
  link: string;
  createdAt: string;
  read: boolean;
}

export interface Page<T> {
  items: T[];
  cursor: string | null;
}

export interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
}

// ---- Beta access -------------------------------------------------------------------------------

/** 'invite': new accounts need an invite code (the beta). 'open': anyone can sign up. */
export type SignupMode = 'open' | 'invite';

export interface SignupStatus {
  mode: SignupMode;
}

export type InviteProblem = 'not_found' | 'expired' | 'used_up' | 'revoked';

export interface InviteCheck {
  valid: boolean;
  reason: InviteProblem | null;
}

/** Admin view of an invite code. */
export interface InviteView {
  code: string;
  label: string;
  maxUses: number;
  uses: number;
  status: 'active' | 'revoked';
  expiresAt: string;
  createdAt: string;
  /** Share link that pre-fills the code on the landing page. */
  url: string;
}

/** Admin view of a waitlist request. */
export interface WaitlistEntryView {
  id: string;
  email: string;
  area: string;
  createdAt: string;
  invitedAt: string | null;
}

/** The meaningful actions counted by the launch plan (docs/launch/launch-plan-v1.md). */
export type MeaningfulAction = 'activity_created' | 'activity_joined' | 'post_created' | 'comment_created' | 'circle_created' | 'circle_joined';

/**
 * Aggregate beta metrics for one week (GET /v1/admin/metrics). Counts only: no names, ids,
 * emails or locations. Team accounts (admins) are left out. Member counts and cohorts are as of
 * the end of the week. A group smaller than BETA_METRICS_MIN_COHORT shows null counts.
 */
export interface BetaMetrics {
  generatedAt: string;
  timezone: string;
  week: { start: string; end: string; label: string };
  members: {
    total: number;
    invited: number;
    onboarded: number;
    invitedOnboarded: number;
    invitedOnboardedWithAction: number;
    activated: number;
    teamExcluded: number;
    truncated: boolean;
  };
  thisWeek: { activeMembers: number; actions: Record<MeaningfulAction, number> };
  responses: {
    eligible: number;
    respondedWithin48h: number;
    share: number | null;
    awaitingWindow: number;
    medianHoursToFirstResponse: number | null;
  };
  /**
   * Activated members who took a meaningful action this week. byActivationWeek splits them by
   * the week they activated: the row with weeksAgo 4 is week-4 retention.
   */
  retention: {
    activatedBeforeWeek: number;
    activeThisWeek: number;
    byActivationWeek: Array<{ week: string; weeksAgo: number; activated: number | null; activeThisWeek: number | null }>;
  };
  cohorts: Array<{ label: string; accounts: number | null; onboarded: number | null; activated: number | null }>;
}
