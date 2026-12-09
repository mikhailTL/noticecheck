"""Builds VIBE_CHECK.md: every vibe-checklist entry (V-001..V-665) from the master guide,
marked MET (with where) or N/A (with why). Exits 1 if any entry lacks a decision."""
import re
import sys
from pathlib import Path

GUIDE = Path("/Users/mitran/Downloads/Master_Prompting_Guide_2026-12-07/MASTER_PROMPTING_GUIDE.txt")
OUT = Path(__file__).resolve().parent.parent / "VIBE_CHECK.md"

S = "NOTICECHECK_SPEC.md"
P = "PROMPT.md"

M = {}  # id -> where met
N = {}  # id -> why not applicable


def met(ids, where):
    for i in ids:
        M[i] = where


def na(ids, why):
    for i in ids:
        N[i] = why


def r(a, b):
    return range(a, b + 1)


# --- Build-plan entries met in the spec's section 14 and elsewhere ---
met([1, 2, 9, 26, 69, 99, 231, 548, 557, 570], f"{S} 14.1 ground rules")
met([3], f"{S} 14.6 Data (dev branch, no production write credentials)")
met([4, 503, 387, 453, 520, 243], f"{S} 14.6 Secrets (stored outside the repo, denied to Claude, rotated if exposed)")
met([5, 459, 527], f"{S} 14.6 Spend caps and 7.2 ($10/month Console limit)")
met([6, 490, 610], f"{S} 8.3 lethal-trifecta check and 8.4 data flow")
met([7, 233], f"{S} 9.4 collection rules (rate limit, backoff, growing poll intervals)")
met([8, 204, 262, 263, 522, 607], f"{S} 14.2 sandbox and permission modes; 14.5 unattended slice")
met([10, 11, 12, 100, 113, 467, 491, 492, 574], f"{S} 14.4 build loop (run tests first, red/green TDD, loop until npm test passes)")
met([13, 14, 108, 104, 270, 469, 552, 601], f"{S} 14.4 run the app, console check, screenshots at desktop and phone width")
met([15, 553, 573], f"{S} 14.2 Git (branch per task, commit per verified step)")
met([16, 112, 405, 63, 60, 105, 564, 265], f"{S} 14.4 Bugs (root cause, failing regression test, git bisect, exact error text)")
met([17, 146, 248, 595], f"{S} 14.2 and 14.3 (checkpoint or commit before risky changes)")
met([18, 136, 255, 137, 594], f"{S} 14.3 step 6 (early direction check, follow-up corrections, two-strikes reset)")
met([19, 143, 181, 428, 429, 430, 431, 433, 434, 435, 542, 282, 292], f"{S} 14.2 Subagents")
met([20, 21, 182, 183, 184, 185, 190, 254, 367, 463, 543, 551, 603], f"{S} 14.5 parallel M5/M6 in worktrees, human merge")
met([22, 224, 261, 634], f"{S} 14.7 monthly checks and scheduled rule re-verification (tools listed, no connectors)")
met([23, 24, 189, 191, 192, 217, 313, 436, 605, 609, 101], f"{S} 14.5 unattended slice (/goal, turn cap, stop output, Stop hook)")
met([25, 96, 241, 482], f"{S} 14.4 PRs (small, goal, issue, test evidence, walkthrough, diff comments)")
met([27, 28, 132], f"{S} 14.2 starter and working examples")
met([29, 30, 31, 52, 53, 510], f"{S} 14.7 and 9.7 (core vs leaf, walkthrough, explainer)")
met([32], f"{S} 14.7 background cleanup agent with accept/iterate/discard")
met([33, 34], f"{S} 14.3 step 4 (spike and mockup prototypes)")
met([35, 130, 281, 287, 228, 545], f"{S} 14.3 step 7 and 14.7 (retrospective, log review, task diary)")
met([36, 37, 38, 72, 73, 205, 315], f"{S} 14.4 definition of done and gates; 14.3 M9 hardening")
met([39, 509, 71, 504, 526, 247, 507, 505, 511], f"{S} 14.6 Before release and 8 (design-stage threat review)")
met([40, 44, 98, 122, 148, 299, 559, 294, 296], f"{S} 14.3 milestone table")
met([41, 120, 593, 529], f"{S} 14.3 step 1 (/spec-interview, then a fresh session)")
met([42, 293, 131], f"{S} (this spec: problem, users, outcomes, constraints, stack, plan)")
met([43, 53, 54], f"{S} 4 (acceptance test per feature)")
met([45, 540, 297, 589], f"{S} 14.2 PROGRESS.md and 14.5 checklist; {P} TASKS.md")
met([47, 48, 117, 250, 461, 528, 358, 456, 576, 135, 354], f"{S} 14.3 step 2 (read-only explore and plan, approval before edits)")
met([49, 118], f"{S} 14.3 step 2 (one-sentence changes skip Plan mode but still state change and check). Conflict V-049 vs V-118: both kept by this split")
met([50, 119], f"{S} 14.3 step 2 and 14.2 Permission modes (default mode after approval)")
met([51, 61, 290, 536], f"{S} 14.3 step 5 (task brief: files, pattern, constraints, acceptance test)")
met([55, 56, 201, 203, 521, 606], f"{S} 14.2 Permission modes")
met([57, 202, 216, 252, 280, 524, 199, 164, 258, 598], f"{S} 14.2 settings.json allow/ask/deny and hooks")
met([58, 59, 138, 140, 245, 334, 530, 139, 144, 145, 259, 84, 142, 488, 147, 141, 246, 578, 361], f"{S} 14.2 Context")
met([62, 346, 308], f"{S} 6.3 rule pack example with input/output, 7.3 labeled examples")
met([64, 65], f"{S} 9.5 stack and allowed dependencies; 14.1 standing rules")
met([66, 271, 485, 565, 562], f"{S} 14.2 starter docs and 16 sources; 14.4 lint/auto-fix in CI")
met([67, 126, 554, 555, 300, 322, 323, 590], f"{S} 5.5 design (typography, color, motion, exclusions, grading criteria) and 14.3 step 3 (three variants)")
met([68, 295, 537, 336], f"{S} 14.3 step 3 (two approaches, decision records, rejected options) and 15")
met([70, 279, 277, 519], f"{S} 14.2 hooks and 14.6 CI")
met([74], f"{S} 14.2 PROGRESS.md (estimated vs actual time)")
met([75, 149, 150, 152, 155, 274, 275, 497, 508, 575, 588, 244, 151], f"{S} 14.2 CLAUDE.md")
met([498], f"{S} 14.2 CLAUDE.md (later rules only after an observed repeated mistake; the stop list and security section are deliberate project rules, not carried-over boilerplate)")
met([76, 106, 169, 170, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180, 267, 365, 541, 547, 599, 600, 123], f"{S} 14.2 Skills")
met([77, 193, 194, 195, 197, 198, 200, 278, 532], f"{S} 14.2 Hooks")
met([78, 134, 208, 209, 210, 211, 212, 213, 272, 499, 587, 612, 523, 165, 207, 266, 162, 163, 602], f"{S} 14.2 MCP and plugins")
met([420], f"{S} 14.2 MCP (Supabase MCP over HTTPS, read-only tools; credentials held by Claude Code's /mcp sign-in, never written to files)")
met([79, 166], f"{S} 14.2 plugins (TypeScript language-server plugin)")
met([80, 82, 229, 303, 305, 452, 455, 534, 535, 581, 583, 114, 316, 351], f"{S} 14.2 Models and effort")
met([81, 352, 441, 582, 620], f"{S} 14.2 effort trial (three runs each, cost per finished task)")
met([83], f"{S} 14.2 (Fable 5.2 escalation uses an outcome-style prompt)")
met([86, 87, 90, 264, 386, 480], f"{S} 14.2 surface, version and privacy checks")
met([88], f"{S} 14.3 M0 (understanding question in step 5, one small committed change)")
met([92, 93], f"{S} 7.2 Claude API with ANTHROPIC_API_KEY, server-side; responses parsed by block type via structured outputs")
met([94, 214, 215, 219, 221, 223, 222, 284, 286, 116, 468, 495, 496], f"{S} 14.4 automated PR review (claude -p --bare, allowedTools, schema, max-turns, timeout, cost, REVIEW.md)")
met([102, 103, 577], f"{S} 14.4 TESTING.md and command output as evidence")
met([107, 109, 110, 111, 283, 494, 544, 592, 596, 597, 115, 298, 539, 291, 232], f"{S} 14.4 review chain on every PR")
met([121], f"{S} 9.7 modules, 3.3 out of scope, 14.3 M3 end-to-end test")
met([124], f"{S} 9.7 modules and interfaces")
met([125], f"{S} 14.7 finished planning docs to docs/archive/")
met([127, 307, 660], f"{P} (goals and reasons, not command lists); {S} 14 steps numbered where order matters")
met([128, 276, 159, 160, 161], f"{S} 14.7 monthly audits; 14.2 CLAUDE.md and memory review")
met([129], f"{S} 14.3 steps 1-7 (prime with context and acceptance test, implement, validate)")
met([133, 345], f"{S} 14.3 step 5 and 16 (real files, fixtures, statute URLs, mockups by path)")
met([153], f"{S} 14.4 (review lessons into CLAUDE.md through @claude)")
met([154], f"{P} and {S} use no IMPORTANT or all-caps MUST lines (check.py counts them)")
met([156], f"{S} 14.2 .claude/rules/legal-rules.md")
met([157], f"{S} 14.2 CLAUDE.local.md")
met([167], f"{S} 14.2 (each setup change measured on the same small task before and after)")
met([168, 257], f"{S} 14.2 Context (Explanatory output style)")
met([196], f"{S} 14.2 notifications on")
met([206], f"{S} 14.6 independent sources (Simon Willison, OWASP)")
na([225], "no custom agent is built; the app makes single API calls (7.1)")
met([227, 512, 513, 514, 515], f"{S} 7.4 and 8 (two safety layers, output validation, OWASP LLM table, model has no tools)")
met([230], f"{S} 14.2 Plan (current subscription; upgrade trigger)")
met([234], f"{P} CONTEXT and TOOLS (read the December 5 files first)")
met([235], f"{S} 14.4 CI failures (gh run view --log-failed)")
na([249], "no codebase-wide change is planned")
na([253], "remote steering of a local session is not planned")
met([260, 584], f"{S} 14.2 fast mode off")
met([273], f"{S} 14.2 (GitHub through gh; no GitHub MCP)")
met([285], f"{S} 3.1 and 14.3 M2 (collector trialled on one body before scaling)")
met([288], f"{S} 14.5 (agent changes pass the same CI and review)")
met([289], f"{S} 14.1 (human keeps security, architecture, rule and flag wording)")
met([301, 579], f"{P} OBJECTIVE 'Done means' and STOP CONDITION")
met([302, 580, 663], f"{P} contains no 'think' lines and no request for written-out reasoning; effort is set in run notes")
met([304, 641], f"{S} 7.2 (effort low set explicitly, max_tokens 8,000 for thinking plus answer, unchanged mid-conversation)")
met([306, 640], f"{P} run notes (Opus 5.5, medium default per its guide)")
met([309], f"{S} 7.3 (agenda text first in document tags; item text quoted before the verdict)")
met([310], f"{P} OUTPUT and {S} 5.2 (formats described positively)")
met([311], f"{P} OBJECTIVE ('Spec only: do not build the app')")
met([312], f"{P} STOP CONDITION and ACTION BOUNDARIES")
met([314], f"{P} ACTION BOUNDARIES (no extras; blocked part handling)")
met([317], f"{P} TOOLS (read the December 5 files first); {S} 14.3 step 2")
met([318, 493, 614], f"{S} 14.4 (no deleting, skipping or weakening tests; no hard-coding; report wrong tests)")
met([319, 653], f"{P} ACTION BOUNDARIES (proceed list and stop-and-ask list incl. money, accounts, downloads, posting, deletion, force-push)")
met([320, 591, 659], f"{P} OUTPUT and UNCERTAINTY; {S} 17 gaps")
met([321], f"{P} PROGRESS (opening intent line, closing recap)")
met([324, 644, 654], f"{P} pasted_content block with id and data-not-instructions line")
met([327, 662], f"{P} omits any 'treat earlier answers as done' line (agentic analysis run)")
met([329, 651, 432], f"{P} TOOLS (three parallel research subagents, shared bar, structured return, lead check)")
met([331], f"{P} TOOLS (batch independent calls)")
met([332, 648, 650, 649, 647, 646], f"{P} CONTEXT, SOURCE PRIORITY, UNCERTAINTY (date, fetch-now rule, audience, anchors, scope list, term readings)")
met([333], f"{P} TOOLS (automatic compaction note; TASKS.md)")
met([335], f"{P} ACTION BOUNDARIES (targeted edits, remove scratch files)")
met([338], f"{S} 7.2 (single-turn calls, nothing earlier is rewritten; fixed system prompt first)")
met([341], f"{S} 7.4 (structured outputs; max_tokens stop counts as failure)")
met([342], f"{S} 14.4 (review asks about bugs, never for internal reasoning)")
met([343, 655], f"{S} 7.3 and F10 (own-words summaries, quotes marked); {P} OUTPUT (one-two line own-words source summaries)")
met([349, 550], f"{S} 7.1 (fixed chain workflow, no autonomous loop) and 7.3 (tagged prompt with examples)")
met([350], f"{S} 5.4 reviewer checklist (written criteria, separate review step)")
met([355], f"{S} 14.3 step 2 (exact files and line ranges)")
met([369], f"{S} 7.2 (fixed system prompt first, earlier content unchanged)")
met([371], f"{S} 14.2 and 7.2 (effort per task type)")
met([376, 635], f"{S} 7.2 (model ID confirmed on Anthropic's live page; prices from the pricing page fetched December 8, 2026)")
met([380, 442], f"{S} 7.2 (model per job with cost reason; batch and caching)")
met([381, 449, 450], f"{S} 7.2 and 7.4 (any model switch tested on the same evaluation set)")
met([385], f"{S} 14.2 (/usage after the first trial run, before automation)")
met([388], f"{S} 14.2 sandbox network allowlist and probe")
met([402], f"{S} 14.3 step 7 (short review-and-refine round)")
met([403, 665, 645], f"{P} (role line, labeled sections: objective, context, scope, tools, boundaries, verification, output, stop condition)")
met([404], f"{S} 14 (Claude Code gets multi-step tool tasks per milestone)")
met([424], f"{S} 7.2 (model ID and effort in one config value)")
met([440, 628], f"{S} 14.2 (only Claude models; model split via subagent model fields)")
met([447], f"{S} 14.2 (code goes only to Anthropic under the account's own terms; no free or training-enabled third-party models)")
met([466], f"{S} 14.2 (Claude Code for multi-file work; preview pane for visual polish, chosen deliberately)")
met([472], f"{S} 14.6 Deploys (preview first)")
met([473], f"{S} 14.2 plugins (Vercel plugin)")
met([477], f"{S} 14.2 (schema changes only as migration files; Supabase MCP read-only)")
met([479], f"{S} 9.5 (choice criteria and budget)")
met([481], f"{S} 14.2 (exact model named per role)")
met([489], f"{S} 14.2 (test-runner subagent limited to npm test)")
met([500, 501, 502, 611], f"{S} 9.6 and 14.6 (RLS per table and operation, pgTAP tests, manual attacks)")
met([506, 608], f"{S} 14.2 plugins (security-guidance with repo rule) and 14.4 /security-review")
met([517, 518, 613], f"{S} 14.6 Dependencies")
met([525], f"{S} 14.6 (report Claude Code vulnerabilities privately)")
met([531], f"{S} 14.2 Context (fork for alternatives)")
met([533], f"{S} 14.2 (CLAUDE.md, settings, skills, hooks committed)")
met([538], f"{S} 14.3 step 5 (explain the plan back in three sentences)")
met([546], f"{S} 14.7 (search git history before new helpers)")
met([549], f"{S} 7.4 (evaluation set before any prompt change)")
met([558], f"{S} 4 (named check per feature) and 14.7 (auth and privacy code is core, human-reviewed)")
met([563], f"{S} 14.2 (each new tool such as Supabase MCP tried alone on the dev branch; keep or drop)")
met([566], f"{S} 1 (real problem) and 14.4 (tests for generated code)")
met([585], f"{S} 14.2 Context (HANDOFF.md resume after breaks)")
met([586], f"{S} 14.2 Context (weekly /usage, act on top cost)")
met([592], f"{S} 14.4 review (merge-blocking only, file, line, why, failing case)")
met([604], f"{S} 14.2 (plugins reviewed and validated before install; no mods)")
met([636], f"{S} 6.2 and 17 (conflicts reported with both values and the source chosen)")
met([637], "This run: every URL in the spec was opened or labeled (subagent, search-result, or opened December 5); check.py checks each spec URL appears in section 16 or a table")
met([642], "This run: the two research subagents still running received an elapsed-versus-budget message (15-minute budget, 20-minute hard stop); the first finished in 72 seconds, before a signal was due")
met([643], "This run is watched, so no headless turn-ending paragraph was added")
met([652], f"{S} 4 (1-5 rank from four named tests with a one-line reason)")
met([656], f"{P} OUTPUT and Done means (each file named with its contents)")
met([658], f"{P} VERIFICATION (beginner, skeptic, requester self-check)")
met([661], "GUIDE_MAP.md (guideline-to-section map)")
na([91], "no cloud tasks are used (14.2: local work only)")

