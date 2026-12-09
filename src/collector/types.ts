/** Shared collector contracts (spec 9.2, 9.7). Owned by the orchestrator; workers implement against these. */
import type { MeetingType } from "@/types";

/** One meeting as read from a platform, before NoticeCheck adds its own first-seen log.
 * Fields follow City Scrapers' schema where they overlap (spec 9.2). */
export interface MeetingRecord {
  /** Stable id from the source platform, e.g. Legistar EventId as a string. */
  sourceId: string;
  platform: "legistar" | "civicplus";
  bodyName: string;
  title: string;
  /** Meeting start as an absolute ISO instant (converted using the body's tz). */
  start: string;
  meetingType: MeetingType;
  /** Agenda document URL, if one is published yet. */
  agendaUrl: string | null;
  agendaStatus: string | null;
  /** Platform's own "last published" timestamp, informational only (NoticeCheck keeps its own first-seen log). */
  platformLastPublishedUtc: string | null;
  platformLastModifiedUtc: string | null;
  location: string | null;
  sourceUrl: string;
}

export interface Snapshot {
  url: string;
  fetchedAt: string; // ISO
  sha256: string; // lowercase hex of the exact bytes
  contentType: string | null;
  bytes: Uint8Array;
  /** Extracted plain text where possible (HTML stripped); null for binary like PDF. */
  text: string | null;
}

export type ArchiveResult =
  | { ok: true; archiveUrl: string; archiveTime: string }
  | { ok: false; reason: string };

/** Injectable fetch so tests replay fixtures and never hit the network. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
