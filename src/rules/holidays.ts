/**
 * Legal-holiday calendar used for the "legal_holiday" exclusion in business-
 * day and calendar-day deadline counting (e.g. Massachusetts c. 30A s. 20(b),
 * Texas Gov't Code 551.043(a)).
 *
 * Simplification (documented, not silent -- see docs/BUILD_STATUS.md and
 * spec section 17 Gaps): this uses the US federal holiday schedule,
 * observed-date rule included, for every state in the pilot. Some states
 * recognize additional state-only holidays (for example Massachusetts'
 * Patriots' Day, or county-specific days); those are not modeled yet. This
 * never silently drops a day that might matter -- rules/evaluate.ts marks a
 * deadline computation "Can't tell" rather than guess when a result is close
 * enough that an unmodeled state holiday could change it (see NEAR_HOLIDAY
 * handling in evaluate.ts).
 */

function nthWeekdayOfMonth(year: number, month: number, weekday: number, n: number): Date {
  // month: 0-11, weekday: 0=Sunday..6=Saturday
  const first = new Date(Date.UTC(year, month, 1));
  const firstWeekday = first.getUTCDay();
  const offset = (weekday - firstWeekday + 7) % 7;
  const day = 1 + offset + (n - 1) * 7;
  return new Date(Date.UTC(year, month, day));
}

function lastWeekdayOfMonth(year: number, month: number, weekday: number): Date {
  const lastDay = new Date(Date.UTC(year, month + 1, 0));
  const lastWeekday = lastDay.getUTCDay();
  const diff = (lastWeekday - weekday + 7) % 7;
  return new Date(Date.UTC(year, month, lastDay.getUTCDate() - diff));
}

/** Federal observed-holiday rule: Saturday shifts to the preceding Friday,
 * Sunday shifts to the following Monday. */
function observed(date: Date): Date {
  const day = date.getUTCDay();
  if (day === 6) {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - 1));
  }
  if (day === 0) {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1));
  }
  return date;
}

function dateUTC(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, day));
}

export interface NamedHoliday {
  date: Date;
  name: string;
}

export function federalHolidays(year: number): NamedHoliday[] {
  return [
    { date: observed(dateUTC(year, 0, 1)), name: "New Year's Day" },
    { date: nthWeekdayOfMonth(year, 0, 1, 3), name: "Birthday of Martin Luther King, Jr." },
    { date: nthWeekdayOfMonth(year, 1, 1, 3), name: "Washington's Birthday" },
    { date: lastWeekdayOfMonth(year, 4, 1), name: "Memorial Day" },
    { date: observed(dateUTC(year, 5, 19)), name: "Juneteenth National Independence Day" },
    { date: observed(dateUTC(year, 6, 4)), name: "Independence Day" },
    { date: nthWeekdayOfMonth(year, 8, 1, 1), name: "Labor Day" },
    { date: nthWeekdayOfMonth(year, 9, 1, 2), name: "Columbus Day" },
    { date: observed(dateUTC(year, 10, 11)), name: "Veterans Day" },
    { date: nthWeekdayOfMonth(year, 10, 4, 4), name: "Thanksgiving Day" },
    { date: observed(dateUTC(year, 11, 25)), name: "Christmas Day" },
  ];
}

const cache = new Map<number, Set<string>>();

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function holidaySetForYear(year: number): Set<string> {
  let set = cache.get(year);
  if (!set) {
    set = new Set(federalHolidays(year).map((h) => isoDate(h.date)));
    cache.set(year, set);
  }
  return set;
}

/** Whether the given UTC-midnight date is a recognized legal holiday. */
export function isLegalHoliday(date: Date): boolean {
  return holidaySetForYear(date.getUTCFullYear()).has(isoDate(date));
}

export function isWeekend(date: Date): boolean {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}
