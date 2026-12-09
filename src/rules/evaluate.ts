/**
 * Timing check (spec 6.1/6.2, feature F04). Pure code, no AI.
 *
 * Posting window = (lastSeenAbsent, firstSeen]: the notice went up somewhere
 * in it. For each deadline reading:
 *   firstSeen <= deadline            -> meets_the_rule
 *   lastSeenAbsent >= deadline       -> possible_issue
 *   otherwise (deadline inside)      -> cant_tell
 * Readings that disagree -> cant_tell.
 *
 * Hard cases:
 *  - "reasonable" rules with no number (FL, NY <1 week, MA emergency) -> note only.
 *  - NY 72h rule only when meeting.scheduledAtLeastAWeekAhead === true; else cant_tell.
 *  - websiteIsLegalPostingPlace !== "yes" downgrades possible_issue -> note
 *    (details.downgradedFrom records the raw result).
 *  - every result carries the physical-posting caveat.
 */
import type { BodyType, CheckResult, CheckResultWord, Meeting, Notice, RulePack, TimingRule } from "@/types";
import { computeDeadline } from "./deadline";

export const PHYSICAL_POSTING_NOTE =
  "NoticeCheck can only see the website, not any physical bulletin board where the notice may also have been posted.";

export interface TimingContext {
  bodyType?: BodyType;
}

export interface ReadingVerdict {
  label: string;
  deadline: string;
  verdict: CheckResultWord;
}

export interface TimingDetails {
  ruleKind?: TimingRule["kind"];
  meetingStart: string;
  window: { lastSeenAbsent: string | null; firstSeen: string };
  readings: ReadingVerdict[];
  /** Hours between posting and the meeting: [at least, at most]. at most is null if lastSeenAbsent is unknown. */
  noticeHours: { atLeast: number; atMost: number | null };
  downgradedFrom?: CheckResultWord;
  reason: string;
  advisoryNote?: string;
  physicalPostingNote: string;
}

function parseDate(s: string | undefined | null): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function ruleApplies(rule: TimingRule, meeting: Meeting, ctx: TimingContext): boolean {
  const w = rule.appliesWhen;
  if (!w) return true;
  if (w.bodyTypes && (!ctx.bodyType || !w.bodyTypes.includes(ctx.bodyType))) return false;
  if (w.meetingHeldAwayFromSuperintendentOffice && meeting.heldAwayFromSuperintendentOffice !== true) return false;
  return true;
}

/** Candidate rules in priority order: exact meeting type before "any", fixed before reasonable. */
export function candidateRules(meeting: Meeting, pack: RulePack, ctx: TimingContext = {}): TimingRule[] {
  const rank = (r: TimingRule) => (r.meetingType === meeting.meetingType ? 0 : 2) + (r.kind === "fixed" ? 0 : 1);
  return pack.timing
    .filter((r) => r.meetingType === meeting.meetingType || r.meetingType === "any")
    .filter((r) => ruleApplies(r, meeting, ctx))
    .sort((a, b) => rank(a) - rank(b));
}

export function checkTiming(
  notice: Notice,
  meeting: Meeting,
  pack: RulePack,
  tz: string,
  ctx: TimingContext = {},
): CheckResult {
  const start = parseDate(meeting.start);
  const firstSeen = parseDate(notice.firstSeen);
  const absent = parseDate(notice.lastSeenAbsent);

  const base = {
    id: `${notice.id}:timing`,
    noticeId: notice.id,
    kind: "timing" as const,
    ruleLastVerified: pack.lastVerified,
  };

  const result = (
    word: CheckResultWord,
    rule: TimingRule | undefined,
    details: Omit<TimingDetails, "physicalPostingNote">,
  ): CheckResult => ({
    ...base,
    result: word,
    ruleCite: rule?.cite ?? pack.law,
    ruleCiteUrl: rule?.citeUrl ?? "",
    details: { ...details, physicalPostingNote: PHYSICAL_POSTING_NOTE },
  });

  if (!start || !firstSeen) {
    return result("cant_tell", undefined, {
      meetingStart: meeting.start,
      window: { lastSeenAbsent: notice.lastSeenAbsent || null, firstSeen: notice.firstSeen },
      readings: [],
      noticeHours: { atLeast: NaN, atMost: null },
      reason: "The meeting time or the first-seen time is missing or unreadable.",
    });
  }

  const hours = (d: Date) => (start.getTime() - d.getTime()) / 3_600_000;
  const common = {
    meetingStart: start.toISOString(),
    window: { lastSeenAbsent: absent ? absent.toISOString() : null, firstSeen: firstSeen.toISOString() },
    noticeHours: { atLeast: hours(firstSeen), atMost: absent ? hours(absent) : null },
  };

  if (absent && absent.getTime() > firstSeen.getTime()) {
    return result("cant_tell", undefined, {
      ...common,
      readings: [],
      reason: "The record is inconsistent: the notice was last seen absent after it was first seen.",
    });
  }

  const rules = candidateRules(meeting, pack, ctx);
  const rule = rules[0];
  if (!rule) {
    return result("cant_tell", undefined, {
      ...common,
      readings: [],
      reason: `No ${pack.state} timing rule covers a meeting of type "${meeting.meetingType}".`,
    });
  }

  if (rule.appliesOnlyIfScheduledAheadDays !== undefined && meeting.scheduledAtLeastAWeekAhead !== true) {
    return result("cant_tell", rule, {
      ...common,
      ruleKind: rule.kind,
      readings: [],
      advisoryNote: rule.advisoryNote,
      reason: `The fixed rule applies only to meetings scheduled at least ${rule.appliesOnlyIfScheduledAheadDays} days ahead, and NoticeCheck cannot confirm when this meeting was scheduled.`,
    });
  }

  if (rule.kind === "reasonable_no_number") {
    return result("note", rule, {
      ...common,
      ruleKind: rule.kind,
      readings: [],
      advisoryNote: rule.advisoryNote,
      reason: `${pack.state} requires reasonable notice with no fixed number, so NoticeCheck reports the notice given and does not judge it.`,
    });
  }

  const readings: ReadingVerdict[] = computeDeadline(start, rule, tz, pack.state).map((r) => {
    let verdict: CheckResultWord;
    if (firstSeen.getTime() <= r.deadline.getTime()) verdict = "meets_the_rule";
    else if (absent && absent.getTime() >= r.deadline.getTime()) verdict = "possible_issue";
    else verdict = "cant_tell";
    return { label: r.readingLabel, deadline: r.deadline.toISOString(), verdict };
  });

  const words = new Set(readings.map((r) => r.verdict));
  let word: CheckResultWord = words.size === 1 ? readings[0]!.verdict : "cant_tell";
  let reason: string;
  if (words.size > 1) reason = "The rule can be counted more than one way, and the readings give different answers.";
  else if (word === "meets_the_rule") reason = "The notice was online before the deadline.";
  else if (word === "possible_issue") reason = "The notice first appeared online after the deadline.";
  else reason = "The deadline falls inside the window when the notice appeared, so the posting time cannot be pinned down.";

  let downgradedFrom: CheckResultWord | undefined;
  if (word === "possible_issue" && rule.websiteIsLegalPostingPlace !== "yes") {
    downgradedFrom = word;
    word = "note";
    reason += ` The website is ${rule.websiteIsLegalPostingPlace === "no" ? "not" : "not confirmed as"} the legal posting place, so this is a Note, not a Possible issue.`;
  }

  return result(word, rule, {
    ...common,
    ruleKind: rule.kind,
    readings,
    downgradedFrom,
    advisoryNote: rule.advisoryNote,
    reason,
  });
}
