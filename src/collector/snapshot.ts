/**
 * Snapshot capture (spec 9.7, F02): fetch a notice/agenda URL and keep the exact bytes,
 * their SHA-256, the content type, the fetch time and readable text where possible.
 */
import { createHash } from "node:crypto";
import type { FetchLike, Snapshot } from "@/collector/types";
import { createPoliteFetch } from "@/collector/http";

export interface CaptureOptions {
  fetch?: FetchLike;
  now?: () => Date;
}

let sharedFetch: FetchLike | null = null;
/** One polite fetcher per process so per-host spacing and caches are shared. */
function defaultFetch(): FetchLike {
  if (!sharedFetch) sharedFetch = createPoliteFetch();
  return sharedFetch;
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  copy: "©",
  sect: "§",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return m;
      try {
        return String.fromCodePoint(code);
      } catch {
        return m;
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? m;
  });
}

/** HTML -> readable plain text: drop script/style/etc., strip tags, decode entities, collapse whitespace. */
export function htmlToText(html: string): string {
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(stripped)
    .replace(/[\s ]+/g, " ")
    .trim();
}

function charsetOf(contentType: string | null): string {
  const m = contentType?.match(/charset\s*=\s*"?([^";\s]+)"?/i);
  return m?.[1]?.toLowerCase() ?? "utf-8";
}

function decode(bytes: Uint8Array, contentType: string | null): string {
  try {
    return new TextDecoder(charsetOf(contentType)).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function startsWithAscii(bytes: Uint8Array, prefix: string): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) if (bytes[i] !== prefix.charCodeAt(i)) return false;
  return true;
}

export function extractText(bytes: Uint8Array, contentType: string | null): string | null {
  const mime = (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (startsWithAscii(bytes, "%PDF")) return null;
  if (mime === "text/html" || mime === "application/xhtml+xml") {
    return htmlToText(decode(bytes, contentType));
  }
  if (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    mime.endsWith("+xml") ||
    mime.endsWith("+json")
  ) {
    return decode(bytes, contentType).replace(/\r\n?/g, "\n").trim();
  }
  if (mime === "") {
    // No declared type: sniff for HTML, otherwise treat as binary.
    const head = decode(bytes.subarray(0, 512), null).trimStart().toLowerCase();
    if (head.startsWith("<!doctype html") || head.startsWith("<html")) {
      return htmlToText(decode(bytes, null));
    }
  }
  return null;
}

export async function capture(url: string, opts: CaptureOptions = {}): Promise<Snapshot> {
  const doFetch = opts.fetch ?? defaultFetch();
  const now = opts.now ?? (() => new Date());

  const res = await doFetch(url);
  const fetchedAt = now().toISOString();
  if (res.status < 200 || res.status > 299) {
    throw new Error(`capture failed: ${url} returned HTTP ${res.status}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  const contentType = res.headers.get("content-type");
  return {
    url,
    fetchedAt,
    sha256: sha256Hex(bytes),
    contentType,
    bytes,
    text: extractText(bytes, contentType),
  };
}
