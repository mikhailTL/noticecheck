# HANDOFF: NoticeCheck build (moved from a Claude chat to Claude Code, Dec 9 2026)

Read this first, then `docs/spec/NOTICECHECK_SPEC.md` (the source of truth).

## State
- Spec package is in `docs/spec/`. Its `check.py` passes (`python3 -I docs/spec/check.py`).
- Repo scaffolded by hand (no `npm install` run yet): Next.js 14 + TypeScript + Vitest + zod + date-fns-tz + @anthropic-ai/sdk.
- Done (untested, never compiled):
  - `src/types/index.ts`: data model from spec 9.3
  - `src/rules/packs/{fl,ca,tx,ma,ny}.json`: rule packs from spec 6.2/6.3
  - `src/rules/loadPack.ts`, `src/rules/holidays.ts` (US federal holidays, observed-date rule; state-only holidays are a known gap)
  - `src/rules/deadline.ts`: `computeDeadline()`. Hours = one reading. Days/business days return two readings (lenient and strict) when `postingDayCounts` is unset (Texas)
- Empty folders: `src/collector/adapters`, `src/ai`, `src/review`, `src/notify`, `src/data/fixtures`, `tests/*`, `app/*`

## Next steps, in order
1. `npm install`, `npm run typecheck`. Fix the JSON import in loadPack.ts if the `assert` syntax fails (drop the `assert { type: "json" }`).
2. M1: `src/rules/evaluate.ts` (`checkTiming(notice, meeting, pack, tz)`), following spec 6.1/6.2:
   - Window = [lastSeenAbsent, firstSeen]. Whole window before every deadline reading: meets_the_rule. Whole window after every reading: possible_issue. Otherwise: cant_tell.
   - FL "reasonable" rules can return only `note`, never possible_issue.
   - NY 72h rule applies only if `meeting.scheduledAtLeastAWeekAhead`; otherwise cant_tell.
   - If `websiteIsLegalPostingPlace` isn't "yes", downgrade possible_issue to `note`.
   - Every timing result says the physical posting can't be seen.
3. M1 tests: 40+ cases per state in `tests/rules/` (spec F04). Include the spec 6.3 MA example (Mon 7 PM meeting, first seen Fri 3 PM, possible issue) and a Texas case that returns cant_tell.
4. M2: Legistar adapter with fixture-replay tests (spec 9.2 fields, 9.4 polite-collection rules), then snapshot.ts (sha256) and archive.ts.
5. M3: end-to-end fixture, notice in, draft flag out. In-memory repo in `src/data/repo.ts`, with Supabase swapped in later.
6. M4: AI reader per spec 7. With no ANTHROPIC_API_KEY, return cant_tell and never invent a verdict. Check the schema and check quotes against the snapshot.
7. M5/M6: review queue (two approvals), public pages, evidence card with all 8 fields, design rules in spec 5.5.

Follow spec 14 (build plan) for setup: CLAUDE.md, settings.json, hooks, Plan mode, and TDD.
