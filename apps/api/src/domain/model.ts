import type { ActivityCategory, NotificationPrefs, Settings } from '@fewblocksaway/shared';
import type { Item } from '../store/table';

/** Stored item shapes. These never leave the API as-is: views.ts converts them. */

export interface UserItem extends Item {
  type: 'user';
  id: string;
  username: string;
  displayName: string;
  bio: string;
  avatarKey: string | null;
  interests: string[];
  areaLabel: string | null;
  /** Private, precision 6. Only ever used as this user's own query origin. */
  cell: string | null;
  status: 'active' | 'suspended' | 'deleted';
  role: 'user' | 'admin';
  onboarded: boolean;
  settings: Settings;
  followerCount: number;
  followingCount: number;
  createdAt: string;
  notificationsReadAt?: string;
  /** Per-category notification choices; defaults apply where missing (domain/notifications.ts). */
  notifyPrefs?: NotificationPrefs;
  /** When the weekly "new near you" summary was last considered (at most one a week). */
  nearbyDigestAt?: string;
  /** Last UTC day and month with an authenticated request: feeds the active-member counters. */
  lastActiveDay?: string;
  lastActiveMonth?: string;
  tokens?: string[];
  /**
   * Set by the deletion tombstone (status 'deleted') and cleared by the final purge write.
   * While set, the account is listed under PENDING_PURGES_PK (gsi3) and its data is still
   * being removed.
   */
  purgeRequestedAt?: string;
}

export interface PrivateItem extends Item {
  type: 'private';
  uid: string;
  provider: string;
  subject: string;
  email?: string;
  ageVerified: boolean;
  termsAcceptedAt?: string;
  termsVersion?: string;
  /** Account that referred this one (from a ?ref= share link), for growth attribution only. */
  referredBy?: string;
  /** Invite code used to create the account during the invite-only beta (cohort attribution). */
  inviteCode?: string;
}

export interface InviteItem extends Item {
  type: 'invite';
  code: string;
  label: string;
  maxUses: number;
  uses: number;
  status: 'active' | 'revoked';
  expiresAt: string;
  createdBy: string;
  createdAt: string;
  /** Set when the invite was issued for one waitlist request. */
  waitlistId?: string;
}

/**
 * A request to join the beta. Holds the minimum needed to send an invite: the email, the area
 * and when consent was given. Expires (TTL) a year after the request.
 */
export interface WaitlistItem extends Item {
  type: 'waitlist';
  id: string;
  email: string;
  area: string;
  consentAt: string;
  createdAt: string;
  invitedAt?: string;
  inviteCode?: string;
  ttl: number;
}

export interface ActivityItem extends Item {
  type: 'activity';
  id: string;
  title: string;
  description: string;
  category: ActivityCategory;
  interests: string[];
  startsAt: string;
  endsAt: string | null;
  venueName: string;
  areaLabel: string;
  cell: string;
  /** True when the location defaulted to the organizer's area rather than a chosen venue. */
  approxLocation?: boolean;
  maxParticipants: number;
  /** The organizer's IANA zone at creation. Missing on older items: America/New_York. */
  timeZone?: string;
  participantCount: number;
  /** Co-organizers: may edit, announce and take attendance, but not cancel or add co-organizers. */
  cohostIds?: string[];
  /** Participants who confirmed they went (their own choice; see modules/organizer.ts). */
  attendedCount?: number;
  reachedTwoAt?: string;
  cancelledAt?: string;
  /** People waiting for a spot (ACT#<id> / WAIT#<uid> items). Missing on older items: 0. */
  waitlistCount?: number;
  /** Shared by every occurrence of a recurring activity. */
  seriesId?: string;
  seriesEvery?: 'week' | '2weeks';
  commentCount: number;
  status: 'scheduled' | 'cancelled' | 'removed' | 'hidden';
  organizerId: string;
  circleId: string | null;
  visibility: 'public' | 'circle';
  createdAt: string;
  tokens: string[];
}

export interface PostItem extends Item {
  type: 'post';
  id: string;
  authorId: string;
  body: string;
  bodyHash: string;
  hashtags: string[];
  interests: string[];
  imageKeys: string[];
  /** Precision 5 (area), or null when the author posted without location. */
  cell: string | null;
  areaLabel: string | null;
  circleId: string | null;
  visibility: 'public' | 'circle';
  status: 'published' | 'hidden' | 'removed';
  /** Per-type counters are top-level attributes (rc_like, rc_love, ...) so ADD stays atomic. */
  reactionTotal: number;
  commentCount: number;
  createdAt: string;
}

/** A place on a full activity's waitlist. First come, first served by `joinedAt`. */
export interface WaitlistEntryItem extends Item {
  type: 'activity_waitlist';
  activityId: string;
  uid: string;
  joinedAt: string;
}

export interface CommentItem extends Item {
  type: 'comment';
  id: string;
  parentType: 'post' | 'activity';
  parentId: string;
  authorId: string;
  body: string;
  replyTo: string | null;
  status: 'published' | 'hidden' | 'removed';
  createdAt: string;
}

export interface CircleItem extends Item {
  type: 'circle';
  id: string;
  slug: string;
  name: string;
  description: string;
  visibility: 'public' | 'private';
  interests: string[];
  rules: string[];
  cell: string | null;
  areaLabel: string | null;
  memberCount: number;
  ownerId: string;
  status: 'active' | 'archived' | 'removed' | 'hidden';
  createdAt: string;
  tokens: string[];
}

export interface MemberItem extends Item {
  type: 'circle_member';
  circleId: string;
  uid: string;
  role: 'owner' | 'moderator' | 'member';
  status: 'active' | 'pending';
  joinedAt: string;
}

export interface ReportItem extends Item {
  type: 'report';
  id: string;
  reporterId: string;
  targetType: 'user' | 'post' | 'comment' | 'activity' | 'circle';
  targetId: string;
  targetOwnerId: string | null;
  reason: string;
  details: string;
  status: 'open' | 'resolved';
  resolution?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  createdAt: string;
}
