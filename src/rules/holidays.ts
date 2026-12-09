/**
 * Legal-holiday calendar for the "legal_holiday" exclusion (e.g. Mass. Gen.
 * Laws c. 30A s. 20(b), Tex. Gov't Code 551.043(a)).
 *
 * Certain holidays: US federal holidays for every state, plus Massachusetts'
 * Patriots' Day. Days whose status is unconfirmed are NOT certain holidays;
 * they are modeled as alternative readings (decision record 0002):
 *  - uncertainHolidays(): may be holidays (TX 662.003(b), MA Suffolk County).
 *  - uncertainNonHolidays(): excluded by default but may be TX business days
 *    (Columbus Day, weekend-shifted observed dates).
 * deadline.ts recounts with each and adds readings only when a deadline changes.
 *
 * Observance (holiday falling on a weekend):
 *  - default (federal rule): Saturday -> preceding Friday, Sunday -> following Monday.
 *  - MA: Sunday -> following Monday only (Mass. Gen. Laws c. 4 s. 7, cl. 18);
 *    a Saturday holiday is not moved to Friday.
 *  - TX: unconfirmed; the federal rule is the base reading, and the unshifted
 *    reading is tried via uncertainNonHolidays().
 *
 * All dates here are "wall dates" (UTC midnight standing for a local date).
 */
import type { USState } from "@/types";

function dateUTC(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day));
}

function nthWeekdayOfMonth(year: number, month: number, weekday: number, n: number): Date {
  const first = dateUTC(year, month, 1);
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return dateUTC(year, month, 1 + offset + (n - 1) * 7);
}

function lastWeekdayOfMonth(year: number, month: number, weekday: number): Date {
  const lastDay = dateUTC(year, month + 1, 0);
  const diff = (lastDay.getUTCDay() - weekday + 7) % 7;
  return dateUTC(year, month, lastDay.getUTCDate() - diff);
}

type Observance = "federal" | "sunday_to_monday_only";

function observanceFor(state?: USState): Observance {
  return state === "MA" ? "sunday_to_monday_only" : "federal";
}

function observed(date: Date, rule: Observance): Date {
  const day = date.getUTCDay();
  if (day === 6 && rule === "federal") return dateUTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - 1);
  if (day === 0) return dateUTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
  return date;
}

export interface NamedHoliday {
  date: Date;
  name: string;
}

/** Holidays whose actual (unshifted) date falls in `year`, observed dates applied. */
export function legalHolidays(year: number, state?: USState): NamedHoliday[] {
  const rule = observanceFor(state);
  const list: NamedHoliday[] = [
    { date: observed(dateUTC(year, 0, 1), rule), name: "New Year's Day" },
    { date: nthWeekdayOfMonth(year, 0, 1, 3), name: "Birthday of Martin Luther King, Jr." },
    { date: nthWeekdayOfMonth(year, 1, 1, 3), name: "Washington's Birthday" },
    { date: lastWeekdayOfMonth(year, 4, 1), name: "Memorial Day" },
    { date: observed(dateUTC(year, 5, 19), rule), name: "Juneteenth National Independence Day" },
    { date: observed(dateUTC(year, 6, 4), rule), name: "Independence Day" },
    { date: nthWeekdayOfMonth(year, 8, 1, 1), name: "Labor Day" },
    { date: nthWeekdayOfMonth(year, 9, 1, 2), name: "Columbus Day" },
    { date: observed(dateUTC(year, 10, 11), rule), name: "Veterans Day" },
    { date: nthWeekdayOfMonth(year, 10, 4, 4), name: "Thanksgiving Day" },
    { date: observed(dateUTC(year, 11, 25), rule), name: "Christmas Day" },
  ];
  if (state === "MA") list.push({ date: nthWeekdayOfMonth(year, 3, 1, 3), name: "Patriots' Day" });
  return list;
}

/** Kept for callers of the old name. */
export function federalHolidays(year: number): NamedHoliday[] {
  return legalHolidays(year);
}

const cache = new Map<string, Set<string>>();
const iso = (d: Date) => d.toISOString().slice(0, 10);

function setFor(year: number, state?: USState): Set<string> {
  const key = `${state ?? "US"}:${year}`;
  let set = cache.get(key);
  if (!set) {
    // Include next year's list: Jan 1 on a Saturday is observed on Dec 31 of this year (federal rule).
    set = new Set([...legalHolidays(year, state), ...legalHolidays(year + 1, state)].map((h) => iso(h.date)));
    cache.set(key, set);
  }
  return set;
}

/**
 * Days that MAY be legal holidays for notice counting but are not confirmed
 * (rules overseer findings P1/P4). The engine counts once without them and
 * once with them; if the answers differ, evaluate.ts returns Can't tell.
 *  - TX: state holidays in Tex. Gov't Code 662.003(b) (Confederate Heroes Day
 *    Jan 19, Texas Independence Day Mar 2, San Jacinto Day Apr 21, Lyndon
 *    Baines Johnson Day Aug 27, the Friday after Thanksgiving, Dec 24, Dec 26).
 *    Whether they stop a "business day" under 551.043 is unconfirmed.
 *  - MA: Suffolk County holidays, Evacuation Day (Mar 17) and Bunker Hill Day
 *    (Jun 17). Whether they are "legal holidays" for c. 30A s. 20(b) is
 *    unconfirmed, and the body's county is not modeled, so they apply as
 *    uncertain days statewide.
 * No weekend shifting is applied to these (also unconfirmed).
 */
