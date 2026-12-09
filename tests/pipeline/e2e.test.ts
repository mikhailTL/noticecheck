/**
 * M3 end to end (spec 14 milestone table): fixture agenda in, draft flag out.
 * Fixture replay only: a fake fetch serves Legistar pages and agenda files; any
 * other URL throws, so the test can never touch the network.
 */
import { describe, it, expect, vi } from "vitest";

// Spy on the default archive path: record how runPoll calls requestCapture, and never touch the network.
const archiveCalls = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/collector/archive", () => ({
  requestCapture: vi.fn(async (...args: unknown[]) => {
    archiveCalls.push(args);
    return { ok: true, archiveUrl: `https://web.archive.org/web/20260313190000/${String(args[0])}`, archiveTime: "2026-03-13T19:00:00.000Z" };
  }),
}));
import { readFileSync } from "node:fs";
import path from "node:path";
import { runPoll } from "@/pipeline/runPoll";
import { buildFlagText, FORBIDDEN_WORDS } from "@/pipeline/flagText";
import { createMemoryRepo } from "@/data/repo";
import type { ArchiveResult, FetchLike } from "@/collector/types";
import type { WatchState } from "@/collector/watcher";
import type { Body } from "@/types";
import { loadRulePack } from "@/rules/loadPack";
import { createPoliteFetch, MissingContactError } from "@/collector/http";

const FIX = path.join(__dirname, "fixtures");
const readFix = (name: string) => readFileSync(path.join(FIX, name), "utf8");
type Ev = Record<string, unknown>;
const events = (name: string): Ev[] => JSON.parse(readFix(name)) as Ev[];

const AGENDA_V1 = readFix("agenda-v1.html");
const AGENDA_V2 = readFix("agenda-v2.html");

