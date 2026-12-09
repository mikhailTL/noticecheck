import { describe, it, expect } from "vitest";
import { matchPurposes, REASON_NO_STATED_REASON } from "@/ai/closedSession";
import { loadRulePack } from "@/rules/loadPack";
import type { AgendaItem } from "@/types";
import { REASON_DISCARDED, REASON_NOT_CONFIGURED } from "@/ai/validate";
import { fakeCaller, ok } from "./helpers";

const pack = loadRulePack("CA");
const items: AgendaItem[] = [
  { id: "a", text: "Closed session: pending litigation, Smith v. City (Gov. Code 54956.9(d)(1)).", isClosedSession: true, statedClosedSessionReason: "pending litigation" },
  { id: "b", text: "Executive session.", isClosedSession: true },
  { id: "c", text: "Approve minutes.", isClosedSession: false },
];

const answer = (quote: string, verdict: string, matchedPurpose: string | null = null) => ({
  quote,
  matchedPurpose,
  citationPresent: true,
  verdict,
  reason: "Model says so.",
  confidence: "high",
});

describe("matchPurposes", () => {
  it("no-reason item is flagged even when the model says it matches", async () => {
    const { caller } = fakeCaller(
      ok({ items: [answer(items[0]!.text, "matches", "pending litigation"), answer("Executive session.", "matches", "personnel")] }),
    );
    const v = await matchPurposes(items, pack, { caller });
    expect(v.map((x) => x.itemId)).toEqual(["a", "b"]);
    expect(v[0]).toMatchObject({ verdict: "matches", matchedPurpose: "pending litigation", needsReview: false, model: "claude-opus-5-5" });
    expect(v[1]).toMatchObject({ verdict: "no_reason_stated", matchedPurpose: null, needsReview: true, reason: REASON_NO_STATED_REASON });
  });

  it("no-reason item is flagged even with no model configured", async () => {
    const v = await matchPurposes(items, pack, { caller: fakeCaller(null).caller });
    expect(v[0]).toMatchObject({ verdict: "cant_tell", reason: REASON_NOT_CONFIGURED, model: null });
    expect(v[1]).toMatchObject({ verdict: "no_reason_stated", needsReview: true });
  });

  it("no-reason item is flagged even when the model fails twice", async () => {
    const { caller, fn } = fakeCaller({ stopReason: "max_tokens", text: "" });
    const v = await matchPurposes(items, pack, { caller });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(v[1]!.verdict).toBe("no_reason_stated");
    expect(v[0]!.verdict).toBe("cant_tell");
  });

  it("hallucinated quote -> that item cant_tell", async () => {
    const { caller } = fakeCaller(ok({ items: [answer("Closed session: real estate negotiations.", "matches", "real estate")] }));
    const v = await matchPurposes(items, pack, { caller });
    expect(v[0]).toMatchObject({ verdict: "cant_tell", reason: REASON_DISCARDED, needsReview: true });
  });

  it("schema failure (matchedPurpose missing) retries once", async () => {
    const { matchedPurpose: _m, ...bad } = answer(items[0]!.text, "matches");
    const { caller, fn } = fakeCaller(ok({ items: [bad] }), ok({ items: [answer(items[0]!.text, "matches", "pending litigation")] }));
    const v = await matchPurposes(items, pack, { caller });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(v[0]!.verdict).toBe("matches");
  });
});
