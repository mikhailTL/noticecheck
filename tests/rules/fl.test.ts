/**
 * Florida timing checks (spec 6.1-6.3, feature F04).
 *
 * Every expected value below is hand-computed from the statutes, not copied
 * from engine output.
 *
 * - Fla. Stat. 286.011(1): "reasonable notice", no number. Result is always
 *   "note"; the AG's suggested 7 days must never produce a possible_issue.
 * - Fla. Stat. 1001.372(2)(c): school board meeting (any type) held away from
 *   the superintendent's office -> 2 calendar days, website is the legal
 *   posting place. The statute does not say whether the posting day counts,
 *   so there are two readings:
 *     lenient = end of the 2nd calendar day before the meeting date
 *               (local midnight starting the 1st day before),
 *     strict  = start of that 2nd day (local midnight; 24 wall-clock hours
 *               earlier, which is 23 or 25 real hours across a DST change).
 *   Example: Wed meeting -> lenient Tue 00:00, strict Mon 00:00.
 *   Each reading: firstSeen <= deadline -> meets; lastSeenAbsent >= deadline
 *   -> possible_issue; else cant_tell. Readings disagree -> cant_tell.
 *
 * Time zone America/New_York: EST = -05:00, EDT = -04:00.
 * 2026 DST: starts Sun 2026-03-08 02:00 EST, ends Sun 2026-11-01 02:00 EDT.
 */
import { describe, it, expect } from "vitest";
import { checkTiming, PHYSICAL_POSTING_NOTE } from "@/rules/evaluate";
import { loadRulePack } from "@/rules/loadPack";
import type { BodyType, Meeting, MeetingType, Notice } from "@/types";

const TZ = "America/New_York";
const FL = loadRulePack("FL");
const GENERAL_CITE = "Fla. Stat. 286.011(1)";
const SCHOOL_CITE = "Fla. Stat. 1001.372(2)(c)";

const n = (firstSeen: string, lastSeenAbsent: string): Notice => ({
  id: "n1",
  meetingId: "m1",
  version: 1,
  url: "x",
  sha256: "x",
  firstSeen,
  lastSeenAbsent,
  rawText: "",
});
const m = (start: string, extra: Partial<Meeting> = {}): Meeting => ({
  id: "m1",
  bodyId: "b1",
  start,
  meetingType: "regular",
  sourceIds: {},
  ...extra,
});
const iso = (s: string) => new Date(s).toISOString();

/** School board meeting held away from the superintendent's office. */
const sb = (start: string, firstSeen: string, absent: string, meetingType: MeetingType = "regular") =>
  checkTiming(n(firstSeen, absent), m(start, { meetingType, heldAwayFromSuperintendentOffice: true }), FL, TZ, {
    bodyType: "school_board",
  });

type V = "meets_the_rule" | "possible_issue" | "cant_tell";
const MEETS: V = "meets_the_rule";
const ISSUE: V = "possible_issue";
const CT: V = "cant_tell";

