import { describe, it, expect } from "vitest";
import { createMemoryRepo } from "@/data/repo";
import type { Body, Flag, Notice } from "@/types";

function clockRepo() {
  let t = 0;
  let id = 0;
  return createMemoryRepo({
    now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, t++)).toISOString(),
    newId: () => `a${++id}`,
  });
}

const body = (id: string, name: string): Body => ({
  id, name, state: "MA", type: "city_council", platform: "manual_fixture", sourceUrl: "https://example.test", timeZone: "America/New_York",
});
const notice = (id: string, meetingId: string, version: number): Notice => ({
  id, meetingId, version, url: "u", sha256: "h", firstSeen: "2026-01-01T00:00:00Z", lastSeenAbsent: "2026-01-01T00:00:00Z", rawText: "",
});
const flag = (id: string, status: Flag["status"]): Flag => ({ id, checkId: "c1", status, publicText: "Possible issue", createdAt: "2026-01-01T00:00:00Z" });

describe("memory repo", () => {
  it("returns copies: mutating results does not change stored rows", () => {
    const repo = clockRepo();
    const input = body("b1", "Springfield City Council");
    const out = repo.upsertBody(input);
    input.name = "changed-input";
    out.name = "changed-output";
    repo.getBody("b1")!.name = "changed-get";
    repo.listBodies()[0]!.name = "changed-list";
    expect(repo.getBody("b1")!.name).toBe("Springfield City Council");
  });

  it("mutating a returned flag cannot make it public", () => {
    const repo = clockRepo();
    repo.addFlag(flag("f1", "draft"));
    repo.getFlag("f1")!.status = "approved";
    repo.listFlags()[0]!.status = "approved";
    repo.listFlags({ status: "draft" })[0]!.status = "approved";
    repo.updateFlag("f1", { publicText: "x" }).status = "approved";
    expect(repo.getFlag("f1")!.status).toBe("draft");
    expect(repo.listPublicFlags()).toEqual([]);
  });

  it("searchBodies is a case-insensitive name substring match", () => {
    const repo = clockRepo();
    repo.upsertBody(body("b1", "Springfield City Council"));
    repo.upsertBody(body("b2", "Shelbyville School Board"));
    expect(repo.searchBodies("SPRING").map((b) => b.id)).toEqual(["b1"]);
    expect(repo.searchBodies("board").map((b) => b.id)).toEqual(["b2"]);
    expect(repo.searchBodies("  ")).toEqual([]);
  });

  it("addNotice numbers versions 1.. per meeting and rejects gaps", () => {
    const repo = clockRepo();
    expect(repo.addNotice(notice("n1", "m1", 0)).version).toBe(1);
    expect(repo.addNotice(notice("n2", "m1", 2)).version).toBe(2);
    expect(repo.addNotice(notice("x1", "m2", 0)).version).toBe(1);
    expect(() => repo.addNotice(notice("n4", "m1", 5))).toThrow(/expects version 3/);
    expect(() => repo.addNotice(notice("n2", "m1", 3))).toThrow(/duplicate/);
    expect(repo.latestNotice("m1")!.id).toBe("n2");
    expect(repo.listNoticesForMeeting("m1").map((n) => n.version)).toEqual([1, 2]);
    expect(repo.latestNotice("nope")).toBeUndefined();
  });

  it("listPublicFlags returns only approved and resolved flags", () => {
    const repo = clockRepo();
    for (const s of ["draft", "approved", "rejected", "resolved"] as const) {
      repo.addFlag(flag(`f_${s}`, "draft"));
      if (s !== "draft") repo.updateFlag(`f_${s}`, { status: s });
    }
    expect(repo.listPublicFlags().map((f) => f.id).sort()).toEqual(["f_approved", "f_resolved"]);
    expect(repo.listFlags({ status: "draft" }).map((f) => f.id)).toEqual(["f_draft"]);
  });

  it.each(["approved", "resolved", "rejected"] as const)("addFlag refuses a new flag with status %s", (status) => {
    const repo = clockRepo();
    expect(() => repo.addFlag(flag("f1", status))).toThrow(/must be drafts/);
    expect(repo.getFlag("f1")).toBeUndefined();
    expect(repo.listPublicFlags()).toEqual([]);
    expect(repo.listAudit()).toEqual([]);
  });

  it("updateFlag patches but never changes the id, and throws for unknown flags", () => {
    const repo = clockRepo();
    repo.addFlag(flag("f1", "draft"));
    const updated = repo.updateFlag("f1", { status: "approved", ...({ id: "evil" } as object) });
    expect(updated.id).toBe("f1");
    expect(repo.getFlag("evil")).toBeUndefined();
    expect(() => repo.updateFlag("nope", { status: "approved" })).toThrow();
  });

  it("every write appends an audit entry with deterministic id and time", () => {
    const repo = clockRepo();
    repo.upsertBody(body("b1", "X"));
    repo.upsertMeeting({ id: "m1", bodyId: "b1", start: "2026-01-05T19:00:00-05:00", meetingType: "regular", sourceIds: {} });
    repo.addNotice(notice("n1", "m1", 1));
    repo.addCheck({ id: "c1", noticeId: "n1", kind: "timing", result: "possible_issue", ruleCite: "x", ruleCiteUrl: "x", ruleLastVerified: "2026-01-01", details: {} });
    repo.addFlag(flag("f1", "draft"));
    repo.updateFlag("f1", { publicText: "Note" });
    repo.addReview({ id: "r1", flagId: "f1", reviewer: "u1", decision: "approve", createdAt: "t" });
    repo.addReply({ id: "p1", flagId: "f1", clerk: "c", text: "hi", createdAt: "t" });
    const log = repo.listAudit();
    expect(log).toHaveLength(8);
    expect(log.every((e) => e.who === "system")).toBe(true);
    expect(log[0]).toEqual({ id: "a1", who: "system", what: "upsertBody body=b1", when: "2026-01-01T00:00:00.000Z" });
    expect(log.map((e) => e.what.split(" ")[0])).toEqual([
      "upsertBody", "upsertMeeting", "addNotice", "addCheck", "addFlag", "updateFlag", "addReview", "addReply",
    ]);
    const manual = repo.audit({ who: "admin", what: "manual", when: "2000-01-01T00:00:00Z" });
    expect(manual.when).toBe("2000-01-01T00:00:00Z");
    expect(repo.listAudit()).toHaveLength(9);
  });
});
