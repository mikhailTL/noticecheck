import { describe, it, expect, beforeEach } from "vitest";
import { createMemoryRepo } from "@/data/repo";
import type { Repo } from "@/data/repoTypes";
import { decide } from "@/review/queue";
import { postReply, resolutionOf } from "@/review/replies";
import type { User } from "@/review/types";

const alice: User = { id: "alice", role: "reviewer" };
const bob: User = { id: "bob", role: "reviewer" };
const clerk: User = { id: "clerk1", role: "clerk", verifiedForBodyIds: ["b1"] };
const otherClerk: User = { id: "clerk2", role: "clerk", verifiedForBodyIds: ["b2"] };
const unverified: User = { id: "clerk3", role: "clerk" };

let repo: Repo;
beforeEach(() => {
  let t = 0;
  repo = createMemoryRepo({ now: () => new Date(Date.UTC(2026, 2, 20, 12, 0, t++)).toISOString() });
  repo.upsertBody({ id: "b1", name: "Springfield", state: "MA", type: "city_council", platform: "manual_fixture", sourceUrl: "x", timeZone: "America/New_York" });
  repo.upsertMeeting({ id: "m1", bodyId: "b1", start: "2026-03-16T19:00:00-04:00", meetingType: "regular", sourceIds: {} });
  repo.addNotice({ id: "n1", meetingId: "m1", version: 1, url: "x", sha256: "x", firstSeen: "x", lastSeenAbsent: "x", rawText: "" });
  repo.addCheck({ id: "c1", noticeId: "n1", kind: "timing", result: "possible_issue", ruleCite: "x", ruleCiteUrl: "x", ruleLastVerified: "2026-01-01", details: {} });
  repo.addFlag({ id: "f1", checkId: "c1", status: "draft", publicText: "Possible issue: posted late.", createdAt: "x" });
});
const approve = () => {
  decide(repo, "f1", alice, { kind: "approve" });
  decide(repo, "f1", bob, { kind: "approve" });
};

describe("F13 government reply", () => {
  it("a verified clerk's reply appears on the public flag", () => {
    approve();
    expect(resolutionOf(repo, "f1")).toBeNull();
    const before = repo.listAudit().length;
    const { reply, flag } = postReply(repo, "f1", clerk, "  Notice was also posted at town hall on Thursday.  ");
    expect(flag.status).toBe("approved");
    expect(reply.text).toBe("Notice was also posted at town hall on Thursday.");
    expect(repo.listRepliesForFlag("f1")).toEqual([reply]);
    const log = repo.listAudit().slice(before);
    expect(log.map((e) => e.who)).toEqual(["clerk1", "system"]); // actor entry + repo addReply
  });

  it("a resolved flag shows the date and the clerk's note", () => {
    approve();
    const res = postReply(repo, "f1", clerk, "Corrected: agenda re-posted.", { markResolved: true });
    expect(res.flag.status).toBe("resolved");
    expect(res.flag.resolvedAt).toBe(res.resolvedAt);
    expect(res.flag.resolvedByReplyId).toBe(res.reply.id);
    expect(repo.getFlag("f1")).toMatchObject({ resolvedAt: res.resolvedAt, resolvedByReplyId: res.reply.id });
    expect(res.resolvedAt).toMatch(/^2026-03-20T12:00/);
    expect(repo.listPublicFlags().map((f) => f.id)).toEqual(["f1"]);
    expect(resolutionOf(repo, "f1")).toEqual({ date: res.resolvedAt, note: "Corrected: agenda re-posted." });
    // a later reply on a resolved flag is allowed and does not change the resolution
    postReply(repo, "f1", clerk, "Follow-up.");
    expect(resolutionOf(repo, "f1")!.note).toBe("Corrected: agenda re-posted.");
  });

  it("resolutionOf reads the flag's resolution fields, not the audit log", () => {
    approve();
    postReply(repo, "f1", clerk, "First reply.");
    const second = postReply(repo, "f1", clerk, "Corrected notice posted.", { markResolved: true });
    // a later markResolved on an already-resolved flag does not move the resolution
    postReply(repo, "f1", clerk, "Third reply.", { markResolved: true });
    expect(resolutionOf(repo, "f1")).toEqual({ date: second.reply.createdAt, note: "Corrected notice posted." });
    // a resolved status without the fields (e.g. set by hand) yields null rather than guessing
    repo.addFlag({ id: "f9", checkId: "c1", status: "draft", publicText: "x", createdAt: "x" });
    repo.updateFlag("f9", { status: "resolved" });
    expect(resolutionOf(repo, "f9")).toBeNull();
    expect(resolutionOf(repo, "missing")).toBeNull();
  });

  it("unverified clerks, clerks for another body and non-clerks are refused", () => {
    approve();
    expect(() => postReply(repo, "f1", unverified, "hi")).toThrow(/not verified/);
    expect(() => postReply(repo, "f1", otherClerk, "hi")).toThrow(/not verified/);
    expect(() => postReply(repo, "f1", alice, "hi")).toThrow(/not a clerk/);
    expect(repo.listRepliesForFlag("f1")).toHaveLength(0);
  });

  it("replies are only allowed on public flags", () => {
    expect(() => postReply(repo, "f1", clerk, "hi")).toThrow(/not public/);
    decide(repo, "f1", alice, { kind: "reject", reason: "wrong rule" });
    expect(() => postReply(repo, "f1", clerk, "hi")).toThrow(/not public/);
  });

  it("empty reply text is rejected", () => {
    approve();
    expect(() => postReply(repo, "f1", clerk, "   ")).toThrow(/empty/);
  });
});