/** A tiny fake web: Legistar events per client and agenda files per URL, both mutable between polls. */
function fakeWeb() {
  const eventsByClient = new Map<string, Ev[]>();
  const files = new Map<string, string>();
  const requests: string[] = [];
  const fetch: FetchLike = async (input) => {
    requests.push(input);
    const u = new URL(input);
    if (u.host === "webapi.legistar.com") {
      const client = decodeURIComponent(u.pathname.split("/")[2] ?? "");
      const evs = eventsByClient.get(client);
      if (!evs) return new Response("not found", { status: 404 });
      const skip = Number(u.searchParams.get("$skip") ?? "0");
      const top = Number(u.searchParams.get("$top") ?? "1000");
      return new Response(JSON.stringify(evs.slice(skip, skip + top)), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    const file = files.get(input);
    if (file !== undefined) {
      return new Response(file, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
    }
    throw new Error(`fake fetch: unexpected URL ${input}`);
  };
  return { eventsByClient, files, requests, fetch };
}

const MA_BODY: Body = {
  id: "ma-testtown-select-board",
  name: "Testtown Select Board",
  state: "MA",
  type: "city_council",
  platform: "legistar",
  sourceUrl: "https://testma.legistar.com",
  legistarClient: "testma",
  timeZone: "America/New_York",
};

const TX_BODY: Body = {
  id: "tx-testville-council",
  name: "Testville City Council",
  state: "TX",
  type: "city_council",
  platform: "legistar",
  sourceUrl: "https://testtx.legistar.com",
  legistarClient: "testtx",
  timeZone: "America/Chicago",
};

const MA_AGENDA_URL = "https://testma.legistar.com/View.ashx?M=A&ID=4101";
const TX_AGENDA_URL = "https://testtx.legistar.com/View.ashx?M=A&ID=7202";

const archiveOk = async (url: string): Promise<ArchiveResult> => ({
  ok: true,
  archiveUrl: `https://web.archive.org/web/20260313190000/${url}`,
  archiveTime: "2026-03-13T19:00:00.000Z",
});
const archiveDown = async (): Promise<ArchiveResult> => ({ ok: false, reason: "archive unavailable: HTTP 503" });

/** Sets up a body with one meeting whose agenda is not yet published. */
function setup(body: Body, fixture: string) {
  const web = fakeWeb();
  const evs = events(fixture);
  web.eventsByClient.set(body.legistarClient!, evs);
  const repo = createMemoryRepo({ now: () => "2026-03-13T00:00:00.000Z" });
  repo.upsertBody(body);
  const publish = (url: string, html: string) => {
    evs[0]!.EventAgendaFile = url;
    web.files.set(url, html);
  };
  return { web, repo, publish };
}

const POLL_FRI_2PM = "2026-03-13T18:00:00.000Z"; // Fri 2:00 PM EDT
const POLL_FRI_3PM = "2026-03-13T19:00:00.000Z"; // Fri 3:00 PM EDT
const POLL_FRI_4PM = "2026-03-13T20:00:00.000Z"; // Fri 4:00 PM EDT
const SINCE = new Date("2026-03-01T00:00:00Z");

describe("M3 end to end: fixture agenda in, draft flag out", () => {
  it("MA: agenda absent Fri 2 PM, present Fri 3 PM for a Mon 7 PM meeting -> one notice, one check, one draft flag", async () => {
    const { web, repo, publish } = setup(MA_BODY, "legistar-ma-events.json");
    let watchState: WatchState = {};

    const p1 = await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_2PM, fetch: web.fetch, watchState, archive: archiveOk, since: SINCE });
    watchState = p1.watchState;
    expect(p1.newNotices).toHaveLength(0);
    expect(p1.checks).toHaveLength(0);
    expect(p1.draftFlags).toHaveLength(0);

    publish(MA_AGENDA_URL, AGENDA_V1);
    const p2 = await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_3PM, fetch: web.fetch, watchState, archive: archiveOk, since: SINCE });
    expect(p2.errors).toEqual([]);

    // Exactly one notice, version 1, with the posting window from the two polls.
    const meetingId = `${MA_BODY.id}:4101`;
    const meeting = repo.getMeeting(meetingId);
    expect(meeting).toBeDefined();
    expect(meeting!.start).toBe(new Date("2026-03-16T19:00:00-04:00").toISOString());
    expect(meeting!.sourceIds).toEqual({ legistar: "4101" });
    const notices = repo.listNoticesForMeeting(meetingId);
    expect(notices).toHaveLength(1);
    const notice = notices[0]!;
    expect(p2.newNotices).toEqual([notice]);
    expect(notice.version).toBe(1);
    expect(notice.url).toBe(MA_AGENDA_URL);
    expect(notice.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(new Date(notice.firstSeen).toISOString()).toBe(POLL_FRI_3PM);
    expect(new Date(notice.lastSeenAbsent).toISOString()).toBe(POLL_FRI_2PM);
    expect(notice.archiveUrl).toContain("web.archive.org");
    expect(notice.rawText).toContain("FY27 budget hearing");

    // One timing check: possible issue on the raw reading, shown as a Note because
    // the MA website is not confirmed as the legal posting place.
    const checks = repo.listChecksForNotice(notice.id);
    expect(checks).toHaveLength(1);
    const check = checks[0]!;
    expect(check.kind).toBe("timing");
    expect(check.result).toBe("note");
    expect((check.details as { downgradedFrom?: string }).downgradedFrom).toBe("possible_issue");
    expect(check.ruleCite).toBe("Mass. Gen. Laws c. 30A, s. 20(b)");

    // One DRAFT flag, invisible to the public.
    expect(p2.draftFlags).toHaveLength(1);
    const flag = p2.draftFlags[0]!;
    expect(flag.status).toBe("draft");
    expect(flag.checkId).toBe(check.id);
    expect(repo.listFlags()).toHaveLength(1);
    expect(repo.listFlags({ status: "draft" })).toHaveLength(1);
    expect(repo.listFlags({ status: "approved" })).toHaveLength(0);
    expect(repo.listPublicFlags()).toEqual([]);

    // Wording (spec 5.2 / 5.3).
    const t = flag.publicText;
    expect(t.startsWith("Note: this agenda for a Monday, March 16 7:00 PM meeting")).toBe(true);
    expect(t).toContain("first seen online on Friday, March 13 between 2:00 PM and 3:00 PM (EDT)");
    expect(t).toContain("at most 77 hours of notice");
    expect(t).toContain("at least 76 hours");
    expect(t).toContain(
      "Massachusetts requires notice at least 48 hours before the meeting, not counting Saturdays, Sundays and legal holidays (Mass. Gen. Laws c. 30A, s. 20(b)).",
    );
    expect(t).toContain("not confirmed as the legal posting place");
    expect(t).toContain("NoticeCheck can only see the website");
    expect(t.endsWith("The body may reply.")).toBe(true);
    for (const w of FORBIDDEN_WORDS) expect(t.toLowerCase()).not.toContain(w);

    // No network: every request was served by the fixture web.
    expect(web.requests.every((r) => r.startsWith("https://webapi.legistar.com/") || r === MA_AGENDA_URL)).toBe(true);
  });

  it("MA: an agenda changed on a later poll becomes notice v2 with its own window", async () => {
    const { web, repo, publish } = setup(MA_BODY, "legistar-ma-events.json");
    let watchState: WatchState = {};
    watchState = (await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_2PM, fetch: web.fetch, watchState, archive: archiveOk, since: SINCE })).watchState;
    publish(MA_AGENDA_URL, AGENDA_V1);
    watchState = (await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_3PM, fetch: web.fetch, watchState, archive: archiveOk, since: SINCE })).watchState;

    // Same bytes again: nothing new.
    const same = await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_4PM, fetch: web.fetch, watchState, archive: archiveOk, since: SINCE });
    expect(same.newNotices).toHaveLength(0);
    watchState = same.watchState;

    web.files.set(MA_AGENDA_URL, AGENDA_V2);
    const POLL_FRI_5PM = "2026-03-13T21:00:00.000Z";
    const p = await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_5PM, fetch: web.fetch, watchState, archive: archiveOk, since: SINCE });

    const meetingId = `${MA_BODY.id}:4101`;
    const notices = repo.listNoticesForMeeting(meetingId);
    expect(notices.map((n) => n.version)).toEqual([1, 2]);
    const [v1, v2] = notices as [typeof notices[0], typeof notices[0]];
    expect(v2.sha256).not.toBe(v1.sha256);
    expect(p.newNotices).toEqual([v2]);
    expect(new Date(v2.firstSeen).toISOString()).toBe(POLL_FRI_5PM);
    expect(new Date(v2.lastSeenAbsent).toISOString()).toBe(POLL_FRI_4PM);
    expect(v2.rawText).toContain("parking lot lease");
    expect(repo.listChecksForNotice(v2.id)).toHaveLength(1);
    expect(repo.listPublicFlags()).toEqual([]);
  });

  it("TX: agenda posted well ahead -> meets the rule, no flag", async () => {
    const { web, repo, publish } = setup(TX_BODY, "legistar-tx-events.json");
    let watchState: WatchState = {};
    // Tue Mar 10 9:00 AM CDT absent, 10:00 AM present; meeting Mon Mar 16 6:00 PM CDT.
    watchState = (await runPoll({ repo, body: TX_BODY, pollAt: "2026-03-10T14:00:00.000Z", fetch: web.fetch, watchState, archive: archiveOk, since: SINCE })).watchState;
    publish(TX_AGENDA_URL, AGENDA_V1);
    const p = await runPoll({ repo, body: TX_BODY, pollAt: "2026-03-10T15:00:00.000Z", fetch: web.fetch, watchState, archive: archiveOk, since: SINCE });

    expect(p.newNotices).toHaveLength(1);
    expect(p.checks).toHaveLength(1);
    expect(p.checks[0]!.result).toBe("meets_the_rule");
    expect(p.draftFlags).toEqual([]);
    expect(repo.listFlags()).toEqual([]);
  });

  it("TX: agenda first seen Friday for a Monday meeting -> possible issue, draft flag", async () => {
    const { web, repo, publish } = setup(TX_BODY, "legistar-tx-events.json");
    let watchState: WatchState = {};
    // Fri Mar 13 9:00 AM CDT absent, 10:00 AM present.
    watchState = (await runPoll({ repo, body: TX_BODY, pollAt: "2026-03-13T14:00:00.000Z", fetch: web.fetch, watchState, archive: archiveOk, since: SINCE })).watchState;
    publish(TX_AGENDA_URL, AGENDA_V1);
    const p = await runPoll({ repo, body: TX_BODY, pollAt: "2026-03-13T15:00:00.000Z", fetch: web.fetch, watchState, archive: archiveOk, since: SINCE });

    expect(p.checks[0]!.result).toBe("possible_issue");
    expect(p.draftFlags).toHaveLength(1);
    const f = p.draftFlags[0]!;
    expect(f.status).toBe("draft");
    expect(repo.listPublicFlags()).toEqual([]);
    expect(f.publicText.startsWith("Possible issue: this agenda for a Monday, March 16 6:00 PM meeting")).toBe(true);
    expect(f.publicText).toContain("on Friday, March 13 between 9:00 AM and 10:00 AM (CDT)");
    expect(f.publicText).toContain("Texas requires notice at least 3 business days before the meeting");
    expect(f.publicText.endsWith("The body may reply.")).toBe(true);
    for (const w of FORBIDDEN_WORDS) expect(f.publicText.toLowerCase()).not.toContain(w);
  });

  it("archive failure: notice still stored, with no archiveUrl, and the poll does not crash", async () => {
    const { web, repo, publish } = setup(MA_BODY, "legistar-ma-events.json");
    let watchState: WatchState = {};
    watchState = (await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_2PM, fetch: web.fetch, watchState, archive: archiveDown, since: SINCE })).watchState;
    publish(MA_AGENDA_URL, AGENDA_V1);
    const p = await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_3PM, fetch: web.fetch, watchState, archive: archiveDown, since: SINCE });

    expect(p.newNotices).toHaveLength(1);
    const stored = repo.getNotice(p.newNotices[0]!.id)!;
    expect(stored).toBeDefined();
    expect(stored.archiveUrl).toBeUndefined();
    expect(stored.archiveTime).toBeUndefined();
    expect(p.archiveFailures).toEqual([{ noticeId: stored.id, url: MA_AGENDA_URL, reason: "archive unavailable: HTTP 503" }]);
    expect(repo.listAudit().some((a) => a.what.includes("archive unavailable") && a.what.includes(stored.id))).toBe(true);
    // The rest of the pipeline still ran.
    expect(p.checks).toHaveLength(1);
    expect(p.draftFlags).toHaveLength(1);
  });

  it("an archive function that throws is treated as a failure, not a crash", async () => {
    const { web, repo, publish } = setup(MA_BODY, "legistar-ma-events.json");
    publish(MA_AGENDA_URL, AGENDA_V1);
    const p = await runPoll({
      repo,
      body: MA_BODY,
      pollAt: POLL_FRI_3PM,
      fetch: web.fetch,
      watchState: {},
      archive: async () => {
        throw new Error("boom");
      },
      since: SINCE,
    });
    expect(p.newNotices).toHaveLength(1);
    expect(p.newNotices[0]!.archiveUrl).toBeUndefined();
    expect(p.archiveFailures[0]!.reason).toContain("boom");
  });

  it("agenda published but first download fails, next poll succeeds -> lastSeenAbsent is the earlier confirmed-absent poll", async () => {
    const { web, repo } = setup(MA_BODY, "legistar-ma-events.json");
    let watchState: WatchState = {};
    watchState = (await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_2PM, fetch: web.fetch, watchState, archive: archiveOk, since: SINCE })).watchState;

    // 3 PM: Legistar lists the agenda, but the file is not served yet -> download fails.
    web.eventsByClient.get("testma")![0]!.EventAgendaFile = MA_AGENDA_URL;
    const failed = await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_3PM, fetch: web.fetch, watchState, archive: archiveOk, since: SINCE });
    expect(failed.errors).toHaveLength(1);
    expect(failed.newNotices).toEqual([]);
    expect(repo.listAudit().some((a) => a.what.includes("agenda fetch failed") && a.what.includes("4101"))).toBe(true);
    watchState = failed.watchState;

    // 4 PM: download works.
    web.files.set(MA_AGENDA_URL, AGENDA_V1);
    const ok = await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_4PM, fetch: web.fetch, watchState, archive: archiveOk, since: SINCE });
    expect(ok.errors).toEqual([]);
    expect(ok.newNotices).toHaveLength(1);
    const n = ok.newNotices[0]!;
    expect(n.version).toBe(1);
    expect(new Date(n.firstSeen).toISOString()).toBe(POLL_FRI_4PM);
    // The failed 3 PM poll is "unknown", not "absent": the window starts at the 2 PM confirmed absence.
    expect(new Date(n.lastSeenAbsent).toISOString()).toBe(POLL_FRI_2PM);
  });

  it("a replayed (stale) watch state is skipped with an audit entry, not a crash", async () => {
    const { web, repo, publish } = setup(MA_BODY, "legistar-ma-events.json");
    const s0 = (await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_2PM, fetch: web.fetch, watchState: {}, archive: archiveOk, since: SINCE })).watchState;
    publish(MA_AGENDA_URL, AGENDA_V1);
    await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_3PM, fetch: web.fetch, watchState: s0, archive: archiveOk, since: SINCE });

    // Replay the same poll from the stale state: the watcher emits v1 again; the repo already has v1.
    const replay = await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_4PM, fetch: web.fetch, watchState: s0, archive: archiveOk, since: SINCE });
    expect(replay.newNotices).toEqual([]);
    expect(replay.checks).toEqual([]);
    expect(replay.draftFlags).toEqual([]);
    expect(repo.listNoticesForMeeting(`${MA_BODY.id}:4101`)).toHaveLength(1);
    expect(repo.listFlags()).toHaveLength(1);
    expect(repo.listAudit().some((a) => a.what.startsWith("skipped notice event") && a.what.includes("version=1"))).toBe(true);
  });
});

