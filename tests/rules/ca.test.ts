/**
 * California (Ralph M. Brown Act) timing checks, spec 6.1-6.3 / feature F04.
 *
 *   regular   : 72 hours  (Cal. Gov't Code 54954.2(a)(1)), website is a legal posting place
 *   special   : 24 hours  (Cal. Gov't Code 54956),         website is a legal posting place
 *   emergency : 1 hour    (Cal. Gov't Code 54956.5),       website unconfirmed -> late = Note
 *
 * Hours are exact elapsed hours (absolute time). Every expected deadline below
 * was computed by hand and is written as a literal UTC instant; nothing is
 * derived from the engine. PDT = UTC-7, PST = UTC-8. In 2026 DST starts
 * Sun 2026-03-08 02:00 PST and ends Sun 2026-11-01 02:00 PDT.
 *
 * Window semantics: firstSeen <= deadline -> meets_the_rule;
 * lastSeenAbsent >= deadline -> possible_issue; otherwise cant_tell.
 */
import { describe, it, expect } from "vitest";
import { checkTiming, PHYSICAL_POSTING_NOTE } from "@/rules/evaluate";
import { loadRulePack } from "@/rules/loadPack";
import type { CheckResultWord, Meeting, MeetingType, Notice } from "@/types";

const TZ = "America/Los_Angeles";
const CA = loadRulePack("CA");
const LAW = "Ralph M. Brown Act, Cal. Gov't Code 54950 et seq.";

const CITE: Record<"regular" | "special" | "emergency", string> = {
  regular: "Cal. Gov't Code 54954.2(a)(1)",
  special: "Cal. Gov't Code 54956",
  emergency: "Cal. Gov't Code 54956.5",
};
const HOURS: Record<"regular" | "special" | "emergency", number> = { regular: 72, special: 24, emergency: 1 };

const notice = (firstSeen: string, lastSeenAbsent: string): Notice => ({
  id: "ca-n1",
  meetingId: "ca-m1",
  version: 1,
  url: "https://example.org/agenda",
  sha256: "x",
  firstSeen,
  lastSeenAbsent,
  rawText: "",
});
const meeting = (start: string, meetingType: MeetingType): Meeting => ({
  id: "ca-m1",
  bodyId: "ca-b1",
  start,
  meetingType,
  sourceIds: {},
});

type Row = [
  label: string,
  start: string,
  firstSeen: string,
  lastSeenAbsent: string,
  deadlineUtc: string,
  rawVerdict: CheckResultWord,
  result: CheckResultWord,
];

