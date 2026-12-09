# PROGRESS

Read this at the start of every session (spec 14.2). Record each step done, attempts
and outcomes, and estimated versus actual time.

## Environment (M0)

- Claude Code version: not yet recorded. Run `claude --version` and check it against
  the changelog.
- Default model: not yet recorded.
- Node packages: installed with `npm install` (not `npm ci`), which wrote
  `package-lock.json`. From now on install with `npm ci` (spec 14.6).
- `next`: pinned 14.2.18 in the handoff zip; bumped to 14.2.35 (with
  `eslint-config-next` to match, same 14.2 minor, for security fixes) before the
  baseline commit 1386b8d.

## Session log

### 2026-12-09: wave 0 (rules engine repair) and wave 1 start

Moved from the Claude chat to Claude Code (see HANDOFF.md). Scaffold had never been
compiled or tested.

Done in wave 0:
- [x] **`deadline.ts`: fixed the `toZonedTime` UTC-field bug.** It read `getUTC*()` off
      the Date that date-fns-tz `toZonedTime` returns, whose wall time sits in the
      system-local fields. Deadlines were right only on a UTC machine. Added
      `src/rules/wallclock.ts` (`toWall` / `toInstant`, built on `Intl.DateTimeFormat`
      and `fromZonedTime`) and moved all deadline math to wall dates.
- [x] **MA hour exclusions were ignored.** The hours branch subtracted 48 elapsed hours
      and ignored `exclude`. Now hours with exclusions are counted back on the local
      wall clock, skipping excluded days (spec 6.3: Mon 7 PM -> Thu 7 PM).
- [x] **Strict business-day reading changed.** Old strict deadline: the end of the last
      counted day before the n-th counted day, which made it earlier by any run of
      weekend days or holidays in between. New strict deadline: the start of the n-th
      counted day (lenient stays the end of that day). **This is a statute
      interpretation (Tex. Gov't Code 551.043(a), "business day" undefined) for the
      owner to review.**
- [x] **Jan 1 Saturday observance across years.** New Year's Day on a Saturday is
      observed on Dec 31 of the previous year (federal rule); the lookup for a year now
      includes the next year's list. MA does not shift Saturday holidays to Friday and
      adds Patriots' Day (docs/decisions/0002).
- [x] **JSON import `assert { type: "json" }` removed** from `loadPack.ts`.
- [x] **zod pack validation.** `packSchema.ts` validates every pack on load (cite,
      citeUrl, lastVerified, fixed rules need minNotice, reasonable rules must not).
- [x] **`evaluate.ts` `checkTiming`** written per spec 6.1/6.2 and HANDOFF step 2.

Done in wave 1 (docs and config, commit 566675e):
- [x] CLAUDE.md, `.claude/settings.json`, `.claude/rules/legal-rules.md`, PROGRESS.md.
- [x] Decision records: 0001 (website posting-place downgrade, open for owner),
      0002 (holiday calendar, accepted for pilot; uncertain TX/MA days handled as
      alternative readings that can only yield Can't tell).

Tests: run `npx vitest run`; see docs/BUILD_STATUS.md for the final counts.

Deferred:
- To M7: the "Follow" button with email alerts, and ZIP search. Search by body name
  works. Spec 5.1 (screen 1-2) and F01 are only partly met.

Run requirement:
- A real collector run needs `NOTICECHECK_CONTACT` set or an explicit `userAgent`
  (spec 9.4 named user agent with a contact). Without either, it stops with
  `MissingContactError`.

In progress (wave 1, parallel workers):
- [ ] Legistar adapter with fixture-replay tests (spec 9.2, 9.4)
- [ ] Polite HTTP client, `snapshot.ts` (sha256), `archive.ts`
- [ ] Watcher (posting window: first seen / last seen absent)
- [ ] AI reader (spec 7): `cant_tell` with no API key, schema and quote checks
- [ ] In-memory repo and review queue (two approvals)
- [ ] Public pages

Open decisions for the owner:
- 0001 (still open): downgrade to Note when the posting place is unconfirmed
  (current) vs only on "no" vs confirm MA/NY.
- Strict business-day reading (TX): confirm the new "start of the n-th counted day".
- Spec 6.2 says Florida timing results are "only Note ... never Possible issue", but
  the FL school-board 2-day rule (s. 1001.372(2)(c), fixed, website "yes") can
  produce Possible issue. Owner to reconcile the spec and the pack.

Time: estimate and actual not recorded for this session.

## Remaining milestones (spec 14.3)

| # | Slice | Status |
|---|---|---|
| M0 | Repo, CLAUDE.md, settings, hooks, sandbox, CI | partial: CLAUDE.md and settings done; hooks, sandbox, CI, Supabase starter not done |
| M1 | Rule packs and deadline code; 40+ statute-based cases per state | code done; per-state counts in docs/BUILD_STATUS.md; owner review of the strict business-day reading pending |
| M2 | Legistar collector for one body | in progress |
| M3 | Timing check end to end with flags (fixture in, draft flag out) | in progress |
| M4 | Clarity and closed-session AI checks (section 10 targets) | in progress (reader only) |
| M5 | Review queue and replies; RLS tests | in progress (queue only) |
| M6 | Public pages and evidence cards; Playwright, accessibility | in progress (pages only) |
| M7 | Alerts and Spanish summaries | not started; also takes the deferred Follow button and ZIP search |
| M8 | Clerk pre-flight | not started |
| M9 | Hardening, security checklist (14.6), 2-week pilot | not started |

Known gaps carried forward: uncertain TX and MA days handled only as alternative
readings (0002); MA/NY website
posting place unconfirmed (0001); see spec section 17.
