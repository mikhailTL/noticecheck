/**
 * Unit tests for the rules-engine internals: wallclock.ts, holidays.ts,
 * deadline.ts (computeDeadline) and evaluate.ts (candidateRules, checkTiming).
 *
 * State-specific scenario suites live elsewhere; these tests pin the building
 * blocks. Expectations are hand-computed from the statute logic in the code
 * comments and spec sections 6, 9.7 and 17. They must pass under any machine
 * time zone (run with TZ=UTC, TZ=Asia/Tokyo, ...).
 */
import { afterEach, describe, expect, it } from "vitest";
import { addWallDays, startOfWallDay, toInstant, toWall } from "@/rules/wallclock";
import { federalHolidays, hasUncertainHolidays, hasUncertainNonHolidays, isLegalHoliday, isUncertainHoliday, isUncertainNonHoliday, isWeekend, legalHolidays, uncertainHolidays, uncertainNonHolidays } from "@/rules/holidays";
import { computeDeadline } from "@/rules/deadline";
import { candidateRules, checkTiming, PHYSICAL_POSTING_NOTE } from "@/rules/evaluate";
import { loadRulePack } from "@/rules/loadPack";
import type { Meeting, MinNotice, Notice, RulePack, TimingRule } from "@/types";

const NY = "America/New_York";
const CHI = "America/Chicago";
const LA = "America/Los_Angeles";

/** Wall date: UTC fields hold the local wall time. Month is 1-based here. */
const W = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0, ms = 0) => new Date(Date.UTC(y, mo - 1, d, h, mi, s, ms));
const I = (iso: string) => new Date(iso);
const iso = (d: Date) => d.toISOString();
const day = (d: Date) => d.toISOString().slice(0, 10);

const MACHINE_ZONES = ["UTC", "Asia/Tokyo", "America/Los_Angeles", "Asia/Kolkata", "Australia/Lord_Howe", "Pacific/Kiritimati"];
const ORIGINAL_TZ = process.env.TZ;
/** Runs fn once per machine time zone (Node honours runtime TZ changes) and returns the results. */
function underEachMachineTz<T>(fn: () => T): T[] {
  const out: T[] = [];
  try {
    for (const z of MACHINE_ZONES) {
      process.env.TZ = z;
      out.push(fn());
    }
  } finally {
    if (ORIGINAL_TZ === undefined) delete process.env.TZ;
    else process.env.TZ = ORIGINAL_TZ;
  }
  return out;
}

// ---------------------------------------------------------------------------
// wallclock.ts
// ---------------------------------------------------------------------------
describe("wallclock: toWall", () => {
  it("summer instants map to EDT/CDT/PDT wall times", () => {
    const t = I("2026-07-01T16:00:00Z");
    expect(iso(toWall(t, NY))).toBe(iso(W(2026, 7, 1, 12)));
    expect(iso(toWall(t, CHI))).toBe(iso(W(2026, 7, 1, 11)));
    expect(iso(toWall(t, LA))).toBe(iso(W(2026, 7, 1, 9)));
  });

  it("winter instants map to EST/CST/PST wall times, crossing the date line backwards", () => {
    const t = I("2026-01-15T03:30:00Z");
    expect(iso(toWall(t, NY))).toBe(iso(W(2026, 1, 14, 22, 30)));
    expect(iso(toWall(t, CHI))).toBe(iso(W(2026, 1, 14, 21, 30)));
    expect(iso(toWall(t, LA))).toBe(iso(W(2026, 1, 14, 19, 30)));
  });

  it("keeps milliseconds", () => {
    expect(iso(toWall(I("2026-07-01T16:00:05.789Z"), NY))).toBe(iso(W(2026, 7, 1, 12, 0, 5, 789)));
  });

  it("spring forward 2026-03-08: the wall clock jumps from 01:59:59 to 03:00 in each zone", () => {
    // NY: 2:00 EST = 07:00Z; Chicago: 2:00 CST = 08:00Z; LA: 2:00 PST = 10:00Z.
    expect(iso(toWall(I("2026-03-08T06:59:59Z"), NY))).toBe(iso(W(2026, 3, 8, 1, 59, 59)));
    expect(iso(toWall(I("2026-03-08T07:00:00Z"), NY))).toBe(iso(W(2026, 3, 8, 3, 0)));
    expect(iso(toWall(I("2026-03-08T07:59:59Z"), CHI))).toBe(iso(W(2026, 3, 8, 1, 59, 59)));
    expect(iso(toWall(I("2026-03-08T08:00:00Z"), CHI))).toBe(iso(W(2026, 3, 8, 3, 0)));
    expect(iso(toWall(I("2026-03-08T09:59:59Z"), LA))).toBe(iso(W(2026, 3, 8, 1, 59, 59)));
    expect(iso(toWall(I("2026-03-08T10:00:00Z"), LA))).toBe(iso(W(2026, 3, 8, 3, 0)));
  });

  it("fall back 2026-11-01: two instants an hour apart both read 01:30", () => {
    expect(iso(toWall(I("2026-11-01T05:30:00Z"), NY))).toBe(iso(W(2026, 11, 1, 1, 30))); // EDT
    expect(iso(toWall(I("2026-11-01T06:30:00Z"), NY))).toBe(iso(W(2026, 11, 1, 1, 30))); // EST
    expect(iso(toWall(I("2026-11-01T07:00:00Z"), NY))).toBe(iso(W(2026, 11, 1, 2, 0)));
    expect(iso(toWall(I("2026-11-01T06:30:00Z"), CHI))).toBe(iso(W(2026, 11, 1, 1, 30))); // CDT
    expect(iso(toWall(I("2026-11-01T07:30:00Z"), CHI))).toBe(iso(W(2026, 11, 1, 1, 30))); // CST
    expect(iso(toWall(I("2026-11-01T08:30:00Z"), LA))).toBe(iso(W(2026, 11, 1, 1, 30))); // PDT
    expect(iso(toWall(I("2026-11-01T09:30:00Z"), LA))).toBe(iso(W(2026, 11, 1, 1, 30))); // PST
  });
});