# --- Not applicable ---
na([46], "greenfield project: there is no existing codebase to snapshot")
na([85], "no agent team is used; only on-demand subagents")
na([89, 561, 568, 569, 571, 572, 633], "not a beginner learning or course plan: the user already works in Claude Code daily")
na([95], "not a Claude artifact build")
na([97], "web app, not a mobile app; phone-width browser tests cover small screens")
na([158, 639], "only Claude Code works in the repo; there is no second agent to share an instruction file with")
na([186, 464], "no bulk migration or codebase-wide change is planned")
na([187, 188], "no dynamic multi-agent workflow is planned; one reviewer subagent is used")
na([218], "CI needs no plugins or MCP servers")
na([220], "the scripted review is a single call; nothing is chained across calls")
na([226, 340, 347, 348, 394], "the app's LLM calls use no tools")
na([236], "new repo: no partial migration exists")
na([237, 238, 239, 240], "cloud sessions are not used (local secrets and config needed)")
na([242], "PR auto-fix is not enabled")
na([251, 475, 476], "no IDE is used; work runs in the desktop Code tab")
na([256], "no new terminal setup; the desktop app is used")
na([268, 269], "no Claude Code mod is built or installed")
na([325], "not a multi-app automation; no connector writes")
na([326, 330], "no custom multi-agent harness is built")
na([328, 664], "no image or chart input in this run, and the app takes none")
na([337], "no model migration")
na([339], "the app has no mid-turn user messages (single-turn calls)")
na([344], "no long deliverable at xhigh or max effort")
na([389], "Claude Code is a familiar agent here, not a new one to trial")
na([390], "no open-source agent is adopted")
na([396], "Grok web search is not used")
na([400], "GitHub Copilot is not used")
na([406], "the user is not new to the agent")
na([437, 438, 439, 445, 446, 454, 457, 458, 631], "no gateway, proxy, OpenRouter, LiteLLM, auto-router or OpenCode Zen")
na([443], "the app does not use the Claude web fetch tool")
na([444], "Claude Code Router is not used")
na([448, 629, 630], "opencode and aider are not used")
na([451, 638], "one vendor (Claude) only; no Grok or Groq work")
na([462], "no racing of parallel agents")
na([465], "no Groq MCP server")
na([470], "not a metered app builder")
na([471, 484], "Netlify is not used")
na([474], "Cloudflare is not used")
na([478], "Claude Design and Replit are not used")
na([483], "Cline is not used")
na([486], "no former Windsurf setup")
na([487], "Replit Agent is not used")
na([516], "the product contains no agent with tools, memory or credentials (7.1); Claude Code during the build is contained by 14.2 and 14.6. Only five of the ten ASI names could be confirmed (spec 17)")
na([556], "no MCP server is built")
na([560], "work runs in Claude Code with files, not a Claude app Project")
na([567], "no product-manager delegation tasks")
na([627, 632], "no cross-tool bake-off or capstone is planned")
na([657], "nothing was published in this run; the spec is a local file (a page can be published later on request)")

