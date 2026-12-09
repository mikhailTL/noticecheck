/** Display helpers shared by the public pages. Times are always shown in the body's own time zone. */

export function formatDateTime(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return "Not recorded";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Not recorded";
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(d);
}

export function formatDate(iso: string | null | undefined, timeZone = "UTC"): string {
  if (!iso) return "Not recorded";
  // Plain ISO dates (YYYY-MM-DD) are calendar dates, not instants.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: /^\d{4}-\d{2}-\d{2}$/.test(iso) ? "UTC" : timeZone,
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(d);
}

export function formatHours(h: number | null | undefined): string {
  if (h === null || h === undefined || Number.isNaN(h)) return "unknown";
  const rounded = Math.round(h * 10) / 10;
  return `${rounded} hour${rounded === 1 ? "" : "s"}`;
}

export const MEETING_TYPE_WORDS: Record<string, string> = {
  regular: "Regular meeting",
  special: "Special meeting",
  emergency: "Emergency meeting",
  any: "Meeting",
};

export const STATE_NAMES: Record<string, string> = {
  FL: "Florida",
  CA: "California",
  TX: "Texas",
  MA: "Massachusetts",
  NY: "New York",
};
