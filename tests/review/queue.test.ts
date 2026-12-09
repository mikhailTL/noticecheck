import { describe, it, expect, beforeEach } from "vitest";
import { createMemoryRepo } from "@/data/repo";
import type { Repo } from "@/data/repoTypes";
import { decide, checkFlagWording } from "@/review/queue";
import type { User } from "@/review/types";

const alice: User = { id: "alice", role: "reviewer" };
const bob: User = { id: "bob", role: "reviewer" };
const admin: User = { id: "root", role: "admin" };
const clerk: User = { id: "clerk1", role: "clerk", verifiedForBodyIds: ["b1"] };

let repo: Repo;
beforeEach(() => {
  let t = 0;
  repo = createMemoryRepo({ now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, t++)).toISOString() });
  repo.addFlag({ id: "f1", checkId: "c1", status: "draft", publicText: "Possible issue: posted late.", createdAt: "2026-01-01T00:00:00Z" });
});
const isPublic = () => repo.listPublicFlags().some((f) => f.id === "f1");

describe("F09 review queue", () => {
  it("a draft flag is invisible to the public until two different reviewers approve", () => {
    expect(isPublic()).toBe(false);
    expect(decide(repo, "f1", alice, { kind: "approve" }).status).toBe("draft");
    expect(isPublic()).toBe(false);
    expect(decide(repo, "f1", bob, { kind: "approve" }).status).toBe("approved");
    expect(isPublic()).toBe(true);
  });

  it("the same reviewer approving twice counts once", () => {
    decide(repo, "f1", alice, { kind: "approve" });
    expect(decide(repo, "f1", alice, { kind: "approve" }).status).toBe("draft");
    expect(isPublic()).toBe(false);
  });

  it("an admin counts as a reviewer account", () => {
    decide(repo, "f1", alice, { kind: "approve" });
    expect(decide(repo, "f1", admin, { kind: "approve" }).status).toBe("approved");
  });

  it("a rejection records the reason and sets status rejected", () => {
    const f = decide(repo, "f1", alice, { kind: "reject", reason: "Citation is for the wrong meeting type." });
    expect(f.status).toBe("rejected");
    const [r] = repo.listReviewsForFlag("f1");
    expect(r).toMatchObject({ reviewer: "alice", decision: "reject", reason: "Citation is for the wrong meeting type." });
    expect(r!.createdAt).toMatch(/^2026-01-01T/);
    expect(isPublic()).toBe(false);
  });

  it("reject and can't-tell require a non-empty reason", () => {
    expect(() => decide(repo, "f1", alice, { kind: "reject", reason: "  " })).toThrow(/reason/);
    expect(() => decide(repo, "f1", alice, { kind: "cant_tell", reason: "" })).toThrow(/reason/);
    expect(repo.listReviewsForFlag("f1")).toHaveLength(0);
  });

  it("can't tell is recorded and leaves the flag a draft", () => {
    expect(decide(repo, "f1", alice, { kind: "cant_tell", reason: "Only one snapshot." }).status).toBe("draft");
    expect(repo.listReviewsForFlag("f1")[0]).toMatchObject({ decision: "cant_tell", reason: "Only one snapshot." });
    expect(repo.getFlag("f1")!.status).toBe("draft");
    expect(repo.listPublicFlags()).toEqual([]);
  });

  it("only reviewer and admin roles may decide (server-side check)", () => {
    expect(() => decide(repo, "f1", clerk, { kind: "approve" })).toThrow(/may not review/);
    expect(repo.listReviewsForFlag("f1")).toHaveLength(0);
  });

  it("decisions on non-draft flags throw", () => {
    decide(repo, "f1", alice, { kind: "approve" });
    decide(repo, "f1", bob, { kind: "approve" });
    expect(() => decide(repo, "f1", admin, { kind: "reject", reason: "late" })).toThrow(/only draft/);
    expect(() => decide(repo, "missing", alice, { kind: "approve" })).toThrow(/No flag/);
  });

  it("edit_wording validates text and resets earlier approvals", () => {
    decide(repo, "f1", alice, { kind: "approve" });
    expect(() => decide(repo, "f1", bob, { kind: "edit_wording", publicText: "This was a Violation." })).toThrow(/violation/);
    const edited = decide(repo, "f1", bob, { kind: "edit_wording", publicText: "Possible issue: posted 29 hours ahead." });
    expect(edited.publicText).toBe("Possible issue: posted 29 hours ahead.");
    // alice's earlier approval was for different words; bob's approval alone is not enough.
    expect(decide(repo, "f1", bob, { kind: "approve" }).status).toBe("draft");
    expect(decide(repo, "f1", alice, { kind: "approve" }).status).toBe("approved");
  });

  it("edit_wording is recorded as a review row with the new text; a refused edit records nothing", () => {
    expect(() => decide(repo, "f1", bob, { kind: "edit_wording", publicText: "Illegal posting." })).toThrow();
    expect(repo.listReviewsForFlag("f1")).toHaveLength(0);
    decide(repo, "f1", bob, { kind: "edit_wording", publicText: "Possible issue: posted late on Friday." });
    const reviews = repo.listReviewsForFlag("f1");
    expect(reviews).toHaveLength(1);
    expect(reviews[0]).toMatchObject({ reviewer: "bob", decision: "edit_wording", newText: "Possible issue: posted late on Friday." });
    expect(repo.getFlag("f1")!.status).toBe("draft");
  });

  it("the approval reset follows review insertion order, even when every timestamp is identical", () => {
    const frozen = createMemoryRepo({ now: () => "2026-01-01T00:00:00.000Z" });
    frozen.addFlag({ id: "g", checkId: "c1", status: "draft", publicText: "Possible issue: posted late.", createdAt: "x" });
    decide(frozen, "g", alice, { kind: "approve" });
    decide(frozen, "g", bob, { kind: "edit_wording", publicText: "Possible issue: posted 29 hours ahead." });
    expect(decide(frozen, "g", bob, { kind: "approve" }).status).toBe("draft");
    decide(frozen, "g", alice, { kind: "edit_wording", publicText: "Possible issue: posted about 29 hours ahead." });
    // bob's approval was for the previous wording, so alice alone is not enough
    expect(decide(frozen, "g", alice, { kind: "approve" }).status).toBe("draft");
    expect(decide(frozen, "g", bob, { kind: "approve" }).status).toBe("approved");
    expect(frozen.getFlag("g")!.publicText).toBe("Possible issue: posted about 29 hours ahead.");
  });

  it("an edit is audit-logged with the editing reviewer", () => {
    decide(repo, "f1", bob, { kind: "edit_wording", publicText: "Possible issue: posted late." });
    expect(repo.listAudit().filter((e) => e.who === "bob").map((e) => e.what)).toEqual(["review flag=f1 decision=edit_wording"]);
  });

  it("every decision is audit-logged with the acting reviewer as well as by the repo", () => {
    const before = repo.listAudit().length; // addFlag in setup
    decide(repo, "f1", alice, { kind: "approve" }); // actor entry + system addReview
    decide(repo, "f1", bob, { kind: "approve" }); // actor entry + system addReview + system updateFlag
    const log = repo.listAudit().slice(before);
    expect(log).toHaveLength(5);
    expect(log.filter((e) => e.who === "alice")).toHaveLength(1);
    expect(log.filter((e) => e.who === "bob")).toHaveLength(1);
    expect(log.filter((e) => e.who === "system")).toHaveLength(3);
    expect(log.find((e) => e.who === "alice")!.what).toBe("review flag=f1 decision=approve");
    expect(() => decide(repo, "f1", alice, { kind: "reject", reason: "x" })).toThrow(/only draft/);
  });

  it("approval is blocked when the current text uses a banned word", () => {
    repo.addFlag({ id: "f2", checkId: "c1", status: "draft", publicText: "The council broke the law.", createdAt: "x" });
    expect(() => decide(repo, "f2", alice, { kind: "approve" })).toThrow(/Cannot approve/);
    expect(repo.listReviewsForFlag("f2")).toHaveLength(0);
    // a reviewer can still reject it, or fix the wording and then approve
    decide(repo, "f2", alice, { kind: "edit_wording", publicText: "Possible issue: posted late." });
    decide(repo, "f2", alice, { kind: "approve" });
    expect(decide(repo, "f2", bob, { kind: "approve" }).status).toBe("approved");
  });
});

