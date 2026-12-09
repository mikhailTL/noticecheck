/**
 * Review queue (spec F09, 5.4, 8.1 principle 2, 9.6).
 *
 * A draft flag becomes "approved" (and so public) only after two DIFFERENT
 * reviewer accounts approve it. Roles are checked here, on the server, never
 * only in the browser. The "admin" role counts toward the two approvals:
 * admins are trained reviewers too (they hold every reviewer duty in 5.4), so
 * an admin plus a reviewer, or two admins, are two different accounts.
 *
 * Not checked in code: whether a person's name appears in the flag text.
 * That is item 5 of the reviewer checklist (5.4) and stays a human judgement;
 * a name detector would be both leaky and prone to false positives.
 */
import type { Repo } from "@/data/repoTypes";
import type { Flag, Review } from "@/types";
import { ReviewError, type Decision, type User } from "@/review/types";

/** Banned wording (spec 5.2), matched on normalised text with word boundaries. */
const BANNED: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "violation", pattern: /\bviolations?\b/ },
  { label: "illegal", pattern: /\billegal(?:ly|ity)?\b/ },
  { label: "broke the law", pattern: /\bbroke the law\b/ },
];

/**
 * NFKC (folds full-width and other compatibility forms), every run of
 * whitespace -- including newlines, tabs, NBSP and other Unicode spaces -- to
 * one space, then lowercase. So "broke\u00a0 the\nlaw" matches "broke the law".
 */
function normaliseForWordingCheck(text: string): string {
  return text.normalize("NFKC").replace(/\s+/gu, " ").trim().toLowerCase();
}

/** Returns wording problems for public flag text (spec 5.2). Empty array = OK. */
export function checkFlagWording(text: string): string[] {
  const normalised = normaliseForWordingCheck(text ?? "");
  if (!normalised) return ["Flag text must not be empty."];
  return BANNED.filter((b) => b.pattern.test(normalised)).map(
    (b) => `Flag text must not use the words "${b.label}" (spec 5.2).`,
  );
}

/**
 * Distinct reviewer ids whose approvals still count: approve reviews recorded
 * after the latest edit_wording review for the flag. Ordering is the reviews'
 * insertion order (repo.listReviewsForFlag returns rows in the order added),
 * so it holds even when timestamps tie.
 */
function currentApprovers(repo: Repo, flagId: string): Set<string> {
  const reviews = repo.listReviewsForFlag(flagId);
  let lastEdit = -1;
  reviews.forEach((r, i) => {
    if (r.decision === "edit_wording") lastEdit = i;
  });
  const approvers = new Set<string>();
  reviews.slice(lastEdit + 1).forEach((r) => {
    if (r.decision === "approve") approvers.add(r.reviewer);
  });
  return approvers;
}

export function decide(repo: Repo, flagId: string, reviewer: User, decision: Decision): Flag {
  if (reviewer.role !== "reviewer" && reviewer.role !== "admin") {
    throw new ReviewError("forbidden", `User ${reviewer.id} (role ${reviewer.role}) may not review flags.`);
  }
  const flag = repo.getFlag(flagId);
  if (!flag) throw new ReviewError("not_found", `No flag ${flagId}.`);
  if (flag.status !== "draft") {
    throw new ReviewError("invalid_state", `Flag ${flagId} is ${flag.status}; only draft flags can be reviewed.`);
  }

  if (decision.kind === "edit_wording") {
    const problems = checkFlagWording(decision.publicText);
    if (problems.length) throw new ReviewError("invalid_input", problems.join(" "));
  } else if (decision.kind === "approve") {
    // Block approval of text that breaks the wording rules (5.2), even if it was never edited.
    const problems = checkFlagWording(flag.publicText);
    if (problems.length) throw new ReviewError("invalid_input", `Cannot approve: ${problems.join(" ")}`);
  } else if (!decision.reason?.trim()) {
    throw new ReviewError("invalid_input", `A ${decision.kind} decision needs a reason.`);
  }

  const reason = decision.kind === "reject" || decision.kind === "cant_tell" ? decision.reason.trim() : undefined;
  const newText = decision.kind === "edit_wording" ? decision.publicText : undefined;
  // Actor-level audit entry (the repo's own entries say who: "system").
  const logged = repo.audit({ who: reviewer.id, what: `review flag=${flagId} decision=${decision.kind}` });
  const review: Review = {
    id: `${flagId}:review:${repo.listReviewsForFlag(flagId).length + 1}`,
    flagId,
    reviewer: reviewer.id,
    decision: decision.kind,
    ...(reason ? { reason } : {}),
    ...(newText !== undefined ? { newText } : {}),
    createdAt: logged.when,
  };
  repo.addReview(review);

  switch (decision.kind) {
    case "edit_wording":
      // Editing resets earlier approvals (see currentApprovers): they approved
      // different words, and the two-reviewer rule (8.1 principle 2) must cover
      // the exact text that is published.
      return repo.updateFlag(flagId, { publicText: decision.publicText });
    case "reject":
      return repo.updateFlag(flagId, { status: "rejected" });
    case "cant_tell":
      // Recorded, but the flag stays a draft (FlagStatus has no cant_tell).
      return repo.getFlag(flagId)!;
    case "approve":
      // The same reviewer approving twice counts once.
      if (currentApprovers(repo, flagId).size >= 2) return repo.updateFlag(flagId, { status: "approved" });
      return repo.getFlag(flagId)!;
  }
}
