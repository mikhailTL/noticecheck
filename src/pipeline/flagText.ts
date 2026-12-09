/**
 * Plain-language public text for a draft timing flag (spec 5.2, 5.3, F08).
 *
 * Wording rules (spec 5.2): describe the notice, never people; never use the
 * words "violation", "illegal" or "broke the law"; every text carries the
 * physical-posting caveat and says the body may reply. All times are shown in
 * the body's own time zone via Intl.DateTimeFormat.
 */
import type { CheckResult, CheckResultWord, MinNotice, RulePack, TimingRule, USState } from "@/types";
import { PHYSICAL_POSTING_NOTE, type TimingDetails } from "@/rules/evaluate";

const STATE_NAMES: Record<USState, string> = {
  FL: "Florida",
  CA: "California",
  TX: "Texas",
  MA: "Massachusetts",
  NY: "New York",
};

export const RESULT_WORDS: Record<CheckResultWord, string> = {
  meets_the_rule: "Meets the rule",
  note: "Note",
  possible_issue: "Possible issue",
  cant_tell: "Can't tell",
};

/** Words that must never appear in app copy (spec 5.2). */
export const FORBIDDEN_WORDS = ["violation", "illegal", "broke the law"] as const;

export interface FlagTextInput {
  check: CheckResult;
  pack: RulePack;
  /** The rule the check used, when known (for the "requires ..." sentence). */
  rule?: TimingRule;
  timeZone: string;
}

function parts(d: Date, timeZone: string) {
  const day = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", month: "long", day: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).format(d);
  const tzName =
    new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
      .formatToParts(d)
      .find((p) => p.type === "timeZoneName")?.value ?? timeZone;
  return { day, time, tzName };
}

function sameLocalDay(a: Date, b: Date, timeZone: string): boolean {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return f.format(a) === f.format(b);
}

function fmtHours(h: number): string {
  const r = Math.round(h * 10) / 10;
  const s = Number.isInteger(r) ? String(r) : r.toFixed(1);
  return `${s} ${r === 1 ? "hour" : "hours"}`;
}

const UNIT_WORDS: Record<MinNotice["unit"], [string, string]> = {
  hours: ["hour", "hours"],
  business_days: ["business day", "business days"],
  calendar_days: ["day", "days"],
};

const EXCLUDE_WORDS: Record<NonNullable<MinNotice["exclude"]>[number], string> = {
  saturday: "Saturdays",
  sunday: "Sundays",
  legal_holiday: "legal holidays",
};

function joinList(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  if (xs.length === 2) return `${xs[0]} and ${xs[1]}`;
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

function ruleSentence(state: USState, rule: TimingRule | undefined, cite: string): string {
  const name = STATE_NAMES[state];
  const mn = rule?.minNotice;
  if (rule?.kind === "fixed" && mn) {
    const unit = UNIT_WORDS[mn.unit][mn.value === 1 ? 0 : 1];
    let s = `${name} requires notice at least ${mn.value} ${unit} before the meeting`;
    // Business days already exclude weekends by definition; name exclusions only for hour/day counts.
    if (mn.exclude?.length && mn.unit !== "business_days") {
      s += `, not counting ${joinList(mn.exclude.map((e) => EXCLUDE_WORDS[e]))}`;
    }
    return `${s} (${cite}).`;
  }
  if (rule?.kind === "reasonable_no_number") {
    return `${name} requires reasonable notice, with no fixed number of hours (${cite}).`;
  }
  return `The ${name} rule is in ${cite}.`;
}

/** Builds the public wording for a draft flag from a timing check. */
export function buildFlagText({ check, pack, rule, timeZone }: FlagTextInput): string {
  const d = check.details as unknown as TimingDetails;
  const word = RESULT_WORDS[check.result];
  const out: string[] = [];

  const start = new Date(d.meetingStart);
  const first = new Date(d.window.firstSeen);
  // "" (Notice encoding) and null (check details encoding) both mean the window start is unknown.
  const rawAbsent = d.window.lastSeenAbsent;
  const absentKnown = rawAbsent !== null && rawAbsent !== undefined && rawAbsent !== "";
  const absent = absentKnown ? new Date(rawAbsent) : null;
  const s = parts(start, timeZone);
  const f = parts(first, timeZone);

  let seen: string;
  if (absent !== null) {
    const a = parts(absent, timeZone);
    seen = sameLocalDay(absent, first, timeZone)
      ? `on ${f.day} between ${a.time} and ${f.time}`
      : `between ${a.day} at ${a.time} and ${f.day} at ${f.time}`;
  } else {
    seen = `by ${f.day} at ${f.time}; when it first went up is not known, because no earlier check saw it missing`;
  }
  out.push(
    `${word}: this agenda for a ${s.day} ${s.time} meeting was first seen online ${seen} (${s.tzName}).`,
  );

  const { atLeast, atMost } = d.noticeHours;
  if (Number.isFinite(atLeast)) {
    out.push(
      atMost !== null && Number.isFinite(atMost)
        ? `That is at most ${fmtHours(atMost)} of notice on the clock, and at least ${fmtHours(atLeast)}.`
        : `That is at least ${fmtHours(atLeast)} of notice on the clock.`,
    );
  }

  out.push(ruleSentence(pack.state, rule, check.ruleCite));
  if (d.reason) out.push(d.reason);
  out.push(PHYSICAL_POSTING_NOTE);
  out.push("The body may reply.");

  const text = out.join(" ");
  const lower = text.toLowerCase();
  for (const w of FORBIDDEN_WORDS) {
    if (lower.includes(w)) throw new Error(`Flag text must not contain "${w}"`);
  }
  return text;
}
