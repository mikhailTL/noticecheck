/**
 * Internet Archive third-party timestamp (spec 9.2, F03).
 *
 * NOTE (spec 17): the Save Page Now (SPN2) and availability API documentation could not be
 * opened in the spec run (connection reset). The request/response shapes below come from
 * search snippets and are assumptions to verify against a live call:
 *   POST https://web.archive.org/save  (form: url=...)  headers Accept: application/json,
 *        Authorization: LOW <access>:<secret>          -> { url, job_id } or { status:"error", message }
 *   GET  https://web.archive.org/save/status/{job_id}  -> { status: "pending"|"success"|"error",
 *        timestamp: "YYYYMMDDhhmmss", original_url, message? }
 *   GET  https://archive.org/wayback/available?url=... -> { archived_snapshots: { closest:
 *        { available, url, timestamp, status } } }
 *
 * These functions NEVER throw: F03 requires a logged "archive unavailable" note, not a crash.
 */
import type { ArchiveResult, FetchLike } from "@/collector/types";
import { contactFromEnv } from "@/collector/http";

/** Archive requests must never throw (F03), so a missing contact degrades to a bare product token. */
function archiveUserAgent(): string {
  const contact = contactFromEnv();
  return contact ? `NoticeCheck/0.1 (+contact: ${contact})` : "NoticeCheck/0.1";
}

export const SPN_SAVE_URL = "https://web.archive.org/save";
export const SPN_STATUS_URL = "https://web.archive.org/save/status/";
export const AVAILABILITY_URL = "https://archive.org/wayback/available";
/** Growing poll intervals for job status (spec 9.4). */
export const POLL_DELAYS_MS = [5000, 10000, 20000, 40000] as const;

export interface RequestCaptureOptions {
  fetch?: FetchLike;
  accessKey?: string;
  secretKey?: string;
  sleep?: (ms: number) => Promise<void>;
}

export interface LookupCaptureOptions {
  fetch?: FetchLike;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const defaultFetch: FetchLike = (input, init) => globalThis.fetch(input, init);

/** "20240102030405" -> "2024-01-02T03:04:05.000Z"; null if malformed. */
export function waybackTimestampToIso(ts: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(ts);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number) as [number, number, number, number, number, number, number];
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  if (Number.isNaN(date.getTime()) || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString();
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const v: unknown = await res.json();
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function str(v: unknown): string | null {
  return typeof v === "string" && v !== "" ? v : null;
}

export async function requestCapture(url: string, opts: RequestCaptureOptions = {}): Promise<ArchiveResult> {
  try {
    const accessKey = opts.accessKey ?? process.env.ARCHIVE_ORG_ACCESS_KEY;
    const secretKey = opts.secretKey ?? process.env.ARCHIVE_ORG_SECRET_KEY;
    if (!accessKey || !secretKey) return { ok: false, reason: "archive keys not configured" };

    const doFetch = opts.fetch ?? defaultFetch;
    const sleep = opts.sleep ?? defaultSleep;
    const headers = {
      Accept: "application/json",
      Authorization: `LOW ${accessKey}:${secretKey}`,
      "User-Agent": archiveUserAgent(),
    };

    const saveRes = await doFetch(SPN_SAVE_URL, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ url }).toString(),
    });
    const saveBody = await readJson(saveRes);
    if (!saveRes.ok) {
      const msg = str(saveBody?.message) ?? `HTTP ${saveRes.status}`;
      return { ok: false, reason: `save request failed: ${msg}` };
    }
    const jobId = str(saveBody?.job_id);
    if (!jobId) {
      const msg = str(saveBody?.message) ?? "no job_id in response";
      return { ok: false, reason: `save request failed: ${msg}` };
    }

    let lastStatus = "pending";
    for (const delay of POLL_DELAYS_MS) {
      await sleep(delay);
      const statusRes = await doFetch(SPN_STATUS_URL + encodeURIComponent(jobId), { headers });
      const status = await readJson(statusRes);
      if (!statusRes.ok || !status) {
        lastStatus = `HTTP ${statusRes.status}`;
        continue; // transient; try again at the next interval
      }
      lastStatus = str(status.status) ?? "unknown";
      if (lastStatus === "success") {
        const timestamp = str(status.timestamp);
        const archiveTime = timestamp ? waybackTimestampToIso(timestamp) : null;
        if (!timestamp || !archiveTime) {
          return { ok: false, reason: `capture succeeded but timestamp missing or malformed (job ${jobId})` };
        }
        const original = str(status.original_url) ?? url;
        return { ok: true, archiveUrl: `https://web.archive.org/web/${timestamp}/${original}`, archiveTime };
      }
      if (lastStatus === "error") {
        const msg = str(status.message) ?? str(status.status_ext) ?? "unknown error";
        return { ok: false, reason: `capture failed: ${msg} (job ${jobId})` };
      }
    }
    return {
      ok: false,
      reason: `capture not finished after ${POLL_DELAYS_MS.length} polls (last status: ${lastStatus}, job ${jobId})`,
    };
  } catch (err) {
    return { ok: false, reason: `archive unavailable: ${errMessage(err)}` };
  }
}

/** Look up the closest existing Wayback capture of `url` via the availability API. */
export async function lookupCapture(url: string, opts: LookupCaptureOptions = {}): Promise<ArchiveResult> {
  try {
    const doFetch = opts.fetch ?? defaultFetch;
    const res = await doFetch(`${AVAILABILITY_URL}?url=${encodeURIComponent(url)}`, {
      headers: { Accept: "application/json", "User-Agent": archiveUserAgent() },
    });
    if (!res.ok) return { ok: false, reason: `availability lookup failed: HTTP ${res.status}` };
    const body = await readJson(res);
    const snapshots = body?.archived_snapshots;
    const closest =
      snapshots && typeof snapshots === "object"
        ? ((snapshots as Record<string, unknown>).closest as Record<string, unknown> | undefined)
        : undefined;
    if (!closest || closest.available === false) return { ok: false, reason: "no capture found" };
    const archiveUrl = str(closest.url);
    const timestamp = str(closest.timestamp);
    const archiveTime = timestamp ? waybackTimestampToIso(timestamp) : null;
    if (!archiveUrl || !archiveTime) return { ok: false, reason: "availability response missing url or timestamp" };
    return { ok: true, archiveUrl, archiveTime };
  } catch (err) {
    return { ok: false, reason: `archive unavailable: ${errMessage(err)}` };
  }
}
