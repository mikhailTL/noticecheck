/**
 * Government reply (spec F13, 8.1 principle 5, 9.6).
 *
 * Only a clerk verified for the flag's body (flag -> check -> notice ->
 * meeting -> body) may reply, and only on a public flag. markResolved marks
 * the flag "resolved" and sets resolvedAt (the reply's createdAt) and
 * resolvedByReplyId; resolutionOf() reads those fields back.
 */
import type { Repo } from "@/data/repoTypes";
import type { Flag, Reply } from "@/types";
import { ReviewError, type User } from "@/review/types";

export interface PostReplyResult {
  reply: Reply;
  flag: Flag;
  /** Set when this reply resolved the flag. */
  resolvedAt?: string;
}

/** Walks flag -> check -> notice -> meeting -> body. */
export function bodyIdForFlag(repo: Repo, flag: Flag): string | undefined {
  const check = repo.getCheck(flag.checkId);
  const notice = check && repo.getNotice(check.noticeId);
  const meeting = notice && repo.getMeeting(notice.meetingId);
  return meeting?.bodyId;
}

export function postReply(
  repo: Repo,
  flagId: string,
  clerk: User,
  text: string,
  opts: { markResolved?: boolean } = {},
): PostReplyResult {
  if (clerk.role !== "clerk") throw new ReviewError("forbidden", `User ${clerk.id} is not a clerk.`);
  const flag = repo.getFlag(flagId);
  if (!flag) throw new ReviewError("not_found", `No flag ${flagId}.`);
  const bodyId = bodyIdForFlag(repo, flag);
  if (!bodyId || !(clerk.verifiedForBodyIds ?? []).includes(bodyId)) {
    throw new ReviewError("forbidden", `Clerk ${clerk.id} is not verified for this flag's body.`);
  }
  if (flag.status !== "approved" && flag.status !== "resolved") {
    throw new ReviewError("invalid_state", `Flag ${flagId} is not public; replies are only allowed on public flags.`);
  }
  const body = text?.trim();
  if (!body) throw new ReviewError("invalid_input", "Reply text must not be empty.");

  const replyId = `${flagId}:reply:${repo.listRepliesForFlag(flagId).length + 1}`;
  const resolving = !!opts.markResolved && flag.status !== "resolved";
  // Actor-level audit entry (the repo's own entries say who: "system").
  const logged = repo.audit({ who: clerk.id, what: `reply ${replyId} flag=${flagId}${resolving ? " resolved" : ""}` });
  const reply = repo.addReply({
    id: replyId,
    flagId,
    clerk: clerk.id,
    text: body,
    createdAt: logged.when,
  });

  if (resolving) {
    const updated = repo.updateFlag(flagId, { status: "resolved", resolvedAt: reply.createdAt, resolvedByReplyId: reply.id });
    return { reply, flag: updated, resolvedAt: reply.createdAt };
  }
  return { reply, flag: repo.getFlag(flagId)! };
}

/** For a resolved flag: the date it was resolved and the resolving clerk's note. Null otherwise. */
export function resolutionOf(repo: Repo, flagId: string): { date: string; note: string } | null {
  const flag = repo.getFlag(flagId);
  if (!flag || flag.status !== "resolved" || !flag.resolvedAt || !flag.resolvedByReplyId) return null;
  const reply = repo.listRepliesForFlag(flagId).find((r) => r.id === flag.resolvedByReplyId);
  return reply ? { date: flag.resolvedAt, note: reply.text } : null;
}
