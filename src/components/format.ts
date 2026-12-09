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

/** Joins words as "a, b and c". */
export function listWords(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

const EXCLUDE_WORDS: Record<string, string> = {
  saturday: "Saturdays",
  sunday: "Sundays",
  legal_holiday: "legal holidays",
};

/** Plain words for a rule's excluded days, e.g. "Saturdays, Sundays and legal holidays". */
export function excludeWords(exclude: readonly string[] | undefined): string {
  return listWords((exclude ?? []).map((e) => EXCLUDE_WORDS[e] ?? e.replace(/_/g, " ")));
}

/** "1 hour", "48 hours", "3 business days", "1 calendar day". */
export function amountWords(value: number, unit: "hours" | "business_days" | "calendar_days"): string {
  const one = value === 1;
  const word =
    unit === "hours" ? (one ? "hour" : "hours") : unit === "business_days" ? (one ? "business day" : "business days") : one ? "calendar day" : "calendar days";
  return `${value} ${word}`;
}

/** UI-side label for deadline reading i of n (the engine's own labels are not shown). */
export function readingWords(i: number, n: number): string {
  return n <= 1 ? "Posting deadline" : `Posting deadline, reading ${i + 1} of ${n}`;
}
