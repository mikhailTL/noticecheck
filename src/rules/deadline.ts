import type { MinNotice, TimingRule, USState } from "@/types";
import {
  hasUncertainHolidays,
  hasUncertainNonHolidays,
  isLegalHoliday,
  isUncertainHoliday,
  isUncertainNonHoliday,
} from "./holidays";

/**
 * base: certain holidays only. moreExcluded: also skip uncertain holidays.
 * fewerExcluded: count default-excluded days that may be business days.
 */
type HolidayMode = "base" | "moreExcluded" | "fewerExcluded";
import { addWallDays, startOfWallDay, toInstant, toWall } from "./wallclock";

export interface DeadlineReading {
  /** The instant (absolute) by which the notice had to be posted. */
  deadline: Date;
  /** Human label for which reading of an ambiguous rule this is. */
  readingLabel: string;
  assumptions: string[];
}

function isExcluded(wallDay: Date, exclude: MinNotice["exclude"], state?: USState, mode: HolidayMode = "base"): boolean {
  if (!exclude || exclude.length === 0) return false;
  const dow = wallDay.getUTCDay();
  if (exclude.includes("saturday") && dow === 6) return true;
  if (exclude.includes("sunday") && dow === 0) return true;
  if (!exclude.includes("legal_holiday")) return false;
  if (mode === "fewerExcluded" && isUncertainNonHoliday(wallDay, state)) return false;
  if (isLegalHoliday(wallDay, state)) return true;
  if (mode === "moreExcluded" && isUncertainHoliday(wallDay, state)) return true;
  return false;
}

/** Local date of the n-th counted day strictly before `meetingDay`. */
function nthCountedDayBefore(meetingDay: Date, n: number, exclude: MinNotice["exclude"], state?: USState, mode: HolidayMode = "base"): Date {
  let cursor = addWallDays(meetingDay, -1);
  let counted = 0;
  for (let guard = 0; guard < 400; guard++) {
    if (!isExcluded(cursor, exclude, state, mode)) {
      counted++;
      if (counted === n) return cursor;
    }
    cursor = addWallDays(cursor, -1);
  }
  throw new Error("nthCountedDayBefore: exceeded search guard -- check the exclude list");
}

/**
 * Hours counted back on the local wall clock, skipping whole excluded days
 * (Mass. Gen. Laws c. 30A s. 20(b): 48 hours "not including Saturdays,
 * Sundays and legal holidays"). Spec 6.3 example: Monday 7:00 PM -> Thursday 7:00 PM.
 */
function hoursBackSkipping(meetingWall: Date, hours: number, exclude: MinNotice["exclude"], state?: USState, mode: HolidayMode = "base"): Date {
  let remaining = hours * 60 * 60 * 1000;
  let cursor = meetingWall;
  for (let guard = 0; remaining > 0; guard++) {
    if (guard > 400) throw new Error("hoursBackSkipping: exceeded search guard");
    const dayStart = startOfWallDay(new Date(cursor.getTime() - 1));
    if (isExcluded(dayStart, exclude, state, mode)) {
      cursor = dayStart;
      continue;
    }
    const available = cursor.getTime() - dayStart.getTime();
    if (available >= remaining) {
      cursor = new Date(cursor.getTime() - remaining);
      remaining = 0;
    } else {
      remaining -= available;
      cursor = dayStart;
    }
  }
  return cursor;
}

/**
 * Computes the deadline(s) by which a notice had to be posted.
 *
 * - hours, no exclusions: exact elapsed hours (DST-safe).
 * - hours with exclusions: wall-clock hours, skipping excluded local days.
 * - calendar/business days: counted on local dates. The deadline is the end
 *   of the n-th counted day before the meeting if the posting day counts
 *   ("lenient"), or the start of that day if it does not ("strict").
 *   When the rule leaves postingDayCounts unset (Texas), both readings are
 *   returned and evaluate.ts returns Can't tell if they disagree.
 */
export function computeDeadline(meetingStart: Date, rule: TimingRule, tz: string, state?: USState): DeadlineReading[] {
  const base = computeReadings(meetingStart, rule, tz, state, "base");
  if (!rule.minNotice?.exclude?.includes("legal_holiday")) return base;
  const out = [...base];
  const differs = (alt: DeadlineReading[]) => alt.some((r, i) => r.deadline.getTime() !== base[i]?.deadline.getTime());
  // Uncertain state/county holidays (TX 662.003(b), MA Suffolk County): count
  // again with them excluded. Only when that changes a deadline are the extra
  // readings added, so evaluate.ts returns Can't tell where the answer depends on them.
  if (hasUncertainHolidays(state)) {
    const alt = computeReadings(meetingStart, rule, tz, state, "moreExcluded");
    if (differs(alt)) {
      out.push(
        ...alt.map((r) => ({
          ...r,
          readingLabel: `${r.readingLabel}, also not counting unconfirmed ${state} state/county holidays`,
          assumptions: [...r.assumptions, `unconfirmed ${state} state/county holidays are not counted`],
        })),
      );
    }
  }
  // Mirror (P5): days excluded by default that may be business days in the
  // state (TX: Columbus Day, weekend-shifted observed dates). Counting them can
  // make a late-looking notice on time, so this too can only yield Can't tell.
  if (hasUncertainNonHolidays(state)) {
    const alt = computeReadings(meetingStart, rule, tz, state, "fewerExcluded");
    if (differs(alt)) {
      out.push(
        ...alt.map((r) => ({
          ...r,
          readingLabel: `${r.readingLabel}, counting days that may not be ${state} holidays`,
          assumptions: [...r.assumptions, `Columbus Day and weekend-shifted observed dates are counted as ${state} business days`],
        })),
      );
    }
  }
  return out;
}

function computeReadings(meetingStart: Date, rule: TimingRule, tz: string, state: USState | undefined, mode: HolidayMode): DeadlineReading[] {
  if (rule.kind !== "fixed" || !rule.minNotice) {
    throw new Error("computeDeadline: rule has no fixed minNotice (kind is 'reasonable_no_number')");
  }
  const notice = rule.minNotice;

  if (notice.unit === "hours") {
    if (!notice.exclude || notice.exclude.length === 0) {
      return [
        {
          deadline: new Date(meetingStart.getTime() - notice.value * 60 * 60 * 1000),
          readingLabel: `${notice.value} hour(s) before the meeting`,
          assumptions: [],
        },
      ];
    }
    const wall = hoursBackSkipping(toWall(meetingStart, tz), notice.value, notice.exclude, state, mode);
    return [
      {
        deadline: toInstant(wall, tz),
        readingLabel: `${notice.value} hour(s) before the meeting, not counting ${notice.exclude.join(", ")}`,
        assumptions: ["hours are counted on the local wall clock"],
      },
    ];
  }

  const meetingDay = startOfWallDay(toWall(meetingStart, tz));
  const exclude = notice.unit === "business_days" ? notice.exclude : undefined;
  const nthDay = nthCountedDayBefore(meetingDay, notice.value, exclude, state, mode);

  const makeReading = (postingDayCounts: boolean): DeadlineReading => ({
    deadline: toInstant(postingDayCounts ? addWallDays(nthDay, 1) : nthDay, tz),
    readingLabel: postingDayCounts
      ? "if the day the notice is posted counts toward the required days"
      : "if the day the notice is posted does not count toward the required days",
    assumptions: [
      postingDayCounts
        ? "posting day counts toward the required notice period"
        : "posting day does not count toward the required notice period",
    ],
  });

  if (notice.postingDayCounts !== undefined) return [makeReading(notice.postingDayCounts)];
  return [makeReading(true), makeReading(false)];
}
