import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createPoliteFetch,
  isAllowedByRules,
  MissingContactError,
  redactUrl,
  parseRobots,
  RobotsDisallowedError,
  ROBOTS_TTL_MS,
} from "@/collector/http";

type Handler = (url: string, init: RequestInit | undefined) => Response | Promise<Response>;

interface Call {
  url: string;
  at: number;
  headers: Headers;
}

interface Clock {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  advance: (ms: number) => void;
}

/** Sequential fake clock: sleep advances time immediately. */
function simpleClock(start = 1_000_000): Clock {
  let t = start;
  return {
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
    advance: (ms) => {
      t += ms;
    },
  };
}

/**
 * Virtual-timer clock for concurrent callers: sleep() parks on a timer queue and run()
 * releases timers one at a time in due order, so concurrent sleepers do not add their
 * waits together. Pending work between timers is flushed with a macrotask (setImmediate),
 * not a fixed number of microtask ticks, and nothing here calls itself.
 */
function virtualClock(start = 1_000_000): Clock & { run<T>(work: Promise<T>): Promise<T> } {
  let t = start;
  const timers: { due: number; seq: number; resolve: () => void }[] = [];
  let seq = 0;
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
  return {
    now: () => t,
    sleep: (ms) => new Promise<void>((resolve) => timers.push({ due: t + ms, seq: seq++, resolve })),
    advance: (ms) => {
      t += ms;
    },
    async run<T>(work: Promise<T>): Promise<T> {
      let settled = false;
      const tracked = work.finally(() => {
        settled = true;
      });
      tracked.catch(() => undefined);
      for (let guard = 0; guard < 10_000; guard++) {
        await flush();
        if (settled) return tracked;
        timers.sort((a, b) => a.due - b.due || a.seq - b.seq);
        const next = timers.shift();
        if (!next) continue;
        t = Math.max(t, next.due);
        next.resolve();
      }
      throw new Error("virtualClock.run: work did not settle");
    },
  };
}

function harness(
  handler: Handler,
  robots: Response | (() => Response) | Error = new Response("", { status: 404 }),
  baseClock: Clock = simpleClock(),
) {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const fetch = async (url: string, init?: RequestInit) => {
    calls.push({ url, at: baseClock.now(), headers: new Headers(init?.headers) });
    if (new URL(url).pathname === "/robots.txt") {
      if (robots instanceof Error) throw robots;
      return typeof robots === "function" ? robots() : robots.clone();
    }
    return handler(url, init);
  };
  const sleep = (ms: number) => {
    sleeps.push(ms);
    return baseClock.sleep(ms);
  };
  return {
    fetch,
    sleep,
    now: baseClock.now,
    advance: baseClock.advance,
    calls,
    sleeps,
    pageCalls: () => calls.filter((c) => !c.url.endsWith("/robots.txt")),
  };
}

describe("robots.txt parsing (RFC 9309)", () => {
  const txt = [
    "User-agent: *",
    "Disallow: /private",
    "",
    "User-agent: NoticeCheck",
    "Disallow: /agendas/",
    "Allow: /agendas/public",
    "Disallow: /*.pdf$",
  ].join("\n");

  it("uses the noticecheck group case-insensitively, not *", () => {
    const rules = parseRobots(txt);
    expect(isAllowedByRules(rules, "/private/x")).toBe(true);
    expect(isAllowedByRules(rules, "/agendas/secret")).toBe(false);
    expect(isAllowedByRules(rules, "/agendas/public/1")).toBe(true); // longer Allow wins
    expect(isAllowedByRules(rules, "/files/a.pdf")).toBe(false);
    expect(isAllowedByRules(rules, "/files/a.pdf?x=1")).toBe(true); // $ anchors
  });

  it("falls back to * when no specific group", () => {
    const rules = parseRobots("User-agent: *\nDisallow: /private\n");
    expect(isAllowedByRules(rules, "/private/x")).toBe(false);
    expect(isAllowedByRules(rules, "/public")).toBe(true);
  });

  it("allow wins a length tie and empty Disallow allows all", () => {
    expect(isAllowedByRules(parseRobots("User-agent: *\nDisallow: /a\nAllow: /a\n"), "/a")).toBe(true);
    expect(isAllowedByRules(parseRobots("User-agent: *\nDisallow:\n"), "/anything")).toBe(true);
  });

  it("groups several user-agent lines together", () => {
    const rules = parseRobots("User-agent: foo\nUser-agent: noticecheck\nDisallow: /\n");
    expect(isAllowedByRules(rules, "/x")).toBe(false);
  });
});