export function uncertainHolidays(year: number, state?: USState): NamedHoliday[] {
  if (state === "TX") {
    const thanksgiving = nthWeekdayOfMonth(year, 10, 4, 4);
    return [
      { date: dateUTC(year, 0, 19), name: "Confederate Heroes Day (TX)" },
      { date: dateUTC(year, 2, 2), name: "Texas Independence Day" },
      { date: dateUTC(year, 3, 21), name: "San Jacinto Day" },
      { date: dateUTC(year, 7, 27), name: "Lyndon Baines Johnson Day" },
      { date: dateUTC(year, 10, thanksgiving.getUTCDate() + 1), name: "Day after Thanksgiving (TX)" },
      { date: dateUTC(year, 11, 24), name: "December 24 (TX)" },
      { date: dateUTC(year, 11, 26), name: "December 26 (TX)" },
    ];
  }
  if (state === "MA") {
    return [
      { date: dateUTC(year, 2, 17), name: "Evacuation Day (Suffolk County)" },
      { date: dateUTC(year, 5, 17), name: "Bunker Hill Day (Suffolk County)" },
    ];
  }
  return [];
}

export function hasUncertainHolidays(state?: USState): boolean {
  return state === "TX" || state === "MA";
}

const uncertainCache = new Map<string, Set<string>>();

/** Whether the wall date is an uncertain holiday (see uncertainHolidays). */
export function isUncertainHoliday(wallDate: Date, state?: USState): boolean {
  const year = wallDate.getUTCFullYear();
  const key = `${state ?? "US"}:${year}`;
  let set = uncertainCache.get(key);
  if (!set) {
    set = new Set(uncertainHolidays(year, state).map((h) => iso(h.date)));
    uncertainCache.set(key, set);
  }
  return set.has(iso(wallDate));
}

/**
 * The mirror of uncertainHolidays (rules overseer finding P5): days the engine
 * excludes by default that MAY be ordinary business days in the state.
 *  - TX: Columbus Day (not in Tex. Gov't Code 662.003(a)'s national-holiday
 *    list), and every weekend-shifted observed date (Fri before a Saturday
 *    holiday, Mon after a Sunday holiday); whether Texas shifts is unconfirmed.
 * The engine recounts treating these as counted days; if that changes a
 * deadline, the extra readings make evaluate.ts return Can't tell.
 */
export function uncertainNonHolidays(year: number, state?: USState): NamedHoliday[] {
  if (state !== "TX") return [];
  const out: NamedHoliday[] = [{ date: nthWeekdayOfMonth(year, 9, 1, 2), name: "Columbus Day (not a TX state holiday?)" }];
  const fixed: Array<[number, number, number, string]> = [
    [year, 0, 1, "New Year's Day"],
    [year + 1, 0, 1, "New Year's Day"],
    [year, 5, 19, "Juneteenth"],
    [year, 6, 4, "Independence Day"],
    [year, 10, 11, "Veterans Day"],
    [year, 11, 25, "Christmas Day"],
  ];
  for (const [y, m, d, name] of fixed) {
    const actual = dateUTC(y, m, d);
    const dow = actual.getUTCDay();
    if (dow === 6) out.push({ date: dateUTC(y, m, d - 1), name: `${name} (observed Friday; TX shifting unconfirmed)` });
    if (dow === 0) out.push({ date: dateUTC(y, m, d + 1), name: `${name} (observed Monday; TX shifting unconfirmed)` });
  }
  return out.filter((h) => h.date.getUTCFullYear() === year);
}

const nonHolidayCache = new Map<string, Set<string>>();

/** Whether the wall date is a default-excluded day that may be a business day (see uncertainNonHolidays). */
export function isUncertainNonHoliday(wallDate: Date, state?: USState): boolean {
  const year = wallDate.getUTCFullYear();
  const key = `${state ?? "US"}:${year}`;
  let set = nonHolidayCache.get(key);
  if (!set) {
    set = new Set(uncertainNonHolidays(year, state).map((h) => iso(h.date)));
    nonHolidayCache.set(key, set);
  }
  return set.has(iso(wallDate));
}

export function hasUncertainNonHolidays(state?: USState): boolean {
  return state === "TX";
}

/** Whether the wall date (UTC midnight = local date) is a legal holiday in `state`. */
export function isLegalHoliday(wallDate: Date, state?: USState): boolean {
  return setFor(wallDate.getUTCFullYear(), state).has(iso(wallDate));
}

export function isWeekend(wallDate: Date): boolean {
  const day = wallDate.getUTCDay();
  return day === 0 || day === 6;
}
