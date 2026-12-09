/**
 * Evidence card (spec F08). Renders all eight evidence fields, each with a
 * stable data-field attribute so tests can confirm none is missing:
 *   rule, posting-window, snapshots, hash, archive, ai-note, confidence, rule-last-verified
 * Plus the physical-posting caveat and "Not legal advice".
 */
import * as React from "react";
import type { CheckResult, Notice } from "@/types";
import { PHYSICAL_POSTING_NOTE } from "@/rules/evaluate";
import { Badge } from "./Badge";
import { formatDate, formatDateTime, formatHours, readingWords } from "./format";

export const EVIDENCE_FIELDS = [
  "rule",
  "posting-window",
  "snapshots",
  "hash",
  "archive",
  "ai-note",
  "confidence",
  "rule-last-verified",
] as const;

export type EvidenceField = (typeof EVIDENCE_FIELDS)[number];

/** Returns the evidence fields missing from rendered card HTML (empty when complete). */
export function findMissingEvidenceFields(html: string): EvidenceField[] {
  return EVIDENCE_FIELDS.filter((f) => !html.includes(`data-field="${f}"`));
}

export interface EvidenceCardProps {
  check: CheckResult;
  /** The notice version the check was run on. */
  notice: Notice;
  /** Every saved version of the notice for this meeting (the snapshots). */
  snapshots: Notice[];
  /** The body's IANA time zone; all times are shown in it. */
  timeZone: string;
  /** The AI reader's note, if an AI check was part of this flag. */
  aiNote?: string | null;
}

interface ReadingLike {
  label?: string;
  deadline?: string;
}

function readDetails(check: CheckResult) {
  const d = check.details as Record<string, unknown>;
  const readings = Array.isArray(d.readings) ? (d.readings as ReadingLike[]) : [];
  const hours = (d.noticeHours ?? {}) as { atLeast?: number; atMost?: number | null };
  return {
    reason: typeof d.reason === "string" ? d.reason : undefined,
    readings,
    hours,
    physicalPostingNote: typeof d.physicalPostingNote === "string" ? d.physicalPostingNote : PHYSICAL_POSTING_NOTE,
  };
}

function confidenceText(check: CheckResult): string {
  if (check.confidence) {
    const word = check.confidence.charAt(0).toUpperCase() + check.confidence.slice(1);
    return `${word} (from the AI reader${check.model ? `, model ${check.model}` : ""})`;
  }
  if (check.kind === "timing") {
    return "Not applicable: this result comes from fixed date arithmetic, not from AI, so there is no AI confidence score.";
  }
  return "Not given";
}

export function EvidenceCard({ check, notice, snapshots, timeZone, aiNote }: EvidenceCardProps) {
  const { reason, readings, hours, physicalPostingNote } = readDetails(check);
  const sortedSnapshots = [...snapshots].sort((a, b) => a.version - b.version);

  return (
    <section className="card evidence-card" aria-labelledby={`evidence-${check.id}`} data-evidence-card="">
      <h2 id={`evidence-${check.id}`}>Evidence</h2>
      <p>
        <Badge result={check.result} label={check.kind === "timing" ? "Timing" : check.kind === "clarity" ? "Clarity" : "Closed session"} />
      </p>
      {reason ? <p>{reason}</p> : null}

      <dl className="facts">
        <dt>Rule</dt>
        <dd data-field="rule">
          {check.ruleCiteUrl ? (
            <a href={check.ruleCiteUrl} rel="noopener noreferrer">
              {check.ruleCite}
            </a>
          ) : (
            <>
              {check.ruleCite} <span className="muted">(no link on file)</span>
            </>
          )}
          {readings.length > 0 ? (
            <ul>
              {readings.map((r, i) => (
                <li key={i}>
                  {readingWords(i, readings.length)}: {formatDateTime(r.deadline, timeZone)}
                </li>
              ))}
            </ul>
          ) : null}
        </dd>

        <dt>Posting window</dt>
        <dd data-field="posting-window">
          The notice went up after {formatDateTime(notice.lastSeenAbsent, timeZone)} (last check it was not online) and by{" "}
          {formatDateTime(notice.firstSeen, timeZone)} (first check it was online).
          {typeof hours.atLeast === "number" && !Number.isNaN(hours.atLeast) ? (
            <>
              {" "}
              That gives between {formatHours(hours.atLeast)} and{" "}
              {hours.atMost === null || hours.atMost === undefined ? "an unknown number of hours" : formatHours(hours.atMost)}{" "}
              of notice before the meeting, counting every hour.
            </>
          ) : null}
        </dd>

        <dt>Snapshots</dt>
        <dd data-field="snapshots">
          {sortedSnapshots.length === 0 ? (
            "No snapshots saved."
          ) : (
            <ul>
              {sortedSnapshots.map((s) => (
                <li key={s.id}>
                  Version {s.version}, first seen {formatDateTime(s.firstSeen, timeZone)}:{" "}
                  <a href={s.url} rel="noopener noreferrer">
                    source page
                  </a>
                  {s.id === notice.id ? " (the version checked)" : ""}
                </li>
              ))}
            </ul>
          )}
        </dd>

        <dt>SHA-256 hash</dt>
        <dd data-field="hash">
          <span className="hash">{notice.sha256 || "No hash recorded"}</span>
        </dd>

        <dt>Archive copy</dt>
        <dd data-field="archive">
          {notice.archiveUrl ? (
            <>
              <a href={notice.archiveUrl} rel="noopener noreferrer">
                Archived copy
              </a>
              {notice.archiveTime ? `, captured ${formatDateTime(notice.archiveTime, timeZone)}` : ""}
            </>
          ) : (
            "Not archived: no outside archive copy was saved for this version."
          )}
        </dd>

        <dt>AI note</dt>
        <dd data-field="ai-note">
          {aiNote ? (
            <blockquote>{aiNote}</blockquote>
          ) : check.kind === "timing" ? (
            "No AI note: AI was not used for this check."
          ) : (
            "No AI note: the AI reader gave no note for this check."
          )}
        </dd>

        <dt>Confidence</dt>
        <dd data-field="confidence">{confidenceText(check)}</dd>

        <dt>Rule last verified</dt>
        <dd data-field="rule-last-verified">{formatDate(check.ruleLastVerified)}</dd>
      </dl>

      <div className="caveat">
        <p data-caveat="physical-posting">{physicalPostingNote}</p>
        <p>
          <strong>Not legal advice.</strong> This card shows what NoticeCheck saw on the website and the rule it compared
          against. Only a court or the state&apos;s enforcement office can decide whether the law was followed.
        </p>
      </div>
    </section>
  );
}

export default EvidenceCard;
