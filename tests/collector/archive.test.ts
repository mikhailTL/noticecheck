import { describe, expect, it } from "vitest";
import { lookupCapture, requestCapture, waybackTimestampToIso } from "@/collector/archive";

interface Call {
  url: string;
  init?: RequestInit;
}

const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });

function scripted(responses: (Response | Error)[]) {
  const calls: Call[] = [];
  const fetch = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error("unexpected extra fetch");
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetch, calls };
}

function fakeSleep() {
  const sleeps: number[] = [];
  return { sleeps, sleep: async (ms: number) => void sleeps.push(ms) };
}

const keys = { accessKey: "AK", secretKey: "SK" };
const target = "https://city.example/agenda/1";

describe("requestCapture", () => {
  it("posts to SPN, polls with growing intervals, and returns archive url and time", async () => {
    const { fetch, calls } = scripted([
      json({ url: target, job_id: "spn2-abc" }),
      json({ status: "pending" }),
      json({ status: "success", timestamp: "20241001123456", original_url: target }),
    ]);
    const { sleep, sleeps } = fakeSleep();

    const res = await requestCapture(target, { fetch, sleep, ...keys });

    expect(res).toEqual({
      ok: true,
      archiveUrl: `https://web.archive.org/web/20241001123456/${target}`,
      archiveTime: "2024-10-01T12:34:56.000Z",
    });
    expect(sleeps).toEqual([5000, 10000]);

    const save = calls[0]!;
    expect(save.url).toBe("https://web.archive.org/save");
    expect(save.init?.method).toBe("POST");
    const h = new Headers(save.init?.headers);
    expect(h.get("accept")).toBe("application/json");
    expect(h.get("authorization")).toBe("LOW AK:SK");
    expect(new URLSearchParams(String(save.init?.body)).get("url")).toBe(target);
    expect(calls[1]!.url).toBe("https://web.archive.org/save/status/spn2-abc");
  });

  it("returns not-configured when keys are missing (env empty)", async () => {
    const prevA = process.env.ARCHIVE_ORG_ACCESS_KEY;
    const prevS = process.env.ARCHIVE_ORG_SECRET_KEY;
    delete process.env.ARCHIVE_ORG_ACCESS_KEY;
    delete process.env.ARCHIVE_ORG_SECRET_KEY;
    try {
      const { fetch, calls } = scripted([]);
      expect(await requestCapture(target, { fetch })).toEqual({ ok: false, reason: "archive keys not configured" });
      expect(calls).toHaveLength(0);
    } finally {
      if (prevA !== undefined) process.env.ARCHIVE_ORG_ACCESS_KEY = prevA;
      if (prevS !== undefined) process.env.ARCHIVE_ORG_SECRET_KEY = prevS;
    }
  });

  it("reads keys from env by default", async () => {
    const prevA = process.env.ARCHIVE_ORG_ACCESS_KEY;
    const prevS = process.env.ARCHIVE_ORG_SECRET_KEY;
    process.env.ARCHIVE_ORG_ACCESS_KEY = "EA";
    process.env.ARCHIVE_ORG_SECRET_KEY = "ES";
    try {
      const { fetch, calls } = scripted([json({ message: "nope" }, 401)]);
      const res = await requestCapture(target, { fetch, sleep: fakeSleep().sleep });
      expect(res.ok).toBe(false);
      expect(new Headers(calls[0]!.init?.headers).get("authorization")).toBe("LOW EA:ES");
    } finally {
      if (prevA === undefined) delete process.env.ARCHIVE_ORG_ACCESS_KEY;
      else process.env.ARCHIVE_ORG_ACCESS_KEY = prevA;
      if (prevS === undefined) delete process.env.ARCHIVE_ORG_SECRET_KEY;
      else process.env.ARCHIVE_ORG_SECRET_KEY = prevS;
    }
  });

  it("never throws on network error", async () => {
    const { fetch } = scripted([new Error("connection reset")]);
    const res = await requestCapture(target, { fetch, sleep: fakeSleep().sleep, ...keys });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toMatch(/connection reset/);
  });

  it("reports a job error", async () => {
    const { fetch } = scripted([
      json({ job_id: "j1" }),
      json({ status: "error", message: "Live page is not available: 404" }),
    ]);
    const res = await requestCapture(target, { fetch, sleep: fakeSleep().sleep, ...keys });
    expect(res).toEqual({ ok: false, reason: "capture failed: Live page is not available: 404 (job j1)" });
  });

  it("reports a missing job_id", async () => {
    const { fetch } = scripted([json({ message: "You have already reached the limit" })]);
    const res = await requestCapture(target, { fetch, sleep: fakeSleep().sleep, ...keys });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toMatch(/limit/);
  });

  it("gives up after polls at 5, 10, 20 and 40 s", async () => {
    const { fetch, calls } = scripted([
      json({ job_id: "j2" }),
      json({ status: "pending" }),
      new Response("bad gateway", { status: 502 }),
      json({ status: "pending" }),
      json({ status: "pending" }),
    ]);
    const { sleep, sleeps } = fakeSleep();
    const res = await requestCapture(target, { fetch, sleep, ...keys });
    expect(sleeps).toEqual([5000, 10000, 20000, 40000]);
    expect(calls).toHaveLength(5);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toMatch(/not finished after 4 polls/);
  });

  it("never throws on malformed JSON", async () => {
    const { fetch } = scripted([new Response("<html>oops</html>", { status: 200 })]);
    const res = await requestCapture(target, { fetch, sleep: fakeSleep().sleep, ...keys });
    expect(res.ok).toBe(false);
  });
});

describe("lookupCapture", () => {
  it("returns the closest capture", async () => {
    const { fetch, calls } = scripted([
      json({
        url: target,
        archived_snapshots: {
          closest: {
            available: true,
            url: `http://web.archive.org/web/20240102030405/${target}`,
            timestamp: "20240102030405",
            status: "200",
          },
        },
      }),
    ]);
    const res = await lookupCapture(target, { fetch });
    expect(calls[0]!.url).toBe(`https://archive.org/wayback/available?url=${encodeURIComponent(target)}`);
    expect(res).toEqual({
      ok: true,
      archiveUrl: `http://web.archive.org/web/20240102030405/${target}`,
      archiveTime: "2024-01-02T03:04:05.000Z",
    });
  });

  it("returns ok:false when nothing archived", async () => {
    const { fetch } = scripted([json({ url: target, archived_snapshots: {} })]);
    expect(await lookupCapture(target, { fetch })).toEqual({ ok: false, reason: "no capture found" });
  });

  it("never throws", async () => {
    const { fetch } = scripted([new Error("boom")]);
    const res = await lookupCapture(target, { fetch });
    expect(res.ok).toBe(false);
  });
});

describe("waybackTimestampToIso", () => {
  it("parses valid and rejects malformed", () => {
    expect(waybackTimestampToIso("20241231235959")).toBe("2024-12-31T23:59:59.000Z");
    expect(waybackTimestampToIso("2024")).toBeNull();
    expect(waybackTimestampToIso("20241332000000")).toBeNull();
  });
});