describe("politeness (spec 9.4) through runPoll", () => {
  it("named user agent on every request, same-host requests >= 5000 ms apart, robots.txt before the first API call", async () => {
    const { web, repo, publish } = setup(MA_BODY, "legistar-ma-events.json");
    let clock = Date.parse(POLL_FRI_2PM);
    const log: Array<{ url: string; at: number; ua: string | null }> = [];
    const underlying: FetchLike = async (input, init) => {
      log.push({ url: input, at: clock, ua: new Headers(init?.headers).get("user-agent") });
      if (new URL(input).pathname === "/robots.txt") return new Response("not found", { status: 404 });
      return web.fetch(input, init);
    };
    const polite = () =>
      createPoliteFetch({
        fetch: underlying,
        userAgent: "NoticeCheck/0.1 (+contact: test@example.org)",
        now: () => clock,
        sleep: async (ms) => {
          clock += ms;
        },
      });

    let watchState: WatchState = {};
    watchState = (await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_2PM, fetch: polite(), watchState, archive: archiveOk, since: SINCE })).watchState;
    publish(MA_AGENDA_URL, AGENDA_V1);
    clock = Date.parse(POLL_FRI_3PM);
    const p = await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_3PM, fetch: polite(), watchState, archive: archiveOk, since: SINCE });
    expect(p.newNotices).toHaveLength(1);
    expect(p.draftFlags).toHaveLength(1);

    expect(log.length).toBeGreaterThan(0);
    for (const r of log) expect(r.ua).toMatch(/^NoticeCheck\//);

    const byHost = new Map<string, number[]>();
    for (const r of log) {
      const h = new URL(r.url).host;
      byHost.set(h, [...(byHost.get(h) ?? []), r.at]);
    }
    for (const times of byHost.values()) {
      for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(5000);
    }

    const firstApi = log.findIndex((r) => r.url.startsWith("https://webapi.legistar.com/v1/"));
    const firstRobots = log.findIndex((r) => r.url === "https://webapi.legistar.com/robots.txt");
    expect(firstRobots).toBeGreaterThanOrEqual(0);
    expect(firstRobots).toBeLessThan(firstApi);
    // The agenda host gets its own robots.txt check before the agenda download.
    const firstAgenda = log.findIndex((r) => r.url === MA_AGENDA_URL);
    const agendaRobots = log.findIndex((r) => r.url === "https://testma.legistar.com/robots.txt");
    expect(agendaRobots).toBeGreaterThanOrEqual(0);
    expect(agendaRobots).toBeLessThan(firstAgenda);
  });
});

