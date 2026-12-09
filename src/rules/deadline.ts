import { toZonedTime, fromZonedTime } from "date-fns-tz";
import type { MinNotice, TimingRule } from "@/types";
import { isLegalHoliday, isWeekend } from "./holidays";

export interface DeadlineReading {
  /** The instant (absolute UTC) by which the notice had to be posted. */
  deadline: Date;
  /** Human label for which reading of an ambiguous rule this is. */
  readingLabel: string;
  assumptions: string[];
}

function addLocalDays(zoned: Date, days: number): Date {
  const d = new Date(zoned.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function localMidnight(zoned: Date): Date {
  return new Date(Date.UTC(zoned.getUTCFullYear(), zoned.getUTCMonth(), zoned.getUTCDate()));
}

function isExcluded(date: Date, exclude: MinNotice["exclude"]): boolean {
  if (!exclude || exclude.length === 0) return false;
  if (exclude.includes("saturday") && date.getUTCDay() === 6) return true;
  if (exclude.includes("sunday") && date.getUTCDay() === 0) return true;
  if (exclude.includes("legal_holiday") && isLegalHoliday(date)) return true;
  return false;
}

/** Walk backward from `fromLocalMidnight` (exclusive) counting business
 * days (days not excluded by `exclude`), stopping once `n` have been
 * counted. Returns the local-midnight date of the nth business day found. */
function nthBusinessDayBefore(fromLocalMidnight: Date, n: number, exclude: MinNotice["exclude"]): Date {
  let cursor = addLocalDays(fromLocalMidnight, -1);
  let counted = 0;
  // Safety bound: no real rule needs more than a few hundred days of search.
  for (let guard = 0; guard < 400; guard++) {
    if (!isExcluded(cursor, exclude)) {
      counted++;
      if (counted === n) return cursor;
    }
    cursor = addLocalDays(cursor, -1);
  }
  throw new Error("nthBusinessDayBefore: exceeded search guard -- check the exclude list");
}

/**
 * Computes the deadline(s) by which a notice had to be posted, given the
 * meeting's start instant, a timing rule, and the body's IANA time zone.
 *
 * Returns one reading for an unambiguous rule, or two readings (lenient and
 * strict) when the statute does not say whether the day of posting counts
 * toward the required number of days (spec section 6.2: Texas business
 * days). rules/evaluate.ts compares the posting window against every
 * reading and returns "Can't tell" when the readings disagree.
 */
export function computeDeadline(meetingStart: Date, rule: TimingRule, tz: string): DeadlineReading[] {
  if (rule.kind !== "fixed" || !rule.minNotice) {
    throw new Error("computeDeadline: rule has no fixed minNotice (kind is 'reasonable_no_number')");
  }
  const notice = rule.minNotice;
  const zonedMeeting = toZonedTime(meetingStart, tz);

  if (notice.unit === "hours") {
    const deadline = new Date(meetingStart.getTime() - notice.value * 60 * 60 * 1000);
    return [
      {
        deadline,
        readingLabel: `${notice.value} hour(s) before the meeting`,
        assumptions: [],
      },
    ];
  }

  const meetingLocalMidnight = localMidnight(zonedMeeting);
  const exclude = notice.unit === "business_days" ? notice.exclude : undefined;

  const makeReading = (postingDayCounts: boolean): DeadlineReading => {
    // n-th qualifying day strictly before the meeting date.
    const nthDayBack = exclude
      ? nthBusinessDayBefore(meetingLocalMidnight, notice.value, exclude)
      : addLocalDays(meetingLocalMidnight, -notice.value);
    // If the posting day itself counts toward the requirement, the
    // deadline is the END of that day (i.e. the start of the next day).
    // If it does not count, posting must be complete one qualifying day
    // earlier still.
    const deadlineLocalDay = postingDayCounts
      ? addLocalDays(nthDayBack, 1)
      : exclude
        ? addLocalDays(nthBusinessDayBefore(addLocalDays(nthDayBack, 0), 1, exclude), 1)
        : addLocalDays(nthDayBack, 0);
    return {
      deadline: fromZonedTime(deadlineLocalDay, tz),
      readingLabel: postingDayCounts
        ? "if the day the notice is posted counts toward the required days"
        : "if the day the notice is posted does not count toward the required days",
      assumptions: postingDayCounts
        ? ["posting day counts toward the required notice period"]
        : ["posting day does not count toward the required notice period"],
    };
  };

  if (notice.postingDayCounts !== undefined) {
    return [makeReading(notice.postingDayCounts)];
  }
  // Ambiguous: the statute does not say. Return both readings.
  return [makeReading(true), makeReading(false)];
}
