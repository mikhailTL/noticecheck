/**
 * Texas timing rule tests (spec 6.1-6.3, 17; feature F04).
 *
 * Statute: Tex. Gov't Code 551.043(a) as amended by HB 1522 (eff. Sept 1, 2025):
 * notice posted at least 3 business days before the meeting, excluding
 * Saturdays, Sundays and legal holidays. Pilot holiday list = US federal
 * holidays with the federal observed rule.
 *
 * Texas state holidays (Gov't Code 662.003(b): Jan 19, Mar 2, Apr 21, Aug 27,
 * the Friday after Thanksgiving, Dec 24, Dec 26; actual dates, no weekend
 * shifting) are UNCERTAIN: whether they are "business days" is unclear. The
 * engine first counts without them (two readings). It then recounts with them
 * excluded; only if that changes a deadline are the recount's two readings
 * appended (labels suffixed ", also not counting unconfirmed TX state/county
 * holidays"), giving four readings; disagreement -> cant_tell.
 *
 * "Business day" is undefined and the statute does not say whether the
 * posting day counts. Let D = the 3rd business day strictly before the
 * meeting's local (America/Chicago) date.
 *   lenient (posting day counts):        deadline = local midnight at END of D
 *   strict  (posting day does not count): deadline = local midnight at START of D
 * Readings that disagree -> cant_tell. Emergency (551.045): 1 hour, one reading.
 *
 * Every expectation below was computed by hand from a calendar, not copied
 * from engine output. 2026 DST: starts Sun 2026-03-08, ends Sun 2026-11-01.
 * 2026 weekdays of TX state holidays: Mon 03-02, Tue 04-21, Thu 08-27, Fri 11-27,
 * Thu 12-24 (Sat 12-26 is a weekend anyway); 2027: Tue 01-19.
 */
import { describe, it, expect } from "vitest";
import { checkTiming } from "@/rules/evaluate";
import { loadRulePack } from "@/rules/loadPack";
import type { Meeting, MeetingType, Notice } from "@/types";

const TZ = "America/Chicago";
const pack = loadRulePack("TX");

const n = (firstSeen: string, lastSeenAbsent = ""): Notice => ({
  id: "n1",
  meetingId: "m1",
  version: 1,
  url: "x",
  sha256: "x",
  firstSeen,
  lastSeenAbsent,
  rawText: "",
});
const m = (start: string, meetingType: MeetingType = "regular"): Meeting => ({
  id: "m1",
  bodyId: "b1",
  start,
  meetingType,
  sourceIds: {},
});
const iso = (s: string) => new Date(s).toISOString();
const shift = (s: string, ms: number) => new Date(new Date(s).getTime() + ms).toISOString();
const run = (meetingStart: string, firstSeen: string, absent = "", type: MeetingType = "regular") =>
  checkTiming(n(firstSeen, absent), m(meetingStart, type), pack, TZ);
const details = (r: ReturnType<typeof checkTiming>) => r.details as any;
const M = "meets_the_rule";
const P = "possible_issue";