describe("FL school board 2-calendar-day rule (Fla. Stat. 1001.372(2)(c))", () => {
  // Deadlines used below (lenient / strict):
  const W_L = "2026-01-13T00:00:00-05:00", W_S = "2026-01-12T00:00:00-05:00"; // Wed 1/14 meeting
  // [label, meetingType, meetingStart, firstSeen, lastSeenAbsent, overall, lenient deadline, lenient verdict, strict deadline, strict verdict]
  type Row = [string, MeetingType, string, string, string, V, string, V, string, V];
  const cases: Row[] = [
    // Ordinary winter week: Wed 2026-01-14 meeting.
    ["Wed meeting, posted Mon 10:00 -> readings disagree", "regular", "2026-01-14T18:00:00-05:00", "2026-01-12T10:00:00-05:00", "2026-01-12T09:00:00-05:00", CT, W_L, MEETS, W_S, ISSUE],
    ["Wed meeting, posted Sun -> meets both", "regular", "2026-01-14T18:00:00-05:00", "2026-01-11T10:00:00-05:00", "2026-01-11T09:00:00-05:00", MEETS, W_L, MEETS, W_S, MEETS],
    ["Wed meeting, posted Tue 01:00, absent Tue 00:00 -> possible issue", "regular", "2026-01-14T18:00:00-05:00", "2026-01-13T01:00:00-05:00", "2026-01-13T00:00:00-05:00", ISSUE, W_L, ISSUE, W_S, ISSUE],
    ["firstSeen exactly at strict deadline = meets both", "regular", "2026-01-14T18:00:00-05:00", "2026-01-12T00:00:00-05:00", "2026-01-11T23:00:00-05:00", MEETS, W_L, MEETS, W_S, MEETS],
    ["firstSeen exactly at lenient deadline -> disagree", "regular", "2026-01-14T18:00:00-05:00", "2026-01-13T00:00:00-05:00", "2026-01-12T23:00:00-05:00", CT, W_L, MEETS, W_S, ISSUE],
    ["firstSeen one second after strict deadline", "regular", "2026-01-14T18:00:00-05:00", "2026-01-12T00:00:01-05:00", "2026-01-11T23:00:00-05:00", CT, W_L, MEETS, W_S, CT],
    ["absent exactly at strict deadline, posted 1 min later", "regular", "2026-01-14T18:00:00-05:00", "2026-01-12T00:01:00-05:00", "2026-01-12T00:00:00-05:00", CT, W_L, MEETS, W_S, ISSUE],
    ["firstSeen one second after lenient deadline", "regular", "2026-01-14T18:00:00-05:00", "2026-01-13T00:00:01-05:00", "2026-01-12T23:00:00-05:00", CT, W_L, CT, W_S, ISSUE],
    ["posted Tue 09:00", "regular", "2026-01-14T18:00:00-05:00", "2026-01-13T09:00:00-05:00", "2026-01-13T08:00:00-05:00", ISSUE, W_L, ISSUE, W_S, ISSUE],
    ["posted morning of meeting", "regular", "2026-01-14T18:00:00-05:00", "2026-01-14T09:00:00-05:00", "2026-01-14T08:00:00-05:00", ISSUE, W_L, ISSUE, W_S, ISSUE],
    ["wide window spanning both deadlines", "regular", "2026-01-14T18:00:00-05:00", "2026-01-13T12:00:00-05:00", "2026-01-11T12:00:00-05:00", CT, W_L, CT, W_S, CT],
    ["missing lastSeenAbsent, late firstSeen -> cant tell", "regular", "2026-01-14T18:00:00-05:00", "2026-01-13T09:00:00-05:00", "", CT, W_L, CT, W_S, CT],
    ["missing lastSeenAbsent, early firstSeen -> meets", "regular", "2026-01-14T18:00:00-05:00", "2026-01-10T09:00:00-05:00", "", MEETS, W_L, MEETS, W_S, MEETS],
    ["posted a week early", "regular", "2026-01-14T18:00:00-05:00", "2026-01-07T09:00:00-05:00", "2026-01-07T08:00:00-05:00", MEETS, W_L, MEETS, W_S, MEETS],
    // Rule now applies to every meeting type when held away.
    ["special meeting held away, posted day of", "special", "2026-01-14T18:00:00-05:00", "2026-01-14T09:00:00-05:00", "2026-01-14T08:00:00-05:00", ISSUE, W_L, ISSUE, W_S, ISSUE],
    ["special meeting held away, posted Sun", "special", "2026-01-14T18:00:00-05:00", "2026-01-11T09:00:00-05:00", "2026-01-11T08:00:00-05:00", MEETS, W_L, MEETS, W_S, MEETS],
    ["emergency meeting held away, posted 1h before", "emergency", "2026-01-14T18:00:00-05:00", "2026-01-14T17:00:00-05:00", "2026-01-14T16:00:00-05:00", ISSUE, W_L, ISSUE, W_S, ISSUE],
    ["emergency meeting held away, posted Mon 10:00", "emergency", "2026-01-14T18:00:00-05:00", "2026-01-12T10:00:00-05:00", "2026-01-12T09:00:00-05:00", CT, W_L, MEETS, W_S, ISSUE],
    // Meeting time within the day does not move the deadlines.
    ["meeting at 00:30, posted Sun 23:59", "regular", "2026-01-14T00:30:00-05:00", "2026-01-11T23:59:00-05:00", "2026-01-11T23:00:00-05:00", MEETS, W_L, MEETS, W_S, MEETS],
    ["meeting at 23:59, posted Tue 00:30", "regular", "2026-01-14T23:59:00-05:00", "2026-01-13T00:30:00-05:00", "2026-01-13T00:10:00-05:00", ISSUE, W_L, ISSUE, W_S, ISSUE],
    // Calendar days: weekends and holidays count.
    ["Mon meeting, posted Fri (weekend counts)", "regular", "2026-02-09T18:00:00-05:00", "2026-02-06T22:00:00-05:00", "2026-02-06T21:00:00-05:00", MEETS, "2026-02-08T00:00:00-05:00", MEETS, "2026-02-07T00:00:00-05:00", MEETS],
    ["Mon meeting, posted Sat 10:00 -> disagree", "regular", "2026-02-09T18:00:00-05:00", "2026-02-07T10:00:00-05:00", "2026-02-07T09:00:00-05:00", CT, "2026-02-08T00:00:00-05:00", MEETS, "2026-02-07T00:00:00-05:00", ISSUE],
    ["Mon meeting, posted Sun -> late", "regular", "2026-02-09T18:00:00-05:00", "2026-02-08T10:00:00-05:00", "2026-02-08T09:00:00-05:00", ISSUE, "2026-02-08T00:00:00-05:00", ISSUE, "2026-02-07T00:00:00-05:00", ISSUE],
    ["Fri after Thanksgiving, posted Tue (holiday not skipped)", "regular", "2026-11-27T10:00:00-05:00", "2026-11-24T16:00:00-05:00", "2026-11-24T15:00:00-05:00", MEETS, "2026-11-26T00:00:00-05:00", MEETS, "2026-11-25T00:00:00-05:00", MEETS],
    ["Fri after Thanksgiving, posted Thanksgiving Day", "regular", "2026-11-27T10:00:00-05:00", "2026-11-26T08:00:00-05:00", "2026-11-26T07:00:00-05:00", ISSUE, "2026-11-26T00:00:00-05:00", ISSUE, "2026-11-25T00:00:00-05:00", ISSUE],
    // Month / year boundaries.
    ["Sun Mar 1 meeting, posted Feb 27 23:00 -> disagree", "regular", "2026-03-01T10:00:00-05:00", "2026-02-27T23:00:00-05:00", "2026-02-27T22:00:00-05:00", CT, "2026-02-28T00:00:00-05:00", MEETS, "2026-02-27T00:00:00-05:00", ISSUE],
    ["Sun Mar 1 meeting, absent at lenient deadline", "regular", "2026-03-01T10:00:00-05:00", "2026-02-28T06:00:00-05:00", "2026-02-28T00:00:00-05:00", ISSUE, "2026-02-28T00:00:00-05:00", ISSUE, "2026-02-27T00:00:00-05:00", ISSUE],
    ["Jan 1 meeting, posted Dec 29 -> meets", "regular", "2026-01-01T19:00:00-05:00", "2025-12-29T12:00:00-05:00", "2025-12-29T11:00:00-05:00", MEETS, "2025-12-31T00:00:00-05:00", MEETS, "2025-12-30T00:00:00-05:00", MEETS],
    ["Jan 1 meeting, window Dec 30 12:00 - Dec 31 12:00", "regular", "2026-01-01T19:00:00-05:00", "2025-12-31T12:00:00-05:00", "2025-12-30T12:00:00-05:00", CT, "2025-12-31T00:00:00-05:00", CT, "2025-12-30T00:00:00-05:00", ISSUE],
    // Spring-forward weekend (2026-03-08).
    // Mon 3/9 meeting: lenient Sun 3/8 00:00 EST (05:00Z), strict Sat 3/7 00:00 EST (3/7 05:00Z).
    ["DST spring Mon 3/9: firstSeen exactly at strict (3/7 05:00Z)", "regular", "2026-03-09T18:00:00-04:00", "2026-03-07T05:00:00Z", "2026-03-07T04:00:00Z", MEETS, "2026-03-08T00:00:00-05:00", MEETS, "2026-03-07T00:00:00-05:00", MEETS],
    ["DST spring Mon 3/9: absent 3/8 04:30Z, firstSeen 05:30Z", "regular", "2026-03-09T18:00:00-04:00", "2026-03-08T05:30:00Z", "2026-03-08T04:30:00Z", CT, "2026-03-08T00:00:00-05:00", CT, "2026-03-07T00:00:00-05:00", ISSUE],
    ["DST spring Mon 3/9: absent exactly at lenient 05:00Z", "regular", "2026-03-09T18:00:00-04:00", "2026-03-08T07:00:00Z", "2026-03-08T05:00:00Z", ISSUE, "2026-03-08T00:00:00-05:00", ISSUE, "2026-03-07T00:00:00-05:00", ISSUE],
    // Tue 3/10 meeting: lenient Mon 3/9 00:00 EDT (04:00Z), strict Sun 3/8 00:00 EST (05:00Z) -- only 23 real hours apart.
    ["DST spring Tue 3/10: firstSeen exactly at strict (3/8 05:00Z)", "regular", "2026-03-10T18:00:00-04:00", "2026-03-08T05:00:00Z", "2026-03-08T04:00:00Z", MEETS, "2026-03-09T00:00:00-04:00", MEETS, "2026-03-08T00:00:00-05:00", MEETS],
    ["DST spring Tue 3/10: firstSeen 3/8 04:30Z (Sat 23:30 EST) meets strict", "regular", "2026-03-10T18:00:00-04:00", "2026-03-08T04:30:00Z", "2026-03-08T04:00:00Z", MEETS, "2026-03-09T00:00:00-04:00", MEETS, "2026-03-08T00:00:00-05:00", MEETS],
    ["DST spring Tue 3/10: absent 3/9 03:30Z, firstSeen 04:30Z", "regular", "2026-03-10T18:00:00-04:00", "2026-03-09T04:30:00Z", "2026-03-09T03:30:00Z", CT, "2026-03-09T00:00:00-04:00", CT, "2026-03-08T00:00:00-05:00", ISSUE],
    ["DST spring Tue 3/10: absent 3/9 04:30Z (Mon 00:30 EDT)", "regular", "2026-03-10T18:00:00-04:00", "2026-03-09T05:00:00Z", "2026-03-09T04:30:00Z", ISSUE, "2026-03-09T00:00:00-04:00", ISSUE, "2026-03-08T00:00:00-05:00", ISSUE],
    // Fall-back weekend (2026-11-01).
    // Mon 11/2 meeting: lenient Sun 11/1 00:00 EDT (04:00Z), strict Sat 10/31 00:00 EDT (10/31 04:00Z).
    ["DST fall Mon 11/2: firstSeen exactly at strict (10/31 04:00Z)", "regular", "2026-11-02T18:00:00-05:00", "2026-10-31T04:00:00Z", "2026-10-31T03:00:00Z", MEETS, "2026-11-01T00:00:00-04:00", MEETS, "2026-10-31T00:00:00-04:00", MEETS],
    ["DST fall Mon 11/2: firstSeen exactly at lenient -> disagree", "regular", "2026-11-02T18:00:00-05:00", "2026-11-01T04:00:00Z", "2026-11-01T03:00:00Z", CT, "2026-11-01T00:00:00-04:00", MEETS, "2026-10-31T00:00:00-04:00", ISSUE],
    ["DST fall Mon 11/2: absent 11/1 04:30Z", "regular", "2026-11-02T18:00:00-05:00", "2026-11-01T06:00:00Z", "2026-11-01T04:30:00Z", ISSUE, "2026-11-01T00:00:00-04:00", ISSUE, "2026-10-31T00:00:00-04:00", ISSUE],
    ["DST fall Mon 11/2: absent 03:59Z, firstSeen 04:00:01Z", "regular", "2026-11-02T18:00:00-05:00", "2026-11-01T04:00:01Z", "2026-11-01T03:59:00Z", CT, "2026-11-01T00:00:00-04:00", CT, "2026-10-31T00:00:00-04:00", ISSUE],
    // Tue 11/3 meeting: lenient Mon 11/2 00:00 EST (05:00Z), strict Sun 11/1 00:00 EDT (04:00Z) -- 25 real hours apart.
    ["DST fall Tue 11/3: absent 11/2 04:30Z, firstSeen 05:30Z", "regular", "2026-11-03T18:00:00-05:00", "2026-11-02T05:30:00Z", "2026-11-02T04:30:00Z", CT, "2026-11-02T00:00:00-05:00", CT, "2026-11-01T00:00:00-04:00", ISSUE],
    ["DST fall Tue 11/3: firstSeen exactly at strict (11/1 04:00Z)", "regular", "2026-11-03T18:00:00-05:00", "2026-11-01T04:00:00Z", "2026-11-01T03:00:00Z", MEETS, "2026-11-02T00:00:00-05:00", MEETS, "2026-11-01T00:00:00-04:00", MEETS],
    ["DST fall Tue 11/3: absent 11/1 04:10Z, firstSeen 04:30Z (after strict)", "regular", "2026-11-03T18:00:00-05:00", "2026-11-01T04:30:00Z", "2026-11-01T04:10:00Z", CT, "2026-11-02T00:00:00-05:00", MEETS, "2026-11-01T00:00:00-04:00", ISSUE],
    // Sun 11/1 meeting: lenient Sat 10/31 00:00 EDT, strict Fri 10/30 00:00 EDT.
    ["DST fall Sun 11/1 meeting, posted Thu 10/29", "regular", "2026-11-01T18:00:00-05:00", "2026-10-29T20:00:00-04:00", "2026-10-29T19:00:00-04:00", MEETS, "2026-10-31T00:00:00-04:00", MEETS, "2026-10-30T00:00:00-04:00", MEETS],
    ["DST fall Sun 11/1 meeting, posted Sat 10/31", "regular", "2026-11-01T18:00:00-05:00", "2026-10-31T09:00:00-04:00", "2026-10-31T08:00:00-04:00", ISSUE, "2026-10-31T00:00:00-04:00", ISSUE, "2026-10-30T00:00:00-04:00", ISSUE],
  ];

  it.each(cases)("%s", (_label, meetingType, start, firstSeen, absent, expected, lenient, lenientV, strict, strictV) => {
    const r = sb(start, firstSeen, absent, meetingType);
    const d = r.details as any;
    expect(r.result).toBe(expected);
    expect(r.ruleCite).toBe(SCHOOL_CITE);
    expect(d.ruleKind).toBe("fixed");
    expect(d.readings).toHaveLength(2);
    const byDeadline = Object.fromEntries(d.readings.map((x: any) => [x.deadline, x.verdict]));
    expect(byDeadline).toEqual({ [iso(lenient)]: lenientV, [iso(strict)]: strictV });
    // Website is the legal posting place: possible_issue is never downgraded.
    expect(d.downgradedFrom).toBeUndefined();
    expect(d.physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
  });

  it("noticeHours reports hours given (56 at least, 57 at most)", () => {
    const r = sb("2026-01-14T18:00:00-05:00", "2026-01-12T10:00:00-05:00", "2026-01-12T09:00:00-05:00");
    expect((r.details as any).noticeHours).toEqual({ atLeast: 56, atMost: 57 });
  });

  it("noticeHours atMost is null when lastSeenAbsent is missing", () => {
    const r = sb("2026-01-14T18:00:00-05:00", "2026-01-13T09:00:00-05:00", "");
    expect((r.details as any).noticeHours).toEqual({ atLeast: 33, atMost: null });
  });
});

describe("FL reasonable-notice rule (Fla. Stat. 286.011(1)) -> always note", () => {
  // [label, bodyType, meetingType, heldAway flag, meetingStart, firstSeen, absent, hoursAtLeast, hoursAtMost]
  type Row = [string, BodyType | undefined, MeetingType, boolean | undefined, string, string, string, number, number | null];
  const rows: Row[] = [
    // School board fallbacks: these inputs would be late under the 2-day rule, but it must not apply.
    ["school board, flag false, posted 9h before", "school_board", "regular", false, "2026-01-14T18:00:00-05:00", "2026-01-14T09:00:00-05:00", "2026-01-14T08:00:00-05:00", 9, 10],
    ["school board, flag missing, posted 9h before", "school_board", "regular", undefined, "2026-01-14T18:00:00-05:00", "2026-01-14T09:00:00-05:00", "2026-01-14T08:00:00-05:00", 9, 10],
    ["school board, special meeting at superintendent office (flag false)", "school_board", "special", false, "2026-01-14T18:00:00-05:00", "2026-01-14T09:00:00-05:00", "2026-01-14T08:00:00-05:00", 9, 10],
    ["school board, emergency meeting, flag missing", "school_board", "emergency", undefined, "2026-01-14T18:00:00-05:00", "2026-01-14T17:00:00-05:00", "2026-01-14T16:00:00-05:00", 1, 2],
    ["school board, flag false, posted early", "school_board", "regular", false, "2026-01-14T18:00:00-05:00", "2026-01-07T18:00:00-05:00", "2026-01-07T17:00:00-05:00", 168, 169],
    // Non-school bodies: flag is irrelevant.
    ["city council, held-away flag true still not school board", "city_council", "regular", true, "2026-01-14T18:00:00-05:00", "2026-01-14T09:00:00-05:00", "2026-01-14T08:00:00-05:00", 9, 10],
    ["city council, posted 1h before", "city_council", "regular", undefined, "2026-01-14T18:00:00-05:00", "2026-01-14T17:00:00-05:00", "2026-01-14T16:00:00-05:00", 1, 2],
    ["city council, AG 7-day suggestion missed (3 days)", "city_council", "regular", undefined, "2026-01-14T18:00:00-05:00", "2026-01-11T18:00:00-05:00", "2026-01-11T17:00:00-05:00", 72, 73],
    ["city council, special meeting posted 2h before", "city_council", "special", undefined, "2026-01-14T18:00:00-05:00", "2026-01-14T16:00:00-05:00", "2026-01-14T15:00:00-05:00", 2, 3],
    ["county commission, regular, posted 30 min before", "county_commission", "regular", undefined, "2026-01-14T18:00:00-05:00", "2026-01-14T17:30:00-05:00", "2026-01-14T17:00:00-05:00", 0.5, 1],
    ["county commission, emergency", "county_commission", "emergency", undefined, "2026-01-14T18:00:00-05:00", "2026-01-14T17:00:00-05:00", "", 1, null],
    ["county commission, posted 10 days early", "county_commission", "regular", undefined, "2026-01-14T18:00:00-05:00", "2026-01-04T18:00:00-05:00", "2026-01-04T12:00:00-05:00", 240, 246],
    ["other body type", "other", "regular", undefined, "2026-01-14T18:00:00-05:00", "2026-01-13T18:00:00-05:00", "2026-01-13T17:00:00-05:00", 24, 25],
    ["no body type in context", undefined, "regular", true, "2026-01-14T18:00:00-05:00", "2026-01-13T18:00:00-05:00", "2026-01-13T17:00:00-05:00", 24, 25],
    ["missing lastSeenAbsent", "city_council", "regular", undefined, "2026-01-14T18:00:00-05:00", "2026-01-14T12:00:00-05:00", "", 6, null],
    // DST: hours are true elapsed hours, not wall-clock differences.
    ["DST spring: city council, Sat 18:00 EST -> Mon 18:00 EDT = 47h", "city_council", "regular", undefined, "2026-03-09T18:00:00-04:00", "2026-03-07T18:00:00-05:00", "2026-03-07T17:00:00-05:00", 47, 48],
    ["DST fall: county commission, Sat 18:00 EDT -> Mon 18:00 EST = 49h", "county_commission", "regular", undefined, "2026-11-02T18:00:00-05:00", "2026-10-31T18:00:00-04:00", "2026-10-31T17:00:00-04:00", 49, 50],
    ["DST spring: school board flag false across 3/8", "school_board", "regular", false, "2026-03-09T18:00:00-04:00", "2026-03-08T12:00:00-04:00", "2026-03-08T11:00:00-04:00", 30, 31],
  ];

  it.each(rows)("%s", (_label, bodyType, meetingType, heldAway, start, firstSeen, absent, atLeast, atMost) => {
    const meeting = m(start, {
      meetingType,
      ...(heldAway === undefined ? {} : { heldAwayFromSuperintendentOffice: heldAway }),
    });
    const ctx = bodyType === undefined ? {} : { bodyType };
    const r = checkTiming(n(firstSeen, absent), meeting, FL, TZ, ctx);
    const d = r.details as any;
    expect(r.result).toBe("note");
    expect(r.ruleCite).toBe(GENERAL_CITE);
    expect(d.ruleKind).toBe("reasonable_no_number");
    expect(d.readings).toEqual([]);
    expect(d.downgradedFrom).toBeUndefined();
    expect(d.noticeHours.atLeast).toBeCloseTo(atLeast, 9);
    if (atMost === null) expect(d.noticeHours.atMost).toBeNull();
    else expect(d.noticeHours.atMost).toBeCloseTo(atMost, 9);
    expect(d.physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
  });

  it("the AG 7-day suggestion never becomes a deadline: very late posting is still a note", () => {
    const r = checkTiming(
      n("2026-01-14T17:59:00-05:00", "2026-01-14T17:58:00-05:00"),
      m("2026-01-14T18:00:00-05:00"),
      FL,
      TZ,
      { bodyType: "city_council" },
    );
    expect(r.result).toBe("note");
    expect(r.result).not.toBe("possible_issue");
    expect(r.result).not.toBe("meets_the_rule");
  });

  it("the same notice is a possible issue under the school-board rule only when the flag is true", () => {
    const notice = n("2026-01-14T09:00:00-05:00", "2026-01-14T08:00:00-05:00");
    const withFlag = checkTiming(notice, m("2026-01-14T18:00:00-05:00", { heldAwayFromSuperintendentOffice: true }), FL, TZ, { bodyType: "school_board" });
    const without = checkTiming(notice, m("2026-01-14T18:00:00-05:00", { heldAwayFromSuperintendentOffice: false }), FL, TZ, { bodyType: "school_board" });
    expect(withFlag.result).toBe("possible_issue");
    expect(withFlag.ruleCite).toBe(SCHOOL_CITE);
    expect(without.result).toBe("note");
    expect(without.ruleCite).toBe(GENERAL_CITE);
  });
});
