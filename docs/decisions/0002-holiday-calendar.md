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
4. **Days whose status is unconfirmed are modeled as alternative readings, not as
   certain exclusions.** There are two kinds, both in `src/rules/holidays.ts`:
   - (a) **Uncertain holidays** (`uncertainHolidays`): days that may be holidays.
     TX: the state holidays in Gov't Code 662.003(b) (Confederate Heroes Day, Texas
     Independence Day, San Jacinto Day, LBJ Day, the Friday after Thanksgiving,
     Dec 24, Dec 26). MA: the Suffolk County holidays, Evacuation Day (March 17) and
     Bunker Hill Day (June 17). The engine recounts with these days excluded.
   - (b) **Uncertain non-holidays** (`uncertainNonHolidays`, from rules overseer
     finding P5): days excluded by default that may be ordinary TX business days.
     Columbus Day, which is not in 662.003(a)'s list, and the weekend-shifted
     observed dates (the Friday before a Saturday holiday, the Monday after a Sunday
     holiday), because whether Texas shifts them is unconfirmed. The engine recounts
     counting these as business days.
   `computeDeadline` in `src/rules/deadline.ts` runs the base count (certain list
   only) and the recount for each kind, and adds the extra readings only when they
   change a deadline. `checkTiming` returns Can't tell when readings disagree, so an
   extra reading can only turn a result into Can't tell; it can never create a new
   Possible issue. The certain list (items 1-3) is always excluded.

## Rationale

- Federal holidays are the common floor and are easy to verify.
- Patriots' Day and the MA no-Saturday-shift come straight from MA statute and change
  real MA deadlines (a Monday meeting after a Sunday holiday, or an April meeting).
- Texas: whether HB 1522's "business day" includes the state holidays in Gov't Code
  662.003 (for example Texas Independence Day, San Jacinto Day, LBJ's birthday, the
  Friday after Thanksgiving, Dec 24 and 26; Emancipation Day, June 19, is already a
  certain exclusion as federal Juneteenth) is not settled, and
  some are "optional" holidays. Treating them as certain exclusions would be a guess.
  The reverse is also unconfirmed: whether Columbus Day and weekend-shifted observed
  dates stop a Texas business day. Texas already returns Can't tell when the two
  posting-day readings disagree; both holiday questions are handled the same way.
- MA: Evacuation Day and Bunker Hill Day apply only to Suffolk County bodies, and the
  engine does not yet know a body's county reliably, so they are also alternative
  readings.
- Computing in code keeps the engine pure and testable with no database.

## Known risk

TX and MA meetings whose notice period crosses an uncertain day get more Can't tell
results than a settled calendar would give. That is the intended cost: the engine does
not pick the reading that produces (or avoids) a flag. Holidays outside both lists
(for example a new state holiday) are still missed until added; a missed holiday makes
the deadline more lenient, so it can turn a correct Can't tell into Meets the rule,
but never creates a false Possible issue. Tests should cover each listed day so this
behavior stays visible.

## What would change it

- A Texas AG opinion, handbook passage or court ruling on what "business day" means
  in 551.043: move each confirmed Texas day out of `uncertainHolidays` or
  `uncertainNonHolidays` into the certain list (or drop it), with tests per day.
- Reliable county data for MA bodies: exclude Evacuation Day and Bunker Hill Day as
  certain for Suffolk County bodies and drop them for all others.
- A new pilot state with a holiday exclusion: add that state's statutory list.
- Moving to the `holidays` table in spec 9.3 (state, date, name) once Supabase is in;
  the code list then becomes the seed and the test oracle.
- Any change to MA c. 4 s. 7 or a new federal holiday.
