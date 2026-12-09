/** Read helpers for the public pages. Only approved or resolved flags are ever returned (spec 9.6). */
import type { Repo } from "@/data/repoTypes";
import type { CheckKind, CheckResult, Flag, Meeting, Notice } from "@/types";

export interface MeetingChecks {
  /** The first notice version: timing is judged on when the agenda first appeared. */
  firstNotice?: Notice;
  latestNotice?: Notice;
  byKind: Partial<Record<CheckKind, CheckResult>>;
}

export function checksForMeeting(repo: Repo, meeting: Meeting): MeetingChecks {
  const notices = repo.listNoticesForMeeting(meeting.id);
  const byKind: Partial<Record<CheckKind, CheckResult>> = {};
  // Later versions override earlier ones for clarity/closed-session; timing stays on the first version.
  for (const n of notices) {
    for (const c of repo.listChecksForNotice(n.id)) {
      if (c.kind === "timing" && byKind.timing) continue;
      byKind[c.kind] = c;
    }
  }
  return { firstNotice: notices[0], latestNotice: notices[notices.length - 1], byKind };
}

export function publicFlagsForMeeting(repo: Repo, meeting: Meeting): Flag[] {
  const noticeIds = new Set(repo.listNoticesForMeeting(meeting.id).map((n) => n.id));
  return repo.listPublicFlags().filter((f) => {
    const c = repo.getCheck(f.checkId);
    return c !== undefined && noticeIds.has(c.noticeId);
  });
}

export function isPublicFlag(flag: Flag | undefined): flag is Flag {
  return flag !== undefined && (flag.status === "approved" || flag.status === "resolved");
}

/** Ids of this meeting's checks that have at least one flag that is not public (draft or rejected). */
export function nonPublicFlagCheckIds(repo: Repo, meeting: Meeting): Set<string> {
  const checkIds = new Set(
    repo.listNoticesForMeeting(meeting.id).flatMap((n) => repo.listChecksForNotice(n.id).map((c) => c.id)),
  );
  return new Set(
    repo
      .listFlags()
      .filter((f) => f.status !== "approved" && f.status !== "resolved" && checkIds.has(f.checkId))
      .map((f) => f.checkId),
  );
}

/**
 * Checks whose result must not be shown in public yet (spec 5.2, F09):
 * any check with a non-public flag, and any Possible issue without a public flag.
 * Pages render these as "Under review": no result badge and no reason text.
 */
export function underReviewCheckIds(repo: Repo, meeting: Meeting): Set<string> {
  const ids = nonPublicFlagCheckIds(repo, meeting);
  const published = new Set(publicFlagsForMeeting(repo, meeting).map((f) => f.checkId));
  for (const c of Object.values(checksForMeeting(repo, meeting).byKind)) {
    if (c && c.result === "possible_issue" && !published.has(c.id)) ids.add(c.id);
  }
  return ids;
}
