/**
 * Notice watcher state machine (spec F02, F07 input, 6.1 posting window, 9.3 `notices`).
 *
 * PURE: no I/O, no clock, no randomness. The caller polls each body hourly,
 * fetches each meeting's agenda (Snapshot) if one is published, and feeds the
 * results here. observePoll returns a NEW state plus the events to persist;
 * the input state is never mutated.
 *
 * Posting window: an agenda version went up somewhere in
 * (lastSeenAbsent, firstSeen]. lastSeenAbsent null means the window start is
 * unknown (we never saw the meeting without that version), which
 * rules/evaluate.ts treats as unknown.
 *
 * Choices documented here (spec leaves them open):
 * - Version comparison is against the LATEST version only. A file that
 *   reverts to an earlier hash (v1 -> v2 -> v1-bytes) becomes v3, because it
 *   is a fresh posting event that F07 must see.
 * - An agenda that disappears and comes back:
 *     * same sha256 as the latest version -> no event; the original firstSeen
 *       is kept (the earliest observed posting is the one the deadline is
 *       judged against).
 *     * different sha256 -> a new version, whose lastSeenAbsent is the
 *       previous poll of this meeting (the poll at which the agenda was
 *       still missing), so the window stays tight.
 *   Absence after firstSeen is not itself an event, and does not touch the
 *   source's lastSeenAbsent (which only moves while firstSeen is null).
 * - A meeting that is simply not in a poll's `records` is left untouched.
 * - New-version lastSeenAbsent = `lastPolledAt` (the previous poll of this
 *   meeting). In the normal hourly case that is exactly the last poll at
 *   which the old version was still seen.
 */
import type { MeetingRecord, Snapshot } from "@/collector/types";
import type { Notice } from "@/types";

export interface WatchVersion {
  version: number;
  sha256: string;
  url: string;
  firstSeen: string;
  lastSeenAbsent: string | null;
}

export interface WatchSource {
  /** Latest poll at which no agenda was published; only updated while firstSeen is null. */
  lastSeenAbsent: string | null;
  /** Poll at which the first agenda version was seen. */
  firstSeen: string | null;
  /** Latest poll that included this meeting (with or without an agenda).
   * Addition to the briefed shape: needed to set a new version's lastSeenAbsent. */
  lastPolledAt: string | null;
  versions: WatchVersion[];
}

export type WatchState = { [sourceId: string]: WatchSource };

export type WatchEvent =
  | {
      type: "notice_first_seen";
      sourceId: string;
      version: 1;
      sha256: string;
      url: string;
      firstSeen: string;
      lastSeenAbsent: string | null;
    }
  | {
      type: "notice_changed";
      sourceId: string;
      version: number;
      sha256: string;
      previousSha256: string;
      url: string;
      firstSeen: string;
      lastSeenAbsent: string | null;
    };

export interface PollEntry {
  record: MeetingRecord;
  snapshot: Snapshot | null;
}

const emptySource = (): WatchSource => ({ lastSeenAbsent: null, firstSeen: null, lastPolledAt: null, versions: [] });

export function observePoll(
  state: WatchState,
  pollAt: string,
  records: PollEntry[],
): { state: WatchState; events: WatchEvent[] } {
  const next: WatchState = { ...state };
  const events: WatchEvent[] = [];

  for (const { record, snapshot } of records) {
    const id = record.sourceId;
    const prev = next[id] ?? emptySource();
    // Copy-on-write: never touch prev or its versions array.
    const src: WatchSource = { ...prev, versions: prev.versions.slice() };

    if (snapshot === null) {
      if (src.firstSeen === null) src.lastSeenAbsent = pollAt;
    } else {
      const latest = src.versions[src.versions.length - 1];
      if (!latest) {
        const v: WatchVersion = {
          version: 1,
          sha256: snapshot.sha256,
          url: snapshot.url,
          firstSeen: pollAt,
          lastSeenAbsent: src.lastSeenAbsent,
        };
        src.firstSeen = pollAt;
        src.versions.push(v);
        events.push({ type: "notice_first_seen", sourceId: id, ...v, version: 1 });
      } else if (latest.sha256 !== snapshot.sha256) {
        const v: WatchVersion = {
          version: latest.version + 1,
          sha256: snapshot.sha256,
          url: snapshot.url,
          firstSeen: pollAt,
          lastSeenAbsent: src.lastPolledAt,
        };
        src.versions.push(v);
        events.push({ type: "notice_changed", sourceId: id, ...v, previousSha256: latest.sha256 });
      }
    }

    src.lastPolledAt = pollAt;
    next[id] = src;
  }

  return { state: next, events };
}

/**
 * Build a src/types Notice from a watcher version.
 * lastSeenAbsent null (window start unknown) is encoded as "" because Notice
 * types it as string; rules/evaluate.ts reads "" back as unknown.
 */
export function toNotice(meetingId: string, sourceId: string, v: WatchVersion, rawText: string): Notice {
  void sourceId; // kept in the signature for callers/logging; Notice has no source field.
  return {
    id: `${meetingId}:v${v.version}`,
    meetingId,
    version: v.version,
    url: v.url,
    sha256: v.sha256,
    firstSeen: v.firstSeen,
    lastSeenAbsent: v.lastSeenAbsent ?? "",
    rawText,
  };
}
