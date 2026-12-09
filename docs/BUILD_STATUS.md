# Build status

As of 2026-12-09. HEAD before this file: `e8e5c93`.
Every result here comes from fixture data: no live collector, AI or database run has
happened yet.

## What is built (HANDOFF steps 1-7)

| Step | What | Where | State |
|---|---|---|---|
| 1 | Install, typecheck | `package.json`, `tsconfig.json` | done; `npx tsc --noEmit` clean |
| 2 | M1 `checkTiming` | `src/rules/{evaluate,deadline,holidays,wallclock,packSchema,loadPack}.ts` | done |
| 3 | 40+ tests per state, spec 6.3 MA example, TX Can't tell | `tests/rules/*` | done (counts below) |
| 4 | M2 Legistar adapter, fixtures, `snapshot.ts` (sha256), `archive.ts` | `src/collector/**` | done |
| 5 | M3 fixture in, draft flag out (in-memory repo) | `src/pipeline/{runPoll,flagText}.ts`, `src/data/repo.ts` | done |
| 6 | M4 AI reader (spec 7) | `src/ai/**`, `src/text/wording.ts` | done; no key gives Can't tell, never an invented verdict |
| 7 | M5/M6 review queue (two approvals), public pages, 8-field evidence card | `src/review/**`, `app/**`, `src/components/**`, `src/data/seed.ts` | done for the queue and the pages; RLS, Playwright and accessibility tooling not done |

## Verification

Commands (run from the repo root):

```bash
npx tsc --noEmit
npx vitest run
TZ=UTC npx vitest run
TZ=Asia/Tokyo npx vitest run
npx next build
```

Result at the commit that adds this file, all three time zones: Test Files 27 passed
(27), Tests 950 passed (950). `tsc` clean. `next build` succeeds.

| Area | File | Tests |
|---|---|---|
| Rules | ca / fl / ma / ny / tx | 60 / 67 / 160 / 62 / 200 |
| Rules | engine / packs / smoke | 88 / 44 / 3 |
| Collector | watcher / archive / http / legistar / snapshot | 16 / 12 / 21 / 22 / 8 |
| Pipeline | e2e | 12 |
| AI | clarity / closedSession / injection / schemas / wording / summary / sdkcall / client | 23 / 9 / 8 / 9 / 18 / 9 / 1 / 6 |
| Data, review | repo / queue / replies | 10 / 44 / 6 |
| UI | evidence-card / pages | 7 / 25 |

### Final read-only verification wave

Four independent read-only agents re-checked the claims against the artifacts:

1. **Rules: pass.**
   - 684/684 under UTC and Asia/Tokyo.
   - 15 deadlines (3 per state) were recomputed by hand with Python zoneinfo, without
     calling the engine; all match.
   - The spec 6.3 MA example is at `tests/rules/ma.test.ts:59`. The TX disagreeing-
     readings Can't tell case is at `tests/rules/tx.test.ts:254`.
   - The downgrade to Note (`evaluate.ts`) and the FL reasonable-notice rule can never
     yield Possible issue.
2. **Pipeline, collector and AI: pass.**
   - 174/174 in both time zones.
   - A second run had `fetch` and raw sockets blocked; the tests made 0 network
     attempts.
   - With no key, the AI paths give Can't tell or no summary. A closed-session item
     with no stated reason is always flagged for review by a fixed rule, not a model
     verdict.
   - Quotes that are not word for word are rejected.
3. **Review and UI: pass after one fix.**
   - It is enforced in code that approval takes two distinct reviewers, an edit resets
     approvals, `addFlag` accepts drafts only, and `listPublicFlags` returns only
     approved or resolved flags.
   - Checked against `next start` on all 15 routes:
     - no draft or unreviewed result leaks;
     - the draft flag URL returns 404;
     - no banned or raw engine words appear;
     - the evidence card has all 8 fields.
   - One fix came out of this: body pages now carry the physical-posting note too.
4. **Whole repo: pass after fixes.**
   - `tsc` is clean, 947/947 at `e8e5c93` (950 after the body-page fix), and `next build` succeeds.
   - No secrets are tracked.
   - Nothing outside M1-M6 was built.
   - Fixes from this check:
     - `.gitignore` now ignores every `.env*` except `.env.example`;
     - PROGRESS.md's status table is updated;
     - one wrong holiday name in 0002 is corrected.

## Owner decisions (open)

1. **0001 is decided: keep the downgrade to Note** when the website is not confirmed
   as the legal posting place (MA 48h, NY 72h, CA emergency 1h). Still to do: update
   the spec 5.2 definition of Note and the 5.3 / 6.3 MA example to match, and confirm
   the MA and NY posting rules if a source can be found.