describe("createPoliteFetch", () => {
  // Spec 9.4 requires a contact, so every case here runs with one set unless it says otherwise.
  let prevContact: string | undefined;
  beforeEach(() => {
    prevContact = process.env.NOTICECHECK_CONTACT;
    process.env.NOTICECHECK_CONTACT = "ops@example.org";
  });
  afterEach(() => {
    if (prevContact === undefined) delete process.env.NOTICECHECK_CONTACT;
    else process.env.NOTICECHECK_CONTACT = prevContact;
  });

  it("sends the named user agent with contact from env", async () => {
    const h = harness(() => new Response("ok"));
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now });
    await pf("https://a.example/x");
    expect(h.pageCalls()[0]!.headers.get("user-agent")).toBe("NoticeCheck/0.1 (+contact: ops@example.org)");
    expect(h.calls[0]!.headers.get("user-agent")).toBe("NoticeCheck/0.1 (+contact: ops@example.org)"); // robots.txt too
  });

  it("throws naming NOTICECHECK_CONTACT when no contact and no userAgent", () => {
    delete process.env.NOTICECHECK_CONTACT;
    expect(() => createPoliteFetch()).toThrow(MissingContactError);
    expect(() => createPoliteFetch()).toThrow(/NOTICECHECK_CONTACT/);
    process.env.NOTICECHECK_CONTACT = "   ";
    expect(() => createPoliteFetch()).toThrow(/NOTICECHECK_CONTACT/);
  });

  it("accepts an explicit userAgent without the env var", async () => {
    delete process.env.NOTICECHECK_CONTACT;
    const h = harness(() => new Response("ok"));
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now, userAgent: "NoticeCheck/0.1 (+contact: x@y.z)" });
    await pf("https://a.example/x");
    expect(h.pageCalls()[0]!.headers.get("user-agent")).toBe("NoticeCheck/0.1 (+contact: x@y.z)");
  });

  it("spaces requests to the same host by at least minIntervalMs, other hosts independent", async () => {
    const clock = virtualClock();
    const h = harness(() => new Response("ok"), undefined, clock);
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now });
    await clock.run(pf("https://a.example/1"));
    await clock.run(pf("https://a.example/2"));
    await clock.run(Promise.all([pf("https://a.example/3"), pf("https://a.example/4")]));
    const aTimes = h.calls.filter((c) => c.url.startsWith("https://a.example")).map((c) => c.at);
    // robots + 4 pages = 5 requests to a.example
    expect(aTimes).toHaveLength(5);
    for (let i = 1; i < aTimes.length; i++) expect(aTimes[i]! - aTimes[i - 1]!).toBeGreaterThanOrEqual(5000);

    const before = h.now();
    await clock.run(pf("https://b.example/1")); // robots for b + page: robots goes immediately
    const bTimes = h.calls.filter((c) => c.url.startsWith("https://b.example")).map((c) => c.at);
    expect(bTimes[0]).toBe(before);
  });

  it("throws RobotsDisallowedError without fetching a disallowed URL", async () => {
    const h = harness(() => new Response("ok"), new Response("User-agent: *\nDisallow: /private\n"));
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now });
    await expect(pf("https://a.example/private/doc")).rejects.toBeInstanceOf(RobotsDisallowedError);
    expect(h.pageCalls()).toHaveLength(0);
    await expect(pf("https://a.example/ok")).resolves.toBeInstanceOf(Response);
  });

  it("redacts token query values from the disallow error", async () => {
    const h = harness(() => new Response("ok"), new Response("User-agent: *\nDisallow: /v1/\n"));
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now });
    const err = await pf("https://webapi.example/v1/city/events?token=SECRET123&$top=5").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RobotsDisallowedError);
    const e = err as RobotsDisallowedError;
    expect(e.message).not.toContain("SECRET123");
    expect(e.url).not.toContain("SECRET123");
    expect(e.url).toContain("token=REDACTED");
    expect(String(e.stack)).not.toContain("SECRET123");
  });

  it("4xx robots.txt allows all", async () => {
    const h = harness(() => new Response("ok"), new Response("nope", { status: 403 }));
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now });
    expect((await pf("https://a.example/anything")).status).toBe(200);
  });

  it("5xx robots.txt disallows all", async () => {
    const h = harness(() => new Response("ok"), new Response("err", { status: 503 }));
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now });
    await expect(pf("https://a.example/anything")).rejects.toBeInstanceOf(RobotsDisallowedError);
    expect(h.pageCalls()).toHaveLength(0);
  });

  it("network error on robots.txt disallows all", async () => {
    const h = harness(() => new Response("ok"), new Error("ECONNRESET"));
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now });
    await expect(pf("https://a.example/anything")).rejects.toBeInstanceOf(RobotsDisallowedError);
  });

  it("caches robots.txt for ~24h then re-reads it", async () => {
    const h = harness(() => new Response("ok"));
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now });
    await pf("https://a.example/1");
    await pf("https://a.example/2");
    expect(h.calls.filter((c) => c.url.endsWith("/robots.txt"))).toHaveLength(1);
    h.advance(ROBOTS_TTL_MS + 1);
    await pf("https://a.example/3");
    expect(h.calls.filter((c) => c.url.endsWith("/robots.txt"))).toHaveLength(2);
  });

  it("sends conditional headers and turns a 304 into a cached 200 hit", async () => {
    let n = 0;
    const h = harness((_url, init) => {
      n++;
      const hdrs = new Headers(init?.headers);
      if (n === 1) {
        return new Response("agenda v1", {
          status: 200,
          headers: { etag: '"abc"', "last-modified": "Tue, 01 Oct 2024 00:00:00 GMT", "content-type": "text/plain" },
        });
      }
      expect(hdrs.get("if-none-match")).toBe('"abc"');
      expect(hdrs.get("if-modified-since")).toBe("Tue, 01 Oct 2024 00:00:00 GMT");
      return new Response(null, { status: 304 });
    });
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now });
    const first = await pf("https://a.example/agenda");
    expect(await first.text()).toBe("agenda v1");
    expect(first.headers.get("x-noticecheck-cache")).toBeNull();

    const second = await pf("https://a.example/agenda");
    expect(second.status).toBe(200);
    expect(second.headers.get("x-noticecheck-cache")).toBe("hit");
    expect(second.headers.get("content-type")).toBe("text/plain");
    expect(await second.text()).toBe("agenda v1");

    const third = await pf("https://a.example/agenda");
    expect(await third.text()).toBe("agenda v1");
  });

  it("backs off exponentially on 5xx then succeeds", async () => {
    const statuses = [500, 502, 200];
    const h = harness(() => new Response("x", { status: statuses.shift()! }));
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now, minIntervalMs: 0 });
    const res = await pf("https://a.example/x");
    expect(res.status).toBe(200);
    expect(h.pageCalls()).toHaveLength(3);
    expect(h.sleeps).toEqual([1000, 2000]);
  });

  it("honours Retry-After seconds on 429", async () => {
    const statuses = [429, 200];
    const h = harness(
      () => new Response("x", { status: statuses.shift()!, headers: { "retry-after": "30" } }),
    );
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now, minIntervalMs: 0 });
    expect((await pf("https://a.example/x")).status).toBe(200);
    expect(h.sleeps).toEqual([30000]);
  });

  it("caps Retry-After at 300 s", async () => {
    const statuses = [503, 200];
    const h = harness(
      () => new Response("x", { status: statuses.shift()!, headers: { "retry-after": "86400" } }),
    );
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now, minIntervalMs: 0 });
    expect((await pf("https://a.example/x")).status).toBe(200);
    expect(h.sleeps).toEqual([300_000]);
  });

  it("stops after maxAttempts and returns the last response", async () => {
    const h = harness(() => new Response("busy", { status: 503 }));
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now, minIntervalMs: 0 });
    const res = await pf("https://a.example/x");
    expect(res.status).toBe(503);
    expect(h.pageCalls()).toHaveLength(5);
    expect(h.sleeps).toEqual([1000, 2000, 4000, 8000]);
  });

  it("does not retry other 4xx", async () => {
    const h = harness(() => new Response("gone", { status: 404 }));
    const pf = createPoliteFetch({ fetch: h.fetch, sleep: h.sleep, now: h.now });
    expect((await pf("https://a.example/x")).status).toBe(404);
    expect(h.pageCalls()).toHaveLength(1);
  });
});

describe("redactUrl", () => {
  it("replaces token values and leaves other params alone", () => {
    expect(redactUrl("https://webapi.example/v1/c/events?token=abc123&$top=5")).toBe(
      "https://webapi.example/v1/c/events?token=REDACTED&$top=5",
    );
    expect(redactUrl("https://a.example/x?Token=abc")).toContain("Token=REDACTED");
    expect(redactUrl("https://a.example/x?page=2")).toBe("https://a.example/x?page=2");
    expect(redactUrl("not a url?token=abc&x=1")).toBe("not a url?token=REDACTED&x=1");
    expect(redactUrl("https://a.example/x?a=1&token=t1#frag")).toBe("https://a.example/x?a=1&token=REDACTED#frag");
    expect(redactUrl("https://a.example/x?mytoken=keep")).toBe("https://a.example/x?mytoken=keep");
  });
});
