/** Repository contract (spec 9.3). In-memory now (src/data/repo.ts), Supabase later. Owned by the orchestrator. */
import type { Body, CheckResult, Flag, Meeting, Notice, Reply, Review, AuditLogEntry } from "@/types";

export interface Repo {
  upsertBody(body: Body): Body;
  getBody(id: string): Body | undefined;
  listBodies(): Body[];
  searchBodies(query: string): Body[];

  upsertMeeting(meeting: Meeting): Meeting;
  getMeeting(id: string): Meeting | undefined;
  listMeetingsForBody(bodyId: string): Meeting[];

  /** Adds a notice version. Versions are numbered 1.. per meeting. */
  addNotice(notice: Notice): Notice;
  getNotice(id: string): Notice | undefined;
  listNoticesForMeeting(meetingId: string): Notice[];
  latestNotice(meetingId: string): Notice | undefined;

  addCheck(check: CheckResult): CheckResult;
  getCheck(id: string): CheckResult | undefined;
  listChecksForNotice(noticeId: string): CheckResult[];

  addFlag(flag: Flag): Flag;
  getFlag(id: string): Flag | undefined;
  updateFlag(id: string, patch: Partial<Omit<Flag, "id">>): Flag;
  listFlags(filter?: { status?: Flag["status"] }): Flag[];
  /** Only approved or resolved flags: what the public may see (spec 9.6). */
  listPublicFlags(): Flag[];

  addReview(review: Review): Review;
  listReviewsForFlag(flagId: string): Review[];

  addReply(reply: Reply): Reply;
  listRepliesForFlag(flagId: string): Reply[];

  audit(entry: Omit<AuditLogEntry, "id" | "when"> & { when?: string }): AuditLogEntry;
  listAudit(): AuditLogEntry[];
}