// ---------------------------------------------------------------------------
// 1. Deadline computation:
//    [case, meeting start, lenient, strict, more, fewer]
//    lenient = 00:00 local on D+1, strict = 00:00 local on D.
//    more  = [lenient, strict] recounted with TX state holidays also excluded
//            (D', earlier than D), or null when D' = D.
//    fewer = [lenient, strict] recounted with Columbus Day and weekend-shifted
//            observed dates counted as business days (D'', later than D), or
//            null when D'' = D.
//    Readings order: base, more, fewer -> 2, 4 or 6 readings.
//
//    No 6-reading row exists: across 2026-2100 the nearest weekday TX-only
//    holiday and uncertain non-holiday are 11 calendar days apart (Fri after
//    Thanksgiving 2029-11-23 vs Mon 2029-11-12), more than any 3-business-day
//    counting span can cover; where they coincide (e.g. Fri 2027-12-24, Christmas
//    observed and a TX holiday) the day is already base-excluded, so "more"
//    changes nothing.
// ---------------------------------------------------------------------------
type Pair = [string, string];
type DeadlineCase = [string, string, string, string, Pair | null, Pair | null];
const deadlineCases: DeadlineCase[] = [
  // Ordinary weeks (March 2026, after DST start; CDT = -05:00)
  ["Mon 03-16 meeting: Fri13, Thu12, Wed11 -> D=Wed 03-11", "2026-03-16T18:00:00-05:00", "2026-03-12T00:00:00-05:00", "2026-03-11T00:00:00-05:00", null, null],
  ["Tue 03-17 meeting: Mon16, Fri13, Thu12 -> D=Thu 03-12", "2026-03-17T18:00:00-05:00", "2026-03-13T00:00:00-05:00", "2026-03-12T00:00:00-05:00", null, null],
  ["Wed 03-18 meeting: Tue17, Mon16, Fri13 -> D=Fri 03-13 (lenient = Sat 00:00)", "2026-03-18T18:00:00-05:00", "2026-03-14T00:00:00-05:00", "2026-03-13T00:00:00-05:00", null, null],
  ["Thu 03-19 meeting: Wed18, Tue17, Mon16 -> D=Mon 03-16", "2026-03-19T18:00:00-05:00", "2026-03-17T00:00:00-05:00", "2026-03-16T00:00:00-05:00", null, null],
  ["Fri 03-20 meeting: Thu19, Wed18, Tue17 -> D=Tue 03-17", "2026-03-20T18:00:00-05:00", "2026-03-18T00:00:00-05:00", "2026-03-17T00:00:00-05:00", null, null],
  ["Sat 03-21 meeting: Fri20, Thu19, Wed18 -> D=Wed 03-18", "2026-03-21T10:00:00-05:00", "2026-03-19T00:00:00-05:00", "2026-03-18T00:00:00-05:00", null, null],
  ["Sun 03-22 meeting: Fri20, Thu19, Wed18 -> D=Wed 03-18", "2026-03-22T14:00:00-05:00", "2026-03-19T00:00:00-05:00", "2026-03-18T00:00:00-05:00", null, null],
  ["Mon 03-16 00:30 meeting (early): still local Monday -> D=Wed 03-11", "2026-03-16T00:30:00-05:00", "2026-03-12T00:00:00-05:00", "2026-03-11T00:00:00-05:00", null, null],
  ["Mon 03-16 23:30 meeting (04:30Z Tue): local Monday -> D=Wed 03-11", "2026-03-16T23:30:00-05:00", "2026-03-12T00:00:00-05:00", "2026-03-11T00:00:00-05:00", null, null],
  // DST spring-forward week: meeting in CDT (-05), deadlines in CST (-06)
  ["Mon 03-09 (day after DST start): Fri6, Thu5, Wed4 -> D=Wed 03-04 (CST)", "2026-03-09T18:00:00-05:00", "2026-03-05T00:00:00-06:00", "2026-03-04T00:00:00-06:00", null, null],
  ["Tue 03-10: Mon9, Fri6, Thu5 -> D=Thu 03-05 (CST)", "2026-03-10T18:00:00-05:00", "2026-03-06T00:00:00-06:00", "2026-03-05T00:00:00-06:00", null, null],
  ["Wed 03-11: Tue10, Mon9, Fri6 -> D=Fri 03-06 (CST); lenient Sat 03-07 00:00 CST", "2026-03-11T18:00:00-05:00", "2026-03-07T00:00:00-06:00", "2026-03-06T00:00:00-06:00", null, null],
  // DST fall-back week: meeting in CST (-06), deadlines in CDT (-05)
  ["Tue 11-03 (after DST end): Mon2, Fri10-30, Thu10-29 -> D=Thu 10-29 (CDT)", "2026-11-03T18:00:00-06:00", "2026-10-30T00:00:00-05:00", "2026-10-29T00:00:00-05:00", null, null],
  ["Wed 11-04: Tue3, Mon2, Fri10-30 -> D=Fri 10-30 (CDT); lenient Sat 10-31 00:00 CDT", "2026-11-04T18:00:00-06:00", "2026-10-31T00:00:00-05:00", "2026-10-30T00:00:00-05:00", null, null],
  ["Thu 11-05: Wed4, Tue3, Mon2 -> D=Mon 11-02 (CST)", "2026-11-05T18:00:00-06:00", "2026-11-03T00:00:00-06:00", "2026-11-02T00:00:00-06:00", null, null],
  // Veterans Day: Wed 2026-11-11
  ["Fri 11-13: Thu12, [Wed11 Veterans Day], Tue10, Mon9 -> D=Mon 11-09", "2026-11-13T18:00:00-06:00", "2026-11-10T00:00:00-06:00", "2026-11-09T00:00:00-06:00", null, null],
  // Thanksgiving: Thu 2026-11-26 (Fri 11-27 is a TX state holiday: uncertain -> alt readings)
  ["Mon 11-30: Fri27, [Thu26 Thanksgiving], Wed25, Tue24 -> D=Tue 11-24; alt [Fri27 TX], Wed25, Tue24, Mon23 -> D'=Mon 11-23", "2026-11-30T18:00:00-06:00", "2026-11-25T00:00:00-06:00", "2026-11-24T00:00:00-06:00", ["2026-11-24T00:00:00-06:00", "2026-11-23T00:00:00-06:00"], null],
  ["Tue 12-01: Mon30, Fri27, [Thu26], Wed25 -> D=Wed 11-25; alt Mon30, [Fri27 TX], Wed25, Tue24 -> D'=Tue 11-24", "2026-12-01T18:00:00-06:00", "2026-11-26T00:00:00-06:00", "2026-11-25T00:00:00-06:00", ["2026-11-25T00:00:00-06:00", "2026-11-24T00:00:00-06:00"], null],
  ["Fri 11-27 (meeting on the TX day, not counted anyway): [Thu26], Wed25, Tue24, Mon23 -> D=Mon 11-23; no alt", "2026-11-27T10:00:00-06:00", "2026-11-24T00:00:00-06:00", "2026-11-23T00:00:00-06:00", null, null],
  ["Thu 11-26 (meeting on the holiday): Wed25, Tue24, Mon23 -> D=Mon 11-23", "2026-11-26T10:00:00-06:00", "2026-11-24T00:00:00-06:00", "2026-11-23T00:00:00-06:00", null, null],
  // Christmas: Fri 2026-12-25
  ["Mon 12-28: [Fri25 Christmas], Thu24, Wed23, Tue22 -> D=Tue 12-22; alt [Thu24 TX], Wed23, Tue22, Mon21 -> D'=Mon 12-21", "2026-12-28T18:00:00-06:00", "2026-12-23T00:00:00-06:00", "2026-12-22T00:00:00-06:00", ["2026-12-22T00:00:00-06:00", "2026-12-21T00:00:00-06:00"], null],
  ["Tue 12-29: Mon28, [Fri25], Thu24, Wed23 -> D=Wed 12-23; alt Mon28, [Thu24 TX], Wed23, Tue22 -> D'=Tue 12-22", "2026-12-29T18:00:00-06:00", "2026-12-24T00:00:00-06:00", "2026-12-23T00:00:00-06:00", ["2026-12-23T00:00:00-06:00", "2026-12-22T00:00:00-06:00"], null],
  // New Year's Day: Fri 2027-01-01 (count crosses the year boundary)
  ["Mon 2027-01-04: [Fri 01-01 New Year], Thu12-31, Wed12-30, Tue12-29 -> D=Tue 2026-12-29; no TX day in span (12-24/12-26 before D)", "2027-01-04T18:00:00-06:00", "2026-12-30T00:00:00-06:00", "2026-12-29T00:00:00-06:00", null, null],
  // MLK Day: Mon 2027-01-18 (3rd Monday of Jan 2027)
  ["Tue 2027-01-19 (meeting on the TX day): [Mon18 MLK], Fri15, Thu14, Wed13 -> D=Wed 01-13; no alt", "2027-01-19T18:00:00-06:00", "2027-01-14T00:00:00-06:00", "2027-01-13T00:00:00-06:00", null, null],
  ["Wed 2027-01-20: Tue19, [Mon18 MLK], Fri15, Thu14 -> D=Thu 01-14; alt [Tue19 TX], [Mon18], Fri15, Thu14, Wed13 -> D'=Wed 01-13", "2027-01-20T18:00:00-06:00", "2027-01-15T00:00:00-06:00", "2027-01-14T00:00:00-06:00", ["2027-01-14T00:00:00-06:00", "2027-01-13T00:00:00-06:00"], null],
  // Juneteenth: Fri 2026-06-19
  ["Mon 06-22: [Fri19 Juneteenth], Thu18, Wed17, Tue16 -> D=Tue 06-16", "2026-06-22T18:00:00-05:00", "2026-06-17T00:00:00-05:00", "2026-06-16T00:00:00-05:00", null, null],
  // Independence Day: Sat 2026-07-04, observed Fri 2026-07-03
  ["Mon 07-06: [Fri03 observed July 4], Thu02, Wed01, Tue06-30 -> D=Tue 06-30; fewer Fri03, Thu02, Wed01 -> D''=Wed 07-01", "2026-07-06T18:00:00-05:00", "2026-07-01T00:00:00-05:00", "2026-06-30T00:00:00-05:00", null, ["2026-07-02T00:00:00-05:00", "2026-07-01T00:00:00-05:00"]],
  ["Tue 07-07: Mon06, [Fri03 observed], Thu02, Wed01 -> D=Wed 07-01; fewer Mon06, Fri03, Thu02 -> D''=Thu 07-02", "2026-07-07T18:00:00-05:00", "2026-07-02T00:00:00-05:00", "2026-07-01T00:00:00-05:00", null, ["2026-07-03T00:00:00-05:00", "2026-07-02T00:00:00-05:00"]],
  // Columbus Day Mon 2026-10-12 (federal, maybe not a TX holiday)
  ["Thu 10-15: Wed14, Tue13, [Mon12 Columbus], Fri09 -> D=Fri 10-09; fewer Wed14, Tue13, Mon12 -> D''=Mon 10-12", "2026-10-15T18:00:00-05:00", "2026-10-10T00:00:00-05:00", "2026-10-09T00:00:00-05:00", null, ["2026-10-13T00:00:00-05:00", "2026-10-12T00:00:00-05:00"]],
  ["Tue 10-13: [Mon12 Columbus], Fri09, Thu08, Wed07 -> D=Wed 10-07; fewer Mon12, Fri09, Thu08 -> D''=Thu 10-08", "2026-10-13T18:00:00-05:00", "2026-10-08T00:00:00-05:00", "2026-10-07T00:00:00-05:00", null, ["2026-10-09T00:00:00-05:00", "2026-10-08T00:00:00-05:00"]],
  ["Mon 10-12 (meeting on Columbus Day): Fri09, Thu08, Wed07 -> D=Wed 10-07; no alt", "2026-10-12T18:00:00-05:00", "2026-10-08T00:00:00-05:00", "2026-10-07T00:00:00-05:00", null, null],
  // 2027 weekend-shifted observed dates: Fri 06-18 (Juneteenth Sat), Mon 07-05 (July 4 Sun),
  // Fri 12-24 (Christmas Sat; also a TX Dec 24 holiday, base-excluded already), Fri 12-31 (Jan 1 2028 Sat)
  ["Tue 2027-06-22: Mon21, [Fri18 observed Juneteenth], Thu17, Wed16 -> D=Wed 06-16; fewer Mon21, Fri18, Thu17 -> D''=Thu 06-17", "2027-06-22T18:00:00-05:00", "2027-06-17T00:00:00-05:00", "2027-06-16T00:00:00-05:00", null, ["2027-06-18T00:00:00-05:00", "2027-06-17T00:00:00-05:00"]],
  ["Tue 2027-07-06: [Mon05 observed July 4], Fri02, Thu01, Wed06-30 -> D=Wed 06-30; fewer Mon05, Fri02, Thu01 -> D''=Thu 07-01", "2027-07-06T18:00:00-05:00", "2027-07-01T00:00:00-05:00", "2027-06-30T00:00:00-05:00", null, ["2027-07-02T00:00:00-05:00", "2027-07-01T00:00:00-05:00"]],
  ["Tue 2027-12-28: Mon27, [Fri24 observed Christmas + TX Dec 24], Thu23, Wed22 -> D=Wed 12-22; more: no change (Dec 26 is Sun); fewer Mon27, Fri24, Thu23 -> D''=Thu 12-23", "2027-12-28T18:00:00-06:00", "2027-12-23T00:00:00-06:00", "2027-12-22T00:00:00-06:00", null, ["2027-12-24T00:00:00-06:00", "2027-12-23T00:00:00-06:00"]],
  ["Mon 2028-01-03: [Fri 12-31 observed New Year 2028], Thu30, Wed29, Tue28 -> D=Tue 2027-12-28; fewer Fri31, Thu30, Wed29 -> D''=Wed 12-29", "2028-01-03T18:00:00-06:00", "2027-12-29T00:00:00-06:00", "2027-12-28T00:00:00-06:00", null, ["2027-12-30T00:00:00-06:00", "2027-12-29T00:00:00-06:00"]],
  // Memorial Day: Mon 2026-05-25; Labor Day: Mon 2026-09-07
  ["Wed 05-27: Tue26, [Mon25 Memorial Day], Fri22, Thu21 -> D=Thu 05-21", "2026-05-27T18:00:00-05:00", "2026-05-22T00:00:00-05:00", "2026-05-21T00:00:00-05:00", null, null],
  ["Wed 09-09: Tue08, [Mon07 Labor Day], Fri04, Thu03 -> D=Thu 09-03 (Aug 27 is before D: no alt)", "2026-09-09T18:00:00-05:00", "2026-09-04T00:00:00-05:00", "2026-09-03T00:00:00-05:00", null, null],
  // Other TX state holidays (Mar 2, Apr 21, Aug 27)
  ["Mon 03-02 meeting (on the TX day, not counted anyway): Fri27, Thu26, Wed25 -> D=Wed 02-25; no alt", "2026-03-02T18:00:00-06:00", "2026-02-26T00:00:00-06:00", "2026-02-25T00:00:00-06:00", null, null],
  ["Tue 03-03: Mon02, Fri27, Thu26 -> D=Thu 02-26; alt [Mon02 TX], Fri27, Thu26, Wed25 -> D'=Wed 02-25", "2026-03-03T18:00:00-06:00", "2026-02-27T00:00:00-06:00", "2026-02-26T00:00:00-06:00", ["2026-02-26T00:00:00-06:00", "2026-02-25T00:00:00-06:00"], null],
  ["Wed 03-04: Tue03, Mon02, Fri27 -> D=Fri 02-27; alt Tue03, [Mon02 TX], Fri27, Thu26 -> D'=Thu 02-26", "2026-03-04T18:00:00-06:00", "2026-02-28T00:00:00-06:00", "2026-02-27T00:00:00-06:00", ["2026-02-27T00:00:00-06:00", "2026-02-26T00:00:00-06:00"], null],
  ["Thu 04-23: Wed22, Tue21, Mon20 -> D=Mon 04-20; alt Wed22, [Tue21 TX], Mon20, Fri17 -> D'=Fri 04-17", "2026-04-23T18:00:00-05:00", "2026-04-21T00:00:00-05:00", "2026-04-20T00:00:00-05:00", ["2026-04-18T00:00:00-05:00", "2026-04-17T00:00:00-05:00"], null],
  ["Mon 08-31: Fri28, Thu27, Wed26 -> D=Wed 08-26; alt Fri28, [Thu27 TX], Wed26, Tue25 -> D'=Tue 08-25", "2026-08-31T18:00:00-05:00", "2026-08-27T00:00:00-05:00", "2026-08-26T00:00:00-05:00", ["2026-08-26T00:00:00-05:00", "2026-08-25T00:00:00-05:00"], null],
];

