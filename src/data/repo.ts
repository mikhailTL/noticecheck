/**
 * In-memory implementation of the Repo contract (spec 9.3, 9.6).
 *
 * - Every read returns a deep copy, so callers can never mutate stored rows.
 * - Every write method appends an audit-log entry automatically (spec 9.6:
 *   "Every write is logged in the audit log"). The Repo contract carries no
 *   actor, so these automatic entries use who = "system"; callers that know the
 *   acting user (review queue, clerk replies) add their own entry via audit().
 * - Ids and timestamps for audit entries come from injectable newId/now so
 *   tests are deterministic.
 *
 * Out of scope here: ZIP-code body search (searchBodies only matches a
 * case-insensitive substring of the body name), and referential checks that
 * a notice's meeting or a flag's check exists (fixtures may load in any order).
 */
import type { Repo } from "@/data/repoTypes";
import type { AuditLogEntry, Body, CheckResult, Flag, Meeting, Notice, Reply, Review } from "@/types";

export interface MemoryRepoOptions {
  now?: () => string;
  newId?: () => string;
}

const copy = <T>(value: T): T => structuredClone(value);

const PUBLIC_STATUSES: ReadonlyArray<Flag["status"]> = ["approved", "resolved"];

export function createMemoryRepo(opts: MemoryRepoOptions = {}): Repo {
  let counter = 0;
  const now = opts.now ?? (() => new Date().toISOString());
  const newId = opts.newId ?? (() => `audit_${++counter}`);

  const bodies = new Map<string, Body>();
  const meetings = new Map<string, Meeting>();
  const notices = new Map<string, Notice>();
  const checks = new Map<string, CheckResult>();
  const flags = new Map<string, Flag>();
  const reviews = new Map<string, Review>();
  const replies = new Map<string, Reply>();
  const auditLog: AuditLogEntry[] = [];

  function audit(entry: Omit<AuditLogEntry, "id" | "when"> & { when?: string }): AuditLogEntry {
    const row: AuditLogEntry = { id: newId(), who: entry.who, what: entry.what, when: entry.when ?? now() };
    auditLog.push(row);
    return copy(row);
  }

  const logWrite = (what: string) => audit({ who: "system", what });

  function insertNew<T extends { id: string }>(map: Map<string, T>, kind: string, row: T): T {
    if (!row.id) throw new Error(`${kind}: id is required`);
    if (map.has(row.id)) throw new Error(`${kind}: duplicate id ${row.id}`);
    map.set(row.id, copy(row));
    return copy(row);
  }

  const values = <T>(map: Map<string, T>): T[] => [...map.values()].map(copy);
  const get = <T>(map: Map<string, T>, id: string): T | undefined => {
    const v = map.get(id);
    return v === undefined ? undefined : copy(v);
  };

  return {
    upsertBody(body) {
      if (!body.id) throw new Error("upsertBody: id is required");
      bodies.set(body.id, copy(body));
      logWrite(`upsertBody body=${body.id}`);
      return copy(body);
    },
    getBody: (id) => get(bodies, id),
    listBodies: () => values(bodies),
    searchBodies(query) {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      return values(bodies).filter((b) => b.name.toLowerCase().includes(q));
    },

    upsertMeeting(meeting) {
      if (!meeting.id) throw new Error("upsertMeeting: id is required");
      meetings.set(meeting.id, copy(meeting));
      logWrite(`upsertMeeting meeting=${meeting.id}`);
      return copy(meeting);
    },
    getMeeting: (id) => get(meetings, id),
    listMeetingsForBody: (bodyId) => values(meetings).filter((m) => m.bodyId === bodyId),

    addNotice(notice) {
      const existing = [...notices.values()].filter((n) => n.meetingId === notice.meetingId);
      const expected = existing.length + 1;
      // version 0 (or unset) means "assign the next number"; any other value must be the next number.
      const version = notice.version ? notice.version : expected;
      if (version !== expected) {
        throw new Error(`addNotice: meeting ${notice.meetingId} expects version ${expected}, got ${notice.version}`);
      }
      const row = insertNew(notices, "addNotice", { ...notice, version });
      logWrite(`addNotice notice=${row.id} meeting=${row.meetingId} version=${row.version}`);
      return row;
    },
    getNotice: (id) => get(notices, id),
    listNoticesForMeeting: (meetingId) =>
      values(notices)
        .filter((n) => n.meetingId === meetingId)
        .sort((a, b) => a.version - b.version),
    latestNotice(meetingId) {
      let latest: Notice | undefined;
      for (const n of notices.values()) {
        if (n.meetingId === meetingId && (!latest || n.version > latest.version)) latest = n;
      }
      return latest ? copy(latest) : undefined;
    },

    addCheck(check) {
      const row = insertNew(checks, "addCheck", check);
      logWrite(`addCheck check=${row.id} notice=${row.noticeId}`);
      return row;
    },
    getCheck: (id) => get(checks, id),
    listChecksForNotice: (noticeId) => values(checks).filter((c) => c.noticeId === noticeId),

    addFlag(flag) {
      // New flags always start as drafts: only the review queue may make one
      // public (spec 8.1 principle 2, 9.6).
      if (flag.status !== "draft") throw new Error(`addFlag: new flags must be drafts, got "${flag.status}"`);
      const row = insertNew(flags, "addFlag", flag);
      logWrite(`addFlag flag=${row.id} check=${row.checkId} status=${row.status}`);
      return row;
    },
    getFlag: (id) => get(flags, id),
    updateFlag(id, patch) {
      const current = flags.get(id);
      if (!current) throw new Error(`updateFlag: no flag ${id}`);
      const { id: _ignored, ...rest } = patch as Partial<Flag>;
      void _ignored;
      const next: Flag = { ...current, ...copy(rest), id };
      flags.set(id, next);
      logWrite(`updateFlag flag=${id} fields=${Object.keys(rest).sort().join(",")}`);
      return copy(next);
    },
    listFlags(filter) {
      const all = values(flags);
      return filter?.status ? all.filter((f) => f.status === filter.status) : all;
    },
    listPublicFlags: () => values(flags).filter((f) => PUBLIC_STATUSES.includes(f.status)),

    addReview(review) {
      const row = insertNew(reviews, "addReview", review);
      logWrite(`addReview review=${row.id} flag=${row.flagId} decision=${row.decision}`);
      return row;
    },
    /** In insertion order: the review queue relies on this to order edits and approvals. */
    listReviewsForFlag: (flagId) => values(reviews).filter((r) => r.flagId === flagId),

    addReply(reply) {
      const row = insertNew(replies, "addReply", reply);
      logWrite(`addReply reply=${row.id} flag=${row.flagId}`);
      return row;
    },
    listRepliesForFlag: (flagId) => values(replies).filter((r) => r.flagId === flagId),

    audit,
    listAudit: () => auditLog.map(copy),
  };
}
