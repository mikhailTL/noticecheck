/**
 * New York timing (N.Y. Public Officers Law 104), spec 6.1-6.3, feature F04.
 *
 * 104(1): meetings scheduled at least one week prior -> notice at least 72 hours
 *         before. Encoded as exact elapsed hours (no exclusions), so the local
 *         clock deadline moves by one hour across a DST change.
 * 104(2): scheduled less than a week prior -> "reasonable time", no number.
 * Spec 6.2: the app cannot know when a meeting was scheduled, so it returns
 *         Can't tell unless meeting.scheduledAtLeastAWeekAhead === true.
 * The website is not confirmed as the legal posting place, so a late posting
 * is a Note with details.downgradedFrom === "possible_issue".
 *
 * Every expected deadline below is hand-computed (meeting instant minus
 * 72 * 3600 s) and written as a literal UTC ISO string.
 */
import { describe, it, expect } from "vitest";
import { checkTiming, PHYSICAL_POSTING_NOTE } from "@/rules/evaluate";
import { loadRulePack } from "@/rules/loadPack";
import type { BodyType, CheckResultWord, Meeting, MeetingType, Notice } from "@/types";

const TZ = "America/New_York";
const CITE_104_1 = "N.Y. Public Officers Law 104(1)";
const PACK_LAW = "Open Meetings Law, N.Y. Public Officers Law art. 7, ss. 100-111";
const pack = loadRulePack("NY");

const notice = (firstSeen: string, lastSeenAbsent: string | null): Notice => ({
  id: "ny-n1",
  meetingId: "ny-m1",
  version: 1,
  url: "https://example.test/notice",
  sha256: "x",
  firstSeen,
  lastSeenAbsent: lastSeenAbsent ?? "",
  rawText: "",
} as Notice);

const meeting = (start: string, meetingType: MeetingType, weekAhead: boolean | undefined): Meeting => {
  const m: Meeting = { id: "ny-m1", bodyId: "ny-b1", start, meetingType, sourceIds: {} };
  if (weekAhead !== undefined) m.scheduledAtLeastAWeekAhead = weekAhead;
  return m;
};

type Row = {
  name: string;
  start: string;
  firstSeen: string;
  absent: string | null;
  type: MeetingType;
  /** Hand-computed 72-hour deadline (UTC ISO). */
  deadline: string;
  expected: CheckResultWord;
  /** Raw verdict before the website downgrade, when different. */
  raw?: CheckResultWord;
  ctx?: { bodyType?: BodyType };
};

