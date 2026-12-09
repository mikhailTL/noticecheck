/**
 * Massachusetts timing (G.L. c. 30A s. 20(b)), feature F04, spec 5.3 / 6.1-6.3.
 *
 * "at least 48 hours prior to such meeting, excluding Saturdays, Sundays and
 * legal holidays". Hours are counted back on the local (Boston) wall clock,
 * skipping whole excluded local days. Legal holidays: US federal holidays plus
 * Patriots' Day; a Sunday holiday is observed Monday, a Saturday holiday is
 * NOT moved to Friday (G.L. c. 4 s. 7 cl. 18).
 *
 * Every expected deadline below was computed by hand:
 *  - meeting on a counted day at local time T: the deadline is time T on the
 *    2nd counted day before the meeting day (T hours from the meeting day,
 *    24 from the 1st counted day before, 24 - T from the 2nd);
 *  - meeting on an excluded day: 00:00 of the 2nd counted day before it.
 *
 * The MA website is not confirmed as the legal posting place, so a late
 * posting is reported as "note" with details.downgradedFrom "possible_issue".
 */
import { describe, it, expect } from "vitest";
import { checkTiming } from "@/rules/evaluate";
import { loadRulePack } from "@/rules/loadPack";
import type { Meeting, MeetingType, Notice } from "@/types";

const TZ = "America/New_York";
const MA = loadRulePack("MA");
const MIN = 60_000;

const notice = (firstSeen: string, lastSeenAbsent: string): Notice => ({
  id: "n1",
  meetingId: "m1",
  version: 1,
  url: "https://example.gov/agenda",
  sha256: "x",
  firstSeen,
  lastSeenAbsent,
  rawText: "",
});
const meeting = (start: string, meetingType: MeetingType = "regular"): Meeting => ({
  id: "m1",
  bodyId: "b1",
  start,
  meetingType,
  sourceIds: {},
});
const iso = (s: string) => new Date(s).toISOString();
const shift = (s: string, ms: number) => new Date(new Date(s).getTime() + ms).toISOString();

function run(start: string, firstSeen: string, lastSeenAbsent: string, type: MeetingType = "regular") {
  const r = checkTiming(notice(firstSeen, lastSeenAbsent), meeting(start, type), MA, TZ);
  return { r, d: r.details as any };
}

