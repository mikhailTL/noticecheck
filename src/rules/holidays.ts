/**
 * Legal-holiday calendar for the "legal_holiday" exclusion (e.g. Mass. Gen.
 * Laws c. 30A s. 20(b), Tex. Gov't Code 551.043(a)).
 *
 * Pilot simplification (spec section 17 gaps): US federal holidays for every
 * state, plus Massachusetts' Patriots' Day. Other state-only holidays (e.g.
 * Texas state holidays under Gov't Code 662.003) are NOT modeled yet.
 *
 * Observance (holiday falling on a weekend):
 *  - default (federal rule): Saturday -> preceding Friday, Sunday -> following Monday.
 *  - MA: Sunday -> following Monday only (Mass. Gen. Laws c. 4 s. 7, cl. 18);
 *    a Saturday holiday is not moved to Friday.
 *  - TX: unconfirmed; the federal rule is used (gap).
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

/** Whether the wall date (UTC midnight = local date) is a legal holiday in `state`. */
export function isLegalHoliday(wallDate: Date, state?: USState): boolean {
  return setFor(wallDate.getUTCFullYear(), state).has(iso(wallDate));
}

export function isWeekend(wallDate: Date): boolean {
  const day = wallDate.getUTCDay();
  return day === 0 || day === 6;
}