function expectFixedRule(row: Row) {
  const r = checkTiming(notice(row.firstSeen, row.absent), meeting(row.start, row.type, true), pack, TZ, row.ctx ?? {});
  const d = r.details as any;
  expect(r.kind).toBe("timing");
  expect(r.result).toBe(row.expected);
  expect(r.ruleCite).toBe(CITE_104_1);
  expect(r.ruleCiteUrl).toMatch(/^https:\/\/opengovernment\.ny\.gov\//);
  expect(r.ruleLastVerified).toBe("2026-12-08");
  expect(d.physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
  expect(d.ruleKind).toBe("fixed");
  expect(d.readings).toHaveLength(1);
  expect(d.readings[0].deadline).toBe(row.deadline);
  expect(d.readings[0].verdict).toBe(row.raw ?? row.expected);
  if (row.raw === "possible_issue") {
    expect(d.downgradedFrom).toBe("possible_issue");
  } else {
    expect(d.downgradedFrom).toBeUndefined();
  }
}

// ---------------------------------------------------------------------------
// Base meeting: Tue 2026-06-16 19:00 EDT (23:00Z). Deadline: Sat 2026-06-13 19:00 EDT = 23:00Z.
// ---------------------------------------------------------------------------
const JUN_START = "2026-06-16T19:00:00-04:00";
const JUN_DL = "2026-06-13T23:00:00.000Z";

const juneRows = (type: MeetingType): Row[] => [
  { name: `${type}: posted 1 h before deadline`, start: JUN_START, firstSeen: "2026-06-13T18:00:00-04:00", absent: "2026-06-13T17:00:00-04:00", type, deadline: JUN_DL, expected: "meets_the_rule" },
  { name: `${type}: firstSeen exactly at deadline -> meets`, start: JUN_START, firstSeen: "2026-06-13T19:00:00-04:00", absent: "2026-06-13T18:00:00-04:00", type, deadline: JUN_DL, expected: "meets_the_rule" },
  { name: `${type}: firstSeen 1 s before deadline`, start: JUN_START, firstSeen: "2026-06-13T18:59:59-04:00", absent: "2026-06-13T17:59:59-04:00", type, deadline: JUN_DL, expected: "meets_the_rule" },
  { name: `${type}: posted a week early, lastSeenAbsent missing`, start: JUN_START, firstSeen: "2026-06-09T09:00:00-04:00", absent: null, type, deadline: JUN_DL, expected: "meets_the_rule" },
  { name: `${type}: lastSeenAbsent exactly at deadline -> raw possible issue, note`, start: JUN_START, firstSeen: "2026-06-13T20:00:00-04:00", absent: "2026-06-13T19:00:00-04:00", type, deadline: JUN_DL, expected: "note", raw: "possible_issue" },
  { name: `${type}: lastSeenAbsent 1 s after deadline -> note`, start: JUN_START, firstSeen: "2026-06-13T19:30:00-04:00", absent: "2026-06-13T19:00:01-04:00", type, deadline: JUN_DL, expected: "note", raw: "possible_issue" },
  { name: `${type}: posted the day before (24 h notice) -> note`, start: JUN_START, firstSeen: "2026-06-15T10:00:00-04:00", absent: "2026-06-15T09:00:00-04:00", type, deadline: JUN_DL, expected: "note", raw: "possible_issue" },
  { name: `${type}: deadline inside a 2 h window -> cant_tell`, start: JUN_START, firstSeen: "2026-06-13T20:00:00-04:00", absent: "2026-06-13T18:00:00-04:00", type, deadline: JUN_DL, expected: "cant_tell" },
  { name: `${type}: deadline inside a 2 s window -> cant_tell`, start: JUN_START, firstSeen: "2026-06-13T19:00:01-04:00", absent: "2026-06-13T18:59:59-04:00", type, deadline: JUN_DL, expected: "cant_tell" },
  { name: `${type}: late, lastSeenAbsent missing -> cant_tell`, start: JUN_START, firstSeen: "2026-06-15T10:00:00-04:00", absent: null, type, deadline: JUN_DL, expected: "cant_tell" },
];

describe("NY 104(1) 72-hour rule, meeting scheduled at least a week ahead", () => {
  it.each(juneRows("regular").map((r) => [r.name, r] as const))("%s", (_n, row) => expectFixedRule(row));
  it.each(juneRows("special").map((r) => [r.name, r] as const))("%s", (_n, row) => expectFixedRule(row));
  it.each(juneRows("emergency").map((r) => [r.name, r] as const))("%s", (_n, row) => expectFixedRule(row));
});

// ---------------------------------------------------------------------------
// Other dates, body types, offsets.
// ---------------------------------------------------------------------------
const miscRows: Row[] = [
  // Winter, EST. Mon 2026-01-12 18:30 EST = 23:30Z; minus 72 h = Fri 2026-01-09 23:30Z (18:30 EST).
  { name: "winter EST: posted Fri 18:30 exactly -> meets", start: "2026-01-12T18:30:00-05:00", firstSeen: "2026-01-09T18:30:00-05:00", absent: "2026-01-09T17:30:00-05:00", type: "regular", deadline: "2026-01-09T23:30:00.000Z", expected: "meets_the_rule" },
  { name: "winter EST: absent Fri 18:30 exactly -> note", start: "2026-01-12T18:30:00-05:00", firstSeen: "2026-01-09T19:30:00-05:00", absent: "2026-01-09T18:30:00-05:00", type: "special", deadline: "2026-01-09T23:30:00.000Z", expected: "note", raw: "possible_issue" },
  // UTC-offset inputs describing the same instants as the June base case.
  { name: "inputs given in Z: firstSeen == deadline -> meets", start: "2026-06-16T23:00:00Z", firstSeen: "2026-06-13T23:00:00Z", absent: "2026-06-13T22:00:00Z", type: "regular", deadline: JUN_DL, expected: "meets_the_rule" },
  // Weekend/holiday do not matter: hours rule has no exclusions. Mon 2026-07-06 10:00 EDT -> Fri 2026-07-03 10:00 EDT (14:00Z), across July 4.
  { name: "across July 4 weekend: no exclusions, Fri 10:00 deadline -> meets", start: "2026-07-06T10:00:00-04:00", firstSeen: "2026-07-03T09:45:00-04:00", absent: "2026-07-03T08:45:00-04:00", type: "regular", deadline: "2026-07-03T14:00:00.000Z", expected: "meets_the_rule", ctx: { bodyType: "school_board" } },
  { name: "across July 4 weekend: posted Fri 11:00 -> note", start: "2026-07-06T10:00:00-04:00", firstSeen: "2026-07-03T11:00:00-04:00", absent: "2026-07-03T10:00:00-04:00", type: "regular", deadline: "2026-07-03T14:00:00.000Z", expected: "note", raw: "possible_issue", ctx: { bodyType: "city_council" } },
  // Year boundary: Fri 2027-01-01 12:00 EST = 17:00Z -> Tue 2026-12-29 17:00Z.
  { name: "across new year: posted Mon 12-28 -> meets", start: "2027-01-01T12:00:00-05:00", firstSeen: "2026-12-28T16:00:00-05:00", absent: "2026-12-28T15:00:00-05:00", type: "special", deadline: "2026-12-29T17:00:00.000Z", expected: "meets_the_rule", ctx: { bodyType: "county_commission" } },
];

describe("NY 104(1) other dates and contexts", () => {
  it.each(miscRows.map((r) => [r.name, r] as const))("%s", (_n, row) => expectFixedRule(row));
});

// ---------------------------------------------------------------------------
// DST. Exact elapsed hours: the local-clock deadline shifts by one hour.
// ---------------------------------------------------------------------------
// Spring forward Sun 2026-03-08 02:00 EST -> 03:00 EDT.
//   Meeting Tue 2026-03-10 19:00 EDT = 23:00Z; minus 72 h = 2026-03-07 23:00Z = Sat 18:00 EST (not 19:00).
// Fall back Sun 2026-11-01 02:00 EDT -> 01:00 EST.
//   Meeting Tue 2026-11-03 19:00 EST = 2026-11-04 00:00Z; minus 72 h = 2026-11-01 00:00Z = Sat 10-31 20:00 EDT (not 19:00).
const SPR_START = "2026-03-10T19:00:00-04:00";
const SPR_DL = "2026-03-07T23:00:00.000Z";
const FALL_START = "2026-11-03T19:00:00-05:00";
const FALL_DL = "2026-11-01T00:00:00.000Z";

const dstRows: Row[] = [
  { name: "spring: firstSeen Sat 18:00 EST exactly -> meets", start: SPR_START, firstSeen: "2026-03-07T18:00:00-05:00", absent: "2026-03-07T17:00:00-05:00", type: "regular", deadline: SPR_DL, expected: "meets_the_rule" },
  { name: "spring: absent Sat 18:00 EST, first 18:30 -> note (a 19:00 wall-clock deadline would say meets)", start: SPR_START, firstSeen: "2026-03-07T18:30:00-05:00", absent: "2026-03-07T18:00:00-05:00", type: "regular", deadline: SPR_DL, expected: "note", raw: "possible_issue" },
  { name: "spring: absent 18:59, first 19:00 EST -> note", start: SPR_START, firstSeen: "2026-03-07T19:00:00-05:00", absent: "2026-03-07T18:59:00-05:00", type: "special", deadline: SPR_DL, expected: "note", raw: "possible_issue" },
  { name: "spring: window 17:30-18:30 EST straddles deadline -> cant_tell", start: SPR_START, firstSeen: "2026-03-07T18:30:00-05:00", absent: "2026-03-07T17:30:00-05:00", type: "emergency", deadline: SPR_DL, expected: "cant_tell" },
  // Meeting just after the gap: Sun 2026-03-08 03:30 EDT = 07:30Z; deadline Thu 2026-03-05 07:30Z = 02:30 EST.
  { name: "spring: meeting at 03:30 on the change night -> deadline Thu 02:30 EST", start: "2026-03-08T03:30:00-04:00", firstSeen: "2026-03-05T02:30:00-05:00", absent: "2026-03-05T01:30:00-05:00", type: "emergency", deadline: "2026-03-05T07:30:00.000Z", expected: "meets_the_rule" },
  { name: "fall: firstSeen Sat 19:30 EDT -> meets (a 19:00 wall-clock deadline would not)", start: FALL_START, firstSeen: "2026-10-31T19:30:00-04:00", absent: "2026-10-31T19:00:00-04:00", type: "regular", deadline: FALL_DL, expected: "meets_the_rule" },
  { name: "fall: firstSeen Sat 20:00 EDT exactly -> meets", start: FALL_START, firstSeen: "2026-10-31T20:00:00-04:00", absent: "2026-10-31T19:00:00-04:00", type: "special", deadline: FALL_DL, expected: "meets_the_rule" },
  { name: "fall: absent Sat 20:00 EDT exactly -> note", start: FALL_START, firstSeen: "2026-10-31T20:30:00-04:00", absent: "2026-10-31T20:00:00-04:00", type: "regular", deadline: FALL_DL, expected: "note", raw: "possible_issue" },
  { name: "fall: window 19:30-20:30 EDT straddles deadline -> cant_tell", start: FALL_START, firstSeen: "2026-10-31T20:30:00-04:00", absent: "2026-10-31T19:30:00-04:00", type: "emergency", deadline: FALL_DL, expected: "cant_tell" },
  // Ambiguous hour. Meeting Wed 2026-11-04 01:30 EST = 06:30Z; deadline 2026-11-01 06:30Z = the second 01:30 (EST).
  { name: "fall: first 01:30 EDT (earlier repeat of the hour) -> meets", start: "2026-11-04T01:30:00-05:00", firstSeen: "2026-11-01T01:45:00-04:00", absent: "2026-11-01T01:15:00-04:00", type: "regular", deadline: "2026-11-01T06:30:00.000Z", expected: "meets_the_rule" },
  { name: "fall: absent 01:30 EST (second repeat of the hour) -> note", start: "2026-11-04T01:30:00-05:00", firstSeen: "2026-11-01T01:45:00-05:00", absent: "2026-11-01T01:30:00-05:00", type: "regular", deadline: "2026-11-01T06:30:00.000Z", expected: "note", raw: "possible_issue" },
];

describe("NY 104(1) across DST changes (exact elapsed hours)", () => {
  it.each(dstRows.map((r) => [r.name, r] as const))("%s", (_n, row) => expectFixedRule(row));

  it("spring: notice hours are exact elapsed hours", () => {
    const r = checkTiming(notice("2026-03-07T18:00:00-05:00", "2026-03-07T17:00:00-05:00"), meeting(SPR_START, "regular", true), pack, TZ);
    expect((r.details as any).noticeHours).toEqual({ atLeast: 72, atMost: 73 });
  });
  it("fall: notice hours are exact elapsed hours", () => {
    const r = checkTiming(notice("2026-10-31T20:00:00-04:00", "2026-10-31T19:00:00-04:00"), meeting(FALL_START, "regular", true), pack, TZ);
    expect((r.details as any).noticeHours).toEqual({ atLeast: 72, atMost: 73 });
  });
});

// ---------------------------------------------------------------------------
// Not known to be scheduled a week ahead -> Can't tell (spec 6.2), whatever the timing.
// ---------------------------------------------------------------------------
type FlagRow = [name: string, type: MeetingType, flag: boolean | undefined, firstSeen: string, absent: string | null];
const flagRows: FlagRow[] = [
  ["regular, flag undefined, posted 10 days early", "regular", undefined, "2026-06-06T09:00:00-04:00", "2026-06-06T08:00:00-04:00"],
  ["regular, flag false, posted 10 days early", "regular", false, "2026-06-06T09:00:00-04:00", "2026-06-06T08:00:00-04:00"],
  ["regular, flag undefined, posted 2 h before meeting", "regular", undefined, "2026-06-16T17:00:00-04:00", "2026-06-16T16:00:00-04:00"],
  ["regular, flag false, posted 2 h before meeting", "regular", false, "2026-06-16T17:00:00-04:00", "2026-06-16T16:00:00-04:00"],
  ["special, flag undefined, absent at deadline", "special", undefined, "2026-06-13T20:00:00-04:00", "2026-06-13T19:00:00-04:00"],
  ["special, flag false, firstSeen at deadline", "special", false, "2026-06-13T19:00:00-04:00", "2026-06-13T18:00:00-04:00"],
  ["emergency, flag undefined, posted 30 min before", "emergency", undefined, "2026-06-16T18:30:00-04:00", null],
  ["emergency, flag false, posted 30 min before", "emergency", false, "2026-06-16T18:30:00-04:00", "2026-06-16T18:00:00-04:00"],
];

describe("NY: scheduled-a-week-ahead not confirmed -> cant_tell", () => {
  it.each(flagRows)("%s", (_n, type, flag, firstSeen, absent) => {
    const r = checkTiming(notice(firstSeen, absent), meeting(JUN_START, type, flag), pack, TZ);
    const d = r.details as any;
    expect(r.result).toBe("cant_tell");
    expect(r.ruleCite).toBe(CITE_104_1);
    expect(d.readings).toEqual([]);
    expect(d.downgradedFrom).toBeUndefined();
    expect(d.physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
    expect(d.reason).toMatch(/7 days ahead/);
  });
});

// ---------------------------------------------------------------------------
// Bad or inconsistent records.
// ---------------------------------------------------------------------------
describe("NY: bad records -> cant_tell with the pack-level cite", () => {
  it.each([
    ["lastSeenAbsent after firstSeen (inconsistent window)", "2026-06-13T18:00:00-04:00", "2026-06-13T19:00:00-04:00", true],
    ["inconsistent window, flag false", "2026-06-10T18:00:00-04:00", "2026-06-11T18:00:00-04:00", false],
    ["firstSeen missing", "", "2026-06-13T18:00:00-04:00", true],
    ["firstSeen unreadable", "not-a-date", null, true],
  ] as const)("%s", (_n, firstSeen, absent, flag) => {
    const r = checkTiming(notice(firstSeen, absent), meeting(JUN_START, "regular", flag), pack, TZ);
    const d = r.details as any;
    expect(r.result).toBe("cant_tell");
    expect(r.ruleCite).toBe(PACK_LAW);
    expect(d.readings).toEqual([]);
    expect(d.physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
  });

  it("meeting start unreadable -> cant_tell", () => {
    const r = checkTiming(notice("2026-06-13T18:00:00-04:00", null), meeting("garbage", "regular", true), pack, TZ);
    expect(r.result).toBe("cant_tell");
    expect(r.ruleCite).toBe(PACK_LAW);
    expect((r.details as any).physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
  });
});
