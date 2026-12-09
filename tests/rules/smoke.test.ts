import { describe, it, expect } from "vitest";
import { checkTiming } from "@/rules/evaluate";
import { loadRulePack, listRulePacks } from "@/rules/loadPack";
import type { Meeting, Notice } from "@/types";

const n = (firstSeen: string, lastSeenAbsent: string): Notice => ({ id: "n1", meetingId: "m1", version: 1, url: "x", sha256: "x", firstSeen, lastSeenAbsent, rawText: "" });
const m = (start: string, extra: Partial<Meeting> = {}): Meeting => ({ id: "m1", bodyId: "b1", start, meetingType: "regular", sourceIds: {}, ...extra });

describe("wave-0 smoke", () => {
  it("all packs validate", () => expect(listRulePacks()).toHaveLength(5));
  it("spec 6.3 MA example: deadline Thu 7 PM, raw possible issue, downgraded to note (website unconfirmed)", () => {
    // Mon 2026-03-16 19:00 EDT; first seen Fri 2026-03-13 15:00, absent 14:00
    const r = checkTiming(n("2026-03-13T15:00:00-04:00", "2026-03-13T14:00:00-04:00"), m("2026-03-16T19:00:00-04:00"), loadRulePack("MA"), "America/New_York");
    const d = r.details as any;
    expect(d.readings[0].deadline).toBe(new Date("2026-03-12T19:00:00-04:00").toISOString());
    expect(d.downgradedFrom).toBe("possible_issue");
    expect(r.result).toBe("note");
  });
  it("TX can't tell when readings disagree", () => {
    // Mon 2026-03-16 18:00 CDT. lenient deadline Thu 00:00 (end of Wed 11th), strict Wed 00:00.
    const r = checkTiming(n("2026-03-11T10:00:00-05:00", "2026-03-11T09:00:00-05:00"), m("2026-03-16T18:00:00-05:00"), loadRulePack("TX"), "America/Chicago");
    expect(r.result).toBe("cant_tell");
  });
});
