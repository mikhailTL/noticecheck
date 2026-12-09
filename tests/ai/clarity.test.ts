import { describe, it, expect } from "vitest";
import { classifyItems } from "@/ai/clarity";
import { loadRulePack } from "@/rules/loadPack";
import { REASON_CONFLICTING, REASON_DISCARDED, REASON_FAILED } from "@/ai/validate";
import { fakeCaller, ok } from "./helpers";

const pack = loadRulePack("CA");
const agenda = "1. Other business.\n2. Approve a $48,500 contract with Acme Paving to resurface Elm Street.";
const good = {
  items: [
    { quote: "Other business.", verdict: "vague", reason: "It does not say what will be decided.", confidence: "high" },
    {
      quote: "Approve a $48,500 contract with Acme Paving to resurface Elm Street.",
      verdict: "clear",
      reason: "Names the action, vendor and amount.",
      confidence: "high",
    },
  ],
};

describe("classifyItems", () => {
  it("returns validated verdicts with model, promptVersion and confidence", async () => {
    const { caller, fn } = fakeCaller(ok(good));
    const v = await classifyItems(agenda, pack, { caller });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(v.map((x) => x.verdict)).toEqual(["vague", "clear"]);
    expect(v[0]).toMatchObject({ model: "claude-opus-5-5", confidence: "high" });
    expect(typeof v[0]!.promptVersion).toBe("string");
  });

  it("max_tokens: retries once, then succeeds", async () => {
    const { caller, fn } = fakeCaller({ stopReason: "max_tokens", text: '{"items":[' }, ok(good));
    const v = await classifyItems(agenda, pack, { caller });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(v[0]!.verdict).toBe("vague");
  });

  it("max_tokens twice: every item cant_tell, exactly two calls", async () => {
    const { caller, fn } = fakeCaller({ stopReason: "max_tokens", text: "" });
    const v = await classifyItems(agenda, pack, { caller, items: ["Other business."] });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(v).toEqual([expect.objectContaining({ quote: "Other business.", verdict: "cant_tell", reason: REASON_FAILED })]);
  });

  it("refusal counts as a failure", async () => {
    const { caller, fn } = fakeCaller({ stopReason: "refusal", text: "" });
    const v = await classifyItems(agenda, pack, { caller });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(v.every((x) => x.verdict === "cant_tell")).toBe(true);
  });

  it("schema failure (bad enum, 3-sentence reason) retries once then cant_tell", async () => {
    const bad = { items: [{ quote: "Other business.", verdict: "violation", reason: "x", confidence: "high" }] };
    const long = { items: [{ quote: "Other business.", verdict: "vague", reason: "One. Two. Three.", confidence: "high" }] };
    const { caller, fn } = fakeCaller(ok(bad), ok(long));
    const v = await classifyItems(agenda, pack, { caller });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(v.every((x) => x.verdict === "cant_tell" && x.reason === REASON_FAILED)).toBe(true);
  });

  it("unparseable JSON and thrown network errors each count as failures; never crash", async () => {
    const { caller, fn } = fakeCaller({ stopReason: "end_turn", text: "not json" }, new Error("ECONNRESET"));
    const v = await classifyItems(agenda, pack, { caller });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(v.every((x) => x.verdict === "cant_tell")).toBe(true);
  });

  it("hallucinated quote: that answer becomes cant_tell (kept, not dropped); others survive", async () => {
    const res = {
      items: [good.items[0], { quote: "Approve a $1 contract with Shady Co.", verdict: "clear", reason: "Fine.", confidence: "high" }],
    };
    const { caller } = fakeCaller(ok(res));
    const v = await classifyItems(agenda, pack, { caller });
    expect(v).toHaveLength(2);
    expect(v[0]!.verdict).toBe("vague");
    expect(v[1]).toMatchObject({ verdict: "cant_tell", reason: REASON_DISCARDED, quote: "" });
  });

  it("known items the model skipped or misquoted come back cant_tell", async () => {
    const res = { items: [{ quote: "Approve a $1 contract", verdict: "clear", reason: "Fine.", confidence: "high" }] };
    const { caller } = fakeCaller(ok(res));
    const items = ["Other business.", "Approve a $48,500 contract with Acme Paving to resurface Elm Street."];
    const v = await classifyItems(agenda, pack, { caller, items });
    for (const it of items) expect(v.find((x) => x.quote === it)?.verdict).toBe("cant_tell");
  });

  it("quote match collapses whitespace only (not case or punctuation)", async () => {
    const wrapped = "1. Approve a $48,500 contract with Acme Paving\n   to resurface Elm Street.";
    const q = "Approve a $48,500 contract with Acme Paving to resurface Elm Street.";
    const items = ["Approve a $48,500 contract with Acme Paving\n   to resurface Elm Street."];
    const r1 = await classifyItems(wrapped, pack, {
      items,
      caller: fakeCaller(ok({ items: [{ quote: q, verdict: "clear", reason: "ok.", confidence: "high" }] })).caller,
    });
    expect(r1.map((x) => x.verdict)).toEqual(["clear"]);
    const r2 = await classifyItems(wrapped, pack, {
      items,
      caller: fakeCaller(ok({ items: [{ quote: q.toLowerCase(), verdict: "clear", reason: "ok.", confidence: "high" }] })).caller,
    });
    // Case differs: the answer is discarded (quote "") and the item itself comes back cant_tell.
    expect(r2.every((x) => x.verdict === "cant_tell")).toBe(true);
    expect(r2.find((x) => x.quote === items[0])?.verdict).toBe("cant_tell");
  });

  describe("W9-4 whole-item quotes", () => {
    const frag = { items: [{ quote: "Other", verdict: "clear", reason: "Fine.", confidence: "high" }] };

    it("with opts.items: a fragment quote gives no clear verdict and the item comes back cant_tell", async () => {
      const v = await classifyItems(agenda, pack, { caller: fakeCaller(ok(frag)).caller, items: ["Other business."] });
      expect(v.some((x) => x.verdict === "clear")).toBe(false);
      expect(v.find((x) => x.quote === "Other business.")).toMatchObject({ verdict: "cant_tell", reason: REASON_DISCARDED });
    });

    it("without opts.items: a fragment of a line makes that line cant_tell (discarded)", async () => {
      const v = await classifyItems(agenda, pack, { caller: fakeCaller(ok(frag)).caller });
      expect(v).toEqual([expect.objectContaining({ verdict: "cant_tell", reason: REASON_DISCARDED, quote: "Other business." })]);
    });

    it("without opts.items: a quote tied to no line leaves one quote-less discarded marker", async () => {
      const res = { items: [{ quote: "Approve a $1 contract with Shady Co.", verdict: "clear", reason: "Fine.", confidence: "high" }] };
      const v = await classifyItems(agenda, pack, { caller: fakeCaller(ok(res)).caller });
      expect(v).toEqual([expect.objectContaining({ verdict: "cant_tell", reason: REASON_DISCARDED, quote: "" })]);
    });

    it("without opts.items: a whole line (with or without its list number) is accepted", async () => {
      const res = {
        items: [
          { quote: "1. Other business.", verdict: "vague", reason: "Too vague.", confidence: "high" },
          { quote: "Other business.", verdict: "vague", reason: "Too vague.", confidence: "high" },
        ],
      };
      const v = await classifyItems(agenda, pack, { caller: fakeCaller(ok(res)).caller });
      // Both forms are the same item, so W9-8 merges them into one result.
      expect(v).toEqual([expect.objectContaining({ verdict: "vague", quote: "Other business." })]);
    });
  });

  describe("W9-8 one result per item", () => {
    const a = (quote: string, verdict: string) => ({ quote, verdict, reason: "Because.", confidence: "high" });
    for (const items of [undefined, ["Other business."]]) {
      const label = items ? "with items" : "without items";
      it(`${label}: clear + vague for the same item -> 1 result, cant_tell`, async () => {
        const res = { items: [a("Other business.", "clear"), a("Other business.", "vague")] };
        const v = await classifyItems("1. Other business.", pack, { caller: fakeCaller(ok(res)).caller, items });
        expect(v).toEqual([expect.objectContaining({ quote: "Other business.", verdict: "cant_tell", reason: REASON_CONFLICTING })]);
      });
      it(`${label}: valid answer + fragment for the same item -> 1 result, cant_tell`, async () => {
        const res = { items: [a("Other business.", "vague"), a("Other", "clear")] };
        const v = await classifyItems("1. Other business.", pack, { caller: fakeCaller(ok(res)).caller, items });
        expect(v).toEqual([expect.objectContaining({ quote: "Other business.", verdict: "cant_tell", reason: REASON_DISCARDED })]);
      });
      it(`${label}: two identical vague answers -> 1 result, vague`, async () => {
        const res = { items: [a("Other business.", "vague"), a("Other business.", "vague")] };
        const v = await classifyItems("1. Other business.", pack, { caller: fakeCaller(ok(res)).caller, items });
        expect(v).toEqual([expect.objectContaining({ quote: "Other business.", verdict: "vague" })]);
      });
    }
  });

  describe("W9-2 banned wording", () => {
    const withReason = (reason: string) => ({
      items: [{ quote: "Other business.", verdict: "vague", reason, confidence: "high" }],
    });
    for (const reason of ["This is illegal.", "Violations of the rule.", "The board broke  the law."]) {
      it(`reason ${JSON.stringify(reason)} twice -> 2 calls and cant_tell`, async () => {
        const { caller, fn } = fakeCaller(ok(withReason(reason)));
        const v = await classifyItems(agenda, pack, { caller, items: ["Other business."] });
        expect(fn).toHaveBeenCalledTimes(2);
        expect(v).toEqual([expect.objectContaining({ verdict: "cant_tell", reason: REASON_FAILED })]);
      });
    }
    it("banned word once, clean answer on retry -> kept", async () => {
      const { caller, fn } = fakeCaller(ok(withReason("illegal")), ok(withReason("Too vague.")));
      const v = await classifyItems(agenda, pack, { caller, items: ["Other business."] });
      expect(fn).toHaveBeenCalledTimes(2);
      expect(v[0]!.verdict).toBe("vague");
    });
  });
});