function runFixed(type: "regular" | "special" | "emergency", row: Row) {
  const [, start, firstSeen, absent, deadlineUtc, raw, expected] = row;
  const r = checkTiming(notice(firstSeen, absent), meeting(start, type), CA, TZ);
  const d = r.details as any;

  expect(r.result).toBe(expected);
  expect(r.kind).toBe("timing");
  expect(r.id).toBe("ca-n1:timing");
  expect(r.ruleCite).toBe(CITE[type]);
  expect(r.ruleLastVerified).toBe("2026-12-08");
  expect(d.ruleKind).toBe("fixed");
  expect(d.physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
  expect(d.readings).toHaveLength(1);
  expect(d.readings[0].deadline).toBe(deadlineUtc);
  expect(d.readings[0].verdict).toBe(raw);
  expect(d.readings[0].label).toBe(`${HOURS[type]} hour(s) before the meeting`);

  // Regular/special: website is the legal posting place, so never downgraded.
  // Emergency: website unconfirmed, so a raw possible_issue becomes a Note.
  if (type === "emergency" && raw === "possible_issue") {
    expect(expected).toBe("note");
    expect(d.downgradedFrom).toBe("possible_issue");
  } else {
    expect(d.downgradedFrom).toBeUndefined();
    expect(expected).toBe(raw);
  }
}

// ---------------------------------------------------------------------------
// Regular meetings: 72 hours, 54954.2(a)(1)
// ---------------------------------------------------------------------------
describe("CA regular meeting, 72 hours (54954.2(a)(1))", () => {
  // Base: Tue 2026-06-16 18:00 PDT = 2026-06-17T01:00Z.
  // 72 h earlier = 2026-06-14T01:00Z = Sat 2026-06-13 18:00 PDT.
  const START = "2026-06-16T18:00:00-07:00";
  const DL = "2026-06-14T01:00:00.000Z";

  it.each<Row>([
    ["posted Sat morning, well before deadline", START, "2026-06-13T10:00:00-07:00", "2026-06-13T09:00:00-07:00", DL, "meets_the_rule", "meets_the_rule"],
    ["first seen exactly at deadline (boundary meets)", START, "2026-06-13T18:00:00-07:00", "2026-06-13T17:00:00-07:00", DL, "meets_the_rule", "meets_the_rule"],
    ["first seen 1 ms before deadline", START, "2026-06-13T17:59:59.999-07:00", "2026-06-13T17:00:00-07:00", DL, "meets_the_rule", "meets_the_rule"],
    ["first seen given as UTC Z equal to deadline", START, "2026-06-14T01:00:00Z", "2026-06-14T00:00:00Z", DL, "meets_the_rule", "meets_the_rule"],
    ["deadline inside window (17:59 absent, 18:01 seen)", START, "2026-06-13T18:01:00-07:00", "2026-06-13T17:59:00-07:00", DL, "cant_tell", "cant_tell"],
    ["deadline inside 2 ms window", START, "2026-06-13T18:00:00.001-07:00", "2026-06-13T17:59:59.999-07:00", DL, "cant_tell", "cant_tell"],
    ["last seen absent exactly at deadline (boundary possible issue)", START, "2026-06-13T19:00:00-07:00", "2026-06-13T18:00:00-07:00", DL, "possible_issue", "possible_issue"],
    ["absent at deadline, first seen 1 ms later", START, "2026-06-13T18:00:00.001-07:00", "2026-06-13T18:00:00-07:00", DL, "possible_issue", "possible_issue"],
    ["posted Sunday morning, after deadline", START, "2026-06-14T09:00:00-07:00", "2026-06-14T08:00:00-07:00", DL, "possible_issue", "possible_issue"],
    ["posted 2 hours before meeting", START, "2026-06-16T16:00:00-07:00", "2026-06-16T15:00:00-07:00", DL, "possible_issue", "possible_issue"],
    ["wide 3-day polling gap spans deadline", START, "2026-06-15T09:00:00-07:00", "2026-06-12T09:00:00-07:00", DL, "cant_tell", "cant_tell"],
    ["first seen == last seen absent before deadline", START, "2026-06-13T12:00:00-07:00", "2026-06-13T12:00:00-07:00", DL, "meets_the_rule", "meets_the_rule"],
    ["no last-seen-absent, first seen before deadline", START, "2026-06-12T12:00:00-07:00", "", DL, "meets_the_rule", "meets_the_rule"],
    ["no last-seen-absent, first seen after deadline (cannot prove late)", START, "2026-06-15T12:00:00-07:00", "", DL, "cant_tell", "cant_tell"],
    // Meeting given in UTC instead of local offset: same instant, same deadline.
    ["meeting start given in UTC Z", "2026-06-17T01:00:00Z", "2026-06-13T18:00:00-07:00", "2026-06-13T17:00:00-07:00", DL, "meets_the_rule", "meets_the_rule"],
  ])("%s", (...row) => runFixed("regular", row));

  // Spring forward: Tue 2026-03-10 18:00 PDT = 2026-03-11T01:00Z.
  // 72 h earlier = 2026-03-08T01:00Z = Sat 2026-03-07 17:00 PST (NOT 18:00:
  // one of the 72 hours is skipped by the clock change).
  const SPRING = "2026-03-10T18:00:00-07:00";
  const SPRING_DL = "2026-03-08T01:00:00.000Z";
  it.each<Row>([
    ["DST spring: first seen Sat 17:00 PST == deadline", SPRING, "2026-03-07T17:00:00-08:00", "2026-03-07T16:00:00-08:00", SPRING_DL, "meets_the_rule", "meets_the_rule"],
    ["DST spring: first seen Sat 16:59 PST", SPRING, "2026-03-07T16:59:00-08:00", "2026-03-07T16:00:00-08:00", SPRING_DL, "meets_the_rule", "meets_the_rule"],
    // Wall-clock (wrong) counting would put the deadline at 18:00 PST and call this "meets".
    ["DST spring: absent 17:00 PST, seen 17:30 PST -> late in elapsed hours", SPRING, "2026-03-07T17:30:00-08:00", "2026-03-07T17:00:00-08:00", SPRING_DL, "possible_issue", "possible_issue"],
    ["DST spring: absent 17:30, seen 18:00 PST", SPRING, "2026-03-07T18:00:00-08:00", "2026-03-07T17:30:00-08:00", SPRING_DL, "possible_issue", "possible_issue"],
    ["DST spring: window 16:30-17:30 PST spans deadline", SPRING, "2026-03-07T17:30:00-08:00", "2026-03-07T16:30:00-08:00", SPRING_DL, "cant_tell", "cant_tell"],
    // Meeting on the spring-forward day: Sun 2026-03-08 10:00 PDT = 17:00Z.
    // 72 h earlier = 2026-03-05T17:00Z = Thu 2026-03-05 09:00 PST.
    ["meeting on spring-forward Sunday: seen Thu 09:00 PST", "2026-03-08T10:00:00-07:00", "2026-03-05T09:00:00-08:00", "2026-03-05T08:00:00-08:00", "2026-03-05T17:00:00.000Z", "meets_the_rule", "meets_the_rule"],
    ["meeting on spring-forward Sunday: seen Thu 09:30 PST, absent 09:00", "2026-03-08T10:00:00-07:00", "2026-03-05T09:30:00-08:00", "2026-03-05T09:00:00-08:00", "2026-03-05T17:00:00.000Z", "possible_issue", "possible_issue"],
  ])("%s", (...row) => runFixed("regular", row));

  // Fall back: Tue 2026-11-03 18:00 PST = 2026-11-04T02:00Z.
  // 72 h earlier = 2026-11-01T02:00Z = Sat 2026-10-31 19:00 PDT (NOT 18:00:
  // the repeated 01:00 hour is counted twice).
  const FALL = "2026-11-03T18:00:00-08:00";
  const FALL_DL = "2026-11-01T02:00:00.000Z";
  it.each<Row>([
    ["DST fall: first seen Sat 19:00 PDT == deadline", FALL, "2026-10-31T19:00:00-07:00", "2026-10-31T18:00:00-07:00", FALL_DL, "meets_the_rule", "meets_the_rule"],
    // Wall-clock (wrong) counting would put the deadline at 18:00 PDT and call this a possible issue.
    ["DST fall: absent 18:00, seen 18:30 PDT -> still on time in elapsed hours", FALL, "2026-10-31T18:30:00-07:00", "2026-10-31T18:00:00-07:00", FALL_DL, "meets_the_rule", "meets_the_rule"],
    ["DST fall: absent 19:00, seen 19:30 PDT", FALL, "2026-10-31T19:30:00-07:00", "2026-10-31T19:00:00-07:00", FALL_DL, "possible_issue", "possible_issue"],
    ["DST fall: window 18:30-19:30 PDT spans deadline", FALL, "2026-10-31T19:30:00-07:00", "2026-10-31T18:30:00-07:00", FALL_DL, "cant_tell", "cant_tell"],
    // Ambiguous local time 01:30 on 2026-11-01. Second occurrence (PST) = 09:30Z,
    // deadline 2026-10-29T09:30Z = Thu 02:30 PDT. First occurrence (PDT) = 08:30Z,
    // deadline 2026-10-29T08:30Z = Thu 01:30 PDT. The offset decides.
    ["meeting at repeated 01:30 PST: seen Thu 02:30 PDT", "2026-11-01T01:30:00-08:00", "2026-10-29T02:30:00-07:00", "2026-10-29T02:00:00-07:00", "2026-10-29T09:30:00.000Z", "meets_the_rule", "meets_the_rule"],
    ["meeting at first 01:30 PDT: seen Thu 02:30 PDT is late", "2026-11-01T01:30:00-07:00", "2026-10-29T02:30:00-07:00", "2026-10-29T02:00:00-07:00", "2026-10-29T08:30:00.000Z", "possible_issue", "possible_issue"],
  ])("%s", (...row) => runFixed("regular", row));

  it.each<Row>([
    // Mon 2026-12-28 18:00 PST = 2026-12-29T02:00Z; deadline 2026-12-26T02:00Z
    // = Fri 2026-12-25 18:00 PST. Christmas is not excluded: the Brown Act counts plain hours.
    ["holiday not excluded: seen Christmas 17:00 PST", "2026-12-28T18:00:00-08:00", "2026-12-25T17:00:00-08:00", "2026-12-25T16:00:00-08:00", "2026-12-26T02:00:00.000Z", "meets_the_rule", "meets_the_rule"],
    ["holiday not excluded: seen Sat 09:00, absent Christmas 20:00", "2026-12-28T18:00:00-08:00", "2026-12-26T09:00:00-08:00", "2026-12-25T20:00:00-08:00", "2026-12-26T02:00:00.000Z", "possible_issue", "possible_issue"],
    // Fri 2027-01-01 10:00 PST = 18:00Z; deadline 2026-12-29T18:00Z = Tue 10:00 PST.
    ["across year boundary: seen Tue 2026-12-29 10:00 PST", "2027-01-01T10:00:00-08:00", "2026-12-29T10:00:00-08:00", "2026-12-29T09:00:00-08:00", "2026-12-29T18:00:00.000Z", "meets_the_rule", "meets_the_rule"],
    // Wed 2028-03-01 18:00 PST = 2028-03-02T02:00Z; deadline 2028-02-28T02:00Z
    // = Sun 2028-02-27 18:00 PST (Feb 29 is one of the counted days).
    ["leap year: seen Sun 2028-02-27 18:30 PST, absent 18:00", "2028-03-01T18:00:00-08:00", "2028-02-27T18:30:00-08:00", "2028-02-27T18:00:00-08:00", "2028-02-28T02:00:00.000Z", "possible_issue", "possible_issue"],
    // Weekend days count: Mon 2026-06-15 09:00 PDT = 16:00Z; deadline 2026-06-12T16:00Z = Fri 09:00 PDT.
    ["Monday meeting, weekend counts: seen Fri 08:00 PDT", "2026-06-15T09:00:00-07:00", "2026-06-12T08:00:00-07:00", "2026-06-12T07:00:00-07:00", "2026-06-12T16:00:00.000Z", "meets_the_rule", "meets_the_rule"],
  ])("%s", (...row) => runFixed("regular", row));

  it("reports notice hours given", () => {
    const r = checkTiming(notice("2026-06-13T18:00:00-07:00", "2026-06-13T17:00:00-07:00"), meeting(START, "regular"), CA, TZ);
    const d = r.details as any;
    expect(d.noticeHours).toEqual({ atLeast: 72, atMost: 73 });
    expect(r.ruleCiteUrl).toBe("https://california.public.law/codes/ca_gov't_code_section_54954.2");
  });
});

// ---------------------------------------------------------------------------
// Special meetings: 24 hours, 54956
// ---------------------------------------------------------------------------
describe("CA special meeting, 24 hours (54956)", () => {
  // Thu 2026-06-18 17:00 PDT = 2026-06-19T00:00Z; deadline 2026-06-18T00:00Z = Wed 17:00 PDT.
  const START = "2026-06-18T17:00:00-07:00";
  const DL = "2026-06-18T00:00:00.000Z";
  it.each<Row>([
    ["posted Wed 16:00 PDT", START, "2026-06-17T16:00:00-07:00", "2026-06-17T15:00:00-07:00", DL, "meets_the_rule", "meets_the_rule"],
    ["first seen exactly at deadline", START, "2026-06-17T17:00:00-07:00", "2026-06-17T16:00:00-07:00", DL, "meets_the_rule", "meets_the_rule"],
    ["absent exactly at deadline, seen 18:00 (website is legal place: not downgraded)", START, "2026-06-17T18:00:00-07:00", "2026-06-17T17:00:00-07:00", DL, "possible_issue", "possible_issue"],
    ["window 16:30-17:30 spans deadline", START, "2026-06-17T17:30:00-07:00", "2026-06-17T16:30:00-07:00", DL, "cant_tell", "cant_tell"],
    ["posted morning of meeting", START, "2026-06-18T09:00:00-07:00", "2026-06-18T08:00:00-07:00", DL, "possible_issue", "possible_issue"],
    // 72 h would be required for regular, but 24 h is enough for special.
    ["posted 30 hours ahead: fine for special", START, "2026-06-17T11:00:00-07:00", "2026-06-17T10:00:00-07:00", DL, "meets_the_rule", "meets_the_rule"],
    // Sun 2026-03-08 12:00 PDT = 19:00Z; deadline 2026-03-07T19:00Z = Sat 11:00 PST.
    ["DST spring: seen Sat 11:00 PST == deadline", "2026-03-08T12:00:00-07:00", "2026-03-07T11:00:00-08:00", "2026-03-07T10:00:00-08:00", "2026-03-07T19:00:00.000Z", "meets_the_rule", "meets_the_rule"],
    ["DST spring: absent 11:00, seen 11:30 PST is late", "2026-03-08T12:00:00-07:00", "2026-03-07T11:30:00-08:00", "2026-03-07T11:00:00-08:00", "2026-03-07T19:00:00.000Z", "possible_issue", "possible_issue"],
    // Sun 2026-11-01 12:00 PST = 20:00Z; deadline 2026-10-31T20:00Z = Sat 13:00 PDT.
    ["DST fall: absent 12:00, seen 12:30 PDT is on time", "2026-11-01T12:00:00-08:00", "2026-10-31T12:30:00-07:00", "2026-10-31T12:00:00-07:00", "2026-10-31T20:00:00.000Z", "meets_the_rule", "meets_the_rule"],
    ["DST fall: absent 13:00, seen 13:30 PDT is late", "2026-11-01T12:00:00-08:00", "2026-10-31T13:30:00-07:00", "2026-10-31T13:00:00-07:00", "2026-10-31T20:00:00.000Z", "possible_issue", "possible_issue"],
  ])("%s", (...row) => runFixed("special", row));
});

// ---------------------------------------------------------------------------
// Emergency meetings: 1 hour, 54956.5 (website unconfirmed -> late is a Note)
// ---------------------------------------------------------------------------
describe("CA emergency meeting, 1 hour (54956.5)", () => {
  // Wed 2026-06-17 14:00 PDT = 21:00Z; deadline 20:00Z = 13:00 PDT.
  const START = "2026-06-17T14:00:00-07:00";
  const DL = "2026-06-17T20:00:00.000Z";
  it.each<Row>([
    ["posted 12:30 PDT", START, "2026-06-17T12:30:00-07:00", "2026-06-17T12:00:00-07:00", DL, "meets_the_rule", "meets_the_rule"],
    ["first seen exactly at deadline", START, "2026-06-17T13:00:00-07:00", "2026-06-17T12:30:00-07:00", DL, "meets_the_rule", "meets_the_rule"],
    ["absent at deadline, seen 13:30: downgraded to note", START, "2026-06-17T13:30:00-07:00", "2026-06-17T13:00:00-07:00", DL, "possible_issue", "note"],
    ["absent 13:15, seen 13:45: downgraded to note", START, "2026-06-17T13:45:00-07:00", "2026-06-17T13:15:00-07:00", DL, "possible_issue", "note"],
    ["window 12:30-13:30 spans deadline: cant_tell, not downgraded", START, "2026-06-17T13:30:00-07:00", "2026-06-17T12:30:00-07:00", DL, "cant_tell", "cant_tell"],
    // Sun 2026-03-08 03:30 PDT = 10:30Z; deadline 09:30Z = 01:30 PST (02:30 local does not exist).
    ["DST spring: seen 01:30 PST == deadline", "2026-03-08T03:30:00-07:00", "2026-03-08T01:30:00-08:00", "2026-03-08T01:00:00-08:00", "2026-03-08T09:30:00.000Z", "meets_the_rule", "meets_the_rule"],
    ["DST spring: absent 01:30 PST, seen 03:00 PDT: note", "2026-03-08T03:30:00-07:00", "2026-03-08T03:00:00-07:00", "2026-03-08T01:30:00-08:00", "2026-03-08T09:30:00.000Z", "possible_issue", "note"],
    // Sun 2026-11-01 01:30 PST = 09:30Z; deadline 08:30Z = 01:30 PDT (first occurrence).
    ["DST fall: seen first 01:30 PDT == deadline", "2026-11-01T01:30:00-08:00", "2026-11-01T01:30:00-07:00", "2026-11-01T01:00:00-07:00", "2026-11-01T08:30:00.000Z", "meets_the_rule", "meets_the_rule"],
    ["DST fall: absent 01:45 PDT, seen 01:15 PST: note", "2026-11-01T01:30:00-08:00", "2026-11-01T01:15:00-08:00", "2026-11-01T01:45:00-07:00", "2026-11-01T08:30:00.000Z", "possible_issue", "note"],
  ])("%s", (...row) => runFixed("emergency", row));

  it("downgrade reason mentions the website is not confirmed", () => {
    const r = checkTiming(notice("2026-06-17T13:30:00-07:00", "2026-06-17T13:00:00-07:00"), meeting(START, "emergency"), CA, TZ);
    expect((r.details as any).reason).toMatch(/not confirmed as the legal posting place/);
  });
});

// ---------------------------------------------------------------------------
// No rule / bad records
// ---------------------------------------------------------------------------
describe("CA records the engine cannot judge", () => {
  it.each<[string, string, string, string, MeetingType]>([
    ["meetingType 'any' has no CA rule (late posting)", "2026-06-16T18:00:00-07:00", "2026-06-16T17:00:00-07:00", "2026-06-16T16:00:00-07:00", "any"],
    ["meetingType 'any' has no CA rule (early posting)", "2026-06-16T18:00:00-07:00", "2026-06-01T09:00:00-07:00", "2026-06-01T08:00:00-07:00", "any"],
    ["inconsistent record: absent after first seen (regular)", "2026-06-16T18:00:00-07:00", "2026-06-13T10:00:00-07:00", "2026-06-13T11:00:00-07:00", "regular"],
    ["inconsistent record: absent after first seen (emergency)", "2026-06-17T14:00:00-07:00", "2026-06-17T13:30:00-07:00", "2026-06-17T13:45:00-07:00", "emergency"],
    ["unreadable meeting start", "not a date", "2026-06-13T10:00:00-07:00", "2026-06-13T09:00:00-07:00", "regular"],
    ["unreadable first seen", "2026-06-16T18:00:00-07:00", "", "2026-06-13T09:00:00-07:00", "regular"],
  ])("%s -> cant_tell with no readings", (_label, start, firstSeen, absent, type) => {
    const r = checkTiming(notice(firstSeen, absent), meeting(start, type), CA, TZ);
    const d = r.details as any;
    expect(r.result).toBe("cant_tell");
    expect(r.ruleCite).toBe(LAW);
    expect(d.readings).toEqual([]);
    expect(d.downgradedFrom).toBeUndefined();
    expect(d.physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
  });
});
