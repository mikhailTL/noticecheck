# 0002: Legal-holiday calendar for notice deadlines

- Status: accepted for the pilot
- Date: 2026-12-09
- Decides: product owner (Mitran); revisit before Texas flags are published
- Code: `src/rules/holidays.ts`, used by `src/rules/deadline.ts` for the
  `"legal_holiday"` exclusion

## Context

Two pilot rules skip legal holidays when counting notice time:
- MA: 48 hours "not including Saturdays, Sundays and legal holidays"
  (G.L. c. 30A s. 20(b)).
- TX: three business days (Gov't Code 551.043(a), as amended by HB 1522). "Business
  day" is not defined; the pack excludes Saturday, Sunday and legal holidays.

FL, CA and NY timing rules in the pilot do not use the holiday exclusion.

## Decision

The calendar is computed in code (no table yet) and holds:

1. **US federal holidays** for every state: New Year's Day, MLK Day, Washington's
   Birthday, Memorial Day, Juneteenth, Independence Day, Labor Day, Columbus Day,
   Veterans Day, Thanksgiving, Christmas.
2. **Massachusetts adds Patriots' Day** (third Monday in April).
3. **Observed dates:**
   - Default (federal rule): a Saturday holiday is observed the Friday before, a
     Sunday holiday the Monday after.
   - **MA: Sunday moves to Monday; Saturday is not moved to Friday**
     (G.L. c. 4 s. 7, cl. 18). In MA, a Saturday holiday is already excluded as a
     Saturday.
   - Year boundary: New Year's Day on a Saturday is observed on Dec 31 of the year
     before (federal rule), so each year's lookup also loads the next year's list.
4. **Texas state holidays are not modeled.** Texas uses the federal list with the
   federal observance rule.

## Rationale

- Federal holidays are the common floor and are easy to verify.
- Patriots' Day and the MA no-Saturday-shift come straight from MA statute and change
  real MA deadlines (a Monday meeting after a Sunday holiday, or an April meeting).
- Texas: whether HB 1522's "business day" includes the state holidays in Gov't Code
  662.003 (for example Texas Independence Day, San Jacinto Day, Emancipation Day,
  LBJ's birthday, the Friday after Thanksgiving, Dec 24 and 26) is not settled, and
  some are "optional" holidays. Guessing could create a false Possible issue. Texas
  already returns Can't tell when the two posting-day readings disagree.
- Computing in code keeps the engine pure and testable with no database.

## Known risk

A Texas meeting whose three-business-day window crosses a Texas-only state holiday
gets a deadline one day too late if that holiday should count as a non-business day.
That can produce Meets the rule where the strict answer is closer. It cannot produce
a Possible issue that should not exist in that direction, but tests should cover the
dates so the gap is visible.

## What would change it

- A Texas AG opinion, handbook passage or court ruling on what "business day" means
  in 551.043: add the confirmed Texas holidays (and their observance rule) to
  `holidays.ts`, with tests per holiday.
- A new pilot state with a holiday exclusion: add that state's statutory list.
- Moving to the `holidays` table in spec 9.3 (state, date, name) once Supabase is in;
  the code list then becomes the seed and the test oracle.
- Any change to MA c. 4 s. 7 or a new federal holiday.
