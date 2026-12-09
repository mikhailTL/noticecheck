import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  buildEventsUrl,
  classifyMeetingType,
  fetchEvents,
  normalizeUtc,
  LEGISTAR_MAX_PAGES,
  parseEventTime,
  toStartInstant,
} from "@/collector/adapters/legistar";
import { redactUrl } from "@/collector/http";
import type { FetchLike } from "@/collector/types";

const FIX = path.resolve(__dirname, "../../src/data/fixtures/legistar");
const fixture = (name: string): string => readFileSync(path.join(FIX, name), "utf8");

/** Fake fetch: serves queued bodies in order, records every URL; throws on unexpected calls. */
function fakeFetch(bodies: Array<string | { status: number; body: string }>) {
  const urls: string[] = [];
  const queue = [...bodies];
  const fn: FetchLike = async (input) => {
    urls.push(input);
    const next = queue.shift();
    if (next === undefined) throw new Error(`unexpected request: ${input}`);
    const { status, body } = typeof next === "string" ? { status: 200, body: next } : next;
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  };
  return { fn, urls };
}

const FILTER = (d: string) => `$filter=EventDate%20ge%20datetime'${d}'`;

describe("buildEventsUrl", () => {
  it("builds the OData query with filter, orderby, top, skip and token", () => {
    expect(buildEventsUrl("exampleny", "2026-01-01", 1000, 0)).toBe(
      `https://webapi.legistar.com/v1/exampleny/events?${FILTER("2026-01-01")}&$orderby=EventDate&$top=1000&$skip=0`,
    );
    expect(buildEventsUrl("exampleny", "2026-01-01", 2, 4, "abc 123")).toBe(
      `https://webapi.legistar.com/v1/exampleny/events?${FILTER("2026-01-01")}&$orderby=EventDate&$top=2&$skip=4&token=abc%20123`,
    );
  });
});

describe("parseEventTime / toStartInstant", () => {
  it("parses 12h and 24h clock strings", () => {
    expect(parseEventTime("7:00 PM")).toBe(19 * 60);
    expect(parseEventTime("12:00 PM")).toBe(12 * 60);
    expect(parseEventTime("12:15 AM")).toBe(15);
    expect(parseEventTime("10:30 a.m.")).toBe(10 * 60 + 30);
    expect(parseEventTime("19:05")).toBe(19 * 60 + 5);
    for (const bad of ["TBD", "", null, undefined, "13:00 PM", "7 PM", "25:00"]) {
      expect(parseEventTime(bad)).toBeNull();
    }
  });

  it("converts local date+time to instants across DST in New York and Chicago", () => {
    // New York: EST (-5) before 2026-03-08, EDT (-4) after; EST again from 2026-11-01.
    expect(toStartInstant("2026-03-07T00:00:00", "7:00 PM", "America/New_York")).toBe("2026-03-08T00:00:00.000Z");
    expect(toStartInstant("2026-03-09T00:00:00", "7:00 PM", "America/New_York")).toBe("2026-03-09T23:00:00.000Z");
    expect(toStartInstant("2026-10-31T00:00:00", "7:00 PM", "America/New_York")).toBe("2026-10-31T23:00:00.000Z");
    expect(toStartInstant("2026-11-02T00:00:00", "7:00 PM", "America/New_York")).toBe("2026-11-03T00:00:00.000Z");
    // Chicago: CST (-6) / CDT (-5).
    expect(toStartInstant("2026-03-07T00:00:00", "7:00 PM", "America/Chicago")).toBe("2026-03-08T01:00:00.000Z");
    expect(toStartInstant("2026-03-09T00:00:00", "7:00 PM", "America/Chicago")).toBe("2026-03-10T00:00:00.000Z");
    expect(toStartInstant("2026-11-02T00:00:00", "9:00 AM", "America/Chicago")).toBe("2026-11-02T15:00:00.000Z");
  });

  it("rejects bad dates", () => {
    expect(toStartInstant("2026-02-30T00:00:00", "7:00 PM", "America/New_York")).toBeNull();
    expect(toStartInstant("03/16/2026", "7:00 PM", "America/New_York")).toBeNull();
  });
});