// [label, meeting start (Boston local, explicit offset), hand-computed deadline,
//  hand-computed alternative deadline when Suffolk County's Evacuation Day (Mar 17)
//  or Bunker Hill Day (Jun 17) -- unconfirmed statewide -- is also not counted;
//  omitted when skipping those days does not move the deadline]
const DEADLINES: Array<[string, string, string, string?]> = [
  // Spec 6.3 and the ordinary week (March 2026, EDT)
  ["spec 6.3: Mon 7 PM -> previous Thu 7 PM", "2026-03-16T19:00:00-04:00", "2026-03-12T19:00:00-04:00"],
  // Tue 3/17/2026 is Evacuation Day: alt reading skips it (meeting day itself excluded -> Fri 00:00).
  ["Tue 7 PM -> Fri 7 PM (weekend skipped)", "2026-03-17T19:00:00-04:00", "2026-03-13T19:00:00-04:00", "2026-03-13T00:00:00-04:00"],
  // alt: Tue 3/17 skipped -> Mon 3/16 (#1), Fri 3/13 (#2)
  ["Wed 7 PM -> Mon 7 PM", "2026-03-18T19:00:00-04:00", "2026-03-16T19:00:00-04:00", "2026-03-13T19:00:00-04:00"],
  // alt: Wed 3/18 (#1), Tue 3/17 skipped, Mon 3/16 (#2)
  ["Thu 7 PM -> Tue 7 PM", "2026-03-19T19:00:00-04:00", "2026-03-17T19:00:00-04:00", "2026-03-16T19:00:00-04:00"],
  ["Fri 7 PM -> Wed 7 PM", "2026-03-20T19:00:00-04:00", "2026-03-18T19:00:00-04:00"],
  ["Sat 10 AM meeting (excluded day) -> Thu 00:00", "2026-03-21T10:00:00-04:00", "2026-03-19T00:00:00-04:00"],
  ["Sun 2 PM meeting (excluded day) -> Thu 00:00", "2026-03-22T14:00:00-04:00", "2026-03-19T00:00:00-04:00"],
  // Time-of-day boundaries
  ["Mon 00:00 -> Thu 00:00", "2026-03-16T00:00:00-04:00", "2026-03-12T00:00:00-04:00"],
  ["Mon 00:30 -> Thu 00:30", "2026-03-16T00:30:00-04:00", "2026-03-12T00:30:00-04:00"],
  ["Mon 23:59 -> Thu 23:59", "2026-03-16T23:59:00-04:00", "2026-03-12T23:59:00-04:00"],
  // DST (spring forward Sun 2026-03-08, fall back Sun 2026-11-01): wall clock, not elapsed hours
  ["DST spring: Mon 3/9 7 PM EDT -> Thu 3/5 7 PM EST", "2026-03-09T19:00:00-04:00", "2026-03-05T19:00:00-05:00"],
  ["DST spring: Mon 3/9 9 AM EDT -> Thu 3/5 9 AM EST", "2026-03-09T09:00:00-04:00", "2026-03-05T09:00:00-05:00"],
  ["DST spring: Tue 3/10 9 AM EDT -> Fri 3/6 9 AM EST", "2026-03-10T09:00:00-04:00", "2026-03-06T09:00:00-05:00"],
  ["DST fall: Mon 11/2 7 PM EST -> Thu 10/29 7 PM EDT", "2026-11-02T19:00:00-05:00", "2026-10-29T19:00:00-04:00"],
  ["DST fall: Tue 11/3 10 AM EST -> Fri 10/30 10 AM EDT", "2026-11-03T10:00:00-05:00", "2026-10-30T10:00:00-04:00"],
  // Patriots' Day, Mon 2026-04-20 (MA-only legal holiday)
  ["Patriots' Day week: Tue 4/21 7 PM -> Thu 4/16 7 PM", "2026-04-21T19:00:00-04:00", "2026-04-16T19:00:00-04:00"],
  ["meeting ON Patriots' Day Mon 4/20 7 PM -> Thu 4/16 00:00", "2026-04-20T19:00:00-04:00", "2026-04-16T00:00:00-04:00"],
  ["Patriots' Day week: Wed 4/22 7 PM -> Fri 4/17 7 PM", "2026-04-22T19:00:00-04:00", "2026-04-17T19:00:00-04:00"],
  ["Patriots' Day week: Thu 4/23 7 PM -> Tue 4/21 7 PM (unaffected)", "2026-04-23T19:00:00-04:00", "2026-04-21T19:00:00-04:00"],
  // Memorial Day, Mon 2026-05-25
  ["Memorial Day: Tue 5/26 7 PM -> Thu 5/21 7 PM", "2026-05-26T19:00:00-04:00", "2026-05-21T19:00:00-04:00"],
  ["Memorial Day: Wed 5/27 7 PM -> Fri 5/22 7 PM", "2026-05-27T19:00:00-04:00", "2026-05-22T19:00:00-04:00"],
  // Thanksgiving, Thu 2026-11-26 (Friday after is NOT a legal holiday)
  ["Thanksgiving: Mon 11/30 7 PM -> Wed 11/25 7 PM (Fri counted, Thu skipped)", "2026-11-30T19:00:00-05:00", "2026-11-25T19:00:00-05:00"],
  ["Thanksgiving: Fri 11/27 7 PM -> Tue 11/24 7 PM", "2026-11-27T19:00:00-05:00", "2026-11-24T19:00:00-05:00"],
  ["Thanksgiving: Tue 12/1 7 PM -> Fri 11/27 7 PM (Fri counted)", "2026-12-01T19:00:00-05:00", "2026-11-27T19:00:00-05:00"],
  // Saturday holiday: July 4 2026 is a Saturday; MA does not move it to Fri 7/3
  ["Sat holiday 7/4/2026: Mon 7/6 7 PM -> Thu 7/2 7 PM (Fri 7/3 counted)", "2026-07-06T19:00:00-04:00", "2026-07-02T19:00:00-04:00"],
  ["Sat holiday 7/4/2026: Tue 7/7 7 PM -> Fri 7/3 7 PM", "2026-07-07T19:00:00-04:00", "2026-07-03T19:00:00-04:00"],
  ["meeting ON Sat 7/4/2026 noon -> Thu 7/2 00:00", "2026-07-04T12:00:00-04:00", "2026-07-02T00:00:00-04:00"],
  // Sunday holiday observed Monday: July 4 2027 is a Sunday -> Mon 7/5/2027 excluded
  ["Sun holiday 7/4/2027: Tue 7/6 7 PM -> Thu 7/1 7 PM", "2027-07-06T19:00:00-04:00", "2027-07-01T19:00:00-04:00"],
  ["Sun holiday 7/4/2027: Wed 7/7 7 PM -> Fri 7/2 7 PM", "2027-07-07T19:00:00-04:00", "2027-07-02T19:00:00-04:00"],
  ["meeting ON observed Mon 7/5/2027 6 PM -> Thu 7/1 00:00", "2027-07-05T18:00:00-04:00", "2027-07-01T00:00:00-04:00"],
  // Other Saturday holidays in MA (not moved to Friday)
  ["Juneteenth Sat 6/19/2027: Mon 6/21 7 PM -> Thu 6/17 7 PM (Fri 6/18 counted)", "2027-06-21T19:00:00-04:00", "2027-06-17T19:00:00-04:00", "2027-06-16T19:00:00-04:00"], // alt: Thu 6/17 Bunker Hill Day skipped -> Wed 6/16
  ["Christmas Sat 12/25/2027: Mon 12/27 7 PM -> Thu 12/23 7 PM (Fri 12/24 counted)", "2027-12-27T19:00:00-05:00", "2027-12-23T19:00:00-05:00"],
  ["New Year Sat 1/1/2028: Mon 1/3/2028 7 PM -> Thu 12/30/2027 7 PM (Fri 12/31 counted)", "2028-01-03T19:00:00-05:00", "2027-12-30T19:00:00-05:00"],
  // Weekday holidays
  ["Christmas Fri 12/25/2026: Mon 12/28 7 PM -> Wed 12/23 7 PM", "2026-12-28T19:00:00-05:00", "2026-12-23T19:00:00-05:00"],
  ["New Year Fri 1/1/2027: Mon 1/4/2027 7 PM -> Wed 12/30/2026 7 PM", "2027-01-04T19:00:00-05:00", "2026-12-30T19:00:00-05:00"],
  ["Veterans Day Wed 11/11/2026: Thu 11/12 7 PM -> Mon 11/9 7 PM", "2026-11-12T19:00:00-05:00", "2026-11-09T19:00:00-05:00"],
  ["Veterans Day Wed 11/11/2026: Fri 11/13 10 AM -> Tue 11/10 10 AM", "2026-11-13T10:00:00-05:00", "2026-11-10T10:00:00-05:00"],
  ["Juneteenth Fri 6/19/2026: Mon 6/22 7 PM -> Wed 6/17 7 PM", "2026-06-22T19:00:00-04:00", "2026-06-17T19:00:00-04:00", "2026-06-16T19:00:00-04:00"], // alt: Wed 6/17 Bunker Hill Day skipped -> Tue 6/16
  ["MLK Day Mon 1/19/2026: Tue 1/20 7 PM -> Thu 1/15 7 PM", "2026-01-20T19:00:00-05:00", "2026-01-15T19:00:00-05:00"],
  ["Washington's Birthday Mon 2/16/2026: Wed 2/18 7 PM -> Fri 2/13 7 PM", "2026-02-18T19:00:00-05:00", "2026-02-13T19:00:00-05:00"],
  ["Labor Day Mon 9/7/2026: Wed 9/9 7 AM -> Fri 9/4 7 AM", "2026-09-09T07:00:00-04:00", "2026-09-04T07:00:00-04:00"],
  ["Columbus Day Mon 10/12/2026: Tue 10/13 6:30 PM -> Thu 10/8 6:30 PM", "2026-10-13T18:30:00-04:00", "2026-10-08T18:30:00-04:00"],
];

