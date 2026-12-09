/**
 * Wall-clock helpers that do not depend on the machine's own time zone.
 *
 * A "wall date" is a Date whose UTC fields hold the local wall-clock time in
 * some IANA zone (e.g. 2026-03-09T19:00Z means "7:00 PM local"). It is never
 * an instant; convert with toInstant() before comparing with real times.
 *
 * Why: date-fns-tz's toZonedTime() returns a Date whose *system-local* fields
 * hold the zone's wall time, so reading getUTC*() off it is wrong on any
 * machine not set to UTC. These helpers avoid that trap entirely.
 */
import { fromZonedTime } from "date-fns-tz";

const DAY_MS = 24 * 60 * 60 * 1000;

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

/** Instant -> wall date in `tz`. */
export function toWall(instant: Date, tz: string): Date {
  const parts: Record<string, number> = {};
  for (const p of fmt(tz).formatToParts(instant)) {
    if (p.type !== "literal") parts[p.type] = Number(p.value);
  }
  return new Date(
    Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!, instant.getUTCMilliseconds()),
  );
}

/** Wall date in `tz` -> instant. Nonexistent DST-gap times resolve forward per date-fns-tz. */
export function toInstant(wall: Date, tz: string): Date {
  return fromZonedTime(wall.toISOString().slice(0, 23), tz);
}

export function startOfWallDay(wall: Date): Date {
  return new Date(Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate()));
}

export function addWallDays(wall: Date, days: number): Date {
  return new Date(wall.getTime() + days * DAY_MS);
}

export { DAY_MS };