describe("wallclock: toInstant", () => {
  it("is the inverse of toWall for ordinary times", () => {
    expect(iso(toInstant(W(2026, 7, 1, 12), NY))).toBe("2026-07-01T16:00:00.000Z");
    expect(iso(toInstant(W(2026, 1, 14, 21, 30), CHI))).toBe("2026-01-15T03:30:00.000Z");
    expect(iso(toInstant(W(2026, 12, 31, 23, 59, 59, 999), LA))).toBe("2027-01-01T07:59:59.999Z");
  });

  it("round-trips every 15 minutes across both 2026 DST weekends in all three zones (non-ambiguous instants)", () => {
    const ranges: Array<[string, string]> = [
      ["2026-03-07T00:00:00Z", "2026-03-10T00:00:00Z"],
      ["2026-10-31T00:00:00Z", "2026-11-03T00:00:00Z"],
    ];
    const failures: string[] = [];
    for (const tz of [NY, CHI, LA]) {
      for (const [a, b] of ranges) {
        for (let t = I(a).getTime(); t < I(b).getTime(); t += 15 * 60_000) {
          const x = new Date(t);
          const wall = toWall(x, tz);
          // Skip the second occurrence of an ambiguous wall time (tested separately).
          const ambiguous = iso(toWall(new Date(t - 3_600_000), tz)) === iso(wall) || iso(toWall(new Date(t + 3_600_000), tz)) === iso(wall);
          if (ambiguous) continue;
          const back = toInstant(wall, tz);
          if (back.getTime() !== t) failures.push(`${tz} ${iso(x)} -> ${iso(wall)} -> ${iso(back)}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it("ambiguous fall-back time (01:30 on 2026-11-01) resolves to the FIRST occurrence (daylight time)", () => {
    // Deterministic policy expected: earlier instant (EDT/CDT/PDT), as Temporal's "compatible" disambiguation does.
    expect(iso(toInstant(W(2026, 11, 1, 1, 30), NY))).toBe("2026-11-01T05:30:00.000Z");
    expect(iso(toInstant(W(2026, 11, 1, 1, 30), CHI))).toBe("2026-11-01T06:30:00.000Z");
    expect(iso(toInstant(W(2026, 11, 1, 1, 30), LA))).toBe("2026-11-01T08:30:00.000Z");
  });

  it("nonexistent spring-forward time (02:30 on 2026-03-08): documents current behaviour", () => {
    // What happens: date-fns-tz applies the post-transition (daylight) offset to the
    // missing wall time, giving the instant that reads 01:30 standard time -- i.e. the
    // result is one hour EARLIER on the wall, not "forward" to 03:30 as the comment in
    // wallclock.ts says. Pinned here so a change is noticed.
    const ny = toInstant(W(2026, 3, 8, 2, 30), NY);
    expect(iso(ny)).toBe("2026-03-08T06:30:00.000Z");
    expect(iso(toWall(ny, NY))).toBe(iso(W(2026, 3, 8, 1, 30)));
    const chi = toInstant(W(2026, 3, 8, 2, 30), CHI);
    expect(iso(chi)).toBe("2026-03-08T07:30:00.000Z");
    expect(iso(toWall(chi, CHI))).toBe(iso(W(2026, 3, 8, 1, 30)));
    const la = toInstant(W(2026, 3, 8, 2, 30), LA);
    expect(iso(la)).toBe("2026-03-08T09:30:00.000Z");
    expect(iso(toWall(la, LA))).toBe(iso(W(2026, 3, 8, 1, 30)));
  });
});

describe("wallclock: independence from the machine time zone", () => {
  it("toWall gives the same answer under every machine TZ", () => {
    const results = underEachMachineTz(() =>
      [
        toWall(I("2026-03-08T07:00:00Z"), NY),
        toWall(I("2026-11-01T06:30:00Z"), CHI),
        toWall(I("2026-07-04T03:00:00Z"), LA),
      ].map(iso),
    );
    for (const r of results) expect(r).toEqual(results[0]);
    expect(results[0]).toEqual([iso(W(2026, 3, 8, 3)), iso(W(2026, 11, 1, 1, 30)), iso(W(2026, 7, 3, 20))]);
  });

  it("toInstant gives the same answer under every machine TZ for ordinary and gap times", () => {
    const results = underEachMachineTz(() =>
      [toInstant(W(2026, 3, 16, 19), NY), toInstant(W(2026, 3, 8, 2, 30), CHI), toInstant(W(2026, 11, 2, 0), LA)].map(iso),
    );
    for (const r of results) expect(r).toEqual(results[0]);
    expect(results[0]).toEqual(["2026-03-16T23:00:00.000Z", "2026-03-08T07:30:00.000Z", "2026-11-02T08:00:00.000Z"]);
  });

  it("toInstant gives the same answer under every machine TZ for the ambiguous fall-back hour", () => {
    const results = underEachMachineTz(() => [NY, CHI, LA].map((tz) => iso(toInstant(W(2026, 11, 1, 1, 30), tz))));
    expect(results).toEqual(MACHINE_ZONES.map(() => ["2026-11-01T05:30:00.000Z", "2026-11-01T06:30:00.000Z", "2026-11-01T08:30:00.000Z"]));
  });
});

describe("wallclock: day helpers", () => {
  it("startOfWallDay truncates to wall midnight; addWallDays moves whole wall days", () => {
    expect(iso(startOfWallDay(W(2026, 3, 8, 23, 59, 59, 999)))).toBe(iso(W(2026, 3, 8)));
    expect(iso(addWallDays(W(2026, 3, 7, 19), 1))).toBe(iso(W(2026, 3, 8, 19)));
    expect(iso(addWallDays(W(2026, 3, 1), -1))).toBe(iso(W(2026, 2, 28)));
  });
});

// ---------------------------------------------------------------------------
// holidays.ts
// ---------------------------------------------------------------------------
const FEDERAL_2026: Record<string, string> = {
  "New Year's Day": "2026-01-01",
  "Birthday of Martin Luther King, Jr.": "2026-01-19",
  "Washington's Birthday": "2026-02-16",
  "Memorial Day": "2026-05-25",
  "Juneteenth National Independence Day": "2026-06-19",
  "Independence Day": "2026-07-03", // Sat Jul 4 -> Fri Jul 3
  "Labor Day": "2026-09-07",
  "Columbus Day": "2026-10-12",
  "Veterans Day": "2026-11-11",
  "Thanksgiving Day": "2026-11-26",
  "Christmas Day": "2026-12-25",
};
const FEDERAL_2027: Record<string, string> = {
  "New Year's Day": "2027-01-01",
  "Birthday of Martin Luther King, Jr.": "2027-01-18",
  "Washington's Birthday": "2027-02-15",
  "Memorial Day": "2027-05-31",
  "Juneteenth National Independence Day": "2027-06-18", // Sat Jun 19 -> Fri Jun 18
  "Independence Day": "2027-07-05", // Sun Jul 4 -> Mon Jul 5
  "Labor Day": "2027-09-06",
  "Columbus Day": "2027-10-11",
  "Veterans Day": "2027-11-11",
  "Thanksgiving Day": "2027-11-25",
  "Christmas Day": "2027-12-24", // Sat Dec 25 -> Fri Dec 24
};
const asMap = (list: { date: Date; name: string }[]) => Object.fromEntries(list.map((h) => [h.name, day(h.date)]));

describe("holidays: federal calendar with observed dates", () => {
  it("2026 federal holidays (default rule and TX) are correct", () => {
    expect(asMap(legalHolidays(2026))).toEqual(FEDERAL_2026);
    expect(asMap(legalHolidays(2026, "TX"))).toEqual(FEDERAL_2026);
    expect(asMap(federalHolidays(2026))).toEqual(FEDERAL_2026);
  });

  it("2027 federal holidays are correct", () => {
    expect(asMap(legalHolidays(2027))).toEqual(FEDERAL_2027);
    expect(asMap(legalHolidays(2027, "CA"))).toEqual(FEDERAL_2027);
  });

  it("Jan 1 2028 (Saturday) is observed on Fri Dec 31 2027", () => {
    expect(asMap(legalHolidays(2028))["New Year's Day"]).toBe("2027-12-31");
    expect(isLegalHoliday(W(2027, 12, 31))).toBe(true);
    expect(isLegalHoliday(W(2027, 12, 31), "TX")).toBe(true);
    expect(isLegalHoliday(W(2027, 12, 30))).toBe(false);
  });

  it("isLegalHoliday is true on every 2026/2027 federal observed date and false the day before", () => {
    for (const d of [...Object.values(FEDERAL_2026), ...Object.values(FEDERAL_2027)]) {
      const [y, m, dd] = d.split("-").map(Number) as [number, number, number];
      expect(isLegalHoliday(W(y, m, dd)), d).toBe(true);
      expect(isLegalHoliday(W(y, m, dd - 1)), `day before ${d}`).toBe(false);
    }
  });

  it("isLegalHoliday ignores the time of day on a wall date (UTC midnight is the convention, but date part decides)", () => {
    expect(isLegalHoliday(W(2026, 7, 3))).toBe(true);
    expect(isLegalHoliday(W(2026, 7, 2))).toBe(false);
  });

  it("isWeekend reads the wall date's day of week", () => {
    expect(isWeekend(W(2026, 3, 7))).toBe(true); // Sat
    expect(isWeekend(W(2026, 3, 8))).toBe(true); // Sun
    expect(isWeekend(W(2026, 3, 9))).toBe(false); // Mon
    expect(isWeekend(W(2026, 3, 13))).toBe(false); // Fri
  });
});

describe("holidays: Massachusetts", () => {
  it("includes Patriots' Day (third Monday of April)", () => {
    expect(asMap(legalHolidays(2026, "MA"))["Patriots' Day"]).toBe("2026-04-20");
    expect(asMap(legalHolidays(2027, "MA"))["Patriots' Day"]).toBe("2027-04-19");
    expect(isLegalHoliday(W(2026, 4, 20), "MA")).toBe(true);
    expect(isLegalHoliday(W(2027, 4, 19), "MA")).toBe(true);
    // not a holiday for other states
    expect(isLegalHoliday(W(2026, 4, 20))).toBe(false);
    expect(isLegalHoliday(W(2026, 4, 20), "TX")).toBe(false);
  });

  it("does NOT move a Saturday holiday to Friday", () => {
    // Jul 4 2026 Sat
    expect(asMap(legalHolidays(2026, "MA"))["Independence Day"]).toBe("2026-07-04");
    expect(isLegalHoliday(W(2026, 7, 3), "MA")).toBe(false);
    expect(isLegalHoliday(W(2026, 7, 4), "MA")).toBe(true);
    // Jun 19 2027 Sat, Dec 25 2027 Sat
    expect(isLegalHoliday(W(2027, 6, 18), "MA")).toBe(false);
    expect(isLegalHoliday(W(2027, 6, 19), "MA")).toBe(true);
    expect(isLegalHoliday(W(2027, 12, 24), "MA")).toBe(false);
    expect(isLegalHoliday(W(2027, 12, 25), "MA")).toBe(true);
    // Jan 1 2028 Sat: no Dec 31 2027 holiday in MA
    expect(isLegalHoliday(W(2027, 12, 31), "MA")).toBe(false);
  });

  it("does move a Sunday holiday to Monday", () => {
    // Jul 4 2027 Sun -> Mon Jul 5
    expect(asMap(legalHolidays(2027, "MA"))["Independence Day"]).toBe("2027-07-05");
    expect(isLegalHoliday(W(2027, 7, 5), "MA")).toBe(true);
    expect(isLegalHoliday(W(2027, 7, 4), "MA")).toBe(false);
  });

  it("weekday holidays are the same as federal", () => {
    const ma = asMap(legalHolidays(2026, "MA"));
    for (const [name, d] of Object.entries(FEDERAL_2026)) {
      if (name === "Independence Day") continue;
      expect(ma[name], name).toBe(d);
    }
  });
});

describe("holidays: uncertain state/county holidays", () => {
  const dates = (list: { date: Date }[]) => list.map((h) => day(h.date)).sort();

  it("TX 2026: Gov't Code 662.003 days", () => {
    expect(dates(uncertainHolidays(2026, "TX"))).toEqual([
      "2026-01-19",
      "2026-03-02",
      "2026-04-21",
      "2026-08-27",
      "2026-11-27", // day after Thanksgiving (Nov 26)
      "2026-12-24",
      "2026-12-26",
    ]);
    expect(isUncertainHoliday(W(2026, 11, 27), "TX")).toBe(true);
    expect(isUncertainHoliday(W(2026, 11, 27), "CA")).toBe(false);
    expect(isUncertainHoliday(W(2026, 11, 28), "TX")).toBe(false);
    // uncertain days are not legal holidays
    expect(isLegalHoliday(W(2026, 11, 27), "TX")).toBe(false);
  });

  it("TX 2027: day after Thanksgiving follows Thanksgiving (Nov 25 -> Nov 26)", () => {
    expect(dates(uncertainHolidays(2027, "TX"))).toContain("2027-11-26");
  });

  it("MA 2026: Suffolk County Evacuation Day and Bunker Hill Day", () => {
    expect(dates(uncertainHolidays(2026, "MA"))).toEqual(["2026-03-17", "2026-06-17"]);
    expect(isUncertainHoliday(W(2026, 3, 17), "MA")).toBe(true);
  });

  it("none for CA, FL, NY or no state", () => {
    for (const st of ["CA", "FL", "NY", undefined] as const) {
      expect(uncertainHolidays(2026, st), String(st)).toEqual([]);
      expect(hasUncertainHolidays(st), String(st)).toBe(false);
    }
    expect(hasUncertainHolidays("TX")).toBe(true);
    expect(hasUncertainHolidays("MA")).toBe(true);
  });
});

describe("holidays: uncertain non-holidays (TX days excluded by default that may be business days)", () => {
  const dates = (list: { date: Date }[]) => list.map((h) => day(h.date));

  it("TX 2026 is exactly Columbus Day and the observed Independence Day", () => {
    expect(dates(uncertainNonHolidays(2026, "TX"))).toEqual(["2026-10-12", "2026-07-03"]);
    expect(isUncertainNonHoliday(W(2026, 7, 3), "TX")).toBe(true);
    expect(isUncertainNonHoliday(W(2026, 10, 12), "TX")).toBe(true);
    expect(isUncertainNonHoliday(W(2026, 7, 4), "TX")).toBe(false);
    // still legal holidays on the default (federal) calendar
    expect(isLegalHoliday(W(2026, 7, 3), "TX")).toBe(true);
    expect(isLegalHoliday(W(2026, 10, 12), "TX")).toBe(true);
  });

  it("TX 2027 includes Jun 18, Jul 5, Dec 24 and Dec 31 (plus Columbus Day Oct 11)", () => {
    const d = dates(uncertainNonHolidays(2027, "TX"));
    for (const x of ["2027-06-18", "2027-07-05", "2027-12-24", "2027-12-31"]) expect(d, x).toContain(x);
    expect([...d].sort()).toEqual(["2027-06-18", "2027-07-05", "2027-10-11", "2027-12-24", "2027-12-31"]);
    expect(isUncertainNonHoliday(W(2027, 12, 31), "TX")).toBe(true);
  });

  it("empty for MA and other states", () => {
    for (const st of ["MA", "CA", "FL", "NY", undefined] as const) {
      expect(uncertainNonHolidays(2026, st), String(st)).toEqual([]);
      expect(uncertainNonHolidays(2027, st), String(st)).toEqual([]);
      expect(hasUncertainNonHolidays(st), String(st)).toBe(false);
    }
    expect(hasUncertainNonHolidays("TX")).toBe(true);
    expect(isUncertainNonHoliday(W(2026, 7, 3), "MA")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// deadline.ts
// ---------------------------------------------------------------------------
const fixed = (minNotice: MinNotice, extra: Partial<TimingRule> = {}): TimingRule => ({
  meetingType: "any",
  kind: "fixed",
  minNotice,
  websiteIsLegalPostingPlace: "yes",
  cite: "test cite",
  citeUrl: "https://example.test/cite",
  ...extra,
});
const MA_48 = fixed({ value: 48, unit: "hours", exclude: ["saturday", "sunday", "legal_holiday"] });
const deadlines = (start: string, rule: TimingRule, tz: string, state?: Parameters<typeof computeDeadline>[3]) =>
  computeDeadline(I(start), rule, tz, state).map((r) => iso(r.deadline));

describe("computeDeadline: hours without exclusions (exact elapsed time)", () => {
  it("72 hours before a CA meeting just after spring forward is 72 real hours, not 3 wall days", () => {
    // Tue 2026-03-10 19:00 PDT = 2026-03-11T02:00Z; minus 72h = 2026-03-08T02:00Z = Sat Mar 7 18:00 PST.
    const r = computeDeadline(I("2026-03-10T19:00:00-07:00"), fixed({ value: 72, unit: "hours" }), LA, "CA");
    expect(r).toHaveLength(1);
    expect(iso(r[0]!.deadline)).toBe("2026-03-08T02:00:00.000Z");
    expect(iso(toWall(r[0]!.deadline, LA))).toBe(iso(W(2026, 3, 7, 18)));
    expect(r[0]!.assumptions).toEqual([]);
    expect(r[0]!.readingLabel).toContain("72 hour");
  });

  it("72 hours before a meeting just after fall back", () => {
    // Mon 2026-11-02 19:00 PST = 2026-11-03T03:00Z; minus 72h = 2026-10-31T03:00Z = Fri Oct 30 20:00 PDT.
    expect(deadlines("2026-11-02T19:00:00-08:00", fixed({ value: 72, unit: "hours" }), LA)).toEqual(["2026-10-31T03:00:00.000Z"]);
  });

  it("empty exclude list behaves like no exclusions", () => {
    expect(deadlines("2026-03-16T19:00:00-04:00", fixed({ value: 48, unit: "hours", exclude: [] }), NY)).toEqual(["2026-03-14T23:00:00.000Z"]);
  });

  it("1 hour (emergency) and 24 hours", () => {
    expect(deadlines("2026-07-01T12:00:00-05:00", fixed({ value: 1, unit: "hours" }), CHI)).toEqual(["2026-07-01T16:00:00.000Z"]);
    expect(deadlines("2026-07-01T12:00:00-07:00", fixed({ value: 24, unit: "hours" }), LA)).toEqual(["2026-06-30T19:00:00.000Z"]);
  });
});

describe("computeDeadline: hours with weekend/holiday exclusions (wall clock)", () => {
  it("spec 6.3: Monday 7:00 PM -> Thursday 7:00 PM", () => {
    const r = computeDeadline(I("2026-03-16T19:00:00-04:00"), MA_48, NY, "MA");
    expect(r).toHaveLength(1);
    expect(iso(r[0]!.deadline)).toBe(iso(I("2026-03-12T19:00:00-04:00")));
    expect(r[0]!.assumptions).toEqual(["hours are counted on the local wall clock"]);
    expect(r[0]!.readingLabel).toContain("not counting saturday, sunday, legal_holiday");
  });

  it("Monday after spring forward: Thursday 7:00 PM EST (wall clock, not elapsed)", () => {
    // Mon 2026-03-09 19:00 EDT; weekend Mar 7-8 skipped -> Thu Mar 5 19:00 EST = 2026-03-06T00:00Z.
    expect(deadlines("2026-03-09T19:00:00-04:00", MA_48, NY, "MA")).toEqual(["2026-03-06T00:00:00.000Z"]);
  });

  it("Tuesday after fall back: Friday 7:00 PM EDT", () => {
    // Tue 2026-11-03 19:00 EST: Tue 19h + Mon 24h = 43h, weekend skipped, Fri 5h -> Fri Oct 30 19:00 EDT.
    expect(deadlines("2026-11-03T19:00:00-05:00", MA_48, NY, "MA")).toEqual(["2026-10-30T23:00:00.000Z"]);
  });

  it("skips Memorial Day as a whole excluded day", () => {
    // Tue 2026-05-26 19:00: Tue 19h, Mon 25 (holiday), Sun, Sat skipped, Fri 24h -> 43h, Thu 5h -> Thu May 21 19:00 EDT.
    expect(deadlines("2026-05-26T19:00:00-04:00", MA_48, NY, "MA")).toEqual([iso(I("2026-05-21T19:00:00-04:00"))]);
  });

  it("skips Patriots' Day only for MA", () => {
    // Tue 2026-04-21 19:00 EDT. MA: Mon Apr 20 skipped -> Thu Apr 16 19:00. Federal-only: Fri Apr 17 19:00.
    expect(deadlines("2026-04-21T19:00:00-04:00", MA_48, NY, "MA")).toEqual([iso(I("2026-04-16T19:00:00-04:00"))]);
    expect(deadlines("2026-04-21T19:00:00-04:00", MA_48, NY)).toEqual([iso(I("2026-04-17T19:00:00-04:00"))]);
  });

  it("observance rule matters: Fri Jul 3 2026 is excluded federally but not in MA", () => {
    // Mon 2026-07-06 09:00 EDT. MA: Mon 9h + Fri 24h = 33h, Thu 15h -> Thu Jul 2 09:00.
    // Federal: Fri Jul 3 is the observed Independence Day -> Mon 9h + Thu 24h, Wed 15h -> Wed Jul 1 09:00.
    expect(deadlines("2026-07-06T09:00:00-04:00", MA_48, NY, "MA")).toEqual([iso(I("2026-07-02T09:00:00-04:00"))]);
    expect(deadlines("2026-07-06T09:00:00-04:00", MA_48, NY)).toEqual([iso(I("2026-07-01T09:00:00-04:00"))]);
  });

  it("a meeting on an excluded day gets no credit for that day's hours", () => {
    // Sat 2026-03-14 10:00 EDT: Sat skipped, Fri 24h, Thu 24h -> Thu Mar 12 00:00 EDT.
    expect(deadlines("2026-03-14T10:00:00-04:00", MA_48, NY, "MA")).toEqual([iso(I("2026-03-12T00:00:00-04:00"))]);
  });

  it("a meeting at exactly midnight Monday counts back from Friday midnight", () => {
    // Mon 2026-03-16 00:00: Sun, Sat skipped; Fri 24h, Thu 24h -> Thu Mar 12 00:00 EDT.
    expect(deadlines("2026-03-16T00:00:00-04:00", MA_48, NY, "MA")).toEqual([iso(I("2026-03-12T00:00:00-04:00"))]);
  });

  it("counts wall-clock hours through a DST day (documented: 30 wall hours = 29 real hours here)", () => {
    // Mon 2026-03-09 06:00 EDT (10:00Z), 30h excluding holidays only: Mon 6h + Sun Mar 8 24 wall-h -> Sun 00:00 EST (05:00Z).
    const rule = fixed({ value: 30, unit: "hours", exclude: ["legal_holiday"] });
    const r = computeDeadline(I("2026-03-09T06:00:00-04:00"), rule, NY, "MA");
    expect(iso(r[0]!.deadline)).toBe("2026-03-08T05:00:00.000Z");
    expect((I("2026-03-09T10:00:00Z").getTime() - r[0]!.deadline.getTime()) / 3_600_000).toBe(29);
  });

  it("a wall-clock deadline in the ambiguous fall-back hour resolves to the first occurrence, on any machine TZ", () => {
    // Mon 2026-11-02 01:30 EST, 24h excluding holidays only -> Sun Nov 1 01:30 wall (ambiguous) -> expect 05:30Z (EDT).
    const rule = fixed({ value: 24, unit: "hours", exclude: ["legal_holiday"] });
    const results = underEachMachineTz(() => deadlines("2026-11-02T01:30:00-05:00", rule, NY, "MA"));
    expect(results).toEqual(MACHINE_ZONES.map(() => ["2026-11-01T05:30:00.000Z"]));
  });
});

describe("computeDeadline: calendar_days", () => {
  const cal = (value: number, postingDayCounts?: boolean, exclude?: MinNotice["exclude"]) =>
    fixed({ value, unit: "calendar_days", ...(postingDayCounts === undefined ? {} : { postingDayCounts }), ...(exclude ? { exclude } : {}) });

  it("postingDayCounts true: end of the nth day before the meeting date", () => {
    // Thu 2026-03-12 18:00 EDT, 2 days: Wed 11, Tue 10 -> end of Tue = Wed Mar 11 00:00 EDT.
    const r = computeDeadline(I("2026-03-12T18:00:00-04:00"), cal(2, true), NY, "FL");
    expect(r.map((x) => iso(x.deadline))).toEqual(["2026-03-11T04:00:00.000Z"]);
    expect(r[0]!.assumptions).toEqual(["posting day counts toward the required notice period"]);
    expect(r[0]!.readingLabel).toContain("counts toward");
  });

  it("postingDayCounts false: start of the nth day before the meeting date", () => {
    const r = computeDeadline(I("2026-03-12T18:00:00-04:00"), cal(2, false), NY, "FL");
    expect(r.map((x) => iso(x.deadline))).toEqual(["2026-03-10T04:00:00.000Z"]);
    expect(r[0]!.assumptions).toEqual(["posting day does not count toward the required notice period"]);
    expect(r[0]!.readingLabel).toContain("does not count");
  });

  it("postingDayCounts undefined: two readings, lenient (end of nth day) then strict (start of it)", () => {
    const r = computeDeadline(I("2026-03-12T18:00:00-04:00"), cal(2), NY);
    expect(r.map((x) => iso(x.deadline))).toEqual(["2026-03-11T04:00:00.000Z", "2026-03-10T04:00:00.000Z"]);
  });

  it("uses local midnights across spring forward", () => {
    // Tue 2026-03-10 18:00 EDT, 3 days: Mon 9, Sun 8, Sat 7. Lenient: Sun Mar 8 00:00 EST; strict: Sat Mar 7 00:00 EST.
    expect(deadlines("2026-03-10T18:00:00-04:00", cal(3), NY)).toEqual(["2026-03-08T05:00:00.000Z", "2026-03-07T05:00:00.000Z"]);
  });

  it("uses the meeting's LOCAL date, not its UTC date", () => {
    // Thu 2026-03-12 22:00 PDT = Fri 05:00Z. Local meeting day is Thu -> 2 days back is Tue Mar 10; lenient = Wed 00:00 PDT.
    expect(deadlines("2026-03-12T22:00:00-07:00", cal(2, true), LA)).toEqual(["2026-03-11T07:00:00.000Z"]);
  });

  it("ignores exclusions for calendar days (weekends count)", () => {
    // Mon 2026-03-16, 2 calendar days: Sun 15, Sat 14 -> lenient end of Sat = Sun Mar 15 00:00 EDT.
    expect(deadlines("2026-03-16T18:00:00-04:00", cal(2, true, ["saturday", "sunday"]), NY)).toEqual(["2026-03-15T04:00:00.000Z"]);
  });
});

describe("computeDeadline: business_days", () => {
  const TX_RULE = fixed({ value: 3, unit: "business_days", exclude: ["saturday", "sunday", "legal_holiday"] });
  const bd = (postingDayCounts: boolean) => fixed({ value: 3, unit: "business_days", exclude: ["saturday", "sunday", "legal_holiday"], postingDayCounts });

  it("TX (postingDayCounts unset): Mon meeting -> lenient Thu 00:00, strict Wed 00:00", () => {
    // Mon 2026-03-16 18:00 CDT: Fri 13, Thu 12, Wed 11 counted.
    const r = computeDeadline(I("2026-03-16T18:00:00-05:00"), TX_RULE, CHI, "TX");
    expect(r.map((x) => iso(x.deadline))).toEqual(["2026-03-12T05:00:00.000Z", "2026-03-11T05:00:00.000Z"]);
    expect(r[0]!.assumptions[0]).toBe("posting day counts toward the required notice period");
    expect(r[1]!.assumptions[0]).toBe("posting day does not count toward the required notice period");
  });

  it("postingDayCounts true / false give one reading each", () => {
    expect(deadlines("2026-03-16T18:00:00-05:00", bd(true), CHI, "TX")).toEqual(["2026-03-12T05:00:00.000Z"]);
    expect(deadlines("2026-03-16T18:00:00-05:00", bd(false), CHI, "TX")).toEqual(["2026-03-11T05:00:00.000Z"]);
  });

  it("skips the observed Independence Day (Fri Jul 3 2026)", () => {
    // Tue 2026-07-07: Mon 6, (Fri 3 holiday, weekend), Thu 2, Wed 1 -> lenient Thu Jul 2 00:00 CDT, strict Wed Jul 1 00:00 CDT.
    // TX extra pair (Fri Jul 3 counted as a business day, Sat-to-Fri shifting unconfirmed for TX):
    // Mon 6, Fri 3, Thu 2 -> lenient Fri Jul 3 00:00 CDT, strict Thu Jul 2 00:00 CDT.
    const r = computeDeadline(I("2026-07-07T10:00:00-05:00"), TX_RULE, CHI, "TX");
    expect(r.map((x) => iso(x.deadline))).toEqual([
      "2026-07-02T05:00:00.000Z",
      "2026-07-01T05:00:00.000Z",
      "2026-07-03T05:00:00.000Z",
      "2026-07-02T05:00:00.000Z",
    ]);
    expect(r[2]!.readingLabel).toContain(", counting days that may not be TX holidays");
    expect(r[3]!.readingLabel).toContain(", counting days that may not be TX holidays");
    expect(r[0]!.readingLabel).not.toContain("may not be");
  });

  it("skips Fri Dec 31 2027 (observed New Year's Day 2028) across the year boundary", () => {
    // Tue 2028-01-04: Mon Jan 3, (Fri Dec 31 holiday, weekend), Thu Dec 30, Wed Dec 29.
    // TX extra pair (Dec 31 counted): Mon Jan 3, Fri Dec 31, Thu Dec 30 -> lenient Fri Dec 31 00:00 CST, strict Thu Dec 30 00:00 CST.
    const r = computeDeadline(I("2028-01-04T10:00:00-06:00"), TX_RULE, CHI, "TX");
    expect(r.map((x) => iso(x.deadline))).toEqual([
      "2027-12-30T06:00:00.000Z",
      "2027-12-29T06:00:00.000Z",
      "2027-12-31T06:00:00.000Z",
      "2027-12-30T06:00:00.000Z",
    ]);
    expect(r[2]!.readingLabel).toContain(", counting days that may not be TX holidays");
  });

  it("Columbus Day (Mon Oct 12 2026): excluded federally, extra TX pair counts it", () => {
    // Wed 2026-10-14. Base: Tue 13, (Mon 12 holiday, weekend), Fri 9, Thu 8 -> lenient Fri Oct 9 00:00 CDT, strict Thu Oct 8 00:00 CDT.
    // Extra pair: Tue 13, Mon 12, Fri 9 -> lenient Sat Oct 10 00:00 CDT, strict Fri Oct 9 00:00 CDT.
    expect(deadlines("2026-10-14T18:00:00-05:00", TX_RULE, CHI, "TX")).toEqual([
      "2026-10-09T05:00:00.000Z",
      "2026-10-08T05:00:00.000Z",
      "2026-10-10T05:00:00.000Z",
      "2026-10-09T05:00:00.000Z",
    ]);
    // No uncertain non-holidays outside TX: base pair only.
    expect(deadlines("2026-10-14T18:00:00-05:00", TX_RULE, CHI, "CA")).toEqual(["2026-10-09T05:00:00.000Z", "2026-10-08T05:00:00.000Z"]);
  });

  it("crosses spring forward with local midnights", () => {
    // Wed 2026-03-11: Tue 10, Mon 9, (weekend), Fri 6 -> lenient Sat Mar 7 00:00 CST, strict Fri Mar 6 00:00 CST.
    expect(deadlines("2026-03-11T18:00:00-05:00", TX_RULE, CHI, "TX")).toEqual(["2026-03-07T06:00:00.000Z", "2026-03-06T06:00:00.000Z"]);
  });
});

describe("computeDeadline: uncertain holidays add readings only when they change the answer", () => {
  const TX_RULE = fixed({ value: 3, unit: "business_days", exclude: ["saturday", "sunday", "legal_holiday"] });

  it("TX Mon 2026-11-30 (day after Thanksgiving uncertain): 4 readings", () => {
    // Base: Fri 27, (Thu 26 holiday), Wed 25, Tue 24 -> lenient Wed Nov 25 00:00 CST, strict Tue Nov 24 00:00 CST.
    // Alt (Fri 27 also excluded): Wed 25, Tue 24, Mon 23 -> lenient Tue Nov 24 00:00, strict Mon Nov 23 00:00.
    const r = computeDeadline(I("2026-11-30T18:00:00-06:00"), TX_RULE, CHI, "TX");
    expect(r.map((x) => iso(x.deadline))).toEqual([
      "2026-11-25T06:00:00.000Z",
      "2026-11-24T06:00:00.000Z",
      "2026-11-24T06:00:00.000Z",
      "2026-11-23T06:00:00.000Z",
    ]);
    expect(r[2]!.readingLabel).toContain("unconfirmed TX");
    expect(r[3]!.assumptions).toContain("unconfirmed TX state/county holidays are not counted");
    expect(r[0]!.assumptions.some((a) => a.includes("unconfirmed"))).toBe(false);
  });

  it("TX week with no uncertain holiday: 2 readings", () => {
    expect(computeDeadline(I("2026-03-16T18:00:00-05:00"), TX_RULE, CHI, "TX")).toHaveLength(2);
    expect(computeDeadline(I("2026-10-19T18:00:00-05:00"), TX_RULE, CHI, "TX")).toHaveLength(2);
  });

  it("the same Nov 30 meeting outside TX (no uncertain list) keeps 2 readings", () => {
    expect(computeDeadline(I("2026-11-30T18:00:00-06:00"), TX_RULE, CHI, "CA")).toHaveLength(2);
  });

  it("MA hours: Evacuation Day (Tue Mar 17 2026) adds an alternative reading", () => {
    // Wed 2026-03-18 19:00 EDT. Base: Wed 19h + Tue 24h = 43h, Mon 5h -> Mon Mar 16 19:00.
    // Alt (Tue 17 excluded): Wed 19h + Mon 24h = 43h, weekend skipped, Fri 5h -> Fri Mar 13 19:00.
    expect(deadlines("2026-03-18T19:00:00-04:00", MA_48, NY, "MA")).toEqual([iso(I("2026-03-16T19:00:00-04:00")), iso(I("2026-03-13T19:00:00-04:00"))]);
  });

  it("rules without a legal_holiday exclusion never get uncertain readings", () => {
    const rule = fixed({ value: 3, unit: "business_days", exclude: ["saturday", "sunday"], postingDayCounts: true });
    expect(computeDeadline(I("2026-11-30T18:00:00-06:00"), rule, CHI, "TX")).toHaveLength(1);
  });
});

describe("computeDeadline: rules without a number", () => {
  it("throws for reasonable_no_number", () => {
    const rule: TimingRule = { meetingType: "any", kind: "reasonable_no_number", websiteIsLegalPostingPlace: "unconfirmed", cite: "x", citeUrl: "https://example.test" };
    expect(() => computeDeadline(I("2026-03-16T19:00:00-04:00"), rule, NY, "FL")).toThrow(/reasonable_no_number/);
  });

  it("throws for a fixed rule missing minNotice", () => {
    const rule = { ...fixed({ value: 1, unit: "hours" }), minNotice: undefined };
    expect(() => computeDeadline(I("2026-03-16T19:00:00-04:00"), rule, NY)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// evaluate.ts
// ---------------------------------------------------------------------------
const notice = (firstSeen: string, lastSeenAbsent: string, id = "n1"): Notice => ({
  id,
  meetingId: "m1",
  version: 1,
  url: "https://example.test/agenda",
  sha256: "x",
  firstSeen,
  lastSeenAbsent,
  rawText: "",
});
const meeting = (start: string, extra: Partial<Meeting> = {}): Meeting => ({ id: "m1", bodyId: "b1", start, meetingType: "regular", sourceIds: {}, ...extra });
const reasonable = (extra: Partial<TimingRule> = {}): TimingRule => ({
  meetingType: "any",
  kind: "reasonable_no_number",
  websiteIsLegalPostingPlace: "unconfirmed",
  cite: "reasonable cite",
  citeUrl: "https://example.test/reasonable",
  ...extra,
});
const syntheticPack = (timing: TimingRule[]): RulePack => {
  const base = loadRulePack("CA");
  return { ...base, state: "CA", law: "Synthetic Law", lastVerified: "2026-01-02", timing };
};
const D = (r: { details: Record<string, unknown> }) => r.details as any;

describe("candidateRules", () => {
  it("exact meeting type before 'any', fixed before reasonable, stable otherwise", () => {
    const anyReasonable = reasonable({ cite: "any-reasonable" });
    const anyFixed = fixed({ value: 1, unit: "hours" }, { cite: "any-fixed" });
    const specialReasonable = reasonable({ meetingType: "special", cite: "special-reasonable" });
    const specialFixed = fixed({ value: 24, unit: "hours" }, { meetingType: "special", cite: "special-fixed" });
    const regularFixed = fixed({ value: 72, unit: "hours" }, { meetingType: "regular", cite: "regular-fixed" });
    const pack = syntheticPack([anyReasonable, anyFixed, specialReasonable, specialFixed, regularFixed]);
    expect(candidateRules(meeting("x", { meetingType: "special" }), pack).map((r) => r.cite)).toEqual([
      "special-fixed",
      "special-reasonable",
      "any-fixed",
      "any-reasonable",
    ]);
    expect(candidateRules(meeting("x", { meetingType: "regular" }), pack).map((r) => r.cite)).toEqual(["regular-fixed", "any-fixed", "any-reasonable"]);
    expect(candidateRules(meeting("x", { meetingType: "emergency" }), pack).map((r) => r.cite)).toEqual(["any-fixed", "any-reasonable"]);
  });

  it("an exact-type reasonable rule outranks an 'any' fixed rule (MA emergency)", () => {
    const ma = loadRulePack("MA");
    const rules = candidateRules(meeting("x", { meetingType: "emergency" }), ma);
    expect(rules.map((r) => [r.meetingType, r.kind])).toEqual([
      ["emergency", "reasonable_no_number"],
      ["any", "fixed"],
    ]);
    expect(candidateRules(meeting("x", { meetingType: "regular" }), ma).map((r) => r.meetingType)).toEqual(["any"]);
  });

  it("CA picks only the matching meeting type; TX emergency puts the 1-hour rule first", () => {
    expect(candidateRules(meeting("x", { meetingType: "special" }), loadRulePack("CA")).map((r) => r.minNotice?.value)).toEqual([24]);
    expect(candidateRules(meeting("x", { meetingType: "emergency" }), loadRulePack("TX")).map((r) => r.minNotice?.value)).toEqual([1, 3]);
  });

  it("appliesWhen filtering (FL school-board rule)", () => {
    const fl = loadRulePack("FL");
    const away = meeting("x", { heldAwayFromSuperintendentOffice: true });
    expect(candidateRules(away, fl, { bodyType: "school_board" }).map((r) => r.kind)).toEqual(["fixed", "reasonable_no_number"]);
    // conditions not all known to be met -> rule skipped
    expect(candidateRules(away, fl).map((r) => r.kind)).toEqual(["reasonable_no_number"]);
    expect(candidateRules(away, fl, { bodyType: "city_council" }).map((r) => r.kind)).toEqual(["reasonable_no_number"]);
    expect(candidateRules(meeting("x"), fl, { bodyType: "school_board" }).map((r) => r.kind)).toEqual(["reasonable_no_number"]);
    expect(candidateRules(meeting("x", { heldAwayFromSuperintendentOffice: false }), fl, { bodyType: "school_board" }).map((r) => r.kind)).toEqual([
      "reasonable_no_number",
    ]);
    // the FL 1001.372(2)(c) rule is meetingType "any": special and emergency meetings get it first too
    for (const meetingType of ["special", "emergency"] as const) {
      const rules = candidateRules({ ...away, meetingType }, fl, { bodyType: "school_board" });
      expect(rules.map((r) => [r.meetingType, r.kind]), meetingType).toEqual([
        ["any", "fixed"],
        ["any", "reasonable_no_number"],
      ]);
    }
    expect(candidateRules({ ...away, meetingType: "special" }, fl).map((r) => r.kind)).toEqual(["reasonable_no_number"]);
  });
});

describe("checkTiming: result structure", () => {
  const CA = loadRulePack("CA");
  // CA regular, 72h. Meeting Tue 2026-07-14 18:00 PDT -> deadline Sat 2026-07-11 18:00 PDT = 2026-07-12T01:00Z.
  const START = "2026-07-14T18:00:00-07:00";
  const DEADLINE = "2026-07-12T01:00:00.000Z";

  it("carries id, noticeId, kind, cite, lastVerified and the physical-posting note", () => {
    const r = checkTiming(notice("2026-07-10T12:00:00-07:00", "2026-07-10T11:00:00-07:00", "abc"), meeting(START), CA, LA);
    expect(r.id).toBe("abc:timing");
    expect(r.noticeId).toBe("abc");
    expect(r.kind).toBe("timing");
    expect(r.ruleLastVerified).toBe(CA.lastVerified);
    expect(r.ruleCite).toBe(CA.timing[0]!.cite);
    expect(r.ruleCiteUrl).toBe(CA.timing[0]!.citeUrl);
    expect(r.result).toBe("meets_the_rule");
    const d = D(r);
    expect(d.physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
    expect(d.ruleKind).toBe("fixed");
    expect(d.meetingStart).toBe("2026-07-15T01:00:00.000Z");
    expect(d.window).toEqual({ lastSeenAbsent: "2026-07-10T18:00:00.000Z", firstSeen: "2026-07-10T19:00:00.000Z" });
    expect(d.readings).toEqual([{ label: expect.stringContaining("72"), deadline: DEADLINE, verdict: "meets_the_rule" }]);
    expect(d.noticeHours).toEqual({ atLeast: 102, atMost: 103 });
    expect(d.downgradedFrom).toBeUndefined();
    expect(d.advisoryNote).toBe(CA.timing[0]!.advisoryNote);
  });

  it("possible_issue when the whole window is after the deadline and the website is the legal posting place", () => {
    const r = checkTiming(notice("2026-07-12T10:00:00-07:00", "2026-07-12T09:00:00-07:00"), meeting(START), CA, LA);
    expect(r.result).toBe("possible_issue");
    expect(D(r).downgradedFrom).toBeUndefined();
    expect(D(r).physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
  });

  it("cant_tell when the deadline is inside the window", () => {
    const r = checkTiming(notice("2026-07-11T18:30:00-07:00", "2026-07-11T17:30:00-07:00"), meeting(START), CA, LA);
    expect(r.result).toBe("cant_tell");
    expect(D(r).readings[0].verdict).toBe("cant_tell");
  });

  it("boundaries: firstSeen == deadline meets; lastSeenAbsent == deadline is a possible issue", () => {
    expect(checkTiming(notice(DEADLINE, "2026-07-11T17:00:00-07:00"), meeting(START), CA, LA).result).toBe("meets_the_rule");
    expect(checkTiming(notice("2026-07-11T19:00:00-07:00", DEADLINE), meeting(START), CA, LA).result).toBe("possible_issue");
  });

  it("no lastSeenAbsent and firstSeen after the deadline -> cant_tell (no proof it was absent)", () => {
    const r = checkTiming(notice("2026-07-12T10:00:00-07:00", ""), meeting(START), CA, LA);
    expect(r.result).toBe("cant_tell");
    expect(D(r).window.lastSeenAbsent).toBeNull();
    expect(D(r).noticeHours.atMost).toBeNull();
  });

  it("lastSeenAbsent equal to firstSeen is not treated as inconsistent", () => {
    const t = "2026-07-10T12:00:00-07:00";
    expect(checkTiming(notice(t, t), meeting(START), CA, LA).result).toBe("meets_the_rule");
  });
});

describe("checkTiming: missing or bad input", () => {
  const CA = loadRulePack("CA");
  const START = "2026-07-14T18:00:00-07:00";
  const cases: Array<[string, Notice, Meeting]> = [
    ["missing meeting start", notice("2026-07-10T12:00:00-07:00", "2026-07-10T11:00:00-07:00"), meeting("")],
    ["unparseable meeting start", notice("2026-07-10T12:00:00-07:00", "2026-07-10T11:00:00-07:00"), meeting("next Tuesday")],
    ["missing firstSeen", notice("", "2026-07-10T11:00:00-07:00"), meeting(START)],
    ["unparseable firstSeen", notice("garbage", "2026-07-10T11:00:00-07:00"), meeting(START)],
  ];
  for (const [label, n, m] of cases) {
    it(`${label} -> cant_tell with the pack law as cite`, () => {
      const r = checkTiming(n, m, CA, LA);
      expect(r.result).toBe("cant_tell");
      expect(r.id).toBe("n1:timing");
      expect(r.kind).toBe("timing");
      expect(r.ruleLastVerified).toBe(CA.lastVerified);
      expect(r.ruleCite).toBe(CA.law);
      expect(r.ruleCiteUrl).toBe("");
      expect(D(r).readings).toEqual([]);
      expect(D(r).physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
      expect(D(r).reason).toMatch(/missing or unreadable/);
    });
  }

  it("inconsistent window (absent after first seen) -> cant_tell", () => {
    const r = checkTiming(notice("2026-07-10T12:00:00-07:00", "2026-07-10T13:00:00-07:00"), meeting(START), CA, LA);
    expect(r.result).toBe("cant_tell");
    expect(D(r).readings).toEqual([]);
    expect(D(r).reason).toMatch(/inconsistent/);
    expect(D(r).physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
    expect(r.ruleCiteUrl).toBe("");
  });

  it("no rule covers the meeting type -> cant_tell", () => {
    const pack = syntheticPack([fixed({ value: 72, unit: "hours" }, { meetingType: "regular" })]);
    const r = checkTiming(notice("2026-07-10T12:00:00-07:00", "2026-07-10T11:00:00-07:00"), meeting(START, { meetingType: "special" }), pack, LA);
    expect(r.result).toBe("cant_tell");
    expect(r.ruleLastVerified).toBe("2026-01-02");
    expect(r.ruleCite).toBe("Synthetic Law");
    expect(D(r).physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
  });
});

describe("checkTiming: downgrade when the website is not the legal posting place", () => {
  const START = "2026-07-14T18:00:00-07:00"; // 72h deadline 2026-07-12T01:00Z
  const late = notice("2026-07-12T10:00:00-07:00", "2026-07-12T09:00:00-07:00");
  const early = notice("2026-07-10T12:00:00-07:00", "2026-07-10T11:00:00-07:00");
  const straddle = notice("2026-07-11T18:30:00-07:00", "2026-07-11T17:30:00-07:00");
  const pack72 = (w: TimingRule["websiteIsLegalPostingPlace"]) => syntheticPack([fixed({ value: 72, unit: "hours" }, { websiteIsLegalPostingPlace: w })]);

  it("unconfirmed: possible_issue -> note, downgradedFrom recorded", () => {
    const r = checkTiming(late, meeting(START), pack72("unconfirmed"), LA);
    expect(r.result).toBe("note");
    expect(D(r).downgradedFrom).toBe("possible_issue");
    expect(D(r).readings[0].verdict).toBe("possible_issue");
    expect(D(r).reason).toContain("not confirmed as the legal posting place");
    expect(D(r).physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
  });

  it("no: possible_issue -> note with 'not the legal posting place'", () => {
    const r = checkTiming(late, meeting(START), pack72("no"), LA);
    expect(r.result).toBe("note");
    expect(D(r).downgradedFrom).toBe("possible_issue");
    expect(D(r).reason).toContain("is not the legal posting place");
  });

  it("yes: no downgrade", () => {
    const r = checkTiming(late, meeting(START), pack72("yes"), LA);
    expect(r.result).toBe("possible_issue");
    expect(D(r).downgradedFrom).toBeUndefined();
  });

  it("meets_the_rule and cant_tell are never downgraded", () => {
    for (const w of ["no", "unconfirmed"] as const) {
      const ok = checkTiming(early, meeting(START), pack72(w), LA);
      expect(ok.result).toBe("meets_the_rule");
      expect(D(ok).downgradedFrom).toBeUndefined();
      const ct = checkTiming(straddle, meeting(START), pack72(w), LA);
      expect(ct.result).toBe("cant_tell");
      expect(D(ct).downgradedFrom).toBeUndefined();
    }
  });
});

describe("checkTiming: hard cases from spec 6.2", () => {
  it("reasonable_no_number -> note with no readings (FL)", () => {
    const fl = loadRulePack("FL");
    const r = checkTiming(notice("2026-07-13T12:00:00-04:00", "2026-07-13T11:00:00-04:00"), meeting("2026-07-14T18:00:00-04:00"), fl, NY);
    expect(r.result).toBe("note");
    expect(D(r).ruleKind).toBe("reasonable_no_number");
    expect(D(r).readings).toEqual([]);
    expect(D(r).physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
    expect(r.ruleCite).toBe(fl.timing[0]!.cite);
  });

  it("FL held-away school board, special meeting: 2-day rule with two readings (postingDayCounts unset)", () => {
    const fl = loadRulePack("FL");
    const flRule = fl.timing.find((r) => r.kind === "fixed")!;
    expect(flRule.meetingType).toBe("any");
    expect(flRule.minNotice?.postingDayCounts).toBeUndefined();
    const m = meeting("2026-03-12T18:00:00-04:00", { meetingType: "special", heldAwayFromSuperintendentOffice: true });
    const ctx = { bodyType: "school_board" as const };
    // Thu 2026-03-12: lenient deadline Wed Mar 11 00:00 EDT, strict Tue Mar 10 00:00 EDT.
    const split = checkTiming(notice("2026-03-10T10:00:00-04:00", "2026-03-10T09:00:00-04:00"), m, fl, NY, ctx);
    expect(D(split).readings.map((x: any) => x.deadline)).toEqual(["2026-03-11T04:00:00.000Z", "2026-03-10T04:00:00.000Z"]);
    expect(split.result).toBe("cant_tell");
    expect(split.ruleCite).toBe(flRule.cite);
    const early = checkTiming(notice("2026-03-09T10:00:00-04:00", "2026-03-09T09:00:00-04:00"), m, fl, NY, ctx);
    expect(early.result).toBe("meets_the_rule");
    // without the school-board context the reasonable rule applies -> note
    expect(checkTiming(notice("2026-03-09T10:00:00-04:00", "2026-03-09T09:00:00-04:00"), m, fl, NY).result).toBe("note");
  });

  it("NY 72h rule only when scheduledAtLeastAWeekAhead === true; otherwise cant_tell", () => {
    const ny = loadRulePack("NY");
    // Meeting Mon 2026-03-16 19:00 EDT; 72h deadline Fri 2026-03-13 19:00 EDT. Posted Sun -> late.
    const late = notice("2026-03-15T12:00:00-04:00", "2026-03-15T11:00:00-04:00");
    for (const flag of [undefined, false]) {
      const r = checkTiming(late, meeting("2026-03-16T19:00:00-04:00", { scheduledAtLeastAWeekAhead: flag }), ny, NY);
      expect(r.result).toBe("cant_tell");
      expect(D(r).readings).toEqual([]);
      expect(r.ruleCite).toBe(ny.timing[0]!.cite);
      expect(D(r).physicalPostingNote).toBe(PHYSICAL_POSTING_NOTE);
    }
    const r = checkTiming(late, meeting("2026-03-16T19:00:00-04:00", { scheduledAtLeastAWeekAhead: true }), ny, NY);
    expect(D(r).readings.map((x: any) => x.deadline)).toEqual([iso(I("2026-03-13T19:00:00-04:00"))]);
    expect(r.result).toBe("note"); // possible_issue downgraded: NY website unconfirmed
    expect(D(r).downgradedFrom).toBe("possible_issue");
  });

  it("TX: readings that agree give that answer; readings that disagree give cant_tell", () => {
    const tx = loadRulePack("TX");
    const m = meeting("2026-03-16T18:00:00-05:00");
    // strict deadline Wed Mar 11 00:00 CDT, lenient Thu Mar 12 00:00 CDT.
    const both = checkTiming(notice("2026-03-10T10:00:00-05:00", "2026-03-10T09:00:00-05:00"), m, tx, CHI);
    expect(both.result).toBe("meets_the_rule");
    expect(D(both).readings.map((x: any) => x.verdict)).toEqual(["meets_the_rule", "meets_the_rule"]);

    const split = checkTiming(notice("2026-03-11T10:00:00-05:00", "2026-03-11T09:00:00-05:00"), m, tx, CHI);
    expect(split.result).toBe("cant_tell");
    expect(D(split).readings.map((x: any) => x.verdict)).toEqual(["meets_the_rule", "possible_issue"]);
    expect(D(split).downgradedFrom).toBeUndefined();

    const late = checkTiming(notice("2026-03-12T10:00:00-05:00", "2026-03-12T09:00:00-05:00"), m, tx, CHI);
    expect(late.result).toBe("possible_issue"); // TX website is the legal posting place (551.056)
  });

  it("MA emergency uses the reasonable rule -> note", () => {
    const ma = loadRulePack("MA");
    const r = checkTiming(notice("2026-03-16T18:00:00-04:00", "2026-03-16T17:00:00-04:00"), meeting("2026-03-16T19:00:00-04:00", { meetingType: "emergency" }), ma, NY);
    expect(r.result).toBe("note");
    expect(D(r).ruleKind).toBe("reasonable_no_number");
  });
});
