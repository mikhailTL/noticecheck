/**
 * Legistar Web API adapter (spec 9.2, 9.7).
 *
 * Reads `https://webapi.legistar.com/v1/{client}/events` with OData paging and
 * maps each event to a MeetingRecord. Politeness (rate limit, robots, retries,
 * caching; spec 9.4) is NOT done here: callers MUST pass a polite fetch in `opts.fetch`
 * (there is deliberately no default, so a forgotten fetch cannot bypass politeness).
 * The client token never appears in thrown errors or warnings (see redactUrl).
 *
 * Times: Legistar gives EventDate as a local midnight ("2026-03-16T00:00:00")
 * and EventTime as a local clock string ("7:00 PM"). Both are wall-clock in the
 * body's zone, so they are combined as a wall date and converted with the
 * wallclock helpers; the machine's own zone is never consulted.
 */
import { z } from "zod";
import type { FetchLike, MeetingRecord } from "@/collector/types";
import type { MeetingType } from "@/types";
import { toInstant, toWall } from "@/rules/wallclock";

export const LEGISTAR_BASE = "https://webapi.legistar.com/v1";
export const LEGISTAR_MAX_TOP = 1000;
/** Hard cap on pages per call; a server that ignores $skip would otherwise loop forever. */
export const LEGISTAR_MAX_PAGES = 50;

/** Replaces the value of any `token=` query parameter with REDACTED. */
export function redactUrl(url: string): string {
  return url.replace(/([?&]token=)[^&#]*/gi, "$1REDACTED");
}

/** Redacts URL tokens plus any raw or URL-encoded occurrence of `token` in free text (e.g. a fetch error message). */
function redactText(text: string, token?: string): string {
  let out = redactUrl(text);
  if (token) {
    for (const form of new Set([token, encodeURIComponent(token)])) {
      out = out.split(form).join("REDACTED");
    }
  }
  return out;
}

export interface FetchEventsOptions {
  /** IANA zone of the body, e.g. "America/New_York". */
  tz: string;
  /** Injected fetch: pass politeFetch in production. Required, no global-fetch fallback. */
  fetch: FetchLike;
  /** Client token for clients that require `?token=`. */
  token?: string;
  /** Page size for `$top`; clamped to 1..1000. Default 1000. */
  pageSize?: number;
  /** Receives a message for each event skipped (e.g. unparseable time). */
  onWarning?: (message: string) => void;
}

const nullableString = z.string().nullable().optional();

export const legistarEventSchema = z
  .object({
    EventId: z.number().int(),
    EventBodyName: z.string(),
    EventDate: z.string(),
    EventTime: nullableString,
    EventAgendaFile: nullableString,
    EventAgendaStatusName: nullableString,
    EventAgendaLastPublishedUTC: nullableString,
    EventLastModifiedUtc: nullableString,
    EventLocation: nullableString,
    EventInSiteURL: nullableString,
    EventComment: nullableString,
  })
  .passthrough();

export type LegistarEvent = z.infer<typeof legistarEventSchema>;

const pageSchema = z.array(legistarEventSchema);

/** Calendar date (YYYY-MM-DD) of `since` as seen in `tz`. */
function wallDateString(since: Date, tz: string): string {
  return toWall(since, tz).toISOString().slice(0, 10);
}

/** Builds the exact request URL for one page. Exported for tests and logging. */
export function buildEventsUrl(
  client: string,
  sinceDate: string,
  top: number,
  skip: number,
  token?: string,
): string {
  const parts = [
    `$filter=${encodeURIComponent(`EventDate ge datetime'${sinceDate}'`)}`,
    `$orderby=EventDate`,
    `$top=${top}`,
    `$skip=${skip}`,
  ];
  if (token) parts.push(`token=${encodeURIComponent(token)}`);
  return `${LEGISTAR_BASE}/${encodeURIComponent(client)}/events?${parts.join("&")}`;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T00:00:00(?:\.0+)?)?$/;
const TIME_12_RE = /^(\d{1,2}):(\d{2})\s*([AaPp])\.?\s*[Mm]\.?$/;
const TIME_24_RE = /^(\d{1,2}):(\d{2})$/;

/** Parses "7:00 PM" / "10:30 a.m." / "19:00" to minutes after midnight, or null. */
export function parseEventTime(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = raw.trim();
  let m = TIME_12_RE.exec(s);
  if (m) {
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 1 || h > 12 || min > 59) return null;
    const pm = m[3]!.toLowerCase() === "p";
    return ((h % 12) + (pm ? 12 : 0)) * 60 + min;
  }
  m = TIME_24_RE.exec(s);
  if (m) {
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h > 23 || min > 59) return null;
    return h * 60 + min;
  }
  return null;
}

/** EventDate + EventTime (both local to `tz`) -> absolute ISO instant, or null. */
export function toStartInstant(eventDate: string, eventTime: string | null | undefined, tz: string): string | null {
  const d = DATE_RE.exec(eventDate.trim());
  if (!d) return null;
  const minutes = parseEventTime(eventTime);
  if (minutes === null) return null;
  const y = Number(d[1]);
  const mo = Number(d[2]);
  const day = Number(d[3]);
  const wall = new Date(Date.UTC(y, mo - 1, day, Math.floor(minutes / 60), minutes % 60));
  // Reject impossible dates like 2026-02-30 that Date.UTC would roll over.
  if (wall.getUTCFullYear() !== y || wall.getUTCMonth() !== mo - 1 || wall.getUTCDate() !== day) return null;
  return toInstant(wall, tz).toISOString();
}