const BASE_LABELS = [
  "if the day the notice is posted counts toward the required days",
  "if the day the notice is posted does not count toward the required days",
];
const ALT_SUFFIX = ", also not counting unconfirmed TX state/county holidays";

const FEWER_SUFFIX = ", counting days that may not be TX holidays";

/**
 * Window rule from spec 6.1 (applied to the hand-computed deadlines above, so
 * the expected verdict per reading is derived from the statute arithmetic, not
 * from engine output).
 */
const windowVerdict = (firstSeen: string, absent: string, deadline: string) =>
  Date.parse(firstSeen) <= Date.parse(deadline) ? M : absent && Date.parse(absent) >= Date.parse(deadline) ? P : "cant_tell";
const expectedVerdicts = (c: DeadlineCase, firstSeen: string, absent: string) =>
  [c[2], c[3], ...(c[4] ?? []), ...(c[5] ?? [])].map((dl) => windowVerdict(firstSeen, absent, dl));
const combined = (v: string[]) => (new Set(v).size === 1 ? v[0] : "cant_tell");

describe("TX 551.043(a): deadline readings (3 business days)", () => {
  it.each(deadlineCases)("%s", (_label, start, lenient, strict, more, fewer) => {
    // Posted 1s before the earliest hand-computed deadline -> meets under every reading.
    const earliest = more ? more[1] : strict;
    const r = run(start, shift(earliest, -1000), shift(earliest, -3_600_000));
    const d = details(r);
    const expected = [
      { label: BASE_LABELS[0], deadline: iso(lenient), verdict: M },
      { label: BASE_LABELS[1], deadline: iso(strict), verdict: M },
    ];
    if (more) {
      expected.push(
        { label: BASE_LABELS[0] + ALT_SUFFIX, deadline: iso(more[0]), verdict: M },
        { label: BASE_LABELS[1] + ALT_SUFFIX, deadline: iso(more[1]), verdict: M },
      );
    }
    if (fewer) {
      expected.push(
        { label: BASE_LABELS[0] + FEWER_SUFFIX, deadline: iso(fewer[0]), verdict: M },
        { label: BASE_LABELS[1] + FEWER_SUFFIX, deadline: iso(fewer[1]), verdict: M },
      );
    }
    expect(d.readings).toEqual(expected);
    expect(r.result).toBe(M);
  });

  it.each(deadlineCases)("%s -- posted during D (noon) -> cant_tell (readings disagree)", (...c) => {
    // D is never a Sunday, so no DST change falls inside it: noon = start of D + 12h.
    // more deadlines are at or before the start of D -> possible; fewer deadlines are at or after the end of D -> meets.
    const [, start, , strict, more, fewer] = c;
    const fs = shift(strict, 12 * 3_600_000);
    const ab = shift(strict, 11 * 3_600_000);
    const r = run(start, fs, ab);
    const expected = [M, P, ...(more ? [P, P] : []), ...(fewer ? [M, M] : [])];
    expect(expectedVerdicts(c, fs, ab)).toEqual(expected); // sanity of the hand data
    expect(details(r).readings.map((x: any) => x.verdict)).toEqual(expected);
    expect(r.result).toBe("cant_tell");
  });

  it.each(deadlineCases)("%s -- first seen 1s after lenient deadline, absent at it", (...c) => {
    // Base and more readings -> possible_issue. Fewer readings: lenient (end of D'') meets;
    // strict (start of D'') meets when D'' starts after D+1, else possible (D'' = D+1).
    const [, start, lenient, , more, fewer] = c;
    const fs = shift(lenient, 1000);
    const r = run(start, fs, iso(lenient));
    const expected = expectedVerdicts(c, fs, iso(lenient));
    expect(expected.slice(0, more ? 4 : 2)).toEqual(Array(more ? 4 : 2).fill(P));
    if (fewer) expect(expected[expected.length - 2]).toBe(M);
    expect(details(r).readings.map((x: any) => x.verdict)).toEqual(expected);
    expect(r.result).toBe(combined(expected));
    expect(r.result).toBe(fewer ? "cant_tell" : P);
  });

  it.each(deadlineCases.filter((c) => c[4] !== null))(
    "%s -- posted on D' (more-excluded day, noon) with absent 11:00 -> cant_tell",
    (_label, start, _lenient, _strict, more) => {
      // Before both base deadlines (D' < D) -> base readings meet; more lenient (end of D') meets; more strict (start of D') -> possible.
      const r = run(start, shift(more![1], 12 * 3_600_000), shift(more![1], 11 * 3_600_000));
      expect(details(r).readings.map((x: any) => x.verdict)).toEqual([M, M, M, P]);
      expect(r.result).toBe("cant_tell");
    },
  );

  it.each(deadlineCases.filter((c) => c[5] !== null))(
    "%s -- posted on D'' (fewer-excluded day, noon) with absent 11:00 -> cant_tell",
    (_label, start, _lenient, _strict, _more, fewer) => {
      // After both base deadlines (D'' > D) -> base possible; fewer lenient (end of D'') meets; fewer strict (start of D'') possible.
      const r = run(start, shift(fewer![1], 12 * 3_600_000), shift(fewer![1], 11 * 3_600_000));
      expect(details(r).readings.map((x: any) => x.verdict)).toEqual([P, P, M, P]);
      expect(r.result).toBe("cant_tell");
    },
  );

  it.each(deadlineCases.filter((c) => c[5] !== null))(
    "%s -- first seen 1s after the fewer lenient deadline, absent at it -> possible_issue",
    (_label, start, _lenient, _strict, _more, fewer) => {
      const r = run(start, shift(fewer![0], 1000), iso(fewer![0]));
      expect(details(r).readings.map((x: any) => x.verdict)).toEqual([P, P, P, P]);
      expect(r.result).toBe(P);
    },
  );
});

