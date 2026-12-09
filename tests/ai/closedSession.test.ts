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
  it("W9-7: only isClosedSession === true items are processed; unflagged items give []", async () => {
    const { caller, fn } = fakeCaller(ok({ items: [] }));
    expect(await matchPurposes([{ id: "x", text: "Approve minutes." }], pack, { caller })).toEqual([]);
    expect(await matchPurposes([{ id: "y", text: "Executive session." }], pack, { caller })).toEqual([]);
    expect(fn).not.toHaveBeenCalled();
  });

  it("W9-9: matchedPurpose 'a violation' fails the schema, is retried, ends cant_tell", async () => {
    const bad = answer(items[0]!.text, "matches", "a violation");
    const { caller, fn } = fakeCaller(ok({ items: [bad] }));
    const v = await matchPurposes(items, pack, { caller });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(v[0]).toMatchObject({ verdict: "cant_tell", matchedPurpose: null });
  });

  it("W9-9: matchedPurpose null still passes the schema", async () => {
    const { caller, fn } = fakeCaller(ok({ items: [answer(items[0]!.text, "cant_tell", null)] }));
    const v = await matchPurposes(items, pack, { caller });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(v[0]).toMatchObject({ verdict: "cant_tell", matchedPurpose: null, reason: "Model says so." });
  });

  it("W9-2: banned wording in a reason twice -> 2 calls and cant_tell", async () => {
    const bad = { ...answer(items[0]!.text, "matches", "pending litigation"), reason: "Meeting without it would be illegal." };
    const { caller, fn } = fakeCaller(ok({ items: [bad] }));
    const v = await matchPurposes(items, pack, { caller });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(v[0]!.verdict).toBe("cant_tell");
    expect(v[1]!.verdict).toBe("no_reason_stated");
  });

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
