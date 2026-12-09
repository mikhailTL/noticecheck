/**
 * Polite HTTP layer for the collector (spec 9.4 collection rules).
 *
 * - At most one request per host every `minIntervalMs` (default 5 s), counted across
 *   robots.txt fetches, retries and concurrent callers.
 * - Named User-Agent with a contact address (env NOTICECHECK_CONTACT); creating a polite
 *   fetch without either `userAgent` or that env var throws MissingContactError.
 * - robots.txt per host, re-read after 24 h, per RFC 9309:
 *   2xx -> parse; 4xx -> allow all; 5xx / network error -> disallow all.
 * - ETag / Last-Modified conditional requests; a 304 is turned back into a 200 carrying
 *   the cached body and `x-noticecheck-cache: hit`.
 * - Exponential backoff on 429 and 5xx (Retry-After seconds honoured, capped at 300 s), at most
 *   `maxAttempts` attempts in total, after which the last response is returned.
 */
import type { FetchLike } from "@/collector/types";

export const ROBOTS_TTL_MS = 24 * 60 * 60 * 1000;
export const CACHE_HIT_HEADER = "x-noticecheck-cache";
const BACKOFF_BASE_MS = 1000;
/** A server-sent Retry-After is honoured up to this many seconds. */
export const MAX_RETRY_AFTER_S = 300;

const SECRET_PARAM_RE =
  /([?&](?:token|access[_-]?token|api[_-]?key|key|secret|password|sig|signature)=)[^&#]*/gi;

/**
 * Replace the values of credential-like query parameters (e.g. Legistar `?token=`) with
 * REDACTED. String-level, so the rest of the URL is kept byte-for-byte (no re-encoding).
 */
export function redactUrl(input: string): string {
  return input.replace(SECRET_PARAM_RE, "$1REDACTED");
}

export class RobotsDisallowedError extends Error {
  /** Redacted: credential-like query values are replaced so the error is safe to log. */
  readonly url: string;
  constructor(url: string, reason: string) {
    const safe = redactUrl(url);
    super(`robots.txt disallows ${safe} (${reason})`);
    this.name = "RobotsDisallowedError";
    this.url = safe;
  }
}

export interface PoliteFetchOptions {
  fetch?: FetchLike;
  userAgent?: string;
  minIntervalMs?: number;
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export class MissingContactError extends Error {
  constructor() {
    super(
      "NOTICECHECK_CONTACT is not set: spec 9.4 requires a contact address in the User-Agent. " +
        "Set NOTICECHECK_CONTACT (e.g. an email or URL) or pass userAgent to createPoliteFetch().",
    );
    this.name = "MissingContactError";
  }
}

/** The contact from NOTICECHECK_CONTACT, or null when unset/blank. */
export function contactFromEnv(): string | null {
  return process.env.NOTICECHECK_CONTACT?.trim() || null;
}

/** Named User-Agent with contact. Throws MissingContactError when NOTICECHECK_CONTACT is unset. */
export function defaultUserAgent(): string {
  const contact = contactFromEnv();
  if (!contact) throw new MissingContactError();
  return `NoticeCheck/0.1 (+contact: ${contact})`;
}

// ---------------------------------------------------------------------------
// robots.txt (RFC 9309)
// ---------------------------------------------------------------------------

interface RobotsRule {
  allow: boolean;
  pattern: string;
}

export type RobotsPolicy =
  | { kind: "allow-all"; reason: string }
  | { kind: "disallow-all"; reason: string }
  | { kind: "rules"; rules: RobotsRule[] };

/** Parse robots.txt and return the rules that apply to `agentToken` (falls back to "*"). */
export function parseRobots(text: string, agentToken = "noticecheck"): RobotsRule[] {
  const token = agentToken.toLowerCase();
  const groups: { agents: string[]; rules: RobotsRule[] }[] = [];
  let current: { agents: string[]; rules: RobotsRule[] } | null = null;
  let lastWasAgent = false;

  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === "allow" || key === "disallow") {
      lastWasAgent = false;
      if (!current) continue; // rules before any user-agent line are ignored
      // An empty Disallow means "nothing disallowed"; an empty Allow is meaningless.
      if (value === "") continue;
      current.rules.push({ allow: key === "allow", pattern: value });
    } else {
      // Other records (sitemap, crawl-delay, ...) do not end a group's user-agent run
      // in RFC 9309 terms, but they are not rules either.
      lastWasAgent = false;
    }
  }

  const matchesToken = (agent: string) => {
    // Product token match, case-insensitive; tolerate "NoticeCheck/0.1" style lines.
    const product = agent.split(/[\/\s]/)[0] ?? "";
    return product === token;
  };
  const specific = groups.filter((g) => g.agents.some(matchesToken));
  const chosen = specific.length > 0 ? specific : groups.filter((g) => g.agents.includes("*"));
  return chosen.flatMap((g) => g.rules);
}

function patternToRegExp(pattern: string): RegExp {
  let anchored = false;
  let p = pattern;
  if (p.endsWith("$")) {
    anchored = true;
    p = p.slice(0, -1);
  }
  const body = p
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp("^" + body + (anchored ? "$" : ""));
}

function normalisePercent(s: string): string {
  // Compare with percent-escapes upper-cased so "%2f" and "%2F" match each other.
  return s.replace(/%[0-9a-fA-F]{2}/g, (m) => m.toUpperCase());
}