describe("classifyMeetingType", () => {
  it("detects emergency and special from body name or comment", () => {
    expect(classifyMeetingType("City Council")).toBe("regular");
    expect(classifyMeetingType("City Council", "Special Meeting")).toBe("special");
    expect(classifyMeetingType("City Council", "special session")).toBe("special");
    expect(classifyMeetingType("Board of Education", "Special Called Meeting")).toBe("special");
    expect(classifyMeetingType("City Council - Emergency Session")).toBe("emergency");
    expect(classifyMeetingType("Special Board", "emergency meeting")).toBe("emergency");
  });

  it("does not label bodies that merely contain the word", () => {
    expect(classifyMeetingType("Special Events Committee")).toBe("regular");
    expect(classifyMeetingType("Emergency Management Advisory Board")).toBe("regular");
    expect(classifyMeetingType("Emergency Board")).toBe("regular");
    expect(classifyMeetingType("City Council", "Includes special presentation")).toBe("regular");
  });
});

describe("normalizeUtc", () => {
  it("treats zoneless Legistar timestamps as UTC and adds Z", () => {
    expect(normalizeUtc("2026-01-08T21:15:00.000")).toBe("2026-01-08T21:15:00.000Z");
    expect(normalizeUtc("2026-01-08T21:15:00")).toBe("2026-01-08T21:15:00.000Z");
    expect(normalizeUtc("2026-01-08T21:15:00.1234567")).toBe("2026-01-08T21:15:00.123Z");
    expect(normalizeUtc("2026-01-08T21:15:00Z")).toBe("2026-01-08T21:15:00.000Z");
    expect(normalizeUtc("2026-01-08T16:15:00-05:00")).toBe("2026-01-08T21:15:00.000Z");
  });

  it("keeps null/blank as null and drops unparseable values", () => {
    expect(normalizeUtc(null)).toBeNull();
    expect(normalizeUtc(undefined)).toBeNull();
    expect(normalizeUtc("  ")).toBeNull();
    expect(normalizeUtc("yesterday")).toBeNull();
  });
});