/**
 * Meeting kind from the body name and EventComment.
 *
 * Rule: only a phrase that names the *meeting kind* counts, never the bare word.
 * - emergency: "emergency meeting" / "emergency session"
 * - special:   "special meeting" / "special session" / "special called" (e.g. "Special Called Meeting")
 * The phrases are matched in both the body name and the comment, because some
 * clients file one-off meetings under a body named like "City Council - Emergency Session".
 * A body whose name merely contains the word ("Special Events Committee",
 * "Emergency Management Advisory Board") stays "regular". Emergency wins over special.
 */
const EMERGENCY_RE = /\bemergency\s+(meeting|session)\b/i;
const SPECIAL_RE = /\bspecial\s+(meeting|session|called)\b/i;

export function classifyMeetingType(bodyName: string, comment?: string | null): MeetingType {
  const text = `${bodyName}\n${comment ?? ""}`;
  if (EMERGENCY_RE.test(text)) return "emergency";
  if (SPECIAL_RE.test(text)) return "special";
  return "regular";
}

const NO_ZONE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;
const WITH_ZONE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * Legistar's *UTC fields arrive without a zone ("2026-01-08T21:15:00.000").
 * Treat a zoneless value as UTC and return ISO with "Z"; a value that already has
 * a zone is converted to UTC. Null/blank/unparseable -> null (the field is informational).
 */
export function normalizeUtc(raw: string | null | undefined): string | null {
  const v = blankToNull(raw);
  if (v === null) return null;
  let candidate: string;
  if (NO_ZONE_RE.test(v)) candidate = `${v}Z`;
  else if (WITH_ZONE_RE.test(v)) candidate = v;
  else return null;
  const d = new Date(candidate);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function blankToNull(v: string | null | undefined): string | null {
  if (v === undefined || v === null) return null;
  const t = v.trim();
  return t === "" ? null : t;
}

/** Maps one validated event, or returns a reason string when it must be skipped. */
export function mapEvent(client: string, ev: LegistarEvent, tz: string): MeetingRecord | string {
  const start = toStartInstant(ev.EventDate, ev.EventTime, tz);
  if (start === null) {
    return `Legistar ${client} event ${ev.EventId}: skipped, cannot parse date/time ` +
      `(EventDate=${JSON.stringify(ev.EventDate)}, EventTime=${JSON.stringify(ev.EventTime ?? null)})`;
  }
  const bodyName = ev.EventBodyName.trim();
  const comment = blankToNull(ev.EventComment);
  return {
    sourceId: String(ev.EventId),
    platform: "legistar",
    bodyName,
    title: comment ? `${bodyName}: ${comment}` : bodyName,
    start,
    meetingType: classifyMeetingType(bodyName, comment),
    agendaUrl: blankToNull(ev.EventAgendaFile),
    agendaStatus: blankToNull(ev.EventAgendaStatusName),
    platformLastPublishedUtc: normalizeUtc(ev.EventAgendaLastPublishedUTC),
    platformLastModifiedUtc: normalizeUtc(ev.EventLastModifiedUtc),
    location: blankToNull(ev.EventLocation),
    sourceUrl:
      blankToNull(ev.EventInSiteURL) ??
      `${LEGISTAR_BASE}/${encodeURIComponent(client)}/events/${ev.EventId}`,
  };
}

/**
 * Fetches every event on or after `since` (by local calendar date in opts.tz),
 * paging with $top/$skip until a short page. Events whose time cannot be
 * parsed are skipped and reported through opts.onWarning; a malformed page
 * (non-JSON, not an array, or an event missing required fields) throws.
 */
export async function fetchEvents(client: string, since: Date, opts: FetchEventsOptions): Promise<MeetingRecord[]> {
  const doFetch = opts.fetch;
  const top = Math.max(1, Math.min(LEGISTAR_MAX_TOP, Math.floor(opts.pageSize ?? LEGISTAR_MAX_TOP)));
  const sinceDate = wallDateString(since, opts.tz);
  const out: MeetingRecord[] = [];
  const seen = new Set<string>();

  for (let page = 0; ; page++) {
    const skip = page * top;
    const url = buildEventsUrl(client, sinceDate, top, skip, opts.token);
    const safeUrl = redactUrl(url);
    if (page >= LEGISTAR_MAX_PAGES) {
      throw new Error(
        `Legistar ${client}: exceeded ${LEGISTAR_MAX_PAGES} pages at $top=${top} without a short page ` +
          `(next would be ${safeUrl}); the server may be ignoring $skip`,
      );
    }
    let res: Response;
    try {
      res = await doFetch(url, { headers: { Accept: "application/json" } });
    } catch (e) {
      throw new Error(`Legistar ${client}: request failed for ${safeUrl}: ${redactText(String((e as Error)?.message ?? e), opts.token)}`);
    }
    if (!res.ok) {
      throw new Error(`Legistar ${client}: HTTP ${res.status} for ${safeUrl}`);
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch (e) {
      throw new Error(`Legistar ${client}: response is not valid JSON for ${safeUrl}: ${redactText((e as Error).message, opts.token)}`);
    }
    const parsed = pageSchema.safeParse(body);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .slice(0, 5)
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ");
      throw new Error(`Legistar ${client}: malformed events page at $skip=${skip} (${safeUrl}): ${issues}`);
    }
    for (const ev of parsed.data) {
      const mapped = mapEvent(client, ev, opts.tz);
      if (typeof mapped === "string") {
        opts.onWarning?.(mapped);
        continue;
      }
      // Paging over a changing list can repeat an event; keep the first copy.
      if (seen.has(mapped.sourceId)) continue;
      seen.add(mapped.sourceId);
      out.push(mapped);
    }
    if (parsed.data.length < top) break;
  }
  return out;
}
