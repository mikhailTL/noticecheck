"""Checks the NoticeCheck spec run. Exits 0 only if every check passes.
Run from anywhere: python3 -I check.py"""
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
fails = []


def check(cond, msg):
    print(("PASS  " if cond else "FAIL  ") + msg)
    if not cond:
        fails.append(msg)


def read(name):
    p = HERE / name
    return p.read_text(encoding="utf-8") if p.exists() else ""


files = ["PROMPT.md", "TASKS.md", "NOTICECHECK_SPEC.md", "VIBE_CHECK.md", "GUIDE_MAP.md"]
for f in files:
    check((HERE / f).exists() and len(read(f)) > 200, f"{f} exists and is not empty")

prompt = read("PROMPT.md")
body = prompt.split("\n---\n", 1)[1] if "\n---\n" in prompt else prompt
for head in ["ROLE", "OBJECTIVE", "Done means", "CONTEXT", "SOURCE PRIORITY", "SCOPE", "TOOLS",
             "ACTION BOUNDARIES", "UNCERTAINTY", "RANKING RUBRIC", "VERIFICATION", "PROGRESS",
             "OUTPUT", "STOP CONDITION"]:
    check(head in body, f"PROMPT has section {head}")
check("Mark anything you couldn't confirm, and say where you looked." in body, "PROMPT has the exact uncertainty sentence")
check(re.search(r'<pasted_content id="[^"]+">.*</pasted_content>', body, re.S) is not None, "PROMPT wraps pasted text in an id-tagged pasted_content block")
check(re.search(r"Needs from you, Delivered, Found", body) is not None, "PROMPT OUTPUT ends with the three headings in order")
think = re.findall(r"think (carefully|step by step|hard|harder|less|deeply)", prompt, re.I)
check(not think, "PROMPT has no think lines")
check(re.search(r"\beffort\b", body, re.I) is None, "PROMPT body (after run notes) sets no effort level")
check(re.search(r"chain of thought|show (your )?reasoning|explain your reasoning", body, re.I) is None, "PROMPT asks for no written-out reasoning")

spec = read("NOTICECHECK_SPEC.md")
for n in range(0, 18):
    check(re.search(rf"^## {n}\. ", spec, re.M) is not None, f"SPEC has section {n}")
rows = re.findall(r"^\| (F\d\d) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$", spec, re.M)
ids = [r[0] for r in rows]
check(ids == [f"F{i:02d}" for i in range(1, 21)], f"SPEC feature table has F01..F20 in order (found {len(ids)})")
for fid, name, what, prio, rank, test in rows:
    check(prio.strip() in {"Must", "Should", "Could", "Later"}, f"{fid} priority is Must/Should/Could/Later")
    check(re.match(r"\s*[1-5]: \S", rank) is not None, f"{fid} has a 1-5 rank with a reason")
    check(len(test.strip()) > 20, f"{fid} has an acceptance test")
for word in ["IMPORTANT", " MUST "]:
    check(word not in prompt and word not in spec, f"no emphasis marker '{word.strip()}' in PROMPT or SPEC")
check(not re.search(r"think (carefully|step by step|hard)", spec, re.I), "SPEC has no think lines")
sources = spec.split("## 16. Sources", 1)[1] if "## 16. Sources" in spec else ""
body_urls = set(re.findall(r"https://[^\s)`\"'|,]+", spec.split("## 16. Sources", 1)[0]))
body_urls = {u.rstrip(".") for u in body_urls if "{" not in u}
missing = [u for u in body_urls if u not in sources]
check(not missing, f"every URL used in the spec body is listed in section 16 (missing: {missing})")
check("## 17. Gaps" in spec and spec.count("\n- ", spec.index("## 17. Gaps")) >= 5, "SPEC has a gaps section with entries")
for state in ["Florida", "California", "Texas", "Massachusetts", "New York"]:
    check(re.search(rf"^\| {state}", spec, re.M) is not None, f"SPEC rule table has {state}")
for lead in ["LLM01", "LLM02", "LLM03", "LLM04", "LLM05", "LLM06", "LLM07", "LLM08", "LLM09", "LLM10"]:
    check(f"| {lead} |" in spec, f"SPEC OWASP table has {lead}")

vibe = read("VIBE_CHECK.md")
vrows = re.findall(r"^\| V-(\d{3}) \| [^|]+ \| (MET|N/A|MISSING) \| (.*) \|$", vibe, re.M)
check([int(v[0]) for v in vrows] == list(range(1, 666)), f"VIBE_CHECK has V-001..V-665 ({len(vrows)} rows)")
check(all(v[1] in ("MET", "N/A") and v[2].strip() for v in vrows), "every vibe entry is MET or N/A with a note")
check(all(v[2].startswith("does not apply because") for v in vrows if v[1] == "N/A"), "every N/A note says 'does not apply because'")

tasks = read("TASKS.md")
check("- [ ]" not in tasks and tasks.count("- [x]") >= 10, "TASKS.md fully ticked")

print()
if fails:
    print(f"{len(fails)} check(s) failed")
    sys.exit(1)
print("All checks passed")
