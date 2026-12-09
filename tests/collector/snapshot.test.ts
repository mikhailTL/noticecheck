import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { capture, htmlToText } from "@/collector/snapshot";

const fixedNow = () => new Date("2024-10-01T12:00:00.000Z");

function fakeFetch(body: BodyInit | null, init: ResponseInit) {
  const calls: string[] = [];
  const fetch = async (url: string) => {
    calls.push(url);
    return new Response(body, init);
  };
  return { fetch, calls };
}

describe("capture", () => {
  it("keeps exact bytes, sha256, content type, fetchedAt and readable text for HTML", async () => {
    const html =
      '<!doctype html><html><head><title>Agenda</title><style>p{color:red}</style>' +
      '<script>var x = "<p>hidden</p>";</script></head><body><h1>City  Council</h1>' +
      "<p>Item&nbsp;1: Budget &amp; Finance &#8212; &#x41;&lt;B&gt;</p><!-- note --></body></html>";
    const bytes = new TextEncoder().encode(html);
    const { fetch, calls } = fakeFetch(bytes, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });

    const snap = await capture("https://city.example/agenda", { fetch, now: fixedNow });

    expect(calls).toEqual(["https://city.example/agenda"]);
    expect(snap.url).toBe("https://city.example/agenda");
    expect(snap.fetchedAt).toBe("2024-10-01T12:00:00.000Z");
    expect(snap.contentType).toBe("text/html; charset=utf-8");
    expect(Array.from(snap.bytes)).toEqual(Array.from(bytes));
    expect(snap.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(snap.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(snap.text).toBe("Agenda City Council Item 1: Budget & Finance — A<B>");
  });

  it("known-answer SHA-256: bytes \"abc\"", async () => {
    const { fetch } = fakeFetch(new Uint8Array([0x61, 0x62, 0x63]), { status: 200, headers: { "content-type": "text/plain" } });
    const snap = await capture("https://x.example/abc", { fetch, now: fixedNow });
    expect(snap.sha256).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("returns null text for PDFs but still hashes the bytes", async () => {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0xff, 0x00]);
    const { fetch } = fakeFetch(bytes, { status: 200, headers: { "content-type": "application/pdf" } });
    const snap = await capture("https://city.example/a.pdf", { fetch, now: fixedNow });
    expect(snap.text).toBeNull();
    expect(snap.bytes).toHaveLength(bytes.length);
    expect(snap.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
  });

  it("returns null text for unknown binary", async () => {
    const { fetch } = fakeFetch(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { "content-type": "application/octet-stream" },
    });
    expect((await capture("https://x.example/b", { fetch, now: fixedNow })).text).toBeNull();
  });

  it("returns plain text as-is (trimmed)", async () => {
    const { fetch } = fakeFetch("  hello\r\nworld  ", { status: 200, headers: { "content-type": "text/plain" } });
    expect((await capture("https://x.example/t", { fetch, now: fixedNow })).text).toBe("hello\nworld");
  });

  it("hashes of identical bytes match and differ when content changes", async () => {
    const a = await capture("https://x.example/1", { fetch: fakeFetch("v1", { status: 200 }).fetch, now: fixedNow });
    const b = await capture("https://x.example/1", { fetch: fakeFetch("v1", { status: 200 }).fetch, now: fixedNow });
    const c = await capture("https://x.example/1", { fetch: fakeFetch("v2", { status: 200 }).fetch, now: fixedNow });
    expect(a.sha256).toBe(b.sha256);
    expect(a.sha256).not.toBe(c.sha256);
  });

  it("throws on non-2xx", async () => {
    const { fetch } = fakeFetch("missing", { status: 404 });
    await expect(capture("https://x.example/missing", { fetch, now: fixedNow })).rejects.toThrow(/404/);
    const err = fakeFetch("err", { status: 500 });
    await expect(capture("https://x.example/e", { fetch: err.fetch, now: fixedNow })).rejects.toThrow(/500/);
  });
});

describe("htmlToText", () => {
  it("drops noscript and collapses whitespace across lines", () => {
    expect(htmlToText("<div>a\n\n   b</div><noscript>x</noscript><p>c</p>")).toBe("a b c");
  });
});