describe("default archive path (orchestrator ruling X-1)", () => {
  it("calls requestCapture(url) without opts.fetch, so a polite fetch that fails web.archive.org does not block archiveUrl", async () => {
    const { web, repo, publish } = setup(MA_BODY, "legistar-ma-events.json");
    const injected: FetchLike = async (input, init) => {
      if (new URL(input).host === "web.archive.org") throw new Error("polite fetch must not be used for the archive");
      return web.fetch(input, init);
    };
    archiveCalls.length = 0;
    const s0 = (await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_2PM, fetch: injected, watchState: {}, since: SINCE })).watchState;
    publish(MA_AGENDA_URL, AGENDA_V1);
    const p = await runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_3PM, fetch: injected, watchState: s0, since: SINCE });

    expect(archiveCalls).toEqual([[MA_AGENDA_URL]]); // exactly one arg: no opts, so no fetch
    expect(p.archiveFailures).toEqual([]);
    expect(p.newNotices[0]!.archiveUrl).toBe(`https://web.archive.org/web/20260313190000/${MA_AGENDA_URL}`);
    expect(web.requests.some((r) => r.includes("web.archive.org"))).toBe(false);
  });
});

describe("contact required (spec 9.4, W8-2)", () => {
  it("runPoll with no fetch, no userAgent and NOTICECHECK_CONTACT unset rejects with MissingContactError", async () => {
    const saved = process.env.NOTICECHECK_CONTACT;
    delete process.env.NOTICECHECK_CONTACT;
    try {
      const repo = createMemoryRepo();
      await expect(runPoll({ repo, body: MA_BODY, pollAt: POLL_FRI_2PM, watchState: {}, since: SINCE })).rejects.toBeInstanceOf(
        MissingContactError,
      );
      expect(repo.listMeetingsForBody(MA_BODY.id)).toEqual([]);
    } finally {
      if (saved === undefined) delete process.env.NOTICECHECK_CONTACT;
      else process.env.NOTICECHECK_CONTACT = saved;
    }
  });
});

describe("flagText", () => {
  it("never uses forbidden words and omits the window start when unknown", () => {
    const pack = loadRulePack("MA");
    const text = buildFlagText({
      pack,
      rule: pack.timing[0],
      timeZone: "America/New_York",
      check: {
        id: "c",
        noticeId: "n",
        kind: "timing",
        result: "possible_issue",
        ruleCite: "Mass. Gen. Laws c. 30A, s. 20(b)",
        ruleCiteUrl: "",
        ruleLastVerified: pack.lastVerified,
        details: {
          meetingStart: "2026-03-16T23:00:00.000Z",
          window: { lastSeenAbsent: null, firstSeen: "2026-03-13T19:00:00.000Z" },
          readings: [],
          noticeHours: { atLeast: 76, atMost: null },
          reason: "The notice first appeared online after the deadline.",
          physicalPostingNote: "x",
        },
      },
    });
    expect(text).toContain("by Friday, March 13 at 3:00 PM; when it first went up is not known");
    expect(text).toContain("at least 76 hours");
    expect(text).not.toContain("at most");
    for (const w of FORBIDDEN_WORDS) expect(text.toLowerCase()).not.toContain(w);
  });
});