describe("fetchEvents (fixture replay)", () => {
  it("maps a normal page (New York, across DST start) with one request", async () => {
    const f = fakeFetch([fixture("synthetic-normal-page.json")]);
    // since = 2026-01-01 00:30 New York == 2026-01-01T05:30Z; filter date must be the local date.
    const recs = await fetchEvents("exampleny", new Date("2026-01-01T05:30:00Z"), {
      tz: "America/New_York",
      fetch: f.fn,
    });
    expect(f.urls).toEqual([
      `https://webapi.legistar.com/v1/exampleny/events?${FILTER("2026-01-01")}&$orderby=EventDate&$top=1000&$skip=0`,
    ]);
    expect(recs).toEqual([
      {
        sourceId: "1001",
        platform: "legistar",
        bodyName: "City Council",
        title: "City Council",
        start: "2026-01-13T00:00:00.000Z",
        meetingType: "regular",
        agendaUrl: "https://exampleny.legistar.com/View.ashx?M=A&ID=1001",
        agendaStatus: "Final",
        platformLastPublishedUtc: "2026-01-08T21:15:00.000Z",
        platformLastModifiedUtc: "2026-01-08T21:16:30.000Z",
        location: "Council Chambers, 1 Example Plaza",
        sourceUrl: "https://exampleny.legistar.com/MeetingDetail.aspx?LEGID=1001",
      },
      expect.objectContaining({ sourceId: "1002", title: "Planning Board", start: "2026-03-09T14:30:00.000Z" }),
      expect.objectContaining({ sourceId: "1003", start: "2026-03-16T23:00:00.000Z", agendaStatus: "Draft" }),
    ]);
  });

  it("uses the local calendar date of `since` in tz, not UTC", async () => {
    const f = fakeFetch(["[]"]);
    // 2026-03-01T03:00Z is still Feb 28 evening in Chicago.
    await fetchEvents("examplechi", new Date("2026-03-01T03:00:00Z"), { tz: "America/Chicago", fetch: f.fn });
    expect(f.urls[0]).toContain(FILTER("2026-02-28"));
  });

  it("pages with $top/$skip until a short page, appends token (Chicago, across DST end)", async () => {
    const f = fakeFetch([fixture("synthetic-paged-page1.json"), fixture("synthetic-paged-page2.json")]);
    const recs = await fetchEvents("examplechi", new Date("2026-10-01T12:00:00Z"), {
      tz: "America/Chicago",
      fetch: f.fn,
      token: "tok",
      pageSize: 2,
    });
    const base = `https://webapi.legistar.com/v1/examplechi/events?${FILTER("2026-10-01")}&$orderby=EventDate&$top=2`;
    expect(f.urls).toEqual([`${base}&$skip=0&token=tok`, `${base}&$skip=2&token=tok`]);
    expect(recs.map((r) => [r.sourceId, r.start])).toEqual([
      ["2001", "2026-10-26T23:30:00.000Z"], // CDT, UTC-5
      ["2002", "2026-11-03T00:30:00.000Z"], // CST, UTC-6
      ["2003", "2026-11-09T15:00:00.000Z"],
    ]);
    // No EventInSiteURL -> falls back to the API URL of the event.
    expect(recs[2]!.sourceUrl).toBe("https://webapi.legistar.com/v1/examplechi/events/2003");
  });

  it("requests another page when a page is exactly full, then stops on an empty page", async () => {
    const f = fakeFetch([fixture("synthetic-paged-page1.json"), "[]"]);
    const recs = await fetchEvents("examplechi", new Date("2026-10-01T12:00:00Z"), {
      tz: "America/Chicago",
      fetch: f.fn,
      pageSize: 2,
    });
    expect(f.urls).toHaveLength(2);
    expect(f.urls[1]).toContain("$skip=2");
    expect(recs).toHaveLength(2);
  });

  it("clamps pageSize to the 1000 maximum", async () => {
    const f = fakeFetch(["[]"]);
    await fetchEvents("exampleny", new Date("2026-01-01T12:00:00Z"), {
      tz: "America/New_York",
      fetch: f.fn,
      pageSize: 5000,
    });
    expect(f.urls[0]).toContain("$top=1000&");
  });

  it("keeps an event with no agenda yet and skips an unparseable time with a warning", async () => {
    const f = fakeFetch([fixture("synthetic-no-agenda.json")]);
    const warnings: string[] = [];
    const recs = await fetchEvents("exampleny", new Date("2026-04-01T12:00:00Z"), {
      tz: "America/New_York",
      fetch: f.fn,
      onWarning: (w) => warnings.push(w),
    });
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({
      sourceId: "3001",
      start: "2026-04-20T21:30:00.000Z",
      agendaUrl: null,
      agendaStatus: "Not Viewable by the Public",
      platformLastPublishedUtc: null,
      platformLastModifiedUtc: "2026-04-01T12:00:00.000Z",
      location: null,
    });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/event 3002: skipped, cannot parse date\/time .*"TBD"/);
  });

  it("classifies special and emergency meetings", async () => {
    const f = fakeFetch([fixture("synthetic-special-meeting.json")]);
    const recs = await fetchEvents("exampleny", new Date("2026-05-01T12:00:00Z"), {
      tz: "America/New_York",
      fetch: f.fn,
    });
    expect(recs.map((r) => [r.sourceId, r.meetingType, r.title, r.start])).toEqual([
      ["4001", "special", "City Council: Special Meeting", "2026-05-04T22:00:00.000Z"],
      ["4002", "emergency", "City Council - Emergency Session", "2026-05-05T12:00:00.000Z"],
      ["4003", "regular", "Special Events Committee", "2026-05-06T20:00:00.000Z"],
      ["4004", "regular", "Emergency Management Advisory Board", "2026-05-07T19:00:00.000Z"],
      ["4005", "special", "Board of Education: Special Called Meeting", "2026-05-08T21:00:00.000Z"],
      ["4006", "emergency", "Special Events Committee: Emergency meeting re: festival permits", "2026-05-11T20:00:00.000Z"],
    ]);
    // Both zoneless and Z-suffixed source timestamps come out as ISO with Z.
    expect(recs[2]).toMatchObject({
      platformLastPublishedUtc: "2026-05-01T10:00:00.000Z",
      platformLastModifiedUtc: "2026-05-01T10:00:00.000Z",
    });
  });

  it("throws a descriptive error on a malformed page", async () => {
    const f = fakeFetch([fixture("synthetic-malformed.json")]);
    await expect(
      fetchEvents("exampleny", new Date("2026-06-01T12:00:00Z"), { tz: "America/New_York", fetch: f.fn }),
    ).rejects.toThrow(/Legistar exampleny: malformed events page at \$skip=0 .*0\.EventId.*1\.EventDate/);
  });

  it("throws when the body is not an array or not JSON", async () => {
    const a = fakeFetch(['{"Message":"Agency not found"}']);
    await expect(
      fetchEvents("nope", new Date("2026-06-01T12:00:00Z"), { tz: "America/New_York", fetch: a.fn }),
    ).rejects.toThrow(/malformed events page.*\(root\)/);
    const b = fakeFetch(["<html>oops</html>"]);
    await expect(
      fetchEvents("nope", new Date("2026-06-01T12:00:00Z"), { tz: "America/New_York", fetch: b.fn }),
    ).rejects.toThrow(/not valid JSON/);
  });

  it("throws on HTTP errors", async () => {
    const f = fakeFetch([{ status: 500, body: "err" }]);
    await expect(
      fetchEvents("exampleny", new Date("2026-06-01T12:00:00Z"), { tz: "America/New_York", fetch: f.fn }),
    ).rejects.toThrow(/HTTP 500/);
  });

  it("never puts the token in error messages (HTTP error, bad JSON, malformed page, fetch failure)", async () => {
    const opts = (fn: FetchLike) => ({ tz: "America/New_York", fetch: fn, token: "s3cr3t" });
    const since = new Date("2026-06-01T12:00:00Z");
    const cases: Array<[FetchLike, RegExp]> = [
      [fakeFetch([{ status: 500, body: "err" }]).fn, /HTTP 500/],
      [fakeFetch(["<html>oops</html>"]).fn, /not valid JSON/],
      [fakeFetch([fixture("synthetic-malformed.json")]).fn, /malformed events page/],
      [async (input) => { throw new Error(`connect ECONNREFUSED while fetching ${input}`); }, /request failed/],
    ];
    for (const [fn, kind] of cases) {
      const err = await fetchEvents("exampleny", since, opts(fn)).then(
        () => { throw new Error("expected rejection"); },
        (e: Error) => e,
      );
      expect(err.message).toMatch(kind);
      expect(err.message).toContain("token=REDACTED");
      expect(err.message).not.toContain("s3cr3t");
    }
  });

  it("stops after LEGISTAR_MAX_PAGES when the server ignores $skip", async () => {
    const fullPage = fixture("synthetic-paged-page1.json"); // 2 events == $top, never short
    const urls: string[] = [];
    const fn: FetchLike = async (input) => {
      urls.push(input);
      return new Response(fullPage, { status: 200 });
    };
    const err = await fetchEvents("examplechi", new Date("2026-10-01T12:00:00Z"), {
      tz: "America/Chicago",
      fetch: fn,
      pageSize: 2,
      token: "s3cr3t",
    }).then(
      () => { throw new Error("expected rejection"); },
      (e: Error) => e,
    );
    expect(LEGISTAR_MAX_PAGES).toBe(50);
    expect(urls).toHaveLength(LEGISTAR_MAX_PAGES);
    expect(urls[49]).toContain("$skip=98");
    expect(err.message).toMatch(/exceeded 50 pages at \$top=2 .*ignoring \$skip/);
    expect(err.message).not.toContain("s3cr3t");
  });

  it("requires an injected fetch at the type level", () => {
    // Type-only check; the call is never executed.
    const typeCheck = () =>
      // @ts-expect-error fetch is required so a forgotten fetch cannot bypass politeFetch
      fetchEvents("exampleny", new Date(), { tz: "America/New_York" });
    expect(typeof typeCheck).toBe("function");
  });
});

describe("redactUrl", () => {
  it("replaces the token value and leaves other params alone", () => {
    expect(redactUrl("https://x/v1/c/events?$top=2&token=s3cr3t&$skip=0")).toBe(
      "https://x/v1/c/events?$top=2&token=REDACTED&$skip=0",
    );
    expect(redactUrl("https://x/v1/c/events?token=a%20b")).toBe("https://x/v1/c/events?token=REDACTED");
    expect(redactUrl("https://x/v1/c/events?$top=2")).toBe("https://x/v1/c/events?$top=2");
  });
});