describe("checkFlagWording", () => {
  it("accepts careful wording", () => expect(checkFlagWording("Possible issue: posted late.")).toEqual([]));
  it("rejects empty text", () => expect(checkFlagWording("   ")).toHaveLength(1));
  it.each(["A VIOLATION occurred", "This is Illegal", "The board broke the law"])("rejects %s", (t) =>
    expect(checkFlagWording(t)).toHaveLength(1),
  );

  const evasions = [
    "The board broke  the law",
    "The board broke\nthe law",
    "The board broke\u00a0the\u00a0law",
    "The board broke\t \u2003the law",
    "BROKE THE LAW",
    "Two VIOLATIONS were found",
    "Posted illegally late",
    "\uff36\uff29\uff2f\uff2c\uff21\uff34\uff29\uff2f\uff2e", // full-width VIOLATION, folded by NFKC
    "The nonviolations register was posted.", // substring match (WORD-1): containing a banned word is enough
    "Several illegalities were alleged",
    "Illegals",
  ];
  it.each(evasions)("catches whitespace/case/width variant %j", (t) => {
    expect(checkFlagWording(t)).toHaveLength(1);
  });

  it.each(evasions)("blocks approval of variant %j", (t) => {
    let n = 0;
    const r = createMemoryRepo({ now: () => `2026-01-01T00:00:0${n++ % 10}.000Z` });
    r.addFlag({ id: "w", checkId: "c1", status: "draft", publicText: t, createdAt: "x" });
    expect(() => decide(r, "w", alice, { kind: "approve" })).toThrow(/Cannot approve/);
    expect(r.listReviewsForFlag("w")).toHaveLength(0);
  });

  it.each(["The agenda violates nothing", "Possible issue: illegible scan of the agenda"])(
    "allows %j (no banned word as a substring)",
    (t) => expect(checkFlagWording(t)).toEqual([]),
  );

  it("rejects whitespace-only text including NBSP", () =>
    expect(checkFlagWording("\u00a0\n\t ")).toEqual(["Flag text must not be empty."]));
});
