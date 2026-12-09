import { describe, it, expect } from "vitest";
import { summarize } from "@/ai/summary";
import { fakeCaller, ok } from "./helpers";

const agenda = "1. Approve the 2027 budget.\n2. Public hearing on the Elm Street rezoning.";

describe("summarize", () => {
  it("null caller -> null summary", async () => {
    expect(await summarize(agenda, "en", { caller: fakeCaller(null).caller })).toBeNull();
  });

  it("returns a validated summary with verbatim quoted titles", async () => {
    const res = { lang: "es", text: 'El consejo votará sobre "Approve the 2027 budget."', quotedTitles: ["Approve the 2027 budget."] };
    const s = await summarize(agenda, "es", { caller: fakeCaller(ok(res)).caller });
    expect(s).toMatchObject({ lang: "es", quotedTitles: ["Approve the 2027 budget."], model: "claude-opus-5-5" });
  });

  it("a fabricated quoted title discards the summary", async () => {
    const res = { lang: "en", text: 'The council will "Raise taxes 50%".', quotedTitles: ["Raise taxes 50%"] };
    expect(await summarize(agenda, "en", { caller: fakeCaller(ok(res)).caller })).toBeNull();
  });

  it("a fabricated quote inside the text (not listed) also discards it", async () => {
    const res = { lang: "en", text: 'The council will "Raise taxes 50%".', quotedTitles: [] };
    expect(await summarize(agenda, "en", { caller: fakeCaller(ok(res)).caller })).toBeNull();
  });

  it("wrong language or schema failure twice -> null", async () => {
    const { caller, fn } = fakeCaller(ok({ lang: "en", text: 5, quotedTitles: [] }));
    expect(await summarize(agenda, "en", { caller })).toBeNull();
    expect(fn).toHaveBeenCalledTimes(2);
    const wrong = { lang: "en", text: "The council meets.", quotedTitles: [] };
    expect(await summarize(agenda, "es", { caller: fakeCaller(ok(wrong)).caller })).toBeNull();
  });

  it("W9-5: a «» quote not in the agenda discards the summary", async () => {
    const res = { lang: "es", text: "El consejo va a «Aprobar el presupuesto».", quotedTitles: [] };
    expect(await summarize(agenda, "es", { caller: fakeCaller(ok(res)).caller })).toBeNull();
  });

  it("W9-5: a «» quote found word for word in the agenda is kept", async () => {
    const res = { lang: "es", text: "El consejo va a «Approve the 2027 budget.»", quotedTitles: [] };
    expect(await summarize(agenda, "es", { caller: fakeCaller(ok(res)).caller })).not.toBeNull();
  });

  it("W9-5: a ‘’ quote not in the agenda discards the summary", async () => {
    const res = { lang: "en", text: "The council will ‘Raise taxes’.", quotedTitles: [] };
    expect(await summarize(agenda, "en", { caller: fakeCaller(ok(res)).caller })).toBeNull();
  });

  it("W9-2: banned wording in summary text twice -> 2 calls and null", async () => {
    const res = { lang: "en", text: "The council may have broke the law.", quotedTitles: [] };
    const { caller, fn } = fakeCaller(ok(res));
    expect(await summarize(agenda, "en", { caller })).toBeNull();
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