2. **Strict business-day reading (TX 551.043(a)).** The strict deadline is the start of
   the n-th counted day. Confirm.
3. **Spec 6.2 says Florida is "never Possible issue"**, but the FL school-board 2-day
   rule (Fla. Stat. 1001.372(2)(c), fixed) can produce one. Reconcile the spec and the
   pack.
4. **Rejected flags.** A check whose flag reviewers rejected stays "Under review" on
   public pages for good. Decide what the public should see instead.
5. **Uncertain holidays (0002).** These are modeled as alternative readings that can
   only yield Can't tell:
   - TX state holidays (662.003(b));
   - MA Suffolk County days (Mar 17, Jun 17);
   - TX Columbus Day;
   - TX weekend-shifted observed dates.
   Confirming any of them with a source moves it to a certain list.
6. **Admins** count toward the two approvals (documented in `src/review/queue.ts`).

## Known gaps

- **Spec and code differ.**
  - Spec 9.7 lists `checkTiming(notice, pack)`; the code is
    `checkTiming(notice, meeting, pack, tz, ctx)`.
  - The Legistar adapter's signature also differs: it is async, takes options, and
    `fetch` is required.
- **No TESTING.md (spec 14.4).** The verification output is recorded above instead.
- **Contact address.**
  - A real collector run needs `NOTICECHECK_CONTACT`, or a `userAgent` passed to
    `runPoll`. Otherwise it stops with `MissingContactError` before any request.
  - Internet Archive requests send a bare `NoticeCheck/0.1` when the contact variable
    is unset.
- **Collector.**
  - Gaps:
    - PDF agendas have no text extraction, so the AI gets no text for them.
    - No CivicPlus adapter.
    - Legistar events with an unparseable time ("TBD") are dropped.
    - There is no "unknown" meeting type and no cancelled/rescheduled status.
    - The ETag cache is in memory only.
    - Retry-After as an HTTP date is ignored; seconds are capped at 300.
  - Two pieces of collector data are not recorded yet:
    - `ArchiveResult` has no job id or check time.
    - `Snapshot` has no from-cache marker.
- **Rules.**
  - NY 104(2) (the "to the extent practicable" path) is unreachable.
  - The body's county is not modeled, so Suffolk County days apply to all MA bodies
    as uncertain days.
  - Test files each have their own notice and meeting helpers. A shared
    `tests/rules/_helpers.ts` would remove the duplication.
- **AI.**
  - Gaps:
    - The rule packs give only the citation and a count for closed-session
      purposes, not the list.
    - There is no Batch API use and no prompt caching.
    - There is no labelled evaluation set, and no per-state error rates (spec 7.4,
      section 10).
    - The model ID `claude-opus-5-5` has not been checked against Anthropic's live
      models page.
    - Summaries have no grade-8 readability check and no agenda link (F10).
  - The pipeline should always pass `items` to `classifyItems`, because a wrapped
    agenda line is otherwise accepted on its first line alone.
- **The AI checks are not wired into the pipeline yet.** `classifyItems`,
  `matchPurposes` and `summarize` are tested on their own. `runPoll` runs only the
  timing check.
- **Error redaction.**
  - `politeFetch` rethrows the wrapped fetch's own errors unchanged. Node's fetch says
    only "fetch failed"; the Legistar adapter wraps and redacts them.
  - An invalid URL's error keeps the raw input on `.input`.
  - A non-JSON Legistar body that echoes the token can leak a token prefix in the
    JSON-parse snippet.
- **Data and review.**
  - The in-memory repo only: no Supabase, no RLS.
  - Repo writes take no actor, so the repo logs a "system" entry and the review code
    logs the real actor separately.
  - `updateFlag` accepts any patch; RLS must restrict it later.
  - Ids are per-flag counters, which are safe only while rows are never deleted.
- **Pages.**
  - The physical-posting note (spec 6.4) is shown on meeting, flag and body pages.
  - There is no Follow button with email alerts and no ZIP search; both are deferred
    to M7. Name search works.
  - The draft-flag 404 page shows its banner only with JavaScript (Next 14 dynamic
    `notFound()`).
- **M0 and M7-M9 are not started**, apart from CLAUDE.md, settings and CI:
  - hooks and the sandbox;
  - the Supabase starter;
  - alerts and Spanish summaries in the UI;
  - clerk pre-flight;
  - the security checklist;
  - the pilot.
