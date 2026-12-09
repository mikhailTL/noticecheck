# GUIDE_MAP: where PROMPT.md and this run meet the master prompting guide

Guide: `Downloads/Master_Prompting_Guide_2026-12-07/MASTER_PROMPTING_GUIDE.txt`, checked December 8, 2026. The vibe checklist (section 1.7, 665 entries) is mapped separately in VIBE_CHECK.md.

## 1.1 How to use the file
| Step | Where met |
|---|---|
| 1. Pick the model and read its section | PROMPT.md run notes: Opus 5.5, section 1.4.1 applied below |
| 2. Build from the 1.3 template, remove what does not apply | PROMPT.md sections below; no section was left empty |
| 3. App or build prompt: check against 1.7 | VIBE_CHECK.md: 665 of 665 entries decided |
| 4. Run the 1.8 pre-send checklist | Table 1.8 below |
| 5. Use the conflict register for disagreements | Table 1.2 below |

## 1.2 Conflict register applied
| Conflict | How this run follows the winner |
|---|---|
| C1 think lines | None in PROMPT.md (check.py searches for them) |
| C2 effort defaults | Effort only in run notes: Opus 5.5 medium; Sonnet 5.5 subagents; nothing copied across models |
| C3 "treat as done" line | Left out (long agentic analysis) |
| C4 whole task vs small steps | One message with Done means; self-check kept as VERIFICATION |
| C5 XML, role, examples | Role line kept; pasted text in a tagged block; examples kept where format matters (spec 6.3, 7.3) |
| C6 tool-discouraging lines | None; TOOLS says when to use each tool |
| C7 "think less" | None |
| C8 design wording | Named exclusion list in PROMPT.md and spec 5.5, extended after each round |
| C9 "never" approval rules | Stop-and-ask list names exact actions; proceed list names the steps needing no approval |
| C10 verification lines | Real checks named (check.py, re-reading sources, three-reader pass), no generic "double-check" |
| C11 delegation | Three parallel read-only research subagents, each one's key facts re-checked by the lead |
| C12 scheduled updates | None; milestones only |
| C13 effort by product | Note written for Claude Code |
| C14 emphasis words | No all-caps MUST or IMPORTANT lines |
| C15 generic boosters | None |
| C16 quotes-first | Not added (inputs are not a very long document set) |

## 1.3 Master template sections
| Section | Where in PROMPT.md |
|---|---|
| OBJECTIVE (outcome before method) | OBJECTIVE, with Done means 1-5 |
| CONTEXT (with pasted text tagged) | CONTEXT; pasted_content block id nc-1208 |
| SOURCE PRIORITY | SOURCE PRIORITY (3 tiers, conflicts reported) |
| SCOPE (in, out, do not change) | SCOPE |
| TOOLS (when, no invented arguments, today's date) | TOOLS; CONTEXT gives today's date |
| ACTION BOUNDARIES (proceed list, ask list, named exact actions) | ACTION BOUNDARIES |
| UNCERTAINTY ("Mark anything you couldn't confirm, and say where you looked.") | UNCERTAINTY |
| VERIFICATION (real checks, enough-evidence rule) | VERIFICATION |
| PROGRESS (milestones, TASKS.md) | PROGRESS |
| OUTPUT (ends with Needs from you / Delivered / Found) | OUTPUT |
| STOP CONDITION | STOP CONDITION |
| Role line, reasons on non-obvious constraints, examples | ROLE; reasons on "spec only", Florida, fetch-now rule, subagent model; RANKING RUBRIC |
| Never in the prompt: think lines, reasoning in reply, effort, small steps, blanket search rules, token budget | None present (check.py verifies the think lines and the effort words) |

## 1.4.1 Opus 5.5 rules
| Rule | Where met |
|---|---|
| Whole task with Done means and stop rule | OBJECTIVE and STOP CONDITION |
| No think lines in prompt or saved instructions | PROMPT.md and spec 14.2 CLAUDE.md have none |
| No request for reasoning in the reply | OUTPUT asks for a summary and gaps only |
| Effort medium, xhigh/max only on measured gain | Run notes; spec 14.2 effort trial |
| Name unwanted stops and wanted stops | ACTION BOUNDARIES "Do not stop for" and the stop-and-ask list |
| Explore broadly before acting | CONTEXT "explore beyond them"; TOOLS "read the December 5 files" |
| Time budget for multi-agent work | Budget message sent to the running subagents (VIBE_CHECK V-642) |
| Frontend exclusion list | Design notes in PROMPT.md; spec 5.5 |
| Visual inputs attached, not retyped | Not applicable: no image input |
| Code review severity contract | Spec 14.4 (merge-blocking only, file, line, why, failing case) |

## 1.5 General rules applied
Context and reasons given (CONTEXT, run notes); normal-volume wording; no boosters; goal over step choreography; examples labeled; no grader talk; reason behind the request (ROLE names the audience and what they get); claims grounded in tool results from this session (spec section 16 marks lead-checked and subagent-opened sources).

## 1.8 Pre-send checklist
| Item | Status |
|---|---|
| Whole task in one message | Yes |
| Done means is observable | Yes: files exist, check.py exits 0, TASKS.md ticked |
| Stop/continue rule with unwanted stops named | Yes |
| Objective before method | Yes |
| Context separate from scope | Yes |
| Source priority numbered | Yes |
| Tools say when; missing arguments never invented | Yes |
| Explore broadly | Yes |
| Verification with real checks and a stop rule | Yes |
| Research uncertainty line | Yes (exact wording in UNCERTAINTY) |
| Design exclusion list | Yes |
| Charts attached | Not applicable: none |
| Pasted text wrapped | Yes |
| Long run: TASKS.md, subagents with evidence checks, one consolidated table | Yes: TASKS.md, three subagents re-checked, the feature table in spec section 4 |
| Code review contract | Not applicable to this run (included for the build in spec 14.4) |
| OUTPUT ends with the three headings | Yes |
| Sections that do not apply removed | Yes |
| No think lines, reasoning requests, effort in prompt, blanket tool rules, token budget, stale hard rules | Yes |
| Model-specific items (Fable, Sonnet/Haiku low effort, Haiku search, Opus 4.8) | Not applicable: the run is on Opus 5.5 |
| Vibe checklist for app prompts | Yes: VIBE_CHECK.md |
| Working process: read first, smallest change, strongest proof, no publish without request | Yes: nothing published or committed |
