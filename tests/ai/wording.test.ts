import { describe, it, expect } from "vitest";
import { checkWording } from "@/text/wording";
import { sentenceCount } from "@/ai/schemas";

describe("checkWording (W9-2, WORD-1)", () => {
  it.each(["illegal", "Violations", "broke  the law", "acted ILLEGALLY", "a violation", "broke the\nlaw", "ｉｌｌｅｇａｌ",
    // WORD-1: substrings, no word boundaries
    "illegalities", "Illegals", "nonviolation", "VIOLATIONS",
  ])(
    "rejects %j",
    (t) => expect(checkWording(t).length).toBeGreaterThan(0),
  );
  it.each(["possible issue", "the law was cited", "violates nothing", "illegible scan", ""])("accepts %j", (t) =>
    expect(checkWording(t)).toEqual([]),
  );
});

describe("sentenceCount (W9-3)", () => {
  it("does not split at legal abbreviations or decimals", () => {
    expect(sentenceCount("It cites Gov. Code s. 54956.9 for pending litigation. The citation is on the item.")).toBeLessThanOrEqual(2);
    expect(sentenceCount("Smith v. City is pending. It cites the section.")).toBeLessThanOrEqual(2);
    expect(sentenceCount("It cites Fla. Stat. 286.011 and U.S. law. No. 5 is fine.")).toBeLessThanOrEqual(2);
  });
  it("still counts a real three-sentence reason as three", () => {
    expect(sentenceCount("It is vague. It names no action. Nobody can tell what is decided.")).toBe(3);
  });
});
