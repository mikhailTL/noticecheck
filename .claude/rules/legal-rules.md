---
paths:
  - "src/rules/**"
---

# Rules for editing src/rules/**

The rules engine makes statements about named governments. It is plain code over
data, with no AI. Changes here are "core" (spec 9.7): a person reads every line
before merge.

## Every rule carries its source
- Every rule in a pack should carry `cite` and `citeUrl`, and every pack a
  `lastVerified` date (the last re-read of the official text). What
  `src/rules/packSchema.ts` actually enforces today:
  - timing rules: `cite` non-empty (`z.string().min(1)`, line 17) and `citeUrl` a
    valid URL (line 18); fixed rules need `minNotice` (the `.refine` at lines 27-29);
  - pack: `lastVerified` matches `YYYY-MM-DD` (line 34);
  - `agendaDetail.cite`, `closedSession.allowedPurposesCite` and `remedy.cite` are
    plain strings and may be empty (lines 40, 45, 51); their `citeUrl` is optional
    (lines 41, 47, 51).
  Fill in the optional fields anyway, and do not loosen the enforced ones.
- When you change a rule's content, update `lastVerified` only if the statute was
  actually re-read that day, and say where (official site or mirror) in PROGRESS.md.
- Prefer the official legislature or agency page. If only a mirror or secondary
  source was readable, say so in `advisoryNote` and in spec section 17.

## Tests before changes
- Before changing a pack or the deadline code, write statute-based tests first: each
  case names the cite and the reasoning (meeting time, window, expected deadline,
  expected result word). Run them, see the new ones fail, then change the code/pack.
- Target is 40+ cases per state (spec F04 / M1). Include the spec 6.3 MA example and
  a Texas case that returns `cant_tell`.
- Run `TZ=UTC npm test` and `TZ=Asia/Tokyo npm test`. Date code must not depend on
  the machine's time zone; use `wallclock.ts`, not `toZonedTime` fields.
- Cover DST changes, holidays (observed dates, year boundaries), weekends, and a
  missing `lastSeenAbsent`.

## Never turn advice into a deadline
- Advisory guidance (for example the Florida AG's 7-day / 24-hour suggestion, or
  "reasonable time" in NY 104(2)) stays `kind: "reasonable_no_number"` with the
  guidance in `advisoryNote`. It can produce only `note`, never `possible_issue`.
- A number becomes a `fixed` rule only when the statute itself states it.
- Do not set `postingDayCounts` for a state whose statute does not say (Texas).
- Do not change `websiteIsLegalPostingPlace` to `"yes"` without a cited source that
  the website is a legal posting place (see docs/decisions/0001).

## Can't tell over guessing
- If data is missing, the rule can be counted two ways, the meeting type is unknown,
  or a precondition cannot be confirmed (NY "scheduled at least a week ahead"),
  return `cant_tell` with a plain reason. Do not pick the reading that gives a flag.
- Use only the result words in spec 5.2. Never "violation", "illegal" or "broke the
  law". Reasons describe the notice, never a person.
- Every timing result keeps the physical-posting caveat.
