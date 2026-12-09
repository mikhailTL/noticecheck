/**
 * Result badge (spec 5.2). Every badge carries a word AND a shape, so color is
 * never the only signal. Icons are inline SVG and hidden from screen readers
 * because the word already says the same thing.
 */
import * as React from "react";
import type { CheckResultWord } from "@/types";

export const RESULT_WORDS: Record<CheckResultWord, string> = {
  meets_the_rule: "Meets the rule",
  note: "Note",
  possible_issue: "Possible issue",
  cant_tell: "Can't tell",
};

const CLASS: Record<CheckResultWord, string> = {
  meets_the_rule: "badge-meets",
  note: "badge-note",
  possible_issue: "badge-issue",
  cant_tell: "badge-cant",
};

function Icon({ result }: { result: CheckResultWord }) {
  const common = {
    viewBox: "0 0 20 20",
    "aria-hidden": true as const,
    focusable: "false" as const,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (result) {
    case "meets_the_rule":
      // Circle with a check mark.
      return (
        <svg {...common} data-shape="check">
          <circle cx="10" cy="10" r="8" />
          <path d="M6 10.5l2.7 2.7L14 7.5" />
        </svg>
      );
    case "note":
      // Square with an "i".
      return (
        <svg {...common} data-shape="info">
          <rect x="2.5" y="2.5" width="15" height="15" rx="1.5" />
          <path d="M10 9v5" />
          <circle cx="10" cy="6.2" r="0.6" fill="currentColor" />
        </svg>
      );
    case "possible_issue":
      // Triangle with an exclamation mark.
      return (
        <svg {...common} data-shape="triangle">
          <path d="M10 2.5L18 17H2L10 2.5z" />
          <path d="M10 8v4" />
          <circle cx="10" cy="14.4" r="0.6" fill="currentColor" />
        </svg>
      );
    case "cant_tell":
      // Dashed circle with a question mark.
      return (
        <svg {...common} data-shape="question">
          <circle cx="10" cy="10" r="8" strokeDasharray="3 2.2" />
          <path d="M7.8 7.8a2.3 2.3 0 1 1 3.2 2.1c-.6.3-1 .8-1 1.5v.4" />
          <circle cx="10" cy="14.6" r="0.6" fill="currentColor" />
        </svg>
      );
  }
}

export interface BadgeProps {
  /** What is being judged, e.g. "Timing". Optional. */
  label?: string;
  result: CheckResultWord;
  /** Extra words after the result, e.g. "AI reader not configured". */
  detail?: string;
}

export function Badge({ label, result, detail }: BadgeProps) {
  const word = RESULT_WORDS[result];
  return (
    <span className={`badge ${CLASS[result]}`} data-result={result}>
      <Icon result={result} />
      {label ? <span className="badge-label">{label}:</span> : null}
      <span className="badge-word">{word}</span>
      {detail ? <span className="badge-detail">— {detail}</span> : null}
    </span>
  );
}

export default Badge;

/**
 * Neutral "Under review" marker. Not a result: it has no result icon and no
 * result color, so the four result badges stay reserved for published results.
 */
export function UnderReviewTag({ label }: { label?: string }) {
  return (
    <span className="tag" data-under-review="">
      {label ? <span className="badge-label">{label}:</span> : null}
      <span className="tag-word">Under review</span>
    </span>
  );
}