GROK = [353, 356, 357, 359, 360, 362, 363, 366, 368, 370, 372, 373, 374, 375, 377, 378, 379,
        382, 383, 384, 391, 392, 393, 395, 397, 398, 399, 401, 460, 615, 616, 617, 618, 619, 621]
na(GROK, "Grok (xAI) is not used; the build uses Claude only")
met([364], f"{S} 14.2 (one CLAUDE.md in the repo, no tool-specific copies)")
GROQ = list(r(407, 419)) + [421, 422, 423, 425, 426, 427, 622, 623, 624, 625, 626]
na(GROQ, "Groq is not used; the build uses Claude only")


def main():
    text = GUIDE.read_text(encoding="utf-8")
    start = text.index("1.7  VIBE-CODING CHECKLIST")
    end = text.index("1.8  PRE-SEND CHECKLIST")
    block = text[start:end]
    entries = re.findall(r"\[V-(\d{3})\] (.+)\n\s+MUST: (.+)\n\s+Applies to: (.+)", block)
    ids = [int(e[0]) for e in entries]
    problems = []
    if ids != list(range(1, 666)):
        problems.append(f"parsed {len(ids)} entries, expected V-001..V-665 in order")
    both = set(M) & set(N)
    if both:
        problems.append(f"marked both MET and N/A: {sorted(both)}")
    missing = [i for i in ids if i not in M and i not in N]
    if missing:
        problems.append(f"no decision for: {missing}")
    lines = [
        "# VIBE_CHECK: all 665 vibe-coding entries for the NoticeCheck prompt and build plan",
        "",
        "Generated by `tools/build_vibe_check.py` from section 1.7 of MASTER_PROMPTING_GUIDE.txt on December 8, 2026.",
        "Each entry is MET (with where) or N/A (with why). The prompt for this run is PROMPT.md; the build plan is NOTICECHECK_SPEC.md section 14.",
        "",
        "| ID | Entry | Status | Where met, or why it does not apply |",
        "|---|---|---|---|",
    ]
    for num, title, _must, _applies in entries:
        i = int(num)
        if i in M:
            status, note = "MET", M[i]
        elif i in N:
            status, note = "N/A", "does not apply because " + N[i]
        else:
            status, note = "MISSING", ""
        lines.append(f"| V-{num} | {title.strip()} | {status} | {note} |")
    met_count = sum(1 for i in ids if i in M)
    na_count = sum(1 for i in ids if i in N and i not in M)
    lines += ["", f"Totals: {met_count} MET, {na_count} N/A, {len(ids) - met_count - na_count} missing, {len(ids)} entries."]
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    if problems:
        print("FAIL: " + "; ".join(problems))
        sys.exit(1)
    print(f"OK: {met_count} MET, {na_count} N/A, {len(ids)} entries -> {OUT.name}")


if __name__ == "__main__":
    main()