describe("MA timing: hand-computed deadlines (G.L. c. 30A s. 20(b))", () => {
  it.each(DEADLINES)("%s", (_label, start, deadline, alt) => {
    // First seen one minute after the deadline, last seen absent exactly at it.
    // Any alt deadline is earlier, so both readings say late.
    const { r, d } = run(start, shift(deadline, MIN), iso(deadline));
    expect(d.ruleKind).toBe("fixed");
    expect(d.readings).toHaveLength(alt ? 2 : 1);
    expect(d.readings[0].deadline).toBe(iso(deadline));
    expect(d.readings[0].label).not.toContain("unconfirmed");
    if (alt) {
      expect(d.readings[1].deadline).toBe(iso(alt));
      expect(d.readings[1].label).toBe(`${d.readings[0].label}, also not counting unconfirmed MA state/county holidays`);
      expect(d.readings.map((x: any) => x.verdict)).toEqual(["possible_issue", "possible_issue"]);
    }
    expect(r.ruleCite).toBe("Mass. Gen. Laws c. 30A, s. 20(b)");
    expect(r.result).toBe("note");
    expect(d.downgradedFrom).toBe("possible_issue");
  });
});

describe("MA timing: window boundaries around each hand-computed deadline", () => {
  const boundaryCases = DEADLINES.flatMap(([label, start, deadline, alt]) => [
    // firstSeen exactly at the deadline -> meets; but if the alt reading's deadline
    // is earlier, that reading says late and the readings disagree -> can't tell
    [`${label} | first seen AT deadline`, start, iso(deadline), shift(deadline, -60 * MIN), alt ? "cant_tell" : "meets_the_rule", undefined],
    // deadline strictly inside (absent, firstSeen] -> can't tell
    [`${label} | deadline inside window`, start, shift(deadline, MIN), shift(deadline, -MIN), "cant_tell", undefined],
    ...(alt
      ? [
          // first seen exactly at the (earlier) alt deadline -> meets under both readings
          [`${label} | first seen AT alt deadline`, start, iso(alt), shift(alt, -60 * MIN), "meets_the_rule", undefined],
          // alt deadline inside the window, base already met -> readings disagree
          [`${label} | alt deadline inside window`, start, shift(alt, MIN), shift(alt, -MIN), "cant_tell", undefined],
        ]
      : []),
  ] as Array<[string, string, string, string, string, string | undefined]>);

  it.each(boundaryCases)("%s", (_label, start, firstSeen, absent, expected, downgradedFrom) => {
    const { r, d } = run(start, firstSeen, absent);
    expect(r.result).toBe(expected);
    expect(d.downgradedFrom).toBe(downgradedFrom);
  });
});

