# NoticeCheck

Checks public meeting notices against state open-meetings law (FL, CA, TX, MA, NY) and
drafts flags for human review. Source of truth: `docs/spec/NOTICECHECK_SPEC.md`.
Read `PROGRESS.md` at the start of every session; `HANDOFF.md` has the original brief.

## Commands

```
npm run dev          # Next.js dev server
npm test             # vitest run (tests/**/*.test.ts)
npm run test:watch
npm run lint         # eslint .
npm run typecheck    # tsc --noEmit
```

Prove the date code does not depend on the machine's time zone. Both must pass:

```
TZ=UTC npm test
TZ=Asia/Tokyo npm test
```

Planned, not set up yet: `npx playwright test` (M6), `supabase test db` (RLS tests, M5).
Install only with `npm ci` from the lockfile. New packages need the product owner's approval (spec 14.6).

## Repo map

```
src/types/index.ts        data model (spec 9.3)
src/rules/                rules engine: pure TypeScript, no AI, no I/O
  packs/{fl,ca,tx,ma,ny}.json   one rule pack per state (spec 6.2, 6.3)
  packSchema.ts           zod schema; every pack is validated on load
  loadPack.ts             loadRulePack(state), listRulePacks()
  wallclock.ts            time-zone-safe wall-clock helpers (use these)
  holidays.ts             legal-holiday calendar (see docs/decisions/0002)
  deadline.ts             computeDeadline(): one reading, or two for ambiguous rules
  evaluate.ts             checkTiming(): the timing check (F04)
src/collector/            types.ts (contracts), Legistar adapter, polite HTTP,
                          snapshot (sha256), archive (being written)
src/collector/adapters/   per-platform adapters
src/ai/                   AI reader (spec 7) (being written)
src/data/                 repoTypes.ts (contract), in-memory repo, fixtures
src/review/               review queue, two approvals per flag (being written)
app/                      public, reviewer and clerk pages (being written)
tests/{rules,collector,e2e}/   vitest suites; collector tests replay fixtures
docs/spec/                spec package (check with python3 -I docs/spec/check.py)
docs/decisions/           decision records
.claude/rules/legal-rules.md   extra rules for editing src/rules/**
```

## Places where the code misleads

- **`toZonedTime` from date-fns-tz returns system-local fields.** The Date it returns
  holds the zone's wall time in the machine's *local* fields, so `getUTC*()` on it is
  wrong on any machine not set to UTC. Do not use it for deadline math. Use
  `src/rules/wallclock.ts`: `toWall(instant, tz)` gives a "wall date" whose UTC fields
  hold the local time; `toInstant(wall, tz)` converts back. A wall date is never an
  instant; convert before comparing with real times.
- **Legistar `EventAgendaLastPublishedUTC` is latest-only.** It holds only the most
  recent publish time, so it cannot tell you when an agenda first went up. NoticeCheck
  keeps its own first-seen / last-seen-absent log from hourly polling. Treat the
  platform timestamp as informational, never as the posting time.
- **`websiteIsLegalPostingPlace` downgrades results.** In `evaluate.ts`, a
  `possible_issue` becomes `note` whenever the rule's value is not `"yes"`, with
  `details.downgradedFrom = "possible_issue"`. This affects the fixed rules marked
  `"unconfirmed"`: MA 48 h, NY 72 h and CA emergency 1 h (FL's reasonable rule never
  reaches this step; it returns `note` earlier). So the spec 5.3 / 6.3 MA example
  comes out as a Note, not a Possible issue. The owner decided to keep this (decision 0001, accepted).
  Tests for MA/NY should assert both `result` and `details.downgradedFrom`.
- **NY 72-hour rule needs `meeting.scheduledAtLeastAWeekAhead === true`.** The NY pack's
  fixed rule has `appliesOnlyIfScheduledAheadDays: 7`. If the flag is unset or false,
  `checkTiming` returns `cant_tell`; it does not fall back to the 72-hour count.
- **Texas returns two readings.** `postingDayCounts` is unset for TX, so
  `computeDeadline` returns a lenient and a strict reading and `checkTiming` returns
  `cant_tell` when they disagree. That is correct behavior, not a bug.
- **MA hours skip whole local days.** 48 hours "not counting Saturdays, Sundays and
  legal holidays" is counted back on the wall clock, skipping excluded days
  (Mon 7 PM -> Thu 7 PM). Plain hour rules without exclusions use elapsed time.
- **JSON imports** in `loadPack.ts` use plain `import x from "./packs/x.json"` (no
  `assert { type: "json" }`); do not add import assertions back.

## Security

- Secrets (`ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`,
  archive.org keys) live only in server env vars and GitHub Actions secrets; locally in
  `~/.config/noticecheck/env`. The repo holds only `.env.example`. Never read `.env*`,
  never put a key in client code, never print one in a log or test. (spec 14.6)
- Every Supabase table gets row-level security with a separate policy per operation.
  The public reads only approved flags and public notices. Reviewer and clerk roles
  are checked on the server, never only in the browser. Every write goes to the audit
  log. (spec 9.6)
- The AI-reader function gets only the Claude API key, no database credentials. It has
  no tools and cannot publish. Agenda text is untrusted: wrap and label it as data,
  schema-check the output, verify every quote against the stored snapshot, escape it,
  never execute it. With no API key, return `cant_tell`; never invent a verdict.
  (spec 7, 8.2 LLM01/05/06)
- Collector: at most one request per site every 5 s, hourly polling, named user agent,
  honor robots.txt, back off on 429/5xx (max 5 attempts). (spec 9.4)
- Agents use dev data and fixtures only; never production write credentials.
- Add each newly found kind of vulnerability to this section.

## Result words (spec 5.2)

In order of strength, used everywhere (code values in brackets):
- Meets the rule [`meets_the_rule`]: the evidence shows the rule was met.
- Note [`note`]: worth knowing, but no rule with a number applies.
- Possible issue [`possible_issue`]: the evidence suggests a rule may not have been
  met; a person has reviewed it; the body may reply.
- Can't tell [`cant_tell`]: data is missing or the rule can be read more than one way.

Never write "violation", "illegal" or "broke the law" in app copy, flag text or UI
strings. Flags describe notices, never people; no personal names in flag text.
Every timing result says the physical posting cannot be seen. Not legal advice.
Prefer Can't tell over a guess.

## How to work

- Run `npm test` before changing anything. Red/green TDD, one test at a time.
- Never delete, skip or weaken a test to get a pass; never hard-code to tests. If a
  test looks wrong, report it.
- Root cause first, then a failing regression test, then the fix.
- No unrequested features; list ideas as suggestions.
- Uncertain choices: record options and the choice in `docs/decisions/`.
- Update `PROGRESS.md` after each step (what was done, attempts, outcome).

## Stop and ask before

- Deleting any data (database rows, fixtures, snapshots, archives, user files).
- `git push --force`, rewriting published history, or `rm -rf`.
- Any change outside this repo (global config, other folders, system settings).
- Live network or API calls in tests (Legistar, archive.org, Claude API, Supabase).
  Tests replay fixtures and mock the HTTP layer.
- Installing or upgrading a dependency.
- `git push`, `vercel` deploys, or anything touching production.
- Changing a rule pack's legal content, a citation, or flag wording (owner decides).
