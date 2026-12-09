/**
 * Data model types for NoticeCheck.
 *
 * These mirror the tables in NOTICECHECK_SPEC.md section 9.3. In this build
 * they are plain TypeScript types backing an in-memory/fixture repository
 * (src/data/repo.ts) rather than real Supabase tables -- see
 * docs/BUILD_STATUS.md (to be written) for what still needs to be wired up to go live.
 */

export type USState = "FL" | "CA" | "TX" | "MA" | "NY";

export type MeetingType = "regular" | "special" | "emergency" | "any";

export type DayOfWeek =
  | "sunday"
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday";

/** One reading of a minimum-notice rule. Some states require trying more
 * than one reading when the statute itself is ambiguous (e.g. Texas
 * "business days", where it is unclear whether the posting day counts). */
export interface MinNotice {
  value: number;
  unit: "hours" | "business_days" | "calendar_days";
  /** Days excluded when counting business days. */
  exclude?: Array<"saturday" | "sunday" | "legal_holiday">;
  /** If true, the day the notice was posted counts as day 1. If false, the
   * clock starts the next day. If omitted, the statute does not say and the
   * engine must compute both readings and compare them (see evaluate.ts). */
  postingDayCounts?: boolean;
}

export interface TimingRule {
  meetingType: MeetingType;
  /** "fixed": a numeric deadline exists. "reasonable_no_number": the statute
   * uses a word like "reasonable" with no number, so the engine can only
   * ever return "Meets the rule" (loosely) or "Note", never "Possible
   * issue" -- see spec section 6.2 hard cases. */
  kind: "fixed" | "reasonable_no_number";
  minNotice?: MinNotice;
  /** NY-style rule: the fixed minNotice only applies when the meeting was
   * itself scheduled at least this many days ahead of the meeting date. */
  appliesOnlyIfScheduledAheadDays?: number;
  /** Whether the statute treats the body's own website as the legally
   * required posting place. If "no" or "unconfirmed", the engine returns
   * "Note" instead of "Possible issue" even when the website posting looks
   * late, because the site is not proof of where the law requires posting. */
  websiteIsLegalPostingPlace: "yes" | "no" | "unconfirmed";
  cite: string;
  citeUrl: string;
  advisoryNote?: string;
  /** Extra conditions for this rule to apply. A rule whose conditions are
   * not all known to be met is skipped (FL 1001.372(2)(c) school-board rule). */
  appliesWhen?: {
    bodyTypes?: BodyType[];
    meetingHeldAwayFromSuperintendentOffice?: true;
  };
}

export interface AgendaDetailRule {
  rule: string;
  description: string;
  cite: string;
  citeUrl?: string;
  approxWordLimit?: number;
}

export interface ClosedSessionRule {
  allowedPurposesCite: string;
  purposeCount: number;
  citeUrl?: string;
  requiresCitationOrAnnouncement: boolean;
  note?: string;
}

export interface RemedyInfo {
  description: string;
  cite: string;
  citeUrl?: string;
}

export interface RulePack {
  state: USState;
  law: string;
  lastVerified: string; // ISO date
  approvedBy?: string;
  timing: TimingRule[];
  agendaDetail: AgendaDetailRule;
  closedSession: ClosedSessionRule;
  remedy: RemedyInfo;
  /** Legal holidays this state's "legal_holiday" exclusion recognizes.
   * Simplified to US federal holidays for the pilot -- see docs/BUILD_STATUS.md. */
}

export type BodyType = "city_council" | "county_commission" | "school_board" | "other";
export type Platform = "legistar" | "civicplus" | "manual_fixture";

export interface Body {
  id: string;
  name: string;
  state: USState;
  type: BodyType;
  platform: Platform;
  sourceUrl: string;
  legistarClient?: string;
  timeZone: string; // IANA tz, e.g. "America/New_York"
}

export interface AgendaItem {
  id: string;
  text: string;
  isClosedSession?: boolean;
  statedClosedSessionReason?: string;
}

export interface Meeting {
  id: string;
  bodyId: string;
  start: string; // ISO datetime, in the body's local time zone offset
  meetingType: MeetingType;
  /** True only when the meeting itself appeared on a published calendar at
   * least 7 days before the meeting date (needed for NY's 72-hour rule). */
  scheduledAtLeastAWeekAhead?: boolean;
  /** FL school boards: true only when the record says the meeting is held
   * away from the superintendent's office (Fla. Stat. 1001.372(2)(c)). */
  heldAwayFromSuperintendentOffice?: boolean;
  sourceIds: Record<string, string>;
  items?: AgendaItem[];
}

export interface Notice {
  id: string;
  meetingId: string;
  version: number;
  url: string;
  sha256: string;
  firstSeen: string; // ISO datetime
  /** ISO datetime of the last poll that confirmed the notice was NOT online.
   * "" means unknown (e.g. the agenda was already up on the first poll);
   * evaluate.ts treats "" as an open-ended window start. */
  lastSeenAbsent: string;
  archiveUrl?: string;
  archiveTime?: string;
  rawText: string;
}

export type CheckKind = "timing" | "clarity" | "closed_session";
export type CheckResultWord = "meets_the_rule" | "note" | "possible_issue" | "cant_tell";

export interface CheckResult {
  id: string;
  noticeId: string;
  kind: CheckKind;
  result: CheckResultWord;
  ruleCite: string;
  ruleCiteUrl: string;
  ruleLastVerified: string;
  details: Record<string, unknown>;
  model?: string;
  promptVersion?: string;
  confidence?: "high" | "medium" | "low";
}

export type FlagStatus = "draft" | "approved" | "rejected" | "resolved";

export interface Flag {
  id: string;
  checkId: string;
  status: FlagStatus;
  publicText: string;
  createdAt: string;
  /** Set when a verified clerk's reply resolves the flag (F13). */
  resolvedAt?: string;
  resolvedByReplyId?: string;
}

export interface Review {
  id: string;
  flagId: string;
  reviewer: string;
  /** "edit_wording" records a wording change; it resets earlier approvals (F09). */
  decision: "approve" | "reject" | "cant_tell" | "edit_wording";
  reason?: string;
  /** The new public text, for edit_wording decisions. */
  newText?: string;
  createdAt: string;
}

export interface Reply {
  id: string;
  flagId: string;
  clerk: string;
  text: string;
  createdAt: string;
}

export interface Subscriber {
  id: string;
  email: string;
  confirmedAt?: string;
}

export interface Subscription {
  subscriberId: string;
  bodyId: string;
}

export interface Holiday {
  state: USState | "US";
  date: string; // ISO date
  name: string;
}

export interface AuditLogEntry {
  id: string;
  who: string;
  what: string;
  when: string;
}
