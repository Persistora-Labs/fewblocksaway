import type { Key } from './table';

/**
 * Single-table key design. Every key shape lives here so access patterns stay reviewable.
 * See docs/architecture/data-model.md for the access-pattern table these support.
 *
 * Index usage:
 *   gsi1  fine geo partitions     GEO4#<TYPE>#<geohash4>      sk: time#id
 *   gsi2  coarse geo partitions   GEO3#<TYPE>#<geohash3>      sk: time#id
 *   gsi3  per-user lists          USER#<uid>#<LIST>           sk: time#id
 *   gsi4  global streams/queues   GLOBAL#<TYPE>#<bucket>, REPORTS#OPEN, CIRCLES#ALL, INVITES#ALL, WAITLIST#ALL, MEMBERS#ALL
 *   gsi5  per-circle lists        CIRCLE#<id>#POSTS|ACTS      sk: time#id
 */

const k = (pk: string, sk: string): Key => ({ pk, sk });

/** A key range end for "all sort keys that start with prefix". */
export const prefixEnd = (prefix: string) => `${prefix}￿`;

export const keys = {
  user: (uid: string) => k(`USER#${uid}`, 'PROFILE'),
  userPrivate: (uid: string) => k(`USER#${uid}`, 'PRIVATE'),
  identity: (provider: string, subject: string) => k(`IDP#${provider}#${subject}`, 'IDP'),
  username: (name: string) => k(`USERNAME#${name.toLowerCase()}`, 'USERNAME'),
  follow: (follower: string, followee: string) => k(`USER#${follower}`, `FOLLOWS#${followee}`),
  block: (blocker: string, blocked: string) => k(`USER#${blocker}`, `BLOCK#${blocked}`),
  save: (uid: string, postId: string) => k(`USER#${uid}`, `SAVE#${postId}`),
  saveActivity: (uid: string, activityId: string) => k(`USER#${uid}`, `SAVEACT#${activityId}`),
  notification: (uid: string, id: string) => k(`USER#${uid}`, `NOTIF#${id}`),

  activity: (id: string) => k(`ACT#${id}`, 'META'),
  participant: (activityId: string, uid: string) => k(`ACT#${activityId}`, `MEMBER#${uid}`),
  /** Listed on gsi3 under USER#<uid>#WAITLIST so account deletion can find and remove it. */
  activityWaitlist: (activityId: string, uid: string) => k(`ACT#${activityId}`, `WAIT#${uid}`),

  post: (id: string) => k(`POST#${id}`, 'META'),
  reaction: (postId: string, uid: string) => k(`POST#${postId}`, `REACT#${uid}`),

  comment: (parentPk: string, id: string) => k(parentPk, `COMMENT#${id}`),

  circle: (id: string) => k(`CIRCLE#${id}`, 'META'),
  circleSlug: (slug: string) => k(`SLUG#${slug}`, 'SLUG'),
  circleMember: (circleId: string, uid: string) => k(`CIRCLE#${circleId}`, `MEMBER#${uid}`),

  report: (id: string) => k(`REPORT#${id}`, 'META'),
  reportBy: (targetType: string, targetId: string, reporter: string) =>
    k(`REPORTED#${targetType}#${targetId}`, `BY#${reporter}`),

  tag: (tag: string, postId: string) => k(`TAG#${tag}`, postId),
  topic: (interest: string, month: string, postId: string) => k(`TOPIC#${interest}#${month}`, postId),
  token: (type: string, token: string, id: string) => k(`TOK#${type}#${token.slice(0, 2)}`, `${token}#${id}`),

  invite: (code: string) => k(`INVITE#${code}`, 'INVITE'),
  /** id is a salted hash of the normalized email, so the address never appears in a key. */
  waitlist: (id: string) => k(`WAITLIST#${id}`, 'WAITLIST'),

  rate: (bucket: string, subject: string, window: string) => k(`RL#${bucket}#${subject}`, window),
  idempotency: (uid: string, key: string) => k(`IDEM#${uid}#${key}`, 'IDEM'),
  audit: (day: string, id: string) => k(`AUDIT#${day}`, id),

  /** Aggregate counters (domain/counters.ts): numbers only, never member ids. */
  statsDay: (day: string) => k(`STATS#${day}`, 'DAY'),
  statsMonth: (month: string) => k(`STATS#${month}`, 'MONTH'),
  statsCity: (month: string, label: string) => k(`STATS#${month}`, `CITY#${label.toLowerCase()}`),
  statsTotal: () => k('STATS#TOTAL', 'ALL'),

  /** Organizer announcements on an activity, newest last. */
  announcement: (activityId: string, id: string) => k(`ACT#${activityId}`, `ANN#${id}`),
  /** A participant's own "I went" confirmation (attendance is opt-in by the participant). */
  attendance: (activityId: string, uid: string) => k(`ACT#${activityId}`, `ATTEND#${uid}`),

  /** Circle invite links: the code is the secret; listed per circle for its moderators. */
  circleInvite: (code: string) => k(`CINVITE#${code}`, 'CINVITE'),
};

export const geoPk = {
  fine: (type: 'ACT' | 'POST' | 'CIRCLE' | 'PERSON', cell: string) => `GEO4#${type}#${cell.slice(0, 4)}`,
  coarse: (type: 'ACT' | 'POST' | 'CIRCLE', cell: string) => `GEO3#${type}#${cell.slice(0, 3)}`,
};

export const listPk = (uid: string, list: string) => `USER#${uid}#${list}`;
export const circleListPk = (circleId: string, list: 'POSTS' | 'ACTS') => `CIRCLE#${circleId}#${list}`;
export const globalPostsPk = (day: string) => `GLOBAL#POST#${day}`;
export const globalActsPk = (month: string) => `GLOBAL#ACT#${month}`;
export const OPEN_REPORTS_PK = 'REPORTS#OPEN';
export const ALL_CIRCLES_PK = 'CIRCLES#ALL';
/** gsi4 lists for the admin beta tools: invites newest first, the waitlist oldest first. */
export const ALL_INVITES_PK = 'INVITES#ALL';
export const WAITLIST_PK = 'WAITLIST#ALL';
/** gsi4 on each account's PRIVATE item, by sign-up time: lets the admin metrics find members without a scan. */
export const MEMBERS_PK = 'MEMBERS#ALL';
/** gsi4: in-app beta feedback, newest first, for admins. */
export const FEEDBACK_PK = 'FEEDBACK#ALL';
