import { describe, it, expect } from "vitest";
import { observePoll, toNotice, type WatchState, type PollEntry } from "@/collector/watcher";
import type { MeetingRecord, Snapshot } from "@/collector/types";

const rec = (sourceId: string, agendaUrl: string | null = null): MeetingRecord => ({
  sourceId,
  platform: "legistar",
  bodyName: "City Council",
  title: "Regular Meeting",
  start: "2026-03-16T23:00:00.000Z",
  meetingType: "regular",
  agendaUrl,
  agendaStatus: null,
  platformLastPublishedUtc: null,
  platformLastModifiedUtc: null,
  location: null,
  sourceUrl: "https://example.legistar.com/Calendar.aspx",
});

const snap = (sha: string, fetchedAt: string, url = `https://example.test/agenda/${sha}.pdf`): Snapshot => ({
  url,
  fetchedAt,
  sha256: sha.repeat(64),
  contentType: "application/pdf",
  bytes: new Uint8Array([1, 2, 3]),
  text: null,
});

const H = (h: number) => `2026-03-13T${String(h).padStart(2, "0")}:00:00.000Z`;

const FAIL = "FAIL" as const;

/** Replay polls; each poll is a list of [sourceId, sha | null | FAIL].
 * null: platform lists no agenda. FAIL: agenda listed (agendaUrl set) but the download failed. */
function replay(polls: Array<[string, Array<[string, string | null]>]>, start: WatchState = {}) {
  let state = start;
  const all: ReturnType<typeof observePoll>["events"] = [];
  const failures: ReturnType<typeof observePoll>["fetchFailures"] = [];
  for (const [at, entries] of polls) {
    const records: PollEntry[] = entries.map(([id, sha]): PollEntry => {
      if (sha === FAIL) return { record: rec(id, "https://example.test/agenda/listed.pdf"), snapshot: null, fetchError: "HTTP 503 after 5 attempts" };
      if (sha === null) return { record: rec(id), snapshot: null };
      const s = snap(sha, at);
      return { record: rec(id, s.url), snapshot: s };
    });
    const r = observePoll(state, at, records);
    state = r.state;
    all.push(...r.events);
    failures.push(...r.fetchFailures);
  }
  return { state, events: all, failures };
}

const A = "a".repeat(64);
/** Non-null accessors (tsconfig has noUncheckedIndexedAccess). */
const src = (s: WatchState, id: string) => { const v = s[id]; if (!v) throw new Error(`no source ${id}`); return v; };
const ev = <T,>(a: T[], i: number): T => { const v = a[i]; if (v === undefined) throw new Error(`no item ${i}`); return v; };

describe("watcher observePoll", () => {
  it("F02 acceptance: agenda appears between two polls stores both times and exactly one version", () => {
    const { state, events } = replay([
      [H(13), [["m1", null]]],
      [H(14), [["m1", null]]],
      [H(15), [["m1", "a"]]],
    ]);
    expect(events).toEqual([
      {
        type: "notice_first_seen",
        sourceId: "m1",
        version: 1,
        sha256: A,
        url: "https://example.test/agenda/a.pdf",
        firstSeen: H(15),
        lastSeenAbsent: H(14),
      },
    ]);
    expect(src(state, "m1").versions).toHaveLength(1);
    expect(src(state, "m1").firstSeen).toBe(H(15));
    expect(src(state, "m1").lastSeenAbsent).toBe(H(14));
  });

  it("unchanged polls create nothing", () => {
    const { state, events } = replay([
      [H(14), [["m1", null]]],
      [H(15), [["m1", "a"]]],
      [H(16), [["m1", "a"]]],
      [H(17), [["m1", "a"]]],
    ]);
    expect(events).toHaveLength(1);
    expect(src(state, "m1").versions).toHaveLength(1);
  });

  it("changed file creates a second version with window (last poll old version seen, first poll new seen]", () => {
    const { state, events } = replay([
      [H(14), [["m1", null]]],
      [H(15), [["m1", "a"]]],
      [H(16), [["m1", "a"]]],
      [H(17), [["m1", "b"]]],
      [H(18), [["m1", "b"]]],
    ]);
    expect(events.map((e) => e.type)).toEqual(["notice_first_seen", "notice_changed"]);
    expect(ev(events, 1)).toMatchObject({ version: 2, sha256: "b".repeat(64), previousSha256: A, firstSeen: H(17), lastSeenAbsent: H(16) });
    expect(src(state, "m1").versions.map((v) => v.version)).toEqual([1, 2]);
    // The source-level window stays that of version 1.
    expect(src(state, "m1").firstSeen).toBe(H(15));
    expect(src(state, "m1").lastSeenAbsent).toBe(H(14));
  });

  it("first poll already has the agenda: lastSeenAbsent null (window start unknown)", () => {
    const { events } = replay([[H(9), [["m1", "a"]]]]);
    expect(ev(events, 0)).toMatchObject({ type: "notice_first_seen", firstSeen: H(9), lastSeenAbsent: null });
  });

  it("multiple meetings in one poll are tracked independently", () => {
    const { state, events } = replay([
      [H(10), [["m1", null], ["m2", "x"], ["m3", null]]],
      [H(11), [["m1", "a"], ["m2", "x"], ["m3", null]]],
      [H(12), [["m1", "a"], ["m2", "y"], ["m3", "c"]]],
    ]);
    expect(events.map((e) => [e.sourceId, e.type, e.version])).toEqual([
      ["m2", "notice_first_seen", 1],
      ["m1", "notice_first_seen", 1],
      ["m2", "notice_changed", 2],
      ["m3", "notice_first_seen", 1],
    ]);
    expect(ev(events, 0).lastSeenAbsent).toBeNull();
    expect(ev(events, 1).lastSeenAbsent).toBe(H(10));
    expect(ev(events, 2).lastSeenAbsent).toBe(H(11));
    expect(ev(events, 3).lastSeenAbsent).toBe(H(11));
    expect(Object.keys(state).sort()).toEqual(["m1", "m2", "m3"]);
  });

  it("absence after firstSeen does not move lastSeenAbsent; same file returning is not a new version", () => {
    const { state, events } = replay([
      [H(10), [["m1", null]]],
      [H(11), [["m1", "a"]]],
      [H(12), [["m1", null]]],
      [H(13), [["m1", "a"]]],
    ]);
    expect(events).toHaveLength(1);
    expect(src(state, "m1").lastSeenAbsent).toBe(H(10));
    expect(src(state, "m1").firstSeen).toBe(H(11));
  });

  it("a different file returning after a gap is a new version whose window starts at the absent poll", () => {
    const { events } = replay([
      [H(10), [["m1", "a"]]],
      [H(11), [["m1", null]]],
      [H(12), [["m1", "b"]]],
    ]);
    expect(ev(events, 1)).toMatchObject({ type: "notice_changed", version: 2, firstSeen: H(12), lastSeenAbsent: H(11) });
  });

  it("revert to an earlier hash is compared against the latest only and becomes a new version", () => {
    const { state } = replay([
      [H(10), [["m1", "a"]]],
      [H(11), [["m1", "b"]]],
      [H(12), [["m1", "a"]]],
    ]);
    expect(src(state, "m1").versions.map((v) => v.version)).toEqual([1, 2, 3]);
  });

  it("a meeting absent from a poll's records is left untouched", () => {
    const first = replay([[H(10), [["m1", null], ["m2", null]]]]);
    const r = observePoll(first.state, H(11), [{ record: rec("m2"), snapshot: null }]);
    expect(r.state.m1).toBe(first.state.m1);
  });

  it("never mutates the input state", () => {
    const { state } = replay([
      [H(10), [["m1", null]]],
      [H(11), [["m1", "a"]]],
    ]);
    const frozen = JSON.parse(JSON.stringify(state));
    deepFreeze(state);
    const r = observePoll(state, H(12), [
      { record: rec("m1"), snapshot: snap("b", H(12)) },
      { record: rec("m9"), snapshot: null },
    ]);
    expect(state).toEqual(frozen);
    expect(r.state).not.toBe(state);
    expect(src(r.state, "m1").versions).toHaveLength(2);
    expect(src(state, "m1").versions).toHaveLength(1);
    expect(state.m9).toBeUndefined();
  });
});