// [label, meeting start, firstSeen, lastSeenAbsent, meetingType, expected result, expected downgradedFrom]
const SCENARIOS: Array<[string, string, string, string, MeetingType, string, string | undefined]> = [
  [
    "spec 6.3: Mon 7 PM meeting, first seen Fri 3 PM, absent Fri 2 PM -> raw possible issue, note",
    "2026-03-16T19:00:00-04:00", "2026-03-13T15:00:00-04:00", "2026-03-13T14:00:00-04:00", "regular", "note", "possible_issue",
  ],
  [
    "spec 6.3 meeting, posted Thu 6 PM (absent 5 PM) -> meets",
    "2026-03-16T19:00:00-04:00", "2026-03-12T18:00:00-04:00", "2026-03-12T17:00:00-04:00", "regular", "meets_the_rule", undefined,
  ],
  [
    "spec 6.3 meeting, absent exactly at Thu 7 PM, first seen 7:05 PM -> raw possible issue",
    "2026-03-16T19:00:00-04:00", "2026-03-12T19:05:00-04:00", "2026-03-12T19:00:00-04:00", "regular", "note", "possible_issue",
  ],
  [
    "spec 6.3 meeting, window Thu 6 PM..Fri 9 AM straddles the deadline -> can't tell",
    "2026-03-16T19:00:00-04:00", "2026-03-13T09:00:00-04:00", "2026-03-12T18:00:00-04:00", "regular", "cant_tell", undefined,
  ],
  [
    "special meeting uses the same 'any' rule -> raw possible issue",
    "2026-03-16T19:00:00-04:00", "2026-03-13T15:00:00-04:00", "2026-03-13T14:00:00-04:00", "special", "note", "possible_issue",
  ],
  [
    "special meeting posted Wed -> meets",
    "2026-03-16T19:00:00-04:00", "2026-03-11T12:00:00-04:00", "2026-03-11T11:00:00-04:00", "special", "meets_the_rule", undefined,
  ],
  // Missing lastSeenAbsent
  [
    "missing lastSeenAbsent, first seen before deadline -> meets",
    "2026-03-16T19:00:00-04:00", "2026-03-11T12:00:00-04:00", "", "regular", "meets_the_rule", undefined,
  ],
  [
    "missing lastSeenAbsent, first seen exactly at deadline -> meets",
    "2026-03-16T19:00:00-04:00", "2026-03-12T19:00:00-04:00", "", "regular", "meets_the_rule", undefined,
  ],
  [
    "missing lastSeenAbsent, first seen after deadline -> can't tell (could have been posted earlier)",
    "2026-03-16T19:00:00-04:00", "2026-03-13T15:00:00-04:00", "", "regular", "cant_tell", undefined,
  ],
  // Holiday-sensitive cases where a wrong calendar flips the answer
  [
    "Patriots' Day: Tue 4/21 meeting, posted Fri 4/17 9 AM -> late (deadline Thu 4/16 7 PM)",
    "2026-04-21T19:00:00-04:00", "2026-04-17T09:00:00-04:00", "2026-04-17T08:00:00-04:00", "regular", "note", "possible_issue",
  ],
  [
    "Patriots' Day: Tue 4/21 meeting, posted Thu 4/16 6 PM -> meets",
    "2026-04-21T19:00:00-04:00", "2026-04-16T18:00:00-04:00", "2026-04-16T17:00:00-04:00", "regular", "meets_the_rule", undefined,
  ],
  [
    "Memorial Day: Tue 5/26 meeting, posted Fri 5/22 noon -> late (deadline Thu 5/21 7 PM)",
    "2026-05-26T19:00:00-04:00", "2026-05-22T12:00:00-04:00", "2026-05-22T11:00:00-04:00", "regular", "note", "possible_issue",
  ],
  [
    "Thanksgiving: Mon 11/30 meeting, posted Wed 11/25 6 PM -> meets",
    "2026-11-30T19:00:00-05:00", "2026-11-25T18:00:00-05:00", "2026-11-25T17:00:00-05:00", "regular", "meets_the_rule", undefined,
  ],
  [
    "Thanksgiving: Mon 11/30 meeting, posted Wed 11/25 8 PM -> late",
    "2026-11-30T19:00:00-05:00", "2026-11-25T20:00:00-05:00", "2026-11-25T19:30:00-05:00", "regular", "note", "possible_issue",
  ],
  [
    "Sat holiday 7/4/2026 not moved: Tue 7/7 meeting, posted Fri 7/3 6 PM -> meets (deadline Fri 7/3 7 PM)",
    "2026-07-07T19:00:00-04:00", "2026-07-03T18:00:00-04:00", "2026-07-03T17:00:00-04:00", "regular", "meets_the_rule", undefined,
  ],
  [
    "Sat holiday 7/4/2026 not moved: Mon 7/6 meeting, posted Thu 7/2 6 PM -> meets",
    "2026-07-06T19:00:00-04:00", "2026-07-02T18:00:00-04:00", "2026-07-02T17:00:00-04:00", "regular", "meets_the_rule", undefined,
  ],
  [
    "Sun holiday 7/4/2027 observed Mon: Tue 7/6 meeting, posted Fri 7/2 9 AM -> late",
    "2027-07-06T19:00:00-04:00", "2027-07-02T09:00:00-04:00", "2027-07-02T08:00:00-04:00", "regular", "note", "possible_issue",
  ],
  [
    "DST spring: Mon 3/9 7 PM EDT, posted Thu 3/5 6:59 PM EST -> meets",
    "2026-03-09T19:00:00-04:00", "2026-03-05T18:59:00-05:00", "2026-03-05T18:00:00-05:00", "regular", "meets_the_rule", undefined,
  ],
  [
    "DST spring: Mon 3/9 7 PM EDT, posted Thu 3/5 8 PM EST (absent 7:30 PM) -> late",
    "2026-03-09T19:00:00-04:00", "2026-03-05T20:00:00-05:00", "2026-03-05T19:30:00-05:00", "regular", "note", "possible_issue",
  ],
  [
    "DST fall: Mon 11/2 7 PM EST, posted Thu 10/29 7:30 PM EDT (absent 7:15) -> late",
    "2026-11-02T19:00:00-05:00", "2026-10-29T19:30:00-04:00", "2026-10-29T19:15:00-04:00", "regular", "note", "possible_issue",
  ],
];