// ---------------------------------------------------------------------------
// 2. Verdicts around the spec example meeting Mon 2026-03-16 18:00 CDT.
//    lenient L = 2026-03-12T00:00-05:00 (05:00Z), strict S = 2026-03-11T00:00-05:00.
//    [case, firstSeen, lastSeenAbsent, lenient verdict, strict verdict, result]
// ---------------------------------------------------------------------------
const MEETING = "2026-03-16T18:00:00-05:00";
const verdictCases: [string, string, string, string, string, string][] = [
  ["posted Tue 03-10 noon", "2026-03-10T12:00:00-05:00", "2026-03-10T11:00:00-05:00", "meets_the_rule", "meets_the_rule", "meets_the_rule"],
  ["first seen exactly at S (Wed 00:00)", "2026-03-11T00:00:00-05:00", "2026-03-10T23:00:00-05:00", "meets_the_rule", "meets_the_rule", "meets_the_rule"],
  ["first seen 1s after S, absent before S", "2026-03-11T00:00:01-05:00", "2026-03-10T23:00:00-05:00", "meets_the_rule", "cant_tell", "cant_tell"],
  ["spec example: posted Wed 03-11 10:00", "2026-03-11T10:00:00-05:00", "2026-03-11T09:00:00-05:00", "meets_the_rule", "possible_issue", "cant_tell"],
  ["absent exactly at S, seen Wed 01:00", "2026-03-11T01:00:00-05:00", "2026-03-11T00:00:00-05:00", "meets_the_rule", "possible_issue", "cant_tell"],
  ["posted Wed 23:59", "2026-03-11T23:59:00-05:00", "2026-03-11T23:00:00-05:00", "meets_the_rule", "possible_issue", "cant_tell"],
  ["first seen exactly at L (Thu 00:00)", "2026-03-12T00:00:00-05:00", "2026-03-11T23:00:00-05:00", "meets_the_rule", "possible_issue", "cant_tell"],
  ["first seen 1s after L, absent exactly L", "2026-03-12T00:00:01-05:00", "2026-03-12T00:00:00-05:00", "possible_issue", "possible_issue", "possible_issue"],
  ["first seen 1s after L, absent 1s before L", "2026-03-12T00:00:01-05:00", "2026-03-11T23:59:59-05:00", "cant_tell", "possible_issue", "cant_tell"],
  ["spec example: posted Thu 03-12 10:00", "2026-03-12T10:00:00-05:00", "2026-03-12T09:00:00-05:00", "possible_issue", "possible_issue", "possible_issue"],
  ["posted Fri 03-13", "2026-03-13T10:00:00-05:00", "2026-03-13T09:00:00-05:00", "possible_issue", "possible_issue", "possible_issue"],
  ["window spans both deadlines (Tue -> Thu)", "2026-03-12T10:00:00-05:00", "2026-03-10T10:00:00-05:00", "cant_tell", "cant_tell", "cant_tell"],
  ["late first sighting, absent unknown", "2026-03-12T10:00:00-05:00", "", "cant_tell", "cant_tell", "cant_tell"],
  ["early first sighting, absent unknown", "2026-03-10T10:00:00-05:00", "", "meets_the_rule", "meets_the_rule", "meets_the_rule"],
  ["Wed sighting, absent unknown", "2026-03-11T10:00:00-05:00", "", "meets_the_rule", "cant_tell", "cant_tell"],
  ["UTC-expressed times: seen 04:59:59Z Thu (= Wed 23:59:59 CDT)", "2026-03-12T04:59:59Z", "2026-03-12T04:00:00Z", "meets_the_rule", "possible_issue", "cant_tell"],
  ["Tokyo-offset times: seen 2026-03-11 13:00+09 (= Tue 23:00 CDT)", "2026-03-11T13:00:00+09:00", "2026-03-11T12:00:00+09:00", "meets_the_rule", "meets_the_rule", "meets_the_rule"],
];