describe("toNotice", () => {
  it("builds a Notice with id meetingId:vN", () => {
    const { state } = replay([
      [H(14), [["m1", null]]],
      [H(15), [["m1", "a"]]],
    ]);
    const n = toNotice("meeting-42", "m1", ev(src(state, "m1").versions, 0), "AGENDA TEXT");
    expect(n).toEqual({
      id: "meeting-42:v1",
      meetingId: "meeting-42",
      version: 1,
      url: "https://example.test/agenda/a.pdf",
      sha256: A,
      firstSeen: H(15),
      lastSeenAbsent: H(14),
      rawText: "AGENDA TEXT",
    });
  });

  it('encodes unknown lastSeenAbsent as ""', () => {
    const { state } = replay([[H(9), [["m1", "a"]]]]);
    expect(toNotice("mx", "m1", ev(src(state, "m1").versions, 0), "").lastSeenAbsent).toBe("");
  });
});

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    Object.freeze(o);
    for (const v of Object.values(o as object)) deepFreeze(v);
  }
  return o;
}

describe("failed downloads are unknown polls, not absences (W13-1)", () => {
  it("(a) absent T10, listed-but-failed T11, seen T12 -> lastSeenAbsent = T10", () => {
    const { state, events, failures } = replay([
      [H(10), [["m1", null]]],
      [H(11), [["m1", FAIL]]],
      [H(12), [["m1", "a"]]],
    ]);
    expect(events).toHaveLength(1);
    expect(ev(events, 0)).toMatchObject({ type: "notice_first_seen", firstSeen: H(12), lastSeenAbsent: H(10) });
    expect(src(state, "m1").lastSeenAbsent).toBe(H(10));
    expect(failures).toEqual([{ type: "fetch_failed", sourceId: "m1", pollAt: H(11), error: "HTTP 503 after 5 attempts" }]);
  });

  it("(b) v1 seen T10, failed download T11, new hash T12 -> v2 lastSeenAbsent = T10", () => {
    const { state, events } = replay([
      [H(10), [["m1", "a"]]],
      [H(11), [["m1", FAIL]]],
      [H(12), [["m1", "b"]]],
    ]);
    expect(ev(events, 1)).toMatchObject({ type: "notice_changed", version: 2, firstSeen: H(12), lastSeenAbsent: H(10) });
    expect(src(state, "m1").lastPolledAt).toBe(H(12));
  });

  it("a failed download changes no state at all and creates no version", () => {
    const before = replay([[H(10), [["m1", null]]]]).state;
    const r = observePoll(before, H(11), [{ record: rec("m1", "https://example.test/x.pdf"), snapshot: null }]);
    expect(r.state).toEqual(before);
    expect(r.events).toEqual([]);
    expect(ev(r.fetchFailures, 0).error).toBe("agenda listed but no snapshot");
  });

  it("a failed download for a never-seen meeting does not create a source entry", () => {
    const { state, failures } = replay([[H(10), [["m1", FAIL]]]]);
    expect(state.m1).toBeUndefined();
    expect(failures).toHaveLength(1);
  });
});