describe("MA timing: posting scenarios", () => {
  it.each(SCENARIOS)("%s", (_label, start, firstSeen, absent, type, expected, downgradedFrom) => {
    const { r, d } = run(start, firstSeen, absent, type);
    expect(r.result).toBe(expected);
    expect(d.downgradedFrom).toBe(downgradedFrom);
    expect(typeof d.physicalPostingNote).toBe("string");
  });
});

// Emergency meetings: "as much notice as is reasonably possible" -> no number, always a note.
const EMERGENCY: Array<[string, string, string]> = [
  ["posted one hour before", "2026-03-16T18:00:00-04:00", "2026-03-16T17:00:00-04:00"],
  ["posted a week before", "2026-03-09T19:00:00-04:00", "2026-03-09T18:00:00-04:00"],
  ["posted after the meeting started", "2026-03-16T19:30:00-04:00", "2026-03-16T19:00:00-04:00"],
  ["missing lastSeenAbsent", "2026-03-16T12:00:00-04:00", ""],
];

describe("MA timing: emergency meetings", () => {
  it.each(EMERGENCY)("%s -> note, never judged", (_label, firstSeen, absent) => {
    const { r, d } = run("2026-03-16T19:00:00-04:00", firstSeen, absent, "emergency");
    expect(r.result).toBe("note");
    expect(d.ruleKind).toBe("reasonable_no_number");
    expect(d.readings).toEqual([]);
    expect(d.downgradedFrom).toBeUndefined();
  });
});