describe("TX 551.043(a): verdicts for Mon 2026-03-16 18:00 CDT", () => {
  it.each(verdictCases)("%s", (_label, firstSeen, absent, lenientV, strictV, result) => {
    const r = run(MEETING, firstSeen, absent);
    const d = details(r);
    expect(d.readings.map((x: any) => x.verdict)).toEqual([lenientV, strictV]);
    expect(d.readings[0].deadline).toBe(iso("2026-03-12T00:00:00-05:00"));
    expect(d.readings[1].deadline).toBe(iso("2026-03-11T00:00:00-05:00"));
    expect(r.result).toBe(result);
    // Website is the legal posting place in Texas: possible_issue is never downgraded.
    expect(d.downgradedFrom).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 3. Holiday-week verdicts.
//    Thanksgiving: Mon 11-30 meeting. L=11-25, S=11-24, AL=11-24, AS=11-23 (00:00 CST).
//    Christmas:    Mon 12-28 meeting. L=12-23, S=12-22, AL=12-22, AS=12-21 (00:00 CST).
//    July 4:       Tue 07-07 meeting. L=07-02, S=07-01, FL=07-03, FS=07-02 (00:00 CDT);
//                  Fri 07-03 (observed) may be a TX business day -> fewer pair.
//    Columbus:     Thu 10-15 meeting. L=10-10, S=10-09, FL=10-13, FS=10-12 (00:00 CDT).
//    [case, meeting, firstSeen, absent, per-reading verdicts, result]
// ---------------------------------------------------------------------------
const holidayVerdicts: [string, string, string, string, string[], string][] = [
  ["Thanksgiving: posted Fri 11-20", "2026-11-30T18:00:00-06:00", "2026-11-20T10:00:00-06:00", "2026-11-20T09:00:00-06:00", [M, M, M, M], M],
  ["Thanksgiving: posted Mon 11-23 (D') -> depends on Fri 11-27", "2026-11-30T18:00:00-06:00", "2026-11-23T10:00:00-06:00", "2026-11-23T09:00:00-06:00", [M, M, M, P], "cant_tell"],
  ["Thanksgiving: posted Tue 11-24 (D)", "2026-11-30T18:00:00-06:00", "2026-11-24T10:00:00-06:00", "2026-11-24T09:00:00-06:00", [M, P, P, P], "cant_tell"],
  ["Thanksgiving: posted Wed 11-25", "2026-11-30T18:00:00-06:00", "2026-11-25T10:00:00-06:00", "2026-11-25T09:00:00-06:00", [P, P, P, P], P],
  ["Thanksgiving: posted Fri 11-27", "2026-11-30T18:00:00-06:00", "2026-11-27T10:00:00-06:00", "2026-11-27T09:00:00-06:00", [P, P, P, P], P],
  ["Christmas: posted Fri 12-18", "2026-12-28T18:00:00-06:00", "2026-12-18T16:00:00-06:00", "2026-12-18T15:00:00-06:00", [M, M, M, M], M],
  ["Christmas: posted Mon 12-21 (D') -> depends on Dec 24", "2026-12-28T18:00:00-06:00", "2026-12-21T16:00:00-06:00", "2026-12-21T15:00:00-06:00", [M, M, M, P], "cant_tell"],
  ["Christmas: posted Tue 12-22 (D)", "2026-12-28T18:00:00-06:00", "2026-12-22T16:00:00-06:00", "2026-12-22T15:00:00-06:00", [M, P, P, P], "cant_tell"],
  ["Christmas: posted Wed 12-23", "2026-12-28T18:00:00-06:00", "2026-12-23T08:00:00-06:00", "2026-12-23T07:00:00-06:00", [P, P, P, P], P],
  ["July 4 observed: Tue 07-07 meeting posted Tue 06-30", "2026-07-07T18:00:00-05:00", "2026-06-30T09:00:00-05:00", "2026-06-30T08:00:00-05:00", [M, M, M, M], M],
  ["July 4 observed: Tue 07-07 meeting posted Wed 07-01 (D)", "2026-07-07T18:00:00-05:00", "2026-07-01T09:00:00-05:00", "2026-07-01T08:00:00-05:00", [M, P, M, M], "cant_tell"],
  ["July 4 observed: Tue 07-07 meeting posted Thu 07-02 (D'') -> depends on Fri 07-03", "2026-07-07T18:00:00-05:00", "2026-07-02T09:00:00-05:00", "2026-07-02T08:00:00-05:00", [P, P, M, P], "cant_tell"],
  ["July 4 observed: Tue 07-07 meeting posted Fri 07-03", "2026-07-07T18:00:00-05:00", "2026-07-03T09:00:00-05:00", "2026-07-03T08:00:00-05:00", [P, P, P, P], P],
  ["Columbus: Thu 10-15 meeting posted Thu 10-08", "2026-10-15T18:00:00-05:00", "2026-10-08T10:00:00-05:00", "2026-10-08T09:00:00-05:00", [M, M, M, M], M],
  ["Columbus: Thu 10-15 meeting posted Fri 10-09 (D)", "2026-10-15T18:00:00-05:00", "2026-10-09T10:00:00-05:00", "2026-10-09T09:00:00-05:00", [M, P, M, M], "cant_tell"],
  ["Columbus: Thu 10-15 meeting posted Mon 10-12 (D'') -> depends on Columbus Day", "2026-10-15T18:00:00-05:00", "2026-10-12T10:00:00-05:00", "2026-10-12T09:00:00-05:00", [P, P, M, P], "cant_tell"],
  ["Columbus: Thu 10-15 meeting posted Tue 10-13", "2026-10-15T18:00:00-05:00", "2026-10-13T10:00:00-05:00", "2026-10-13T09:00:00-05:00", [P, P, P, P], P],
];

describe("TX 551.043(a): holiday weeks", () => {
  it.each(holidayVerdicts)("%s", (_label, start, firstSeen, absent, verdicts, result) => {
    const r = run(start, firstSeen, absent);
    expect(details(r).readings.map((x: any) => x.verdict)).toEqual(verdicts);
    expect(r.result).toBe(result);
    expect(details(r).downgradedFrom).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 4. Meeting types, emergency (551.045), details.
// ---------------------------------------------------------------------------
describe("TX meeting types", () => {
  it.each<[string, MeetingType, string, string, string]>([
    ["special uses the 'any' 3-business-day rule: posted Tue -> meets", "special", "2026-03-10T10:00:00-05:00", "2026-03-10T09:00:00-05:00", "meets_the_rule"],
    ["special: posted Wed (D) -> cant_tell", "special", "2026-03-11T10:00:00-05:00", "2026-03-11T09:00:00-05:00", "cant_tell"],
    ["special: posted Thu -> possible_issue", "special", "2026-03-12T10:00:00-05:00", "2026-03-12T09:00:00-05:00", "possible_issue"],
  ])("%s", (_label, type, firstSeen, absent, result) => {
    const r = run(MEETING, firstSeen, absent, type);
    expect(r.result).toBe(result);
    expect(r.ruleCite).toContain("551.043(a)");
    expect(details(r).readings).toHaveLength(2);
  });
});

describe("TX 551.045 emergency: 1 hour, single reading", () => {
  // Mon 2026-03-16 18:00 CDT -> deadline 17:00 CDT
  it.each<[string, string, string, string, string]>([
    ["posted 16:00", MEETING, "2026-03-16T16:00:00-05:00", "2026-03-16T15:30:00-05:00", "meets_the_rule"],
    ["first seen exactly 17:00", MEETING, "2026-03-16T17:00:00-05:00", "2026-03-16T16:30:00-05:00", "meets_the_rule"],
    ["first seen 17:00:01, absent 16:30", MEETING, "2026-03-16T17:00:01-05:00", "2026-03-16T16:30:00-05:00", "cant_tell"],
    ["first seen 17:30, absent 17:00", MEETING, "2026-03-16T17:30:00-05:00", "2026-03-16T17:00:00-05:00", "possible_issue"],
    // DST start: meeting Sun 03-08 03:30 CDT = 08:30Z; 1 elapsed hour earlier = 07:30Z = 01:30 CST.
    ["DST: meeting 03:30 CDT, posted 01:30 CST", "2026-03-08T03:30:00-05:00", "2026-03-08T01:30:00-06:00", "2026-03-08T01:00:00-06:00", "meets_the_rule"],
    ["DST: meeting 03:30 CDT, first seen 01:31 CST, absent 01:30 CST", "2026-03-08T03:30:00-05:00", "2026-03-08T01:31:00-06:00", "2026-03-08T01:30:00-06:00", "possible_issue"],
  ])("%s", (_label, start, firstSeen, absent, result) => {
    const r = run(start, firstSeen, absent, "emergency");
    const d = details(r);
    expect(r.result).toBe(result);
    expect(r.ruleCite).toBe("Tex. Gov't Code 551.045");
    expect(d.readings).toHaveLength(1);
    expect(d.readings[0].deadline).toBe(shift(start, -3_600_000));
  });
});

describe("TX details", () => {
  it("spec example (posted Wed 03-11 10:00): two readings with correct ISO deadlines", () => {
    const r = run(MEETING, "2026-03-11T10:00:00-05:00", "2026-03-11T09:00:00-05:00");
    const d = details(r);
    expect(r.result).toBe("cant_tell");
    expect(r.kind).toBe("timing");
    expect(r.ruleCite).toBe("Tex. Gov't Code 551.043(a) (as amended by HB 1522, effective September 1, 2025)");
    expect(d.ruleKind).toBe("fixed");
    expect(d.readings).toEqual([
      { label: "if the day the notice is posted counts toward the required days", deadline: "2026-03-12T05:00:00.000Z", verdict: "meets_the_rule" },
      { label: "if the day the notice is posted does not count toward the required days", deadline: "2026-03-11T05:00:00.000Z", verdict: "possible_issue" },
    ]);
    expect(d.meetingStart).toBe("2026-03-16T23:00:00.000Z");
    expect(d.noticeHours.atLeast).toBe(128); // Wed 10:00 -> Mon 18:00 = 5d 8h
    expect(d.noticeHours.atMost).toBe(129);
    expect(d.reason).toMatch(/more than one way/);
    expect(typeof d.physicalPostingNote).toBe("string");
  });

  it("possible_issue is not downgraded (website is the legal posting place)", () => {
    const r = run(MEETING, "2026-03-12T10:00:00-05:00", "2026-03-12T09:00:00-05:00");
    expect(r.result).toBe("possible_issue");
    expect(details(r).downgradedFrom).toBeUndefined();
  });

  it("DST-week readings: Wed 03-11 meeting deadlines in CST", () => {
    const d = details(run("2026-03-11T18:00:00-05:00", "2026-03-01T12:00:00-06:00"));
    expect(d.readings.map((x: any) => x.deadline)).toEqual(["2026-03-07T06:00:00.000Z", "2026-03-06T06:00:00.000Z"]);
  });

  it("Thanksgiving Mon 11-30 (posted Mon 11-23 10:00): four readings with correct ISO deadlines", () => {
    const r = run("2026-11-30T18:00:00-06:00", "2026-11-23T10:00:00-06:00", "2026-11-23T09:00:00-06:00");
    expect(details(r).readings).toEqual([
      { label: BASE_LABELS[0], deadline: "2026-11-25T06:00:00.000Z", verdict: "meets_the_rule" },
      { label: BASE_LABELS[1], deadline: "2026-11-24T06:00:00.000Z", verdict: "meets_the_rule" },
      { label: BASE_LABELS[0] + ALT_SUFFIX, deadline: "2026-11-24T06:00:00.000Z", verdict: "meets_the_rule" },
      { label: BASE_LABELS[1] + ALT_SUFFIX, deadline: "2026-11-23T06:00:00.000Z", verdict: "possible_issue" },
    ]);
    expect(r.result).toBe("cant_tell");
    expect(details(r).reason).toMatch(/more than one way/);
  });

  it("Columbus week Thu 10-15 (posted Mon 10-12 10:00): four readings, fewer pair after base", () => {
    const r = run("2026-10-15T18:00:00-05:00", "2026-10-12T10:00:00-05:00", "2026-10-12T09:00:00-05:00");
    expect(details(r).readings).toEqual([
      { label: BASE_LABELS[0], deadline: "2026-10-10T05:00:00.000Z", verdict: P },
      { label: BASE_LABELS[1], deadline: "2026-10-09T05:00:00.000Z", verdict: P },
      { label: BASE_LABELS[0] + FEWER_SUFFIX, deadline: "2026-10-13T05:00:00.000Z", verdict: M },
      { label: BASE_LABELS[1] + FEWER_SUFFIX, deadline: "2026-10-12T05:00:00.000Z", verdict: P },
    ]);
    expect(r.result).toBe("cant_tell");
    expect(details(r).downgradedFrom).toBeUndefined();
  });

  it("inconsistent record (absent after first seen) -> cant_tell, no readings", () => {
    const r = run(MEETING, "2026-03-10T10:00:00-05:00", "2026-03-10T11:00:00-05:00");
    expect(r.result).toBe("cant_tell");
    expect(details(r).readings).toEqual([]);
  });
});
