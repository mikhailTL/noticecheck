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