/** Longest-match evaluation; on a tie Allow wins (RFC 9309 2.2.2). */
export function isAllowedByRules(rules: RobotsRule[], pathAndQuery: string): boolean {
  const target = normalisePercent(pathAndQuery);
  let best: RobotsRule | null = null;
  for (const rule of rules) {
    if (!patternToRegExp(normalisePercent(rule.pattern)).test(target)) continue;
    if (
      !best ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow && !best.allow)
    ) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}

export function isAllowed(policy: RobotsPolicy, url: URL): boolean {
  if (url.pathname === "/robots.txt") return true;
  if (policy.kind === "allow-all") return true;
  if (policy.kind === "disallow-all") return false;
  return isAllowedByRules(policy.rules, url.pathname + url.search);
}

// ---------------------------------------------------------------------------
// Polite fetch
// ---------------------------------------------------------------------------

interface CachedEntry {
  etag: string | null;
  lastModified: string | null;
  body: ArrayBuffer;
  headers: [string, string][];
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function parseRetryAfterMs(value: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Math.min(Number(trimmed), MAX_RETRY_AFTER_S) * 1000;
  return null; // HTTP-date form not used; fall back to exponential backoff
}

function shouldRetry(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

export function createPoliteFetch(opts: PoliteFetchOptions = {}): FetchLike {
  const baseFetch: FetchLike = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const userAgent = opts.userAgent ?? defaultUserAgent();
  const minIntervalMs = opts.minIntervalMs ?? 5000;
  const maxAttempts = Math.max(1, opts.maxAttempts ?? 5);
  const sleep = opts.sleep ?? defaultSleep;
  const now = opts.now ?? (() => Date.now());

  /** host -> earliest time the next request to it may start (reservation-based, so concurrent callers queue). */
  const nextSlot = new Map<string, number>();
  const robots = new Map<string, { fetchedAt: number; policy: Promise<RobotsPolicy> }>();
  const cache = new Map<string, CachedEntry>();

  async function waitForSlot(host: string): Promise<void> {
    const t = now();
    const slot = Math.max(t, nextSlot.get(host) ?? -Infinity);
    nextSlot.set(host, slot + minIntervalMs);
    const wait = slot - t;
    if (wait > 0) await sleep(wait);
  }

  async function spacedFetch(url: URL, init: RequestInit): Promise<Response> {
    await waitForSlot(url.host);
    return baseFetch(url.toString(), init);
  }

  async function loadRobots(origin: URL): Promise<RobotsPolicy> {
    const robotsUrl = new URL("/robots.txt", origin);
    let res: Response;
    try {
      res = await spacedFetch(robotsUrl, { headers: { "User-Agent": userAgent } });
    } catch (err) {
      return { kind: "disallow-all", reason: `robots.txt unreachable: ${String(err)}` };
    }
    if (res.status >= 200 && res.status < 300) {
      try {
        return { kind: "rules", rules: parseRobots(await res.text()) };
      } catch (err) {
        return { kind: "disallow-all", reason: `robots.txt unreadable: ${String(err)}` };
      }
    }
    if (res.status >= 400 && res.status < 500) {
      return { kind: "allow-all", reason: `robots.txt ${res.status}` };
    }
    // 5xx (and anything odd, e.g. an unfollowed 3xx) -> assume complete disallow.
    return { kind: "disallow-all", reason: `robots.txt ${res.status}` };
  }

  function getRobots(url: URL): Promise<RobotsPolicy> {
    const key = `${url.protocol}//${url.host}`;
    const cached = robots.get(key);
    if (cached && now() - cached.fetchedAt < ROBOTS_TTL_MS) return cached.policy;
    const policy = loadRobots(url);
    robots.set(key, { fetchedAt: now(), policy });
    return policy;
  }

  return async function politeFetch(input: string, init?: RequestInit): Promise<Response> {
    const url = new URL(input);
    const policy = await getRobots(url);
    if (!isAllowed(policy, url)) {
      const reason = policy.kind === "rules" ? "matching Disallow rule" : policy.reason;
      throw new RobotsDisallowedError(url.toString(), reason);
    }

    const method = (init?.method ?? "GET").toUpperCase();
    const cacheable = method === "GET";
    const headers = new Headers(init?.headers);
    if (!headers.has("user-agent")) headers.set("User-Agent", userAgent);

    const key = url.toString();
    const entry = cacheable ? cache.get(key) : undefined;
    if (entry) {
      if (entry.etag && !headers.has("if-none-match")) headers.set("If-None-Match", entry.etag);
      if (entry.lastModified && !headers.has("if-modified-since")) {
        headers.set("If-Modified-Since", entry.lastModified);
      }
    }

    let res: Response | undefined;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      res = await spacedFetch(url, { ...init, headers });
      if (!shouldRetry(res.status) || attempt === maxAttempts) break;
      const delay =
        parseRetryAfterMs(res.headers.get("retry-after")) ?? BACKOFF_BASE_MS * 2 ** (attempt - 1);
      // Drain the body so the connection can be reused.
      await res.arrayBuffer().catch(() => undefined);
      await sleep(delay);
    }
    const final = res as Response;

    if (final.status === 304 && entry) {
      const out = new Headers(entry.headers);
      out.set(CACHE_HIT_HEADER, "hit");
      return new Response(entry.body.slice(0), { status: 200, headers: out });
    }

    if (cacheable && final.status === 200) {
      const etag = final.headers.get("etag");
      const lastModified = final.headers.get("last-modified");
      if (etag || lastModified) {
        const body = await final.clone().arrayBuffer();
        cache.set(key, { etag, lastModified, body, headers: [...final.headers.entries()] });
      }
    }
    return final;
  };
}
