/**
 * Florida timing checks (spec 6.1-6.3, feature F04).
 *
 * Every expected value below is hand-computed from the statutes, not copied
 * from engine output.
 *
 * - Fla. Stat. 286.011(1): "reasonable notice", no number. Result is always
 *   "note"; the AG's suggested 7 days must never produce a possible_issue.
 * - Fla. Stat. 1001.372(2)(c): school board, regular meeting held away from
 *   the superintendent's office -> 2 calendar days, posting day counts,
 *   website is the legal posting place. Deadline = local midnight that ends
 *   the 2nd calendar day before the meeting date (meeting Wed -> Tue 00:00).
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

/** School board, regular, held away from the superintendent's office. */
const sb = (start: string, firstSeen: string, absent: string) =>
  checkTiming(n(firstSeen, absent), m(start, { heldAwayFromSuperintendentOffice: true }), FL, TZ, {
    bodyType: "school_board",
  });

describe("FL school board 2-calendar-day rule (Fla. Stat. 1001.372(2)(c))", () => {
  // [label, meetingStart, firstSeen, lastSeenAbsent, expected result, expected deadline]
  const cases: [string, string, string, string, "meets_the_rule" | "possible_issue" | "cant_tell", string][] = [
    // Ordinary winter week. Meeting Wed 2026-01-14 -> 2nd day before = Mon 12th -> deadline Tue 13th 00:00 EST.
    ["Wed meeting, posted Mon morning", "2026-01-14T18:00:00-05:00", "2026-01-12T10:00:00-05:00", "2026-01-12T09:00:00-05:00", "meets_the_rule", "2026-01-13T00:00:00-05:00"],
    ["firstSeen exactly at deadline = meets", "2026-01-14T18:00:00-05:00", "2026-01-13T00:00:00-05:00", "2026-01-12T23:00:00-05:00", "meets_the_rule", "2026-01-13T00:00:00-05:00"],
    ["firstSeen one second before deadline", "2026-01-14T18:00:00-05:00", "2026-01-12T23:59:59-05:00", "2026-01-12T23:00:00-05:00", "meets_the_rule", "2026-01-13T00:00:00-05:00"],
    ["firstSeen one second after deadline, absent before -> deadline in window", "2026-01-14T18:00:00-05:00", "2026-01-13T00:00:01-05:00", "2026-01-12T23:00:00-05:00", "cant_tell", "2026-01-13T00:00:00-05:00"],
    ["lastSeenAbsent exactly at deadline = possible issue", "2026-01-14T18:00:00-05:00", "2026-01-13T01:00:00-05:00", "2026-01-13T00:00:00-05:00", "possible_issue", "2026-01-13T00:00:00-05:00"],
    ["posted Tue (day before), absent Tue morning", "2026-01-14T18:00:00-05:00", "2026-01-13T09:00:00-05:00", "2026-01-13T08:00:00-05:00", "possible_issue", "2026-01-13T00:00:00-05:00"],
    ["posted morning of meeting", "2026-01-14T18:00:00-05:00", "2026-01-14T09:00:00-05:00", "2026-01-14T08:00:00-05:00", "possible_issue", "2026-01-13T00:00:00-05:00"],
    ["wide window spanning deadline", "2026-01-14T18:00:00-05:00", "2026-01-13T12:00:00-05:00", "2026-01-11T12:00:00-05:00", "cant_tell", "2026-01-13T00:00:00-05:00"],
    ["missing lastSeenAbsent, late firstSeen -> cant tell", "2026-01-14T18:00:00-05:00", "2026-01-13T09:00:00-05:00", "", "cant_tell", "2026-01-13T00:00:00-05:00"],
    ["missing lastSeenAbsent, early firstSeen -> meets", "2026-01-14T18:00:00-05:00", "2026-01-10T09:00:00-05:00", "", "meets_the_rule", "2026-01-13T00:00:00-05:00"],
    ["posted a week early", "2026-01-14T18:00:00-05:00", "2026-01-07T09:00:00-05:00", "2026-01-07T08:00:00-05:00", "meets_the_rule", "2026-01-13T00:00:00-05:00"],
    // Meeting time within the day does not move the deadline.
    ["meeting at 00:30, posted Mon 23:59", "2026-01-14T00:30:00-05:00", "2026-01-12T23:59:00-05:00", "2026-01-12T23:00:00-05:00", "meets_the_rule", "2026-01-13T00:00:00-05:00"],
    ["meeting at 23:59, posted Tue 00:30", "2026-01-14T23:59:00-05:00", "2026-01-13T00:30:00-05:00", "2026-01-13T00:10:00-05:00", "possible_issue", "2026-01-13T00:00:00-05:00"],
    // Calendar days: weekends and holidays count.
    ["Mon meeting, posted Sat (weekends count)", "2026-02-09T18:00:00-05:00", "2026-02-07T10:00:00-05:00", "2026-02-07T09:00:00-05:00", "meets_the_rule", "2026-02-08T00:00:00-05:00"],
    ["Mon meeting, posted Sun -> late", "2026-02-09T18:00:00-05:00", "2026-02-08T10:00:00-05:00", "2026-02-08T09:00:00-05:00", "possible_issue", "2026-02-08T00:00:00-05:00"],
    ["Fri after Thanksgiving, posted Wed (holiday not skipped)", "2026-11-27T10:00:00-05:00", "2026-11-25T16:00:00-05:00", "2026-11-25T15:00:00-05:00", "meets_the_rule", "2026-11-26T00:00:00-05:00"],
    ["Fri after Thanksgiving, posted Thanksgiving Day", "2026-11-27T10:00:00-05:00", "2026-11-26T08:00:00-05:00", "2026-11-26T07:00:00-05:00", "possible_issue", "2026-11-26T00:00:00-05:00"],
    // Month / year boundaries.
    ["Sun Mar 1 meeting -> deadline Feb 28 00:00", "2026-03-01T10:00:00-05:00", "2026-02-27T23:00:00-05:00", "2026-02-27T22:00:00-05:00", "meets_the_rule", "2026-02-28T00:00:00-05:00"],
    ["Sun Mar 1 meeting, absent at deadline", "2026-03-01T10:00:00-05:00", "2026-02-28T06:00:00-05:00", "2026-02-28T00:00:00-05:00", "possible_issue", "2026-02-28T00:00:00-05:00"],
    ["Jan 1 meeting -> deadline Dec 31 00:00 prior year", "2026-01-01T19:00:00-05:00", "2025-12-30T12:00:00-05:00", "2025-12-30T11:00:00-05:00", "meets_the_rule", "2025-12-31T00:00:00-05:00"],
    ["Jan 1 meeting, deadline inside window", "2026-01-01T19:00:00-05:00", "2025-12-31T12:00:00-05:00", "2025-12-30T12:00:00-05:00", "cant_tell", "2025-12-31T00:00:00-05:00"],
    // Spring-forward weekend (2026-03-08). Mon 3/9 meeting -> deadline Sun 3/8 00:00, still EST (05:00Z).
    ["DST spring: Mon 3/9, firstSeen exactly 05:00Z", "2026-03-09T18:00:00-04:00", "2026-03-08T05:00:00Z", "2026-03-08T04:00:00Z", "meets_the_rule", "2026-03-08T00:00:00-05:00"],
    ["DST spring: Mon 3/9, absent 04:30Z firstSeen 05:30Z -> cant tell", "2026-03-09T18:00:00-04:00", "2026-03-08T05:30:00Z", "2026-03-08T04:30:00Z", "cant_tell", "2026-03-08T00:00:00-05:00"],
    ["DST spring: Mon 3/9, absent exactly 05:00Z", "2026-03-09T18:00:00-04:00", "2026-03-08T07:00:00Z", "2026-03-08T05:00:00Z", "possible_issue", "2026-03-08T00:00:00-05:00"],
    // Tue 3/10 meeting -> deadline Mon 3/9 00:00 EDT (04:00Z).
    ["DST spring: Tue 3/10, firstSeen exactly 04:00Z", "2026-03-10T18:00:00-04:00", "2026-03-09T04:00:00Z", "2026-03-09T03:00:00Z", "meets_the_rule", "2026-03-09T00:00:00-04:00"],
    ["DST spring: Tue 3/10, absent 03:30Z firstSeen 04:30Z -> cant tell", "2026-03-10T18:00:00-04:00", "2026-03-09T04:30:00Z", "2026-03-09T03:30:00Z", "cant_tell", "2026-03-09T00:00:00-04:00"],
    ["DST spring: Tue 3/10, absent 04:30Z (Mon 00:30 EDT)", "2026-03-10T18:00:00-04:00", "2026-03-09T05:00:00Z", "2026-03-09T04:30:00Z", "possible_issue", "2026-03-09T00:00:00-04:00"],
    // Fall-back weekend (2026-11-01). Mon 11/2 meeting -> deadline Sun 11/1 00:00, still EDT (04:00Z).
    ["DST fall: Mon 11/2, firstSeen exactly 04:00Z", "2026-11-02T18:00:00-05:00", "2026-11-01T04:00:00Z", "2026-11-01T03:00:00Z", "meets_the_rule", "2026-11-01T00:00:00-04:00"],
    ["DST fall: Mon 11/2, absent 04:30Z (Sun 00:30 EDT)", "2026-11-02T18:00:00-05:00", "2026-11-01T06:00:00Z", "2026-11-01T04:30:00Z", "possible_issue", "2026-11-01T00:00:00-04:00"],
    ["DST fall: Mon 11/2, absent 03:59Z firstSeen 04:00:01Z -> cant tell", "2026-11-02T18:00:00-05:00", "2026-11-01T04:00:01Z", "2026-11-01T03:59:00Z", "cant_tell", "2026-11-01T00:00:00-04:00"],
    // Tue 11/3 meeting -> deadline Mon 11/2 00:00 EST (05:00Z).
    ["DST fall: Tue 11/3, absent 04:30Z firstSeen 05:30Z -> cant tell", "2026-11-03T18:00:00-05:00", "2026-11-02T05:30:00Z", "2026-11-02T04:30:00Z", "cant_tell", "2026-11-02T00:00:00-05:00"],
    ["DST fall: Tue 11/3, firstSeen exactly 05:00Z", "2026-11-03T18:00:00-05:00", "2026-11-02T05:00:00Z", "2026-11-02T04:00:00Z", "meets_the_rule", "2026-11-02T00:00:00-05:00"],
    // Sun 11/1 meeting -> deadline Sat 10/31 00:00 EDT (04:00Z).
    ["DST fall: Sun 11/1 meeting, posted Fri 10/30", "2026-11-01T18:00:00-05:00", "2026-10-30T20:00:00-04:00", "2026-10-30T19:00:00-04:00", "meets_the_rule", "2026-10-31T00:00:00-04:00"],
    ["DST fall: Sun 11/1 meeting, posted Sat 10/31", "2026-11-01T18:00:00-05:00", "2026-10-31T09:00:00-04:00", "2026-10-31T08:00:00-04:00", "possible_issue", "2026-10-31T00:00:00-04:00"],
  ];

  it.each(cases)("%s", (_label, start, firstSeen, absent, expected, deadline) => {
    const r = sb(start, firstSeen, absent);
    const d = r.details as any;
    expect(r.result).toBe(expected);
    expect(r.ruleCite).toBe(SCHOOL_CITE);
    expect(d.ruleKind).toBe("fixed");
    expect(d.readings).toHaveLength(1);
    expect(d.readings[0].deadline).toBe(iso(deadline));
    expect(d.readings[0].verdict).toBe(expected);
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
    ["school board, special meeting held away", "school_board", "special", true, "2026-01-14T18:00:00-05:00", "2026-01-14T09:00:00-05:00", "2026-01-14T08:00:00-05:00", 9, 10],
    ["school board, emergency meeting held away", "school_board", "emergency", true, "2026-01-14T18:00:00-05:00", "2026-01-14T17:00:00-05:00", "2026-01-14T16:00:00-05:00", 1, 2],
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
